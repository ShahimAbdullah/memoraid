import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {verificationToken} from './helpers/verification.mjs';
import '../public/medicine-schedule.js';
const Med=globalThis.MemoraidMedicine;
const base='http://127.0.0.1:3108';let child,temp;
const PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
async function request(path,data,cookie,method){const response=await fetch(base+'/api/'+path,{method:method||(data?'POST':'GET'),headers:{...(data?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},body:data?JSON.stringify(data):undefined});const type=response.headers.get('content-type')||'';return {status:response.status,body:type.includes('json')?await response.json():Buffer.from(await response.arrayBuffer()),type,cookie:response.headers.get('set-cookie')?.split(';')[0]};}
before(async()=>{temp=await mkdtemp(join(tmpdir(),'memoraid-medicine-'));child=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,PORT:'3108',DATA_DIR:temp,SMTP_HOST:'',NODE_ENV:'development',APP_URL:base},stdio:'ignore'});for(let i=0;i<300;i++){try{if((await request('health')).status===200)return;}catch{}await delay(100);}throw Error('Medicine test server did not start');});
after(async()=>{const exited=new Promise(r=>child.once('exit',r));child.kill();await exited;await rm(temp,{recursive:true,force:true});});
async function account(email,role){const r=await request('register',{name:role==='patient'?'Amina':'Bilal',email,password:'medicine-test-123',role,...(role==='patient'?{age:72}:{})});assert.equal(r.status,201);const v=await request('verify-email',{token:await verificationToken(temp,email)});assert.equal(v.status,200);return v.cookie;}

test('schedule logic: days, dates, slots, statuses, completion and legacy reminders',()=>{
 const now={date:'2026-11-25',time:'12:00'};// a Wednesday
 const m={id:'a',name:'Metformin',times:['08:00','20:00'],days:[1,3,5],startDate:'2026-11-01',endDate:'2026-12-31',doses:{'2026-11-25':{'08:00':'2026-11-25T03:05:00.000Z'}},createdAt:'2026-11-01T00:00:00.000Z'};
 assert.equal(Med.scheduledOn(m,'2026-11-25'),true);assert.equal(Med.scheduledOn(m,'2026-11-26'),false);assert.equal(Med.scheduledOn(m,'2027-01-04'),false);
 assert.deepEqual(Med.dosesOn([m],now.date,now).map(d=>[d.time,d.slot,d.status]),[['08:00','Morning','taken'],['20:00','Night','pending']]);
 assert.equal(Med.status(m,'2026-11-23','08:00',now),'missed');
 assert.equal(Med.status({...m,doses:{}},'2026-11-25','11:30',now),'pending');
 assert.equal(Med.status({...m,doses:{}},'2026-11-25','11:00',now),'pending');assert.equal(Med.status({...m,doses:{}},'2026-11-25','10:59',now),'missed');
 assert.equal(Med.status({...m,doses:{}},'2026-11-25','10:00',now),'missed');
 assert.deepEqual(Med.completion([m],now.date,now),{total:2,taken:1,missed:0,pending:1,percent:50});
 const added={id:'b',name:'Late',times:['08:00'],createdAt:'2026-11-25T06:00:00.000Z'};// added 11:00 Karachi time
 assert.equal(Med.status(added,'2026-11-25','08:00',now),'pending');
 assert.equal(Med.dosesOn([added],'2026-11-25',{date:'2026-11-26',time:'09:00'}).length,0);
 const legacy={id:'c',name:'Old',time:'09:00',taken:['2026-11-25']};
 assert.equal(Med.status(legacy,'2026-11-25','09:00',now),'taken');assert.deepEqual(Med.days(legacy),[0,1,2,3,4,5,6]);
 assert.equal(Med.lowStock({quantity:3,lowStock:5}),true);assert.equal(Med.lowStock({quantity:null}),false);
 assert.deepEqual(Med.activeNames([m,{...m,name:'metformin '},{name:'Old',endDate:'2026-01-01'}],now.date),['metformin']);
});

