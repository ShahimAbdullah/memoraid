import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {verificationToken} from './helpers/verification.mjs';
import '../public/longitudinal-inference.js';
const engine=globalThis.MemoraidLongitudinal;
const model=JSON.parse(await readFile(new URL('../public/models/longitudinal-model.json',import.meta.url),'utf8'));
const fixture=JSON.parse(await readFile(new URL('./fixtures/longitudinal-parity.json',import.meta.url),'utf8'));
const base='http://127.0.0.1:3107';let child,temp;
async function request(path,data,cookie){const response=await fetch(base+'/api/'+path,{method:data?'POST':'GET',headers:{...(data?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},body:data?JSON.stringify(data):undefined});return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};}
async function start(){child=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,PORT:'3107',DATA_DIR:temp,SMTP_HOST:'',NODE_ENV:'development',APP_URL:base},stdio:'ignore'});for(let i=0;i<300;i++){try{if((await request('health')).status===200)return;}catch{}await delay(100);}throw Error('Longitudinal test server did not start');}
async function stop(){if(child?.exitCode===null){const exited=new Promise(r=>child.once('exit',r));child.kill();await exited;}}
before(async()=>{temp=await mkdtemp(join(tmpdir(),'memoraid-longitudinal-'));await start();});
after(async()=>{await stop();await rm(temp,{recursive:true,force:true});});
async function account(email,role){const registered=await request('register',{name:'Longitudinal Test',email,password:'Research-test-123',role,...(role==='patient'?{age:75}:{})});assert.equal(registered.status,201);const verified=await request('verify-email',{token:await verificationToken(temp,email)});assert.equal(verified.status,200);return verified.cookie;}
const toInput=([sex,age,educationYears,mmse,etiv,nwbv])=>({sex:sex===1?'M':'F',age,educationYears,mmse,...(etiv===undefined?{}:{etiv,nwbv}),documented:true});

test('portable longitudinal model matches Python holdout predictions and margins for both variants',()=>{
 assert.equal(engine.validModel(model),true);
 for(const variant of ['clinical','clinical_mri']){
  const f=fixture[variant];assert.ok(f.features.length>=80);
  f.features.forEach((row,i)=>{const result=engine.predict(model,toInput(row));assert.equal(result.variant,variant);assert.equal(result.index,f.predictions[i]);assert.ok(Math.abs(result.margin-f.margins[i])<1e-9);});
 }
});

test('longitudinal inference rejects undocumented, invalid, partial-MRI, and out-of-range inputs',()=>{
 const valid={sex:'F',age:75,educationYears:16,mmse:27,documented:true};
 assert.equal(engine.predict(model,valid).variant,'clinical');
 assert.equal(engine.predict(model,{...valid,etiv:1450,nwbv:0.73}).variant,'clinical_mri');
 for(const input of [{...valid,documented:false},{...valid,sex:'X'},{...valid,mmse:'27'},{...valid,mmse:31},{...valid,age:75.5},{...valid,etiv:1450},{...valid,nwbv:0.73},{...valid,etiv:1450,nwbv:73}])assert.throws(()=>engine.predict(model,input),error=>error.status===400);
 for(const input of [{...valid,age:40},{...valid,age:99},{...valid,mmse:3},{...valid,educationYears:2},{...valid,etiv:900,nwbv:0.73},{...valid,etiv:1450,nwbv:0.5}])assert.throws(()=>engine.predict(model,input),error=>error.status===422);
 assert.equal(engine.validModel(null),false);assert.equal(engine.validModel({...model,format:'other'}),false);
});

test('authenticated longitudinal API saves results alongside other research results and survives restart',async()=>{
 const input={sex:'M',age:80,educationYears:12,mmse:22,documented:true};assert.equal((await request('longitudinal-assessment',input)).status,401);
 const patient=await account('longitudinal.patient@example.test','patient'),caregiver=await account('longitudinal.caregiver@example.test','caregiver');
 assert.equal((await request('longitudinal-assessment',input,caregiver)).status,403);
 for(const [data,status] of [[{...input,documented:false},400],[{...input,etiv:1500},400],[{...input,age:30},422]])assert.equal((await request('longitudinal-assessment',data,patient)).status,status);
 const saved=await request('longitudinal-assessment',input,patient);assert.equal(saved.status,201);
 assert.equal(saved.body.result.category,engine.predict(model,input).category);assert.equal(saved.body.result.variant,'clinical');assert.equal(saved.body.result.type,'oasis2-longitudinal-research');assert.equal(saved.body.result.clinicallyValidated,false);
 const mri=await request('longitudinal-assessment',{...input,etiv:1500,nwbv:0.70},patient);assert.equal(mri.status,201);assert.equal(mri.body.result.variant,'clinical_mri');assert.equal(mri.body.result.inputs.nwbv,0.70);
 await stop();await start();
 const state=(await request('state',null,patient)).body.state;assert.equal(state.tests.length,0);assert.deepEqual(state.cognitiveTests.map(r=>r.id),[saved.body.result.id,mri.body.result.id]);
 assert.equal((await request('health')).body.longitudinalModel,model.metadata.id);
});
