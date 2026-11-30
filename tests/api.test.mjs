import '../public/medicine-schedule.js';
import {verificationToken} from './helpers/verification.mjs';
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
let child,temp;
const base='http://127.0.0.1:3099/api/';
async function request(path,data,cookie,method=data?'POST':'GET'){
 const r=await fetch(base+path,{method,headers:{...(data?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},body:data?JSON.stringify(data):undefined});const result={status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};if(path==='register'&&result.status===201&&result.body.verificationRequired){const verified=await request('verify-email',{token:await verificationToken(temp,data.email)});assert.equal(verified.status,200);return {...verified,status:201};}return result;
}
before(async()=>{
 temp=await mkdtemp(join(tmpdir(),'memoraid-test-'));child=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,PORT:'3099',DATA_DIR:temp,APP_URL:'https://demo.example.test',SMTP_HOST:'',NODE_ENV:'development'},stdio:'ignore'});
 for(let i=0;i<300;i++){try{if((await request('health')).status===200)return;}catch{}await delay(100);}throw new Error('Test server did not start.');
});
after(async()=>{if(child&&!child.killed){child.kill();await new Promise(r=>child.once('exit',r));}if(temp)await rm(temp,{recursive:true,force:true});});
test('patient and caregiver workflow, consent and authorization',async()=>{
 const a=await request('register',{name:'Test Patient',email:'patient@gmail.com',password:'testpass123',role:'patient',age:68,emergency:'+923001234567'});assert.equal(a.status,201);const pc=a.cookie,pid=a.body.user.id;
 const c=await request('register',{name:'Test Caregiver',email:'caregiver@gmail.com',password:'testpass123',role:'caregiver'});assert.equal(c.status,201);const cc=c.cookie;
 assert.equal((await request('medicine',{patient:pid,name:'Vitamin D',time:'08:00'},cc)).status,403);
 assert.equal((await request('link',{code:a.body.user.linkCode},cc)).status,200);
 assert.equal((await request('state',null,cc)).body.patients[0].user.id,pid);
 assert.equal((await request('medicine',{patient:pid,name:'Vitamin D',dose:'As prescribed',time:'08:00'},cc)).status,201);
 const med=(await request('state',null,pc)).body.state.medicines[0];assert.equal(med.name,'Vitamin D');
 assert.equal((await request('medicine/toggle',{id:med.id},pc)).status,200);
 assert.equal((await request('state',null,cc)).body.patients[0].state.medicines[0].taken.length,1);
 assert.equal((await request('activity',{id:'walk'},pc)).status,200);
 const start=await request('assessment/start',{},pc);assert.equal(start.body.address.length,5);assert.equal(start.body.test,'6cit-v1');
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Karachi',year:'numeric',month:'long',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(p=>[p.type,p.value]));
 const answers=[parts.year,parts.month,`${parts.hour}:${parts.minute}`,Array.from({length:20},(_,i)=>20-i).join(' '),'December November October September August July June May April March February January',start.body.address.join(' ')];
 const result=await request('assessment',{attempt:start.body.id,answers},pc);assert.equal(result.status,201);assert.equal(result.body.result.errorScore,0);assert.equal(result.body.result.category,'normal');assert.equal(result.body.result.diagnostic,false);
 assert.equal((await request('assessment',{attempt:start.body.id,answers},pc)).status,400);
 assert.equal((await request('assessment/start',{},cc)).status,403);
 assert.equal((await request('location',{lat:31.52,lng:74.35,accuracy:10},pc)).status,200);
 const sos=await request('sos',{},pc);assert.equal(sos.status,201);assert.equal(sos.body.recipients,1);assert.equal(sos.body.alert.location.lat,31.52);
 assert.equal((await request('alert/ack',{patient:pid,id:sos.body.alert.id},cc)).status,200);
 assert.equal((await request('state',null,pc)).body.state.alerts[0].acknowledged,true);
 assert.equal((await request('location',{stop:true},pc)).status,200);
 assert.equal((await request('state',null,cc)).body.patients[0].state.location,null);
 assert.equal((await request('unlink',{id:c.body.user.id},pc)).status,200);
 assert.equal((await request('state',null,cc)).body.patients.length,0);
 assert.equal((await request('medicine',{patient:pid,name:'Denied',time:'08:00'},cc)).status,403);
 assert.equal((await request('logout',{},cc)).status,200);assert.equal((await request('me',null,cc)).status,401);
});
test('input validation, login and cross-origin protection',async()=>{
 assert.equal((await request('register',{name:'Invalid',email:'not-email',password:'password123',role:'patient',age:68})).status,400);
 assert.equal((await request('login',{email:'patient@gmail.com',password:'wrong'})).status,401);
 const login=await request('login',{email:'patient@gmail.com',password:'testpass123'});assert.equal(login.status,200);
 const forbidden=await fetch(base+'mood',{method:'POST',headers:{Origin:'https://attacker.invalid',Cookie:login.cookie,'Content-Type':'application/json'},body:JSON.stringify({mood:'good'})});assert.equal(forbidden.status,403);
 assert.equal((await request('medicine',{name:'Invalid',time:'25:00'},login.cookie)).status,400);
 assert.equal((await request('location',{lat:1000,lng:0,accuracy:0},login.cookie)).status,400);
 assert.equal((await request('mood',{mood:'good'},login.cookie)).status,200);
 assert.equal((await request('profile',{name:'Updated Patient',age:68,phone:'+923001234567',history:'Test'},login.cookie,'PATCH')).status,200);
 assert.equal((await request('me',null,login.cookie)).body.user.name,'Updated Patient');
});
test('configured HTTPS demo origin accepts login with secure cookies and rejects other origins',async()=>{
 const options={method:'POST',headers:{Origin:'https://demo.example.test','Content-Type':'application/json'},body:JSON.stringify({email:'patient@gmail.com',password:'testpass123'})};
 const trusted=await fetch(base+'login',options);assert.equal(trusted.status,200);assert.match(trusted.headers.get('set-cookie'),/; Secure/);
 const rejected=await fetch(base+'login',{...options,headers:{...options.headers,Origin:'https://untrusted.example.test'}});assert.equal(rejected.status,403);
});

