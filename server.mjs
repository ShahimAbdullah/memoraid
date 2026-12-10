import http from 'node:http';
import './public/cognitive-inference.js';
import './public/longitudinal-inference.js';
import './public/stage-inference.js';
import './public/medicine-schedule.js';
import {openDatabase,SCHEMA} from './db.mjs';
import {randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash} from 'node:crypto';
import {mkdirSync, readFileSync, existsSync, writeFileSync} from 'node:fs';
import {createMailTransport} from './email-transport.mjs';
import {parsePhoneNumberFromString,getCountries,getCountryCallingCode,getExampleNumber,isSupportedCountry} from 'libphonenumber-js/max';
import phoneExamples from 'libphonenumber-js/mobile/examples';
import {dirname, join, extname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {scoreAssessment,addressFor,pictureTaskFor,nextTestAt} from './scoring.mjs';

const root=dirname(fileURLToPath(import.meta.url));
if(existsSync(join(root,'.env')))process.loadEnvFile(join(root,'.env'));
const cognitiveModelPath=join(root,'public/models/cognitive-model.json');
const cognitiveModel=existsSync(cognitiveModelPath)?JSON.parse(readFileSync(cognitiveModelPath,'utf8')):null;
const longitudinalModelPath=join(root,'public/models/longitudinal-model.json');
const longitudinalModel=existsSync(longitudinalModelPath)?JSON.parse(readFileSync(longitudinalModelPath,'utf8')):null;
const stageModelPath=join(root,'public/models/stage-model.json');
const stageModel=existsSync(stageModelPath)?JSON.parse(readFileSync(stageModelPath,'utf8')):null;
// On Vercel only /tmp is writable; it is used for temporary files, never for the database.
const dataDir=process.env.DATA_DIR || (process.env.VERCEL?'/tmp/memoraid':join(root,'data')); mkdirSync(dataDir,{recursive:true});
// MEMORAID_LIBSQL_FILE=1 runs the libSQL (Turso) code path against a local file, used to test it without a Turso account.
const db=await openDatabase({url:process.env.TURSO_DATABASE_URL||(process.env.MEMORAID_LIBSQL_FILE?'file:'+join(dataDir,'libsql.db').split(String.fromCharCode(92)).join('/'):undefined),authToken:process.env.TURSO_AUTH_TOKEN,file:join(dataDir,'memoraid.sqlite')});
if(process.env.VERCEL&&db.kind!=='turso')throw new Error('Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN on Vercel; serverless functions have no lasting disk for SQLite.');
await db.exec(SCHEMA);
// On Vercel the production address is provided automatically, so APP_URL is optional there.
const appUrl=process.env.APP_URL||(process.env.VERCEL_PROJECT_PRODUCTION_URL?`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`:'');
const resetOrigin=new URL(appUrl||`http://localhost:${process.env.PORT||3000}`).origin;
if(process.env.NODE_ENV==='production'&&(!process.env.SMTP_HOST||!process.env.MAIL_FROM||!appUrl||!resetOrigin.startsWith('https://')))throw new Error('Production requires HTTPS APP_URL, SMTP_HOST and MAIL_FROM for email delivery.');
const mailer=createMailTransport(process.env,dataDir);
async function sendReset(email,token){
 const link=`${resetOrigin}/#reset=${token}`;
 const message={from:process.env.MAIL_FROM,to:email,subject:'Reset your Memoraid password',text:`Open this link to set a new password:\n${link}\n\nThis link expires in 30 minutes and can be used once. If you did not request a reset, ignore this message.`};
 if(mailer){await mailer.sendMail(message);return;}
 const outbox=join(dataDir,'reset-outbox');mkdirSync(outbox,{recursive:true,mode:0o700});
 writeFileSync(join(outbox,`${randomUUID()}.json`),JSON.stringify({...message,createdAt:new Date().toISOString()},null,2),{mode:0o600,flag:'wx'});
}
async function queueVerification(id,email,conn=db){
 const token=randomBytes(32).toString('hex');
 await conn.run('INSERT INTO email_verifications VALUES(?,?,?,?,NULL) ON CONFLICT(user_id) DO UPDATE SET hash=excluded.hash,expires=excluded.expires,sent_at=excluded.sent_at',id,sha(token),Date.now()+24*60*60000,Date.now());
 const message={from:process.env.MAIL_FROM,to:email,subject:'Verify your Memoraid email',text:`Confirm your email address to finish creating your Memoraid account:\n${resetOrigin}/#verify=${token}\n\nThis link expires in 24 hours and can be used once. If you did not create this account, ignore this message.`};
 return async()=>{if(mailer){await mailer.sendMail(message);return;}const outbox=join(dataDir,'verification-outbox');mkdirSync(outbox,{recursive:true,mode:0o700});writeFileSync(join(outbox,`${randomUUID()}.json`),JSON.stringify({...message,createdAt:new Date().toISOString()},null,2),{mode:0o600,flag:'wx'});};
}
// Serverless functions are frozen once the response is sent, so on Vercel email is sent before replying.
// Locally it is sent in the background so the reply is not delayed. Failures are logged without secrets.
async function deliver(send,label){
 const run=()=>send().catch(e=>console.error(`${label} delivery failed: ${[e.code,e.responseCode,e.command].filter(Boolean).join(' ')||e.message}`));
 if(process.env.VERCEL)await run();else setImmediate(()=>void run());
}
const verificationRequired=async id=>Boolean(await db.get('SELECT 1 FROM email_verifications WHERE user_id=? AND verified_at IS NULL',id));
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi'}).format(new Date());
const empty=()=>({tests:[],medicines:[],activities:{},walks:{},cognitiveTests:[],location:null,alerts:[],settings:{notifications:false,language:'en',largeText:false},mood:null});
const publicUser=u=>u&&({id:u.id,email:u.email,name:u.name,role:u.role,age:u.age,phone:u.phone,emergency:u.emergency,history:u.history,linkCode:u.link_code});
const record=async id=>JSON.parse((await db.get('SELECT body FROM records WHERE user_id=?',id))?.body || JSON.stringify(empty()));
const save=(id,state,conn=db)=>conn.run('INSERT INTO records VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET body=excluded.body',id,JSON.stringify(state));
const sha=s=>createHash('sha256').update(s).digest('hex');
const sessions=async uid=>{const token=randomBytes(32).toString('hex'); await db.run('DELETE FROM sessions WHERE expires<?',Date.now()); await db.run('INSERT INTO sessions VALUES(?,?,?)',sha(token),uid,Date.now()+7*86400000); return token;};
const cookie=(token,req)=>`memoraid_session=${token}; HttpOnly; Path=/; SameSite=Strict; Max-Age=604800${process.env.NODE_ENV==='production'||(resetOrigin.startsWith('https://')&&req.headers.origin===resetOrigin)?'; Secure':''}`;
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
// Lets the phone that signed up continue by itself once the email link is opened on any device.
// The key comes from the password hash, so only someone who knew the password was ever given it.
const waitKey=u=>`${u.id}.${sha('wait|'+u.id+'|'+u.password)}`;
const text=(v,max=120)=>String(v??'').trim().slice(0,max);
const validEmail=email=>{
 if(email.length>254)return false;const parts=email.split('@');if(parts.length!==2)return false;const [local,domain]=parts,labels=domain.split('.');
 return local.length>0&&local.length<=64&&/^[a-z0-9!#$%&'*+/=?^_`{|}~.-]+$/i.test(local)&&!local.startsWith('.')&&!local.endsWith('.')&&!local.includes('..')&&labels.length>1&&labels.every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))&&/^[a-z]{2,63}$/i.test(labels.at(-1));
};
const validAge=(value,age)=>value!==null&&value!==undefined&&String(value).trim()!==''&&Number.isSafeInteger(age)&&age>=0;
const phoneCountries=getCountries().map(country=>{const sample=getExampleNumber(country,phoneExamples);return {country,dial:getCountryCallingCode(country),example:sample?.formatNational()||'',international:sample?.formatInternational()||''};});
const PASSWORD_RULE='Password needs at least 8 characters with a capital letter, a small letter and a symbol (such as @ or _).';
function strongPassword(p,who=''){if(typeof p!=='string'||p.length<8||p.length>128||!/[a-z]/.test(p)||!/[A-Z]/.test(p)||!/[^A-Za-z0-9]/.test(p))fail(400,who+PASSWORD_RULE);}
function contactNumber(value,country='PK',label='phone number'){
 const raw=String(value??'').trim();if(!raw)return '';
 const sample=phoneCountries.find(item=>item.country===country),message=`Enter a valid ${label} for the selected country.${sample?.international?' Example: '+sample.international+'.':''}`;
 if(!isSupportedCountry(country)||raw.length>80||!/^\+?[0-9\s().-]+$/.test(raw))fail(400,message);
 const number=parsePhoneNumberFromString(raw,{defaultCountry:country,extract:false});if(!number?.isValid()||number.ext)fail(400,message);
 // Personal numbers in Pakistan must be mobiles (03…), because SOS sends them a text.
 if(number.country==='PK'&&label!=='doctor phone number'&&!number.number.startsWith('+923'))fail(400,`Enter a Pakistani mobile ${label} starting with 03. Example: +92 301 2345678.`);
 return number.number;
}
const Med=globalThis.MemoraidMedicine,Routine=globalThis.MemoraidRoutine;
const optionalDate=(v,label)=>{const d=text(v,10);if(d&&!Med.isDate(d))fail(400,'Enter a valid '+label+'.');return d;};
const optionalNumber=(v,label,min,max,integer=true)=>{if(v===undefined||v===null||String(v).trim()==='')return null;const n=Number(v);if(!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))fail(400,'Enter a valid '+label+'.');return n;};
async function ownImage(patient,id){if(!id)return '';const row=await db.get('SELECT patient FROM images WHERE id=?',text(id,64));if(!row||row.patient!==patient)fail(400,'Image not found. Upload it again.');return text(id,64);}
async function medicineFields(b,patient){
 const name=text(b.name),rawTimes=Array.isArray(b.times)?b.times:[b.time,b.time2,b.time3];
 const times=[...new Set(rawTimes.map(t=>text(t,5)).filter(Boolean))].sort();
 if(!name||!times.length||!times.every(Med.isTime)||times.length>6)fail(400,'Enter a medicine name and valid time.');
 const days=Array.isArray(b.days)?[...new Set(b.days.map(Number))].sort():[0,1,2,3,4,5,6];
 if(!days.length||!days.every(d=>Number.isInteger(d)&&d>=0&&d<=6))fail(400,'Choose at least one day of the week.');
 const startDate=optionalDate(b.startDate,'start date'),endDate=optionalDate(b.endDate,'end date');
 if(startDate&&endDate&&endDate<startDate)fail(400,'The end date must be on or after the start date.');
 const meal=['before','after','with','any'].includes(b.meal)?b.meal:'any';
 return {name,dose:text(b.dose,80),times,time:times[0],days,startDate,endDate,meal,purpose:text(b.purpose,200),instructions:text(b.instructions,400),sideEffects:text(b.sideEffects,400),
  quantity:optionalNumber(b.quantity,'remaining quantity',0,10000),perDose:optionalNumber(b.perDose,'amount per dose',0.25,100,false)??1,lowStock:optionalNumber(b.lowStock,'low-stock level',0,1000)??5,
  refillDate:optionalDate(b.refillDate,'refill date'),renewalDate:optionalDate(b.renewalDate,'prescription renewal date'),imageId:await ownImage(patient,b.imageId)};
}
function pushAlert(s,alert){s.alerts.push({id:randomUUID(),at:new Date().toISOString(),acknowledged:false,...alert});if(s.alerts.length>300)s.alerts=s.alerts.slice(-300);}
// Creates missed-dose, low-stock, refill and renewal alerts once each. Returns true when the record changed.
function medicineAlerts(s,patientName){
 const now=Med.localNow(),soon=Med.addDays(now.date,2);let changed=false;s.medicineAlerted||={};
 const once=(key,alert)=>{if(s.medicineAlerted[key])return;s.medicineAlerted[key]=now.date;pushAlert(s,alert);changed=true;};
 for(const dose of Med.dosesOn(s.medicines,now.date,now))if(dose.status==='missed')once(`missed|${now.date}|${dose.medicine.id}|${dose.time}`,{type:'medicine-missed',message:`${patientName} has not taken ${dose.medicine.name}${dose.medicine.dose?' ('+dose.medicine.dose+')':''} due at ${dose.time}.`});
 for(const m of s.medicines||[]){
  if(m.refillDate&&m.refillDate<=soon)once(`refill|${m.id}|${m.refillDate}`,{type:'medicine-refill',message:`Refill ${m.name} for ${patientName} by ${m.refillDate}.`});
  if(m.renewalDate&&m.renewalDate<=soon)once(`renewal|${m.id}|${m.renewalDate}`,{type:'medicine-renewal',message:`Renew the prescription for ${m.name} (${patientName}) by ${m.renewalDate}.`});
 }
 const cutoff=Med.addDays(now.date,-14);for(const [key,date] of Object.entries(s.medicineAlerted))if(date<cutoff){delete s.medicineAlerted[key];changed=true;}
 return changed;
}
async function deleteImage(id){if(id)await db.run('DELETE FROM images WHERE id=?',id);}
const authRates=new Map();
function throttle(req,bucket='auth'){const ip=process.env.VERCEL?String(req.headers['x-forwarded-for']||'').split(',')[0].trim():req.socket.remoteAddress,key=bucket+':'+ip; const x=authRates.get(key)||{n:0,at:Date.now()}; if(Date.now()-x.at>900000){x.n=0;x.at=Date.now();} if(++x.n>40) fail(429,'Too many attempts. Try again in 15 minutes.'); authRates.set(key,x);}
async function body(req,limit=64000){let s='';for await(const c of req){s+=c;if(s.length>limit)fail(413,'Request too large.');}try{return JSON.parse(s||'{}');}catch{fail(400,'Invalid JSON.');}}
async function patientTarget(u,id){if(u.role==='patient'){if(id&&id!==u.id)fail(403,'Access denied.');return u.id;}if(!id||!await db.get('SELECT 1 FROM links WHERE caregiver=? AND patient=?',u.id,id))fail(403,'Link a patient first.');return id;}
function patientOnly(u){if(u.role!=='patient')fail(403,'This action belongs to the patient.');}
function response(res,status,data,headers={}){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store',...headers});res.end(JSON.stringify(data));}
export async function handler(req,res){
 try{
  res.setHeader('X-Content-Type-Options','nosniff'); res.setHeader('Referrer-Policy','same-origin');
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; frame-src https://www.openstreetmap.org; connect-src 'self'; base-uri 'self'; frame-ancestors 'none'");
  const url=new URL(req.url,'http://localhost'); const path=url.pathname;
  if(path==='/api/health')return response(res,200,{ok:true,stageModel:globalThis.MemoraidStages.validModel(stageModel)?stageModel.metadata.id:'not-configured',assessmentModel:globalThis.MemoraidCognitive.validModel(cognitiveModel)?cognitiveModel.metadata.id:'not-configured',longitudinalModel:globalThis.MemoraidLongitudinal.validModel(longitudinalModel)?longitudinalModel.metadata.id:'not-configured',storage:db.kind});
  if(path==='/vendor/libphonenumber-max.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-cache'});return res.end(readFileSync(join(root,'node_modules/libphonenumber-js/bundle/libphonenumber-max.js')));}
  if(path==='/phone-data.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-cache'});return res.end('window.memoraidPhoneCountries='+JSON.stringify(phoneCountries)+';');}
  if(!path.startsWith('/api/')){
   const requested=resolve(root,'public','.'+decodeURIComponent(path==='/'?'/index.html':path));
   if(!requested.startsWith(resolve(root,'public')+ '\\')&&!requested.startsWith(resolve(root,'public')+'/'))fail(404,'Not found.');
   if(!existsSync(requested))fail(404,'Not found.');
   const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.wav':'audio/wav','.mp3':'audio/mpeg','.ogg':'audio/ogg','.json':'application/json; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.ttf':'font/ttf','.woff2':'font/woff2','.woff':'font/woff'};
   const content=readFileSync(requested);res.writeHead(200,{'Content-Type':types[extname(requested)]||'application/octet-stream','Content-Length':content.length,'Cache-Control':'no-cache'});return res.end(content);
  }
  const requestOrigin=`${process.env.NODE_ENV==='production'?'https':'http'}://${req.headers.host}`;
  if(req.method!=='GET'&&req.headers.origin&&req.headers.origin!==requestOrigin&&!(appUrl&&req.headers.origin===resetOrigin))fail(403,'Origin denied.');
  const b=req.method==='GET'?{}:await body(req,path==='/api/image'?1600000:64000);
  if(path==='/api/register'&&req.method==='POST'){
   throttle(req); const email=String(b.email??'').trim().toLowerCase(),name=text(b.name),role=b.role;
   if(!validEmail(email))fail(400,'Enter the correct email.');
   if(!name||!['patient','caregiver'].includes(role))fail(400,'Enter a name and role.');
   strongPassword(b.password);
   const age=Number(b.age);if(role==='patient'&&!validAge(b.age,age))fail(400,'Enter a valid age in whole years.');
   const phone=contactNumber(b.phone,b.phoneCountry),emergency=contactNumber(b.emergency,b.emergencyCountry,'emergency contact number');
   if(await db.get('SELECT id FROM users WHERE email=?',email))fail(409,'This email is already registered.');
   // A patient can set up their caregiver in the same step, so the two accounts start linked.
   let care=null;
   if(role==='patient'&&b.caregiver){
    const c=b.caregiver,careEmail=String(c.email??'').trim().toLowerCase(),careName=text(c.name),carePhone=contactNumber(c.phone,c.phoneCountry,'caregiver phone number');
    if(!careName)fail(400,'Enter your caregiver’s name.');
    if(!validEmail(careEmail))fail(400,'Enter your caregiver’s correct email.');
    if(careEmail===email)fail(400,'Your caregiver needs their own email address, different from yours.');
    if(!carePhone)fail(400,'Enter your caregiver’s phone number.');
    const existing=await db.get('SELECT id,role FROM users WHERE email=?',careEmail);
    if(existing&&existing.role!=='caregiver')fail(409,'That caregiver email already belongs to a patient account.');
    if(!existing)strongPassword(c.password,'Caregiver password: ');
    care={id:existing?.id||randomUUID(),isNew:!existing,email:careEmail,name:careName,phone:carePhone,password:c.password};
   }
   const salt=randomBytes(16).toString('hex'),id=randomUUID();
   let sendVerification,sendCareVerification;
   await db.transaction(async tx=>{
   await tx.run('INSERT INTO users(id,email,password,salt,name,role,age,phone,emergency,link_code) VALUES(?,?,?,?,?,?,?,?,?,?)',id,email,scryptSync(b.password,salt,64).toString('hex'),salt,name,role,role==='patient'?age:null,phone,emergency||care?.phone||'',role==='patient'?randomBytes(6).toString('hex').toUpperCase():null);
   if(care){
    if(care.isNew){const careSalt=randomBytes(16).toString('hex');
     await tx.run('INSERT INTO users(id,email,password,salt,name,role,age,phone,emergency,link_code) VALUES(?,?,?,?,?,?,?,?,?,?)',care.id,care.email,scryptSync(care.password,careSalt,64).toString('hex'),careSalt,care.name,'caregiver',null,care.phone,'',null);
     await save(care.id,empty(),tx);sendCareVerification=await queueVerification(care.id,care.email,tx);}
    await tx.run('INSERT OR IGNORE INTO links VALUES(?,?)',care.id,id);
   }
   const profile={...(['female','male'].includes(b.gender)?{gender:b.gender}:{}),...(care?{contacts:[{id:'caregiver',name:care.name,relation:'Caregiver',phone:care.phone}]}:{})};
   await save(id,{...empty(),...(role==='patient'&&Object.keys(profile).length?{profile}:{})},tx);sendVerification=await queueVerification(id,email,tx);});
   await deliver(sendVerification,'Verification-email');if(sendCareVerification)await deliver(sendCareVerification,'Verification-email');
   return response(res,201,{verificationRequired:true,email,waitKey:waitKey(await db.get('SELECT * FROM users WHERE id=?',id)),caregiver:care&&{email:care.email,isNew:care.isNew},delivery:mailer?'email':'local',message:'Confirm your email address to finish registration.'});
  }
  if(path==='/api/verify-email'&&req.method==='POST'){
   throttle(req,'verification');if(typeof b.token!=='string'||!/^[a-f0-9]{64}$/.test(b.token))fail(400,'This verification link is invalid or expired. Request a new link.');
   const verification=await db.get('SELECT user_id FROM email_verifications WHERE hash=? AND expires>? AND verified_at IS NULL',sha(b.token),Date.now());
   if(!verification)fail(400,'This verification link is invalid or expired. Request a new link.');
   await db.run('UPDATE email_verifications SET verified_at=?,hash=NULL,expires=NULL WHERE user_id=?',Date.now(),verification.user_id);
   return response(res,200,{user:publicUser(await db.get('SELECT * FROM users WHERE id=?',verification.user_id))},{'Set-Cookie':cookie(await sessions(verification.user_id),req)});
  }
  if(path==='/api/verification-wait'&&req.method==='POST'){
   const [id,proof]=String(b.key??'').split('.'),account=id&&proof&&await db.get('SELECT * FROM users WHERE id=?',text(id,64));
   if(!account||waitKey(account)!==`${id}.${proof}`)fail(400,'Please log in.');
   const v=await db.get('SELECT verified_at FROM email_verifications WHERE user_id=?',account.id);
   if(v&&v.verified_at===null)return response(res,200,{verified:false});
   if(!v||Date.now()-v.verified_at>3600000)fail(400,'Please log in.');
   return response(res,200,{verified:true,user:publicUser(account)},{'Set-Cookie':cookie(await sessions(account.id),req)});
  }
  if(path==='/api/resend-verification'&&req.method==='POST'){
   throttle(req);const email=String(b.email??'').trim().toLowerCase();if(!validEmail(email))fail(400,'Enter the correct email.');
   const account=await db.get('SELECT u.id,v.sent_at FROM users u JOIN email_verifications v ON v.user_id=u.id WHERE u.email=? AND v.verified_at IS NULL',email);
   if(account&&account.sent_at<Date.now()-60000)await deliver(await queueVerification(account.id,email),'Verification-email');
   return response(res,202,{message:'If this address has a pending account, a verification link has been requested. Please allow one minute between requests.',delivery:mailer?'email':'local'});
  }
  if(path==='/api/login'&&req.method==='POST'){
   throttle(req);if(typeof b.password!=='string'||b.password.length>128)fail(400,'Invalid password.');
   const email=String(b.email??'').trim().toLowerCase();if(!validEmail(email))fail(400,'Enter the correct email.');
   const u=await db.get('SELECT * FROM users WHERE email=?',email);
   const candidate=scryptSync(b.password,u?.salt||'unknown',64);
   if(!u||!timingSafeEqual(candidate,Buffer.from(u.password,'hex')))fail(401,'Email or password is incorrect.');
   if(await verificationRequired(u.id))return response(res,403,{error:'Verify your email before logging in.',verificationRequired:true,waitKey:waitKey(u),delivery:mailer?'email':'local'});
   return response(res,200,{user:publicUser(u)},{'Set-Cookie':cookie(await sessions(u.id),req)});
  }
  if(path==='/api/forgot-password'&&req.method==='POST'){
   throttle(req);const email=String(b.email??'').trim().toLowerCase();
   if(!validEmail(email))fail(400,'Enter the correct email.');
   const account=await db.get('SELECT id FROM users WHERE email=?',email);
   await db.run('DELETE FROM password_resets WHERE expires<=?',Date.now());
   if(account){
    const resetToken=randomBytes(32).toString('hex');
    await db.run('INSERT INTO password_resets VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET hash=excluded.hash,expires=excluded.expires',sha(resetToken),account.id,Date.now()+30*60000);
    // Queue delivery without making response timing or delivery failures disclose account existence.
    await deliver(()=>sendReset(email,resetToken),'Password-reset');
   }
   return response(res,200,{message:'If an account uses this email, a reset link has been sent.',delivery:mailer?'email':'local'});
  }
  if(path==='/api/reset-password'&&req.method==='POST'){
   throttle(req);
   if(typeof b.token!=='string'||!/^[a-f0-9]{64}$/.test(b.token))fail(400,'This reset link is invalid or expired. Request a new link.');
   strongPassword(b.password);
   const reset=await db.get('SELECT * FROM password_resets WHERE hash=? AND expires>?',sha(b.token),Date.now());
   if(!reset)fail(400,'This reset link is invalid or expired. Request a new link.');
   const salt=randomBytes(16).toString('hex'),password=scryptSync(b.password,salt,64).toString('hex');
   await db.transaction(async tx=>{
    await tx.run('UPDATE users SET password=?,salt=? WHERE id=?',password,salt,reset.user_id);
    await tx.run('DELETE FROM password_resets WHERE user_id=?',reset.user_id);
    await tx.run('DELETE FROM sessions WHERE user_id=?',reset.user_id);
   });
   return response(res,200,{ok:true},{'Set-Cookie':'memoraid_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'});
  }
  const token=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('memoraid_session='))?.split('=')[1];
  const sess=token&&await db.get('SELECT * FROM sessions WHERE hash=? AND expires>?',sha(token),Date.now());
  const u=sess&&await db.get('SELECT * FROM users WHERE id=?',sess.user_id); if(!u)fail(401,'Please log in.');
  if(await verificationRequired(u.id))fail(403,'Verify your email before using this account.');
  if(path==='/api/logout'&&req.method==='POST'){await db.run('DELETE FROM sessions WHERE hash=?',sha(token));return response(res,200,{ok:true},{'Set-Cookie':'memoraid_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'});}
  if(path==='/api/me'&&req.method==='GET')return response(res,200,{user:publicUser(u)});
  if(path==='/api/profile'&&req.method==='PATCH'){
   if(!text(b.name))fail(400,'Name is required.'); const age=Number(b.age);if(u.role==='patient'&&!validAge(b.age,age))fail(400,'Enter a valid age in whole years.');
   // Fields the form no longer sends are kept as they are.
   const phone=contactNumber(b.phone,b.phoneCountry),emergency=b.emergency===undefined?u.emergency:contactNumber(b.emergency,b.emergencyCountry,'emergency contact number');
   const dob=optionalDate(b.dob,'date of birth');
   await db.run('UPDATE users SET name=?,age=?,phone=?,emergency=?,history=? WHERE id=?',text(b.name),u.role==='patient'?age:null,phone,emergency,b.history===undefined?u.history:text(b.history,2000),u.id);
   if(u.role==='patient'){const s=await record(u.id),old=s.profile||{},pick=(key,max)=>b[key]===undefined?old[key]||'':text(b[key],max);
    s.profile={...old,gender:['female','male'].includes(b.gender)?b.gender:b.gender===undefined?old.gender||'':'',dob:b.dob===undefined?old.dob||'':dob,emergencyName:pick('emergencyName',80),emergencyRelation:pick('emergencyRelation',60),conditions:pick('conditions',400),allergies:pick('allergies',400)};
    await save(u.id,s);}
   return response(res,200,{user:publicUser(await db.get('SELECT * FROM users WHERE id=?',u.id))});
  }
  if(path==='/api/change-password'&&req.method==='POST'){
   throttle(req);if(typeof b.current!=='string'||b.current.length>128||!timingSafeEqual(scryptSync(b.current,u.salt,64),Buffer.from(u.password,'hex')))fail(400,'Your current password is not correct.');
   strongPassword(b.password);
   const salt=randomBytes(16).toString('hex');await db.run('UPDATE users SET password=?,salt=? WHERE id=?',scryptSync(b.password,salt,64).toString('hex'),salt,u.id);
   await db.run('DELETE FROM sessions WHERE user_id=? AND hash<>?',u.id,sha(token));return response(res,200,{ok:true});
  }
  if(path==='/api/contacts'&&req.method==='PUT'){
   const id=await patientTarget(u,b.patient),s=await record(id);
   if(!Array.isArray(b.contacts)||b.contacts.length>5)fail(400,'Save up to 5 emergency contacts.');
   const contacts=b.contacts.map(c=>{
    const name=text(c?.name,80),relation=text(c?.relation,40),phone=contactNumber(c?.phone,c?.phoneCountry,'emergency contact number');
    if(!name||!phone)fail(400,'Each emergency contact needs a name and a phone number.');
    return {id:/^[a-z0-9-]{1,40}$/.test(c.id||'')?c.id:randomUUID(),name,relation,phone};
   });
   s.profile={...(s.profile||{}),contacts};await save(id,s);
   // The first contact is the one used by call buttons elsewhere.
   await db.run('UPDATE users SET emergency=? WHERE id=?',contacts[0]?.phone||'',id);return response(res,200,{ok:true});
  }
  if(path==='/api/places'&&req.method==='PUT'){
   const id=await patientTarget(u,b.patient),s=await record(id);
   if(!Array.isArray(b.places)||b.places.length>20)fail(400,'Save up to 20 places.');
   s.places=b.places.map(place=>{
    const name=text(place?.name,60),address=text(place?.address,160),lat=place?.lat,lng=place?.lng,here=Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180;
    if(!name||(!address&&!here))fail(400,'Each place needs a name and either an address or a saved position.');
    const type=['home','hospital','school','work','market','mosque','restaurant','other'].includes(place.type)?place.type:'other';
    return {id:/^[a-z0-9-]{1,40}$/.test(place.id||'')?place.id:randomUUID(),name,type,address,...(here?{lat,lng}:{})};
   });
   await save(id,s);return response(res,200,{ok:true});
  }
  if(path==='/api/location/share'&&req.method==='PUT'){
   patientOnly(u);const s=await record(u.id),linked=(await db.all('SELECT caregiver FROM links WHERE patient=?',u.id)).map(r=>r.caregiver);
   s.hiddenFrom=linked.filter(id=>!(Array.isArray(b.caregivers)&&b.caregivers.includes(id)));await save(u.id,s);return response(res,200,{ok:true});
  }
  if(path==='/api/link'&&req.method==='POST'){
   throttle(req); if(u.role!=='caregiver')fail(403,'Only caregivers can link patients.');
   const p=await db.get("SELECT * FROM users WHERE link_code=? AND role='patient'",text(b.code).toUpperCase());if(!p)fail(404,'Patient code not found.');
   await db.run('INSERT OR IGNORE INTO links VALUES(?,?)',u.id,p.id);return response(res,200,{ok:true});
  }
  if(path==='/api/unlink'&&req.method==='POST'){
   if(u.role==='patient')await db.run('DELETE FROM links WHERE caregiver=? AND patient=?',text(b.id),u.id);
   else await db.run('DELETE FROM links WHERE caregiver=? AND patient=?',u.id,text(b.id));
   return response(res,200,{ok:true});
  }
  if(path==='/api/rotate-code'&&req.method==='POST'){patientOnly(u);await db.run('UPDATE users SET link_code=? WHERE id=?',randomBytes(6).toString('hex').toUpperCase(),u.id);return response(res,200,{user:publicUser(await db.get('SELECT * FROM users WHERE id=?',u.id))});}
  if(path==='/api/state'&&req.method==='GET'){
   if(u.role==='patient'){
    const caregivers=await db.all('SELECT u.id,u.name,u.phone FROM users u JOIN links l ON l.caregiver=u.id WHERE l.patient=?',u.id);
    const own=await record(u.id);if(medicineAlerts(own,u.name))await save(u.id,own);
    return response(res,200,{state:own,caregivers,patients:[]});
   }
   const patients=await Promise.all((await db.all('SELECT u.* FROM users u JOIN links l ON l.patient=u.id WHERE l.caregiver=?',u.id)).map(async p=>{const ps=await record(p.id);if(medicineAlerts(ps,p.name))await save(p.id,ps);if(ps.hiddenFrom?.includes(u.id))ps.location=null;delete ps.notes;return {user:{id:p.id,name:p.name,age:p.age,phone:p.phone,emergency:p.emergency},state:ps};}));
   return response(res,200,{state:await record(u.id),patients,caregivers:[]});
  }
  if(path==='/api/settings'&&req.method==='PATCH'){
   const s=await record(u.id);s.settings={notifications:b.notifications===true,largeText:b.largeText===true,language:b.language==='ur'?'ur':'en',voiceReminders:b.voiceReminders!==false,voice:b.voice!==false};await save(u.id,s);return response(res,200,{ok:true});
  }
  if(path==='/api/assessment/start'&&req.method==='POST'){
   patientOnly(u);const s=await record(u.id),next=nextTestAt(s.tests);
   if(next)fail(429,'Your next memory test is available on '+next.toLocaleDateString('en-GB',{timeZone:'Asia/Karachi',day:'numeric',month:'long',year:'numeric'})+'.');
   // The first test uses animal pictures; each later test uses a different set from the one before.
   const lastSet=s.tests.at(-1)?.pictureSet,suits=set=>lastSet?set!==lastSet:set==='animals';let id=randomUUID();while(!suits(pictureTaskFor(id).set))id=randomUUID();
   await db.run('INSERT INTO assessments VALUES(?,?,?,0)',id,u.id,Date.now());return response(res,200,{id,address:addressFor(id),pictures:pictureTaskFor(id),test:'6cit-v1'});
  }
  if(path==='/api/stage-check'&&req.method==='POST'){
   patientOnly(u);const prediction=globalThis.MemoraidStages.predict(stageModel,b);
   const result={id:randomUUID(),at:new Date().toISOString(),type:'oasis-stage-research',model:stageModel.metadata.id,category:prediction.category,label:prediction.label,inputs:{sex:b.sex,age:b.age,mmse:b.mmse},researchOnly:true,clinicallyValidated:false,metrics:{accuracy:stageModel.metrics.accuracy,balancedAccuracy:stageModel.metrics.balanced_accuracy,participants:stageModel.metadata.participants},source:stageModel.metadata.source.dataset_listing};
   const s=await record(u.id);s.cognitiveTests||=[];s.cognitiveTests.push(result);await save(u.id,s);return response(res,201,{result});
  }
  if(path==='/api/cognitive-assessment'&&req.method==='POST'){
   patientOnly(u);const prediction=globalThis.MemoraidCognitive.predict(cognitiveModel,b);
   const result={id:randomUUID(),at:new Date().toISOString(),type:'documented-mmse-research',model:cognitiveModel.metadata.id,category:prediction.category,label:prediction.label,inputs:{age:b.age,education:b.education,mmse:b.mmse},researchOnly:true,clinicallyValidated:false,metrics:{accuracy:cognitiveModel.metrics.accuracy,balancedAccuracy:cognitiveModel.metrics.balanced_accuracy,testParticipants:cognitiveModel.metrics.test_participants},limits:{age:cognitiveModel.metadata.age_range,mmse:cognitiveModel.metadata.mmse_range},source:cognitiveModel.metadata.source.official_source};
   const s=await record(u.id);s.cognitiveTests||=[];s.cognitiveTests.push(result);await save(u.id,s);return response(res,201,{result});
  }
  if(path==='/api/longitudinal-assessment'&&req.method==='POST'){
   patientOnly(u);const prediction=globalThis.MemoraidLongitudinal.predict(longitudinalModel,b),variant=longitudinalModel.variants[prediction.variant],withMri=prediction.variant==='clinical_mri';
   const result={id:randomUUID(),at:new Date().toISOString(),type:'oasis2-longitudinal-research',model:longitudinalModel.metadata.id,variant:prediction.variant,category:prediction.category,label:prediction.label,inputs:{sex:b.sex,age:b.age,educationYears:b.educationYears,mmse:b.mmse,...(withMri?{etiv:b.etiv,nwbv:b.nwbv}:{})},researchOnly:true,clinicallyValidated:false,metrics:{accuracy:variant.metrics.accuracy,balancedAccuracy:variant.metrics.balanced_accuracy,rocAuc:variant.metrics.roc_auc,sensitivity:variant.metrics.sensitivity,specificity:variant.metrics.specificity,testParticipants:variant.metrics.test_participants,testVisits:variant.metrics.test_visits},source:longitudinalModel.metadata.source.official_source};
   const s=await record(u.id);s.cognitiveTests||=[];s.cognitiveTests.push(result);await save(u.id,s);return response(res,201,{result});
  }
  if(path==='/api/assessment'&&req.method==='POST'){
   patientOnly(u);const attempt=await db.get('SELECT * FROM assessments WHERE id=? AND user_id=?',text(b.attempt),u.id);
   if(!attempt||attempt.used||Date.now()-attempt.started>2*3600000)fail(400,'Assessment expired or already submitted. Start a new test.');
   const picture=Array.isArray(b.picture)?{...pictureTaskFor(attempt.id),answer:b.picture.map(v=>text(v,8)),clockAnswer:text(b.clock,5)}:null;
   let result;try{result=scoreAssessment(b.answers,new Date(),addressFor(attempt.id),picture);}catch(e){fail(400,e.message);}
   result={...result,id:attempt.id,at:new Date().toISOString()};const s=await record(u.id),prev=s.tests.at(-1);s.tests.push(result);
   const rank={normal:0,mild:1,significant:2},prevScreen=[...s.tests].reverse().find(t=>t.method==='6cit-v1'&&t.id!==result.id);
   if(result.category==='significant')s.alerts.push({id:randomUUID(),type:'screening',message:`${u.name}'s memory test score is ${28-result.errorScore} out of 28 (${result.errorScore>=20?'high':'moderate'} concern). Please arrange a review with a doctor.`,at:result.at,acknowledged:false});
   else if(prevScreen&&(rank[result.category]>rank[prevScreen.category]||result.errorScore-prevScreen.errorScore>=4))s.alerts.push({id:randomUUID(),type:'screening',message:`${u.name}'s 6CIT screening score changed from ${prevScreen.errorScore}/28 to ${result.errorScore}/28. Consider checking in and arranging a review.`,at:result.at,acknowledged:false});
   await db.transaction(async tx=>{await save(u.id,s,tx);await tx.run('UPDATE assessments SET used=1 WHERE id=?',attempt.id);});
   return response(res,201,{result});
  }
  if(path==='/api/medicine'&&req.method==='POST'){
   const id=await patientTarget(u,b.patient),s=await record(id);
   const fields=await medicineFields(b,id),medicine={id:randomUUID(),...fields,taken:[],doses:{},createdAt:new Date().toISOString(),createdBy:u.name};s.medicines.push(medicine);await save(id,s);return response(res,201,{ok:true,id:medicine.id});
  }
  if(path==='/api/medicine'&&req.method==='PUT'){
   const id=await patientTarget(u,b.patient),s=await record(id),m=s.medicines.find(x=>x.id===b.id);if(!m)fail(404,'Medicine not found.');
   const fields=await medicineFields(b,id);if(m.imageId&&m.imageId!==fields.imageId)await deleteImage(m.imageId);Object.assign(m,fields);if(!Med.lowStock(m))delete m.lowStockAlerted;await save(id,s);return response(res,200,{ok:true});
  }
  if(path==='/api/medicine'&&req.method==='DELETE'){const id=await patientTarget(u,b.patient),s=await record(id),m=s.medicines.find(x=>x.id===b.id);if(m)await deleteImage(m.imageId);s.medicines=s.medicines.filter(m=>m.id!==b.id);await save(id,s);return response(res,200,{ok:true});}
  if(path==='/api/medicine/dose'&&req.method==='POST'){
   patientOnly(u);const s=await record(u.id),m=s.medicines.find(x=>x.id===b.id),now=Med.localNow(),date=now.date,time=text(b.time,5);if(!m)fail(404,'Medicine not found.');
   if(!Med.times(m).includes(time)||!Med.scheduledOn(m,date))fail(400,'This dose is not scheduled today.');
   if(!m.doses){m.doses={};for(const d of m.taken||[])(m.doses[d]||={})[Med.times(m)[0]]=d+'T'+Med.times(m)[0];}
   m.doses[date]||={};const wasTaken=Boolean(m.doses[date][time]),step=m.perDose??1;
   if(wasTaken){delete m.doses[date][time];if(Number.isFinite(m.quantity))m.quantity+=step;}
   else{m.doses[date][time]=new Date().toISOString();if(Number.isFinite(m.quantity))m.quantity=Math.max(0,Math.round((m.quantity-step)*100)/100);pushAlert(s,{type:'medicine-taken',info:true,message:`${u.name} took ${m.name}${m.dose?' ('+m.dose+')':''} due at ${time}.`});}
   if(!Object.keys(m.doses[date]).length)delete m.doses[date];
   m.taken=Object.keys(m.doses).sort();
   if(Med.lowStock(m)&&!m.lowStockAlerted){m.lowStockAlerted=true;pushAlert(s,{type:'medicine-stock',message:`Low stock: ${m.name} has ${m.quantity} left for ${u.name}. Arrange a refill.`});}
   if(!Med.lowStock(m))delete m.lowStockAlerted;
   await save(u.id,s);return response(res,200,{ok:true,taken:!wasTaken,quantity:m.quantity??null});
  }
  if(path==='/api/image'&&req.method==='POST'){
   const id=await patientTarget(u,b.patient),match=/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.data??''));if(!match)fail(400,'Choose a JPEG, PNG, or WebP image.');
   const bytes=Buffer.from(match[2],'base64'),mime=match[1];if(!bytes.length||bytes.length>1200000)fail(413,'The image is too large. Choose a smaller photo.');
   const magic={'image/jpeg':[0xff,0xd8,0xff],'image/png':[0x89,0x50,0x4e,0x47],'image/webp':[0x52,0x49,0x46,0x46]}[mime];if(!magic.every((v,i)=>bytes[i]===v))fail(400,'The file is not a valid image.');
   const imageId=randomUUID();await db.run('INSERT INTO images VALUES(?,?,?,?,?)',imageId,id,mime,bytes,Date.now());return response(res,201,{id:imageId});
  }
  if(path==='/api/image'&&req.method==='GET'){
   const row=await db.get('SELECT * FROM images WHERE id=?',text(url.searchParams.get('id'),64));if(!row)fail(404,'Image not found.');await patientTarget(u,row.patient);
   const data=Buffer.from(row.data);res.writeHead(200,{'Content-Type':row.mime,'Content-Length':data.length,'Cache-Control':'private, max-age=86400','X-Content-Type-Options':'nosniff'});return res.end(data);
  }
  if(path==='/api/prescription'&&req.method==='POST'){
   const id=await patientTarget(u,b.patient),s=await record(id),imageId=await ownImage(id,b.imageId);if(!imageId)fail(400,'Upload a prescription photo.');
   s.prescriptions||=[];if(s.prescriptions.length>=30)fail(400,'Remove an older prescription before adding another.');
   s.prescriptions.push({id:randomUUID(),imageId,note:text(b.note,200),at:new Date().toISOString(),by:u.name});await save(id,s);return response(res,201,{ok:true});
  }
  if(path==='/api/prescription'&&req.method==='DELETE'){
   const id=await patientTarget(u,b.patient),s=await record(id),p=(s.prescriptions||[]).find(x=>x.id===b.id);if(!p)fail(404,'Prescription not found.');await deleteImage(p.imageId);s.prescriptions=s.prescriptions.filter(x=>x.id!==b.id);await save(id,s);return response(res,200,{ok:true});
  }
  if(path==='/api/doctor'&&req.method==='PUT'){
   const id=await patientTarget(u,b.patient),s=await record(id),appointment=text(b.nextAppointment,16);
   if(appointment&&!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(appointment))fail(400,'Enter a valid appointment date and time.');
   s.doctor={name:text(b.name),phone:contactNumber(b.phone,b.phoneCountry,'doctor phone number'),clinic:text(b.clinic,160),nextAppointment:appointment};await save(id,s);return response(res,200,{ok:true});
  }
  if(path==='/api/photo'&&req.method==='PUT'){
   const id=await patientTarget(u,b.patient),s=await record(id),imageId=await ownImage(id,b.imageId);
   if(s.photoId&&s.photoId!==imageId)await deleteImage(s.photoId);
   if(imageId)s.photoId=imageId;else delete s.photoId;await save(id,s);return response(res,200,{ok:true,photoId:imageId});
  }
  if(path==='/api/routine'&&req.method==='PUT'){
   const id=await patientTarget(u,b.patient),s=await record(id);
   if(!Array.isArray(b.items)||b.items.length>40)fail(400,'Send up to 40 reminders.');
   const seen=new Set(),items=b.items.map(r=>{
    const kind=r?.kind,name=text(r?.name,80),time=text(r?.time,5);
    if(!Routine.KINDS[kind]||!name||!Med.isTime(time))fail(400,'Each reminder needs a name and a valid time.');
    let rid=text(r.id,40);if(!/^[a-z0-9-]{1,40}$/.test(rid)||seen.has(rid))rid=randomUUID();seen.add(rid);
    return {id:rid,kind,name,time,enabled:r.enabled!==false};
   });
   s.routine={items,done:s.routine?.done||{}};await save(id,s);return response(res,200,{ok:true});
  }
  if(path==='/api/routine/done'&&req.method==='POST'){
   patientOnly(u);const s=await record(u.id),item=Routine.items(s).find(r=>r.id===b.id);if(!item)fail(404,'Reminder not found.');
   const date=today(),cutoff=Med.addDays(date,-31);s.routine||={items:Routine.items(s),done:{}};s.routine.done||={};
   const done=s.routine.done[date]||={},wasDone=Boolean(done[item.id]);
   if(!wasDone&&!Routine.open(item,s))fail(409,`You can mark ${item.name} only at its time.`);
   if(wasDone)delete done[item.id];else done[item.id]=new Date().toISOString();
   for(const d of Object.keys(s.routine.done))if(d<cutoff||!Object.keys(s.routine.done[d]).length)delete s.routine.done[d];
   await save(u.id,s);return response(res,200,{ok:true,done:!wasDone});
  }
  if(path==='/api/vitals'&&req.method==='POST'){
   const id=await patientTarget(u,b.patient),s=await record(id);
   const number=(v,label,min,max)=>{const n=Number(v);if(!Number.isInteger(n)||n<min||n>max)fail(400,`Enter ${label} between ${min} and ${max}.`);return n;};
   const systolic=number(b.systolic,'the upper number',60,260),diastolic=number(b.diastolic,'the lower number',30,180),pulse=String(b.pulse??'').trim()?number(b.pulse,'the pulse',30,220):null;
   if(diastolic>=systolic)fail(400,'The upper number must be bigger than the lower number.');
   s.vitals||=[];s.vitals.push({id:randomUUID(),at:new Date().toISOString(),systolic,diastolic,pulse,note:text(b.note,200),by:u.name});s.vitals=s.vitals.slice(-200);
   if(systolic>=180||diastolic>=110)pushAlert(s,{type:'blood-pressure',message:`Very high blood pressure recorded: ${systolic}/${diastolic}. Please check on them and call a doctor.`});
   await save(id,s);return response(res,201,{ok:true});
  }
  if(path==='/api/vitals'&&req.method==='DELETE'){const id=await patientTarget(u,b.patient),s=await record(id);s.vitals=(s.vitals||[]).filter(v=>v.id!==b.id);await save(id,s);return response(res,200,{ok:true});}
  if(path==='/api/notes'&&req.method==='POST'){
   patientOnly(u);const note=text(b.text,2000);if(!note)fail(400,'Write something first.');
   const s=await record(u.id);s.notes||=[];if(s.notes.length>=300)fail(400,'Remove some older notes first.');
   s.notes.push({id:randomUUID(),at:new Date().toISOString(),title:text(b.title,120),text:note});await save(u.id,s);return response(res,201,{ok:true});
  }
  if(path==='/api/notes'&&req.method==='PUT'){
   patientOnly(u);const note=text(b.text,2000);if(!note)fail(400,'Write something first.');
   const s=await record(u.id),existing=(s.notes||[]).find(n=>n.id===b.id);if(!existing)fail(404,'Note not found.');
   Object.assign(existing,{title:text(b.title,120),text:note,updatedAt:new Date().toISOString()});await save(u.id,s);return response(res,200,{ok:true});
  }
  if(path==='/api/notes'&&req.method==='DELETE'){patientOnly(u);const s=await record(u.id);s.notes=(s.notes||[]).filter(n=>n.id!==b.id);await save(u.id,s);return response(res,200,{ok:true});}
  if(path==='/api/medicine/review'&&req.method==='POST'){
   const id=await patientTarget(u,b.patient),s=await record(id);s.interactionReview={names:Med.activeNames(s.medicines),at:new Date().toISOString(),by:u.name,note:text(b.note,200)};await save(id,s);return response(res,200,{ok:true});
  }
  if(path==='/api/medicine/toggle'&&req.method==='POST'){
   patientOnly(u);const s=await record(u.id),m=s.medicines.find(m=>m.id===b.id);if(!m)fail(404,'Medicine not found.');const date=today(),time=Med.times(m)[0];
   if(!m.doses){m.doses={};for(const d of m.taken||[])(m.doses[d]||={})[time]=d+'T'+time;}
   if(m.doses[date]?.[time]){delete m.doses[date][time];if(!Object.keys(m.doses[date]).length)delete m.doses[date];}else (m.doses[date]||={})[time]=new Date().toISOString();
   m.taken=Object.keys(m.doses).sort();await save(u.id,s);return response(res,200,{ok:true});
  }
  if(path==='/api/walk'&&req.method==='POST'){
   patientOnly(u);const minutes=Number(b.minutes),time=text(b.time,5);if(!Number.isInteger(minutes)||minutes<1||minutes>1440)fail(400,'Enter walking time between 1 and 1440 whole minutes.');if(time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))fail(400,'Enter a valid start time.');
   const s=await record(u.id),day=today();s.walks||={};s.walks[day]||=[];if(s.walks[day].reduce((sum,walk)=>sum+walk.minutes,0)+minutes>1440)fail(400,'Walking time cannot exceed 1440 minutes in one day.');s.walks[day].push({id:randomUUID(),minutes,time,at:new Date().toISOString()});s.activities[day]||=[];if(!s.activities[day].includes('walk'))s.activities[day].push('walk');await save(u.id,s);return response(res,201,{ok:true});
  }
  if(path==='/api/walk'&&req.method==='DELETE'){
   patientOnly(u);const s=await record(u.id),day=today();s.walks||={};s.walks[day]=(s.walks[day]||[]).filter(walk=>walk.id!==b.id);if(!s.walks[day].length)s.activities[day]=(s.activities[day]||[]).filter(id=>id!=='walk');await save(u.id,s);return response(res,200,{ok:true});
  }
  if(path==='/api/activity'&&req.method==='POST'){
   patientOnly(u);if(!['games','walk','read','music'].includes(b.id))fail(400,'Invalid activity.');const s=await record(u.id),day=today();s.activities[day]||=[];s.activities[day]=s.activities[day].includes(b.id)?s.activities[day].filter(x=>x!==b.id):[...s.activities[day],b.id];await save(u.id,s);return response(res,200,{ok:true});
  }
  if(path==='/api/mood'&&req.method==='POST'){patientOnly(u);if(!['good','okay','low'].includes(b.mood))fail(400,'Invalid mood.');const s=await record(u.id);s.mood={value:b.mood,day:today()};await save(u.id,s);return response(res,200,{ok:true});}
  if(path==='/api/location'&&req.method==='POST'){
   patientOnly(u);const s=await record(u.id);
   if(b.stop)s.location=null;else{if(!Number.isFinite(b.lat)||!Number.isFinite(b.lng)||Math.abs(b.lat)>90||Math.abs(b.lng)>180||!Number.isFinite(b.accuracy)||b.accuracy<0)fail(400,'Invalid coordinates.');s.location={lat:b.lat,lng:b.lng,accuracy:b.accuracy,at:new Date().toISOString()};}
   await save(u.id,s);return response(res,200,{ok:true});
  }
  if(path==='/api/sos'&&req.method==='POST'){
   patientOnly(u);const s=await record(u.id);const linked=(await db.get('SELECT count(*) AS n FROM links WHERE patient=?',u.id)).n;
   const alert={id:randomUUID(),type:'sos',message:`${u.name} requested help`,at:new Date().toISOString(),location:s.location,acknowledged:false};s.alerts.push(alert);await save(u.id,s);return response(res,201,{alert,recipients:linked});
  }
  if(path==='/api/alert/ack'&&req.method==='POST'){
   if(u.role!=='caregiver')fail(403,'Only a linked caregiver can acknowledge.');const id=await patientTarget(u,b.patient),s=await record(id),a=s.alerts.find(x=>x.id===b.id);if(!a)fail(404,'Alert not found.');a.acknowledged=true;await save(id,s);return response(res,200,{ok:true});
  }
  fail(404,'Endpoint not found.');
 }catch(e){response(res,e.status||500,{error:e.status?e.message:'Server error. Please try again.'});if(!e.status)console.error(e);}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const server=http.createServer(handler),port=Number(process.env.PORT||3000);
 server.listen(port,process.env.HOST||'127.0.0.1',()=>{writeFileSync(join(dataDir,'server.pid'),String(process.pid),{mode:0o600});console.log(`Memoraid ready at http://localhost:${port}`);});
 process.on('SIGTERM',()=>server.close(()=>{db.close();process.exit(0);}));
}
