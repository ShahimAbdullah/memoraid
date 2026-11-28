import http from 'node:http';
import './public/cognitive-inference.js';
import './public/longitudinal-inference.js';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash} from 'node:crypto';
import {mkdirSync, readFileSync, existsSync, writeFileSync} from 'node:fs';
import {createMailTransport} from './email-transport.mjs';
import {parsePhoneNumberFromString,getCountries,getCountryCallingCode,getExampleNumber,isSupportedCountry} from 'libphonenumber-js/max';
import phoneExamples from 'libphonenumber-js/mobile/examples';
import {dirname, join, extname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {scoreAssessment} from './scoring.mjs';

const root=dirname(fileURLToPath(import.meta.url));
if(existsSync(join(root,'.env')))process.loadEnvFile(join(root,'.env'));
const cognitiveModelPath=join(root,'public/models/cognitive-model.json');
const cognitiveModel=existsSync(cognitiveModelPath)?JSON.parse(readFileSync(cognitiveModelPath,'utf8')):null;
const longitudinalModelPath=join(root,'public/models/longitudinal-model.json');
const longitudinalModel=existsSync(longitudinalModelPath)?JSON.parse(readFileSync(longitudinalModelPath,'utf8')):null;
const dataDir=process.env.DATA_DIR || join(root,'data'); mkdirSync(dataDir,{recursive:true});
const db=new DatabaseSync(join(dataDir,'memoraid.sqlite'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,password TEXT NOT NULL,salt TEXT NOT NULL,name TEXT NOT NULL,role TEXT NOT NULL,age INTEGER,phone TEXT,emergency TEXT,history TEXT DEFAULT '',link_code TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),expires INTEGER);
CREATE TABLE IF NOT EXISTS links(caregiver TEXT REFERENCES users(id),patient TEXT REFERENCES users(id),PRIMARY KEY(caregiver,patient));
CREATE TABLE IF NOT EXISTS records(user_id TEXT PRIMARY KEY REFERENCES users(id),body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS assessments(id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),started INTEGER,used INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS password_resets(hash TEXT PRIMARY KEY,user_id TEXT UNIQUE REFERENCES users(id),expires INTEGER);
CREATE TABLE IF NOT EXISTS email_verifications(user_id TEXT PRIMARY KEY REFERENCES users(id),hash TEXT UNIQUE,expires INTEGER,sent_at INTEGER,verified_at INTEGER);`);
const resetOrigin=new URL(process.env.APP_URL||`http://localhost:${process.env.PORT||3000}`).origin;
if(process.env.NODE_ENV==='production'&&(!process.env.SMTP_HOST||!process.env.MAIL_FROM||!process.env.APP_URL||!resetOrigin.startsWith('https://')))throw new Error('Production requires HTTPS APP_URL, SMTP_HOST and MAIL_FROM for email delivery.');
const mailer=createMailTransport(process.env,dataDir);
async function sendReset(email,token){
 const link=`${resetOrigin}/#reset=${token}`;
 const message={from:process.env.MAIL_FROM,to:email,subject:'Reset your Memoraid password',text:`Open this link to set a new password:\n${link}\n\nThis link expires in 30 minutes and can be used once. If you did not request a reset, ignore this message.`};
 if(mailer){await mailer.sendMail(message);return;}
 const outbox=join(dataDir,'reset-outbox');mkdirSync(outbox,{recursive:true,mode:0o700});
 writeFileSync(join(outbox,`${randomUUID()}.json`),JSON.stringify({...message,createdAt:new Date().toISOString()},null,2),{mode:0o600,flag:'wx'});
}
function queueVerification(id,email){
 const token=randomBytes(32).toString('hex');
 db.prepare('INSERT INTO email_verifications VALUES(?,?,?,?,NULL) ON CONFLICT(user_id) DO UPDATE SET hash=excluded.hash,expires=excluded.expires,sent_at=excluded.sent_at').run(id,sha(token),Date.now()+24*60*60000,Date.now());
 const message={from:process.env.MAIL_FROM,to:email,subject:'Verify your Memoraid email',text:`Confirm your email address to finish creating your Memoraid account:\n${resetOrigin}/#verify=${token}\n\nThis link expires in 24 hours and can be used once. If you did not create this account, ignore this message.`};
 setImmediate(()=>{void (async()=>{if(mailer){await mailer.sendMail(message);return;}const outbox=join(dataDir,'verification-outbox');mkdirSync(outbox,{recursive:true,mode:0o700});writeFileSync(join(outbox,`${randomUUID()}.json`),JSON.stringify({...message,createdAt:new Date().toISOString()},null,2),{mode:0o600,flag:'wx'});})().catch(()=>console.error('Verification-email delivery failed. Check mail configuration.'));});
}
const verificationRequired=id=>Boolean(db.prepare('SELECT 1 FROM email_verifications WHERE user_id=? AND verified_at IS NULL').get(id));
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi'}).format(new Date());
const empty=()=>({tests:[],medicines:[],activities:{},walks:{},cognitiveTests:[],location:null,alerts:[],settings:{notifications:false,language:'en',largeText:false},mood:null});
const publicUser=u=>u&&({id:u.id,email:u.email,name:u.name,role:u.role,age:u.age,phone:u.phone,emergency:u.emergency,history:u.history,linkCode:u.link_code});
const record=id=>JSON.parse(db.prepare('SELECT body FROM records WHERE user_id=?').get(id)?.body || JSON.stringify(empty()));
const save=(id,state)=>db.prepare('INSERT INTO records VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET body=excluded.body').run(id,JSON.stringify(state));
const sha=s=>createHash('sha256').update(s).digest('hex');
const sessions=uid=>{const token=randomBytes(32).toString('hex'); db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now()); db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(token),uid,Date.now()+7*86400000); return token;};
const cookie=(token,req)=>`memoraid_session=${token}; HttpOnly; Path=/; SameSite=Strict; Max-Age=604800${process.env.NODE_ENV==='production'||(resetOrigin.startsWith('https://')&&req.headers.origin===resetOrigin)?'; Secure':''}`;
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const text=(v,max=120)=>String(v??'').trim().slice(0,max);
const validEmail=email=>{
 if(email.length>254)return false;const parts=email.split('@');if(parts.length!==2)return false;const [local,domain]=parts,labels=domain.split('.');
 return local.length>0&&local.length<=64&&/^[a-z0-9!#$%&'*+/=?^_`{|}~.-]+$/i.test(local)&&!local.startsWith('.')&&!local.endsWith('.')&&!local.includes('..')&&labels.length>1&&labels.every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))&&/^[a-z]{2,63}$/i.test(labels.at(-1));
};
const validAge=(value,age)=>value!==null&&value!==undefined&&String(value).trim()!==''&&Number.isSafeInteger(age)&&age>=0;
const phoneCountries=getCountries().map(country=>{const sample=getExampleNumber(country,phoneExamples);return {country,dial:getCountryCallingCode(country),example:sample?.formatNational()||'',international:sample?.formatInternational()||''};});
function contactNumber(value,country='PK',label='phone number'){
 const raw=String(value??'').trim();if(!raw)return '';
 const sample=phoneCountries.find(item=>item.country===country),message=`Enter a valid ${label} for the selected country.${sample?.international?' Example: '+sample.international+'.':''}`;
 if(!isSupportedCountry(country)||raw.length>80||!/^\+?[0-9\s().-]+$/.test(raw))fail(400,message);
 const number=parsePhoneNumberFromString(raw,{defaultCountry:country,extract:false});if(!number?.isValid()||number.ext)fail(400,message);return number.number;
}
const authRates=new Map();
function throttle(req,bucket='auth'){const key=bucket+':'+req.socket.remoteAddress; const x=authRates.get(key)||{n:0,at:Date.now()}; if(Date.now()-x.at>900000){x.n=0;x.at=Date.now();} if(++x.n>40) fail(429,'Too many attempts. Try again in 15 minutes.'); authRates.set(key,x);}
async function body(req){let s='';for await(const c of req){s+=c;if(s.length>64000)fail(413,'Request too large.');}try{return JSON.parse(s||'{}');}catch{fail(400,'Invalid JSON.');}}
function patientTarget(u,id){if(u.role==='patient'){if(id&&id!==u.id)fail(403,'Access denied.');return u.id;}if(!id||!db.prepare('SELECT 1 FROM links WHERE caregiver=? AND patient=?').get(u.id,id))fail(403,'Link a patient first.');return id;}
function patientOnly(u){if(u.role!=='patient')fail(403,'This action belongs to the patient.');}
function response(res,status,data,headers={}){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store',...headers});res.end(JSON.stringify(data));}
const server=http.createServer(async(req,res)=>{
 try{
  res.setHeader('X-Content-Type-Options','nosniff'); res.setHeader('Referrer-Policy','same-origin');
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; frame-src https://www.openstreetmap.org; connect-src 'self'; base-uri 'self'; frame-ancestors 'none'");
  const url=new URL(req.url,'http://localhost'); const path=url.pathname;
  if(path==='/api/health')return response(res,200,{ok:true,model:existsSync(join(root,'public/models/mri-model.json'))?'mri-research-linear-svm':'not-configured',assessmentModel:globalThis.MemoraidCognitive.validModel(cognitiveModel)?cognitiveModel.metadata.id:'not-configured',longitudinalModel:globalThis.MemoraidLongitudinal.validModel(longitudinalModel)?longitudinalModel.metadata.id:'not-configured',storage:'sqlite'});
  if(path==='/vendor/libphonenumber-max.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-cache'});return res.end(readFileSync(join(root,'node_modules/libphonenumber-js/bundle/libphonenumber-max.js')));}
  if(path==='/phone-data.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-cache'});return res.end('window.memoraidPhoneCountries='+JSON.stringify(phoneCountries)+';');}
  if(!path.startsWith('/api/')){
   const requested=resolve(root,'public','.'+decodeURIComponent(path==='/'?'/index.html':path));
   if(!requested.startsWith(resolve(root,'public')+ '\\')&&!requested.startsWith(resolve(root,'public')+'/'))fail(404,'Not found.');
   if(!existsSync(requested))fail(404,'Not found.');
   const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.wav':'audio/wav','.json':'application/json; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.ttf':'font/ttf','.woff2':'font/woff2','.woff':'font/woff'};
   const content=readFileSync(requested);res.writeHead(200,{'Content-Type':types[extname(requested)]||'application/octet-stream','Content-Length':content.length,'Cache-Control':'no-cache'});return res.end(content);
  }
  const requestOrigin=`${process.env.NODE_ENV==='production'?'https':'http'}://${req.headers.host}`;
  if(req.method!=='GET'&&req.headers.origin&&req.headers.origin!==requestOrigin&&!(process.env.APP_URL&&req.headers.origin===resetOrigin))fail(403,'Origin denied.');
  const b=req.method==='GET'?{}:await body(req);
  if(path==='/api/register'&&req.method==='POST'){
   throttle(req); const email=String(b.email??'').trim().toLowerCase(),name=text(b.name),role=b.role;
   if(!validEmail(email))fail(400,'Enter the correct email.');
   if(!name||!['patient','caregiver'].includes(role))fail(400,'Enter a name and role.');
   if(typeof b.password!=='string'||b.password.length<8||b.password.length>128)fail(400,'Password must contain 8–128 characters.');
   const age=Number(b.age);if(role==='patient'&&!validAge(b.age,age))fail(400,'Enter a valid age in whole years.');
   const phone=contactNumber(b.phone,b.phoneCountry),emergency=contactNumber(b.emergency,b.emergencyCountry,'emergency contact number');
   if(db.prepare('SELECT id FROM users WHERE email=?').get(email))fail(409,'This email is already registered.');
   const salt=randomBytes(16).toString('hex'),id=randomUUID();
   db.exec('BEGIN IMMEDIATE');try{
   db.prepare('INSERT INTO users(id,email,password,salt,name,role,age,phone,emergency,link_code) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,email,scryptSync(b.password,salt,64).toString('hex'),salt,name,role,role==='patient'?age:null,phone,emergency,role==='patient'?randomBytes(6).toString('hex').toUpperCase():null);
   save(id,empty());queueVerification(id,email);db.exec('COMMIT');}catch(err){db.exec('ROLLBACK');throw err;}return response(res,201,{verificationRequired:true,email,delivery:mailer?'email':'local',message:'Confirm your email address to finish registration.'});
  }
  if(path==='/api/verify-email'&&req.method==='POST'){
   throttle(req,'verification');if(typeof b.token!=='string'||!/^[a-f0-9]{64}$/.test(b.token))fail(400,'This verification link is invalid or expired. Request a new link.');
   const verification=db.prepare('SELECT user_id FROM email_verifications WHERE hash=? AND expires>? AND verified_at IS NULL').get(sha(b.token),Date.now());
   if(!verification)fail(400,'This verification link is invalid or expired. Request a new link.');
   db.prepare('UPDATE email_verifications SET verified_at=?,hash=NULL,expires=NULL WHERE user_id=?').run(Date.now(),verification.user_id);
   return response(res,200,{user:publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(verification.user_id))},{'Set-Cookie':cookie(sessions(verification.user_id),req)});
  }
  if(path==='/api/resend-verification'&&req.method==='POST'){
   throttle(req);const email=String(b.email??'').trim().toLowerCase();if(!validEmail(email))fail(400,'Enter the correct email.');
   const account=db.prepare('SELECT u.id,v.sent_at FROM users u JOIN email_verifications v ON v.user_id=u.id WHERE u.email=? AND v.verified_at IS NULL').get(email);
   if(account&&account.sent_at<Date.now()-60000)queueVerification(account.id,email);
   return response(res,202,{message:'If this address has a pending account, a verification link has been requested. Please allow one minute between requests.',delivery:mailer?'email':'local'});
  }
  if(path==='/api/login'&&req.method==='POST'){
   throttle(req);if(typeof b.password!=='string'||b.password.length>128)fail(400,'Invalid password.');
   const email=String(b.email??'').trim().toLowerCase();if(!validEmail(email))fail(400,'Enter the correct email.');
   const u=db.prepare('SELECT * FROM users WHERE email=?').get(email);
   const candidate=scryptSync(b.password,u?.salt||'unknown',64);
   if(!u||!timingSafeEqual(candidate,Buffer.from(u.password,'hex')))fail(401,'Email or password is incorrect.');
   if(verificationRequired(u.id))return response(res,403,{error:'Verify your email before logging in.',verificationRequired:true,delivery:mailer?'email':'local'});
   return response(res,200,{user:publicUser(u)},{'Set-Cookie':cookie(sessions(u.id),req)});
  }
  if(path==='/api/forgot-password'&&req.method==='POST'){
   throttle(req);const email=String(b.email??'').trim().toLowerCase();
   if(!validEmail(email))fail(400,'Enter the correct email.');
   const account=db.prepare('SELECT id FROM users WHERE email=?').get(email);
   db.prepare('DELETE FROM password_resets WHERE expires<=?').run(Date.now());
   if(account){
    const resetToken=randomBytes(32).toString('hex');
    db.prepare('INSERT INTO password_resets VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET hash=excluded.hash,expires=excluded.expires').run(sha(resetToken),account.id,Date.now()+30*60000);
    // Queue delivery without making response timing or delivery failures disclose account existence.
    setImmediate(()=>void sendReset(email,resetToken).catch(()=>console.error('Password-reset delivery failed. Check mail configuration.')));
   }
   return response(res,200,{message:'If an account uses this email, a reset link has been sent.',delivery:mailer?'email':'local'});
  }
  if(path==='/api/reset-password'&&req.method==='POST'){
   throttle(req);
   if(typeof b.token!=='string'||!/^[a-f0-9]{64}$/.test(b.token))fail(400,'This reset link is invalid or expired. Request a new link.');
   if(typeof b.password!=='string'||b.password.length<8||b.password.length>128)fail(400,'Password must contain 8–128 characters.');
   const reset=db.prepare('SELECT * FROM password_resets WHERE hash=? AND expires>?').get(sha(b.token),Date.now());
   if(!reset)fail(400,'This reset link is invalid or expired. Request a new link.');
   const salt=randomBytes(16).toString('hex'),password=scryptSync(b.password,salt,64).toString('hex');
   db.exec('BEGIN IMMEDIATE');try{
    db.prepare('UPDATE users SET password=?,salt=? WHERE id=?').run(password,salt,reset.user_id);
    db.prepare('DELETE FROM password_resets WHERE user_id=?').run(reset.user_id);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(reset.user_id);
    db.exec('COMMIT');
   }catch(err){db.exec('ROLLBACK');throw err;}
   return response(res,200,{ok:true},{'Set-Cookie':'memoraid_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'});
  }
  const token=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('memoraid_session='))?.split('=')[1];
  const sess=token&&db.prepare('SELECT * FROM sessions WHERE hash=? AND expires>?').get(sha(token),Date.now());
  const u=sess&&db.prepare('SELECT * FROM users WHERE id=?').get(sess.user_id); if(!u)fail(401,'Please log in.');
  if(verificationRequired(u.id))fail(403,'Verify your email before using this account.');
  if(path==='/api/logout'&&req.method==='POST'){db.prepare('DELETE FROM sessions WHERE hash=?').run(sha(token));return response(res,200,{ok:true},{'Set-Cookie':'memoraid_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'});}
  if(path==='/api/me'&&req.method==='GET')return response(res,200,{user:publicUser(u)});
  if(path==='/api/profile'&&req.method==='PATCH'){
   if(!text(b.name))fail(400,'Name is required.'); const age=Number(b.age);if(u.role==='patient'&&!validAge(b.age,age))fail(400,'Enter a valid age in whole years.');
   const phone=contactNumber(b.phone,b.phoneCountry),emergency=contactNumber(b.emergency,b.emergencyCountry,'emergency contact number');
   db.prepare('UPDATE users SET name=?,age=?,phone=?,emergency=?,history=? WHERE id=?').run(text(b.name),u.role==='patient'?age:null,phone,emergency,text(b.history,2000),u.id);
   return response(res,200,{user:publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(u.id))});
  }
  if(path==='/api/link'&&req.method==='POST'){
   throttle(req); if(u.role!=='caregiver')fail(403,'Only caregivers can link patients.');
   const p=db.prepare("SELECT * FROM users WHERE link_code=? AND role='patient'").get(text(b.code).toUpperCase());if(!p)fail(404,'Patient code not found.');
   db.prepare('INSERT OR IGNORE INTO links VALUES(?,?)').run(u.id,p.id);return response(res,200,{ok:true});
  }
  if(path==='/api/unlink'&&req.method==='POST'){
   if(u.role==='patient')db.prepare('DELETE FROM links WHERE caregiver=? AND patient=?').run(text(b.id),u.id);
   else db.prepare('DELETE FROM links WHERE caregiver=? AND patient=?').run(u.id,text(b.id));
   return response(res,200,{ok:true});
  }
  if(path==='/api/rotate-code'&&req.method==='POST'){patientOnly(u);db.prepare('UPDATE users SET link_code=? WHERE id=?').run(randomBytes(6).toString('hex').toUpperCase(),u.id);return response(res,200,{user:publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(u.id))});}
  if(path==='/api/state'&&req.method==='GET'){
   if(u.role==='patient'){
    const caregivers=db.prepare('SELECT u.id,u.name,u.phone FROM users u JOIN links l ON l.caregiver=u.id WHERE l.patient=?').all(u.id);
    return response(res,200,{state:record(u.id),caregivers,patients:[]});
   }
   const patients=db.prepare('SELECT u.* FROM users u JOIN links l ON l.patient=u.id WHERE l.caregiver=?').all(u.id).map(p=>({user:{id:p.id,name:p.name,age:p.age,phone:p.phone},state:record(p.id)}));
   return response(res,200,{state:record(u.id),patients,caregivers:[]});
  }
  if(path==='/api/settings'&&req.method==='PATCH'){
   const s=record(u.id);s.settings={notifications:b.notifications===true,largeText:b.largeText===true,language:b.language==='ur'?'ur':'en'};save(u.id,s);return response(res,200,{ok:true});
  }
  if(path==='/api/assessment/start'&&req.method==='POST'){patientOnly(u);const id=randomUUID();db.prepare('INSERT INTO assessments VALUES(?,?,?,0)').run(id,u.id,Date.now());return response(res,200,{id});}
  if(path==='/api/cognitive-assessment'&&req.method==='POST'){
   patientOnly(u);const prediction=globalThis.MemoraidCognitive.predict(cognitiveModel,b);
   const result={id:randomUUID(),at:new Date().toISOString(),type:'documented-mmse-research',model:cognitiveModel.metadata.id,category:prediction.category,label:prediction.label,inputs:{age:b.age,education:b.education,mmse:b.mmse},researchOnly:true,clinicallyValidated:false,metrics:{accuracy:cognitiveModel.metrics.accuracy,balancedAccuracy:cognitiveModel.metrics.balanced_accuracy,testParticipants:cognitiveModel.metrics.test_participants},limits:{age:cognitiveModel.metadata.age_range,mmse:cognitiveModel.metadata.mmse_range},source:cognitiveModel.metadata.source.official_source};
   const s=record(u.id);s.cognitiveTests||=[];s.cognitiveTests.push(result);save(u.id,s);return response(res,201,{result});
  }
  if(path==='/api/longitudinal-assessment'&&req.method==='POST'){
   patientOnly(u);const prediction=globalThis.MemoraidLongitudinal.predict(longitudinalModel,b),variant=longitudinalModel.variants[prediction.variant],withMri=prediction.variant==='clinical_mri';
   const result={id:randomUUID(),at:new Date().toISOString(),type:'oasis2-longitudinal-research',model:longitudinalModel.metadata.id,variant:prediction.variant,category:prediction.category,label:prediction.label,inputs:{sex:b.sex,age:b.age,educationYears:b.educationYears,mmse:b.mmse,...(withMri?{etiv:b.etiv,nwbv:b.nwbv}:{})},researchOnly:true,clinicallyValidated:false,metrics:{accuracy:variant.metrics.accuracy,balancedAccuracy:variant.metrics.balanced_accuracy,rocAuc:variant.metrics.roc_auc,sensitivity:variant.metrics.sensitivity,specificity:variant.metrics.specificity,testParticipants:variant.metrics.test_participants,testVisits:variant.metrics.test_visits},source:longitudinalModel.metadata.source.official_source};
   const s=record(u.id);s.cognitiveTests||=[];s.cognitiveTests.push(result);save(u.id,s);return response(res,201,{result});
  }
  if(path==='/api/assessment'&&req.method==='POST'){
   patientOnly(u);const attempt=db.prepare('SELECT * FROM assessments WHERE id=? AND user_id=?').get(text(b.attempt),u.id);
   if(!attempt||attempt.used||Date.now()-attempt.started>2*3600000)fail(400,'Assessment expired or already submitted. Start a new test.');
   let result;try{result=scoreAssessment(b.answers);}catch(e){fail(400,e.message);}
   result={...result,id:attempt.id,at:new Date().toISOString()};const s=record(u.id),prev=s.tests.at(-1);s.tests.push(result);
   if(prev&&prev.score-result.score>=15)s.alerts.push({id:randomUUID(),type:'score',message:'Exercise score decreased by 15 or more points. Check in with the patient.',at:result.at,acknowledged:false});
   db.exec('BEGIN');try{save(u.id,s);db.prepare('UPDATE assessments SET used=1 WHERE id=?').run(attempt.id);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
   return response(res,201,{result});
  }
  if(path==='/api/medicine'&&req.method==='POST'){
   const id=patientTarget(u,b.patient),s=record(id);if(!text(b.name)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time))fail(400,'Enter a medicine name and valid time.');
   s.medicines.push({id:randomUUID(),name:text(b.name),dose:text(b.dose,80),time:b.time,taken:[]});save(id,s);return response(res,201,{ok:true});
  }
  if(path==='/api/medicine'&&req.method==='DELETE'){const id=patientTarget(u,b.patient),s=record(id);s.medicines=s.medicines.filter(m=>m.id!==b.id);save(id,s);return response(res,200,{ok:true});}
  if(path==='/api/medicine/toggle'&&req.method==='POST'){
   patientOnly(u);const s=record(u.id),m=s.medicines.find(m=>m.id===b.id);if(!m)fail(404,'Medicine not found.'); const day=today();m.taken=m.taken.includes(day)?m.taken.filter(d=>d!==day):[...m.taken,day];save(u.id,s);return response(res,200,{ok:true});
  }
  if(path==='/api/walk'&&req.method==='POST'){
   patientOnly(u);const minutes=Number(b.minutes),time=text(b.time,5);if(!Number.isInteger(minutes)||minutes<1||minutes>1440)fail(400,'Enter walking time between 1 and 1440 whole minutes.');if(time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))fail(400,'Enter a valid start time.');
   const s=record(u.id),day=today();s.walks||={};s.walks[day]||=[];if(s.walks[day].reduce((sum,walk)=>sum+walk.minutes,0)+minutes>1440)fail(400,'Walking time cannot exceed 1440 minutes in one day.');s.walks[day].push({id:randomUUID(),minutes,time,at:new Date().toISOString()});s.activities[day]||=[];if(!s.activities[day].includes('walk'))s.activities[day].push('walk');save(u.id,s);return response(res,201,{ok:true});
  }
  if(path==='/api/walk'&&req.method==='DELETE'){
   patientOnly(u);const s=record(u.id),day=today();s.walks||={};s.walks[day]=(s.walks[day]||[]).filter(walk=>walk.id!==b.id);if(!s.walks[day].length)s.activities[day]=(s.activities[day]||[]).filter(id=>id!=='walk');save(u.id,s);return response(res,200,{ok:true});
  }
  if(path==='/api/activity'&&req.method==='POST'){
   patientOnly(u);if(!['games','walk','read','music'].includes(b.id))fail(400,'Invalid activity.');const s=record(u.id),day=today();s.activities[day]||=[];s.activities[day]=s.activities[day].includes(b.id)?s.activities[day].filter(x=>x!==b.id):[...s.activities[day],b.id];save(u.id,s);return response(res,200,{ok:true});
  }
  if(path==='/api/mood'&&req.method==='POST'){patientOnly(u);if(!['good','okay','low'].includes(b.mood))fail(400,'Invalid mood.');const s=record(u.id);s.mood={value:b.mood,day:today()};save(u.id,s);return response(res,200,{ok:true});}
  if(path==='/api/location'&&req.method==='POST'){
   patientOnly(u);const s=record(u.id);
   if(b.stop)s.location=null;else{if(!Number.isFinite(b.lat)||!Number.isFinite(b.lng)||Math.abs(b.lat)>90||Math.abs(b.lng)>180||!Number.isFinite(b.accuracy)||b.accuracy<0)fail(400,'Invalid coordinates.');s.location={lat:b.lat,lng:b.lng,accuracy:b.accuracy,at:new Date().toISOString()};}
   save(u.id,s);return response(res,200,{ok:true});
  }
  if(path==='/api/sos'&&req.method==='POST'){
   patientOnly(u);const s=record(u.id);const linked=db.prepare('SELECT count(*) AS n FROM links WHERE patient=?').get(u.id).n;
   const alert={id:randomUUID(),type:'sos',message:`${u.name} requested help`,at:new Date().toISOString(),location:s.location,acknowledged:false};s.alerts.push(alert);save(u.id,s);return response(res,201,{alert,recipients:linked});
  }
  if(path==='/api/alert/ack'&&req.method==='POST'){
   if(u.role!=='caregiver')fail(403,'Only a linked caregiver can acknowledge.');const id=patientTarget(u,b.patient),s=record(id),a=s.alerts.find(x=>x.id===b.id);if(!a)fail(404,'Alert not found.');a.acknowledged=true;save(id,s);return response(res,200,{ok:true});
  }
  fail(404,'Endpoint not found.');
 }catch(e){response(res,e.status||500,{error:e.status?e.message:'Server error. Please try again.'});if(!e.status)console.error(e);}
});
const port=Number(process.env.PORT||3000);server.listen(port,process.env.HOST||'127.0.0.1',()=>{writeFileSync(join(dataDir,'server.pid'),String(process.pid),{mode:0o600});console.log(`Memoraid ready at http://localhost:${port}`);});
process.on('SIGTERM',()=>server.close(()=>{db.close();process.exit(0);}));