test('email validation rejects malformed addresses and permits registration at every age',async()=>{
 for(const email of ['not-email','person@outlook','person..test@gmail.com']){
  for(const route of ['register','login','forgot-password']){
   const r=await request(route,{name:'Email Test',email,password:'testpass123',role:'patient',age:7});
   assert.equal(r.status,400,route+' should reject '+email);assert.equal(r.body.error,'Enter the correct email.');
  }
 }
 for(const age of [0,7,25,85,150]){
  const registered=await request('register',{name:'All Ages',email:`age${age}@gmail.com`,password:'testpass123',role:'patient',age});
  assert.equal(registered.status,201);assert.equal(registered.body.user.age,age);
  const updated=await request('profile',{name:'All Ages',age:age===7?151:7},registered.cookie,'PATCH');
  assert.equal(updated.status,200);assert.equal(updated.body.user.age,age===7?151:7);
 }
 const alias=await request('register',{name:'Gmail Alias',email:'  Child.Test+care@GMAIL.COM  ',password:'testpass123',role:'patient',age:5});
 assert.equal(alias.status,201);assert.equal(alias.body.user.email,'child.test+care@gmail.com');
 assert.equal((await request('login',{email:' CHILD.TEST+care@GMAIL.COM ',password:'testpass123'})).status,200);
 const logo=await fetch(base.replace('/api/','/memoraid-logo.png'));assert.equal(logo.status,200);assert.equal(logo.headers.get('content-type'),'image/png');
});

test('registration and login accept different email providers',async()=>{
 for(const domain of ['hotmail.com','outlook.com','icloud.com','care.example.test']){
  const email='provider@'+domain,r=await request('register',{name:'Provider Test',email,password:'testpass123',role:'caregiver'});
  assert.equal(r.status,201,domain);assert.equal((await request('login',{email,password:'testpass123'})).status,200,domain);
 }
});
test('international phone formats are normalized and invalid contacts cannot be saved',async()=>{
 const account=await request('register',{name:'International',email:'international@outlook.com',password:'testpass123',role:'patient',age:9,phone:'07400 123456',phoneCountry:'GB',emergency:'(201) 555-0123',emergencyCountry:'US'});
 assert.equal(account.status,201);assert.equal(account.body.user.phone,'+447400123456');assert.equal(account.body.user.emergency,'+12015550123');
 const contacts=[['PK','0301 2345678','+923012345678'],['AU','0412 345 678','+61412345678'],['IN','081234 56789','+918123456789'],['AE','050 123 4567','+971501234567'],['DE','01512 3456789','+4915123456789']];
 for(const [country,phone,expected] of contacts){const r=await request('profile',{name:'International',age:9,phone,phoneCountry:country},account.cookie,'PATCH');assert.equal(r.status,200,country);assert.equal(r.body.user.phone,expected);}
 for(const raw of ['123','00000000000','Call +12015550123','+999123456789']){
  const r=await request('profile',{name:'International',age:9,phone:raw,phoneCountry:'US'},account.cookie,'PATCH');assert.equal(r.status,400);assert.match(r.body.error,/Enter a valid phone number/);
 }
 const wrongEmergency=await request('profile',{name:'International',age:9,phone:'+12015550123',emergency:'123',emergencyCountry:'US'},account.cookie,'PATCH');assert.equal(wrongEmergency.status,400);assert.match(wrongEmergency.body.error,/emergency contact number/);
 assert.equal((await request('me',null,account.cookie)).body.user.phone,'+4915123456789');
 const invalidSignup=await request('register',{name:'Invalid phone',email:'badphone@icloud.com',password:'testpass123',role:'caregiver',phone:'123',phoneCountry:'GB'});assert.equal(invalidSignup.status,400);assert.match(invalidSignup.body.error,/Enter a valid phone number/);
 const cleared=await request('profile',{name:'International',age:9,phone:'',emergency:''},account.cookie,'PATCH');assert.equal(cleared.status,200);assert.equal(cleared.body.user.phone,'');
});

