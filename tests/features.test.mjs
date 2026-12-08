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
const base='http://127.0.0.1:3101/api/';
async function request(path,data,cookie,method=data?'POST':'GET'){
 const r=await fetch(base+path,{method,headers:{...(data?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},body:data?JSON.stringify(data):undefined});const result={status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};if(path==='register'&&result.status===201&&result.body.verificationRequired){const verified=await request('verify-email',{token:await verificationToken(temp,data.email)});assert.equal(verified.status,200);return {...verified,status:201};}return result;
}
before(async()=>{
 temp=await mkdtemp(join(tmpdir(),'memoraid-test-'));child=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,PORT:'3101',DATA_DIR:temp,APP_URL:'https://demo.example.test',SMTP_HOST:'',NODE_ENV:'development'},stdio:'ignore'});
 for(let i=0;i<300;i++){try{if((await request('health')).status===200)return;}catch{}await delay(100);}throw new Error('Test server did not start.');
});
after(async()=>{if(child&&!child.killed){child.kill();await new Promise(r=>child.once('exit',r));}if(temp)await rm(temp,{recursive:true,force:true});});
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
test('15-day wait between tests, picture task, stage check, saved places, location sharing and password change',async()=>{
 const p=await request('register',{name:'New Features',email:'features.patient@gmail.com',password:'testpass123',role:'patient',age:70});const pc=p.cookie,pid=p.body.user.id;
 const c=await request('register',{name:'Features Caregiver',email:'features.caregiver@gmail.com',password:'testpass123',role:'caregiver'});const cc=c.cookie,cid=c.body.user.id;
 assert.equal((await request('link',{code:p.body.user.linkCode},cc)).status,200);
 const start=(await request('assessment/start',{},pc)).body;assert.equal(start.pictures.set,'animals');assert.equal(start.pictures.order.length,5);assert.equal(start.pictures.options.length,12);assert.ok(start.pictures.order.every(x=>start.pictures.options.includes(x)));
 const reversed=[...start.pictures.order].reverse();
 const done=await request('assessment',{attempt:start.id,answers:['1999','May','00:00','1','May','nothing'],picture:reversed},pc);assert.equal(done.status,201);
 assert.equal(done.body.result.picturePercent,60);assert.equal(done.body.result.category,'significant');assert.deepEqual(Object.keys(done.body.result.areas),['memory','orientation','attention']);
 const again=await request('assessment/start',{},pc);assert.equal(again.status,429);assert.match(again.body.error,/next memory test is available on/);
 const stage=await request('stage-check',{sex:'F',age:75,mmse:29,documented:true},pc);assert.equal(stage.status,201);assert.equal(stage.body.result.category,'none');
 assert.equal((await request('stage-check',{sex:'F',age:75,mmse:18,documented:true},pc)).body.result.category,'mild_moderate');
 assert.equal((await request('stage-check',{sex:'F',age:30,mmse:29,documented:true},pc)).status,422);
 assert.equal((await request('stage-check',{sex:'F',age:75,mmse:29},pc)).status,400);
 assert.equal((await request('places',{places:[{name:'Home',type:'home',lat:31.5,lng:74.3},{name:'Hospital',type:'hospital',address:'Jail Road, Lahore'}]},pc,'PUT')).status,200);
 assert.equal((await request('state',null,cc)).body.patients[0].state.places.length,2);
 assert.equal((await request('places',{places:[{name:'Nowhere'}]},pc,'PUT')).status,400);
 assert.equal((await request('location',{lat:31.5,lng:74.3,accuracy:5},pc)).status,200);
 assert.equal((await request('location/share',{caregivers:[]},pc,'PUT')).status,200);
 assert.equal((await request('state',null,cc)).body.patients[0].state.location,null,'hidden from excluded caregiver');
 assert.equal((await request('location/share',{caregivers:[cid]},pc,'PUT')).status,200);
 assert.equal((await request('state',null,cc)).body.patients[0].state.location.lat,31.5);
 assert.equal((await request('profile',{name:'New Features',age:70,gender:'female',dob:'1956-03-12',emergencyName:'Sara',emergencyRelation:'Daughter',conditions:'Memory loss'},pc,'PATCH')).status,200);
 assert.equal((await request('state',null,pc)).body.state.profile.emergencyRelation,'Daughter');
 assert.equal((await request('change-password',{current:'wrong-pass',password:'newpass1234'},pc)).status,400);
 assert.equal((await request('change-password',{current:'testpass123',password:'newpass1234'},pc)).status,200);
 assert.equal((await request('login',{email:'features.patient@gmail.com',password:'newpass1234'})).status,200);
 assert.ok(pid);
});