test('medicine API: multi-time schedules, per-dose tracking, stock, alerts, photos, prescriptions, doctor and review',async()=>{
 const patient=await account('amina.medicine@example.test','patient'),caregiver=await account('bilal.medicine@example.test','caregiver'),stranger=await account('other.medicine@example.test','caregiver');
 const code=(await request('me',null,patient)).body.user.linkCode;assert.equal((await request('link',{code},caregiver)).status,200);
 const pid=(await request('me',null,patient)).body.user.id;
 for(const bad of [{name:'X',times:['25:00']},{name:'X',time:'08:00',days:[]},{name:'X',time:'08:00',startDate:'2026-12-10',endDate:'2026-12-01'},{name:'X',time:'08:00',quantity:-1},{name:'X',time:'08:00',imageId:'missing'}])assert.equal((await request('medicine',bad,patient)).status,400);
 const image=await request('image',{data:PNG},patient);assert.equal(image.status,201);
 assert.equal((await request('image',{data:'data:image/png;base64,AAAA'},patient)).status,400);
 const served=await request('image?id='+image.body.id,null,caregiver);assert.equal(served.status,200);assert.equal(served.type,'image/png');
 assert.equal((await request('image?id='+image.body.id,null,stranger)).status,403);
 const created=await request('medicine',{name:'Donepezil',dose:'1 tablet',times:['08:00','14:00','21:00'],meal:'after',purpose:'Memory',instructions:'Swallow whole',sideEffects:'Nausea',quantity:'3',perDose:'1',lowStock:'2',refillDate:Med.localNow().date,imageId:image.body.id,patient:pid},caregiver);
 assert.equal(created.status,201,JSON.stringify(created.body));
 let state=(await request('state',null,patient)).body.state,m=state.medicines[0];
 assert.deepEqual(m.times,['08:00','14:00','21:00']);assert.equal(m.meal,'after');assert.equal(m.quantity,3);assert.equal(m.imageId,image.body.id);
 assert.ok(state.alerts.some(a=>a.type==='medicine-refill'),'refill alert created');
 assert.equal((await request('medicine/dose',{id:m.id,time:'14:00'},caregiver)).status,403);
 assert.equal((await request('medicine/dose',{id:m.id,time:'09:30'},patient)).status,400);
 const taken=await request('medicine/dose',{id:m.id,time:'08:00'},patient);assert.equal(taken.status,200);assert.equal(taken.body.taken,true);assert.equal(taken.body.quantity,2);
 state=(await request('state',null,patient)).body.state;m=state.medicines[0];
 assert.ok(m.doses[Med.localNow().date]['08:00']);assert.equal(m.taken.length,1);
 assert.ok(state.alerts.some(a=>a.type==='medicine-taken'&&a.info),'caregiver informed when taken');
 assert.ok(state.alerts.some(a=>a.type==='medicine-stock'),'low-stock alert at threshold');
 const undo=await request('medicine/dose',{id:m.id,time:'08:00'},patient);assert.equal(undo.body.taken,false);assert.equal(undo.body.quantity,3);
 assert.equal((await request('medicine',{id:m.id,name:'Donepezil',dose:'2 tablets',times:['09:00'],days:[1,2,3,4,5],quantity:20,imageId:image.body.id,patient:pid},caregiver,'PUT')).status,200);
 m=(await request('state',null,patient)).body.state.medicines[0];assert.deepEqual(m.times,['09:00']);assert.deepEqual(m.days,[1,2,3,4,5]);assert.equal(m.dose,'2 tablets');
 assert.equal((await request('prescription',{imageId:image.body.id,note:'November visit'},patient)).status,201);
 assert.equal((await request('prescription',{note:'none'},patient)).status,400);
 const rx=(await request('state',null,caregiver)).body.patients[0].state.prescriptions;assert.equal(rx.length,1);assert.equal(rx[0].note,'November visit');
 assert.equal((await request('doctor',{name:'Dr. Sana',clinic:'City Clinic',phone:'0300 1234567',phoneCountry:'PK',nextAppointment:'2026-12-05T10:30',patient:pid},caregiver,'PUT')).status,200);
 assert.equal((await request('doctor',{name:'Dr. Sana',nextAppointment:'tomorrow'},patient,'PUT')).status,400);
 const doctor=(await request('state',null,patient)).body.state.doctor;assert.equal(doctor.phone,'+923001234567');assert.equal(doctor.nextAppointment,'2026-12-05T10:30');
 assert.equal((await request('medicine',{name:'Memantine',time:'20:00'},patient)).status,201);
 assert.equal((await request('medicine/review',{},patient)).status,200);
 assert.deepEqual((await request('state',null,patient)).body.state.interactionReview.names,['donepezil','memantine']);
 assert.equal((await request('prescription',{id:rx[0].id,patient:pid},caregiver,'DELETE')).status,200);
 assert.equal((await request('medicine',{id:m.id,patient:pid},caregiver,'DELETE')).status,200);
 assert.equal((await request('image?id='+image.body.id,null,patient)).status,404);
 assert.equal((await request('settings',{notifications:false,largeText:false,language:'en',voiceReminders:false},patient,'PATCH')).status,200);
 assert.equal((await request('state',null,patient)).body.state.settings.voiceReminders,false);
});

test('6CIT: a significant result alerts linked caregivers, and under-60s are pointed to the 6CIT by the research model',async()=>{
 const patient=await account('screening.patient@example.test','patient'),caregiver=await account('screening.caregiver@example.test','caregiver');
 const code=(await request('me',null,patient)).body.user.linkCode;assert.equal((await request('link',{code},caregiver)).status,200);
 const start=await request('assessment/start',{},patient);assert.equal(start.status,200);assert.equal(start.body.address.length,5);
 const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Karachi',hour:'2-digit',hourCycle:'h23'}).format(new Date())),farTime=String((hour+12)%24).padStart(2,'0')+':00';
 assert.equal((await request('assessment',{attempt:start.body.id,answers:['1990','Smarch',farTime,'1 2 3','January','I do not remember']},caregiver)).status,403);
 const result=await request('assessment',{attempt:start.body.id,answers:['1990','Smarch',farTime,'1 2 3','January','I do not remember']},patient);
 assert.equal(result.status,201);assert.equal(result.body.result.errorScore,28);assert.equal(result.body.result.category,'significant');
 const alerts=(await request('state',null,caregiver)).body.patients[0].state.alerts;assert.ok(alerts.some(a=>a.type==='screening'&&a.message.includes('28/28')),'caregiver alerted');
 assert.equal((await request('assessment',{attempt:start.body.id,answers:['1990','Smarch',farTime,'1 2 3','January','x']},patient)).status,400,'an attempt cannot be submitted twice');
 const young=await request('longitudinal-assessment',{sex:'F',age:45,educationYears:14,mmse:27,documented:true},patient);
 assert.equal(young.status,422);assert.match(young.body.error,/no people with dementia under 60.*6CIT/);
});