test('manual walking durations persist, validate totals, and enforce patient access',async()=>{
 const patient=await request('login',{email:'patient@gmail.com',password:'testpass123'});assert.equal(patient.status,200);
 const saved=await request('walk',{minutes:15,time:'09:30'},patient.cookie);assert.equal(saved.status,201);let state=(await request('state',null,patient.cookie)).body.state,walks=Object.values(state.walks).flat();assert.equal(walks.length,1);assert.equal(walks[0].minutes,15);assert.equal(walks[0].time,'09:30');
 for(const minutes of [0,-1,1.5,1441])assert.equal((await request('walk',{minutes},patient.cookie)).status,400);
 assert.equal((await request('walk',{minutes:1440},patient.cookie)).status,400);assert.equal((await request('walk',{minutes:10,time:'25:00'},patient.cookie)).status,400);
 const caregiver=await request('login',{email:'caregiver@gmail.com',password:'testpass123'});assert.equal((await request('walk',{minutes:10},caregiver.cookie)).status,403);
 assert.equal((await request('walk',{id:walks[0].id},patient.cookie,'DELETE')).status,200);state=(await request('state',null,patient.cookie)).body.state;assert.equal(Object.values(state.walks).flat().length,0);
 const audio=await fetch(base.replace('/api/','/audio/quiet-piano.wav'),{method:'HEAD'});assert.equal(audio.status,200);assert.equal(audio.headers.get('content-type'),'audio/wav');
});
test('patient photo and daily routine reminders (namaz, meals, health)',async()=>{
 const p=await request('register',{name:'Routine Patient',email:'routine.patient@gmail.com',password:'testpass123',role:'patient',age:72});const pc=p.cookie,pid=p.body.user.id;
 const c=await request('register',{name:'Routine Caregiver',email:'routine.caregiver@gmail.com',password:'testpass123',role:'caregiver'});const cc=c.cookie;
 assert.equal((await request('link',{code:p.body.user.linkCode},cc)).status,200);
 // Defaults: five namaz, three meals and health reminders.
 const R=globalThis.MemoraidRoutine;const s0=(await request('state',null,pc)).body.state;const items=R.items(s0);
 assert.deepEqual(items.filter(r=>r.kind==='namaz').map(r=>r.id).sort(),['asr','fajr','isha','maghrib','zuhr']);
 assert.deepEqual(items.filter(r=>r.kind==='meal').map(r=>r.id).sort(),['breakfast','dinner','lunch']);
 assert.ok(items.some(r=>r.kind==='health'));
 // Marking done toggles today's entry; only the patient can mark.
 assert.equal((await request('routine/done',{id:'fajr'},pc)).body.done,true);
 assert.equal((await request('routine/done',{id:'fajr'},cc)).status,403);
 assert.equal((await request('routine/done',{id:'nope'},pc)).status,404);
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi'}).format(new Date());
 assert.ok((await request('state',null,pc)).body.state.routine.done[today].fajr);
 assert.equal((await request('routine/done',{id:'fajr'},pc)).body.done,false);
 // A linked caregiver can edit times and add a health reminder; invalid entries are rejected.
 const edited=[...items.map(r=>r.id==='fajr'?{...r,time:'05:30'}:r.id==='lunch'?{...r,enabled:false}:r),{id:'',kind:'health',name:'Check blood sugar',time:'10:00'}];
 assert.equal((await request('routine',{patient:pid,items:edited},cc,'PUT')).status,200);
 const s1=(await request('state',null,pc)).body.state;
 assert.equal(s1.routine.items.find(r=>r.id==='fajr').time,'05:30');
 assert.equal(s1.routine.items.find(r=>r.id==='lunch').enabled,false);
 assert.ok(s1.routine.items.some(r=>r.name==='Check blood sugar'&&/^[0-9a-f-]{36}$/.test(r.id)));
 assert.equal((await request('routine',{patient:pid,items:[{kind:'namaz',name:'Fajr',time:'25:00'}]},cc,'PUT')).status,400);
 assert.equal((await request('routine',{patient:pid,items:[{kind:'party',name:'X',time:'10:00'}]},cc,'PUT')).status,400);
 // Patient photo: set, replace (old image deleted), remove; other people's images are refused.
 const png='data:image/png;base64,'+Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1,2,3]).toString('base64');
 const img1=(await request('image',{data:png},pc)).body.id,img2=(await request('image',{data:png,patient:pid},cc)).body.id;
 assert.equal((await request('photo',{imageId:img1},pc,'PUT')).status,200);
 assert.equal((await request('state',null,cc)).body.patients[0].state.photoId,img1);
 assert.equal((await request('photo',{imageId:img2,patient:pid},cc,'PUT')).status,200);
 assert.equal((await request('image?id='+img1,null,pc)).status,404);
 const other=await request('register',{name:'Other Patient',email:'other.patient@gmail.com',password:'testpass123',role:'patient',age:60});
 const foreign=(await request('image',{data:png},other.cookie)).body.id;
 assert.equal((await request('photo',{imageId:foreign},pc,'PUT')).status,400);
 assert.equal((await request('photo',{imageId:''},pc,'PUT')).status,200);
 assert.equal((await request('state',null,pc)).body.state.photoId,undefined);
});
