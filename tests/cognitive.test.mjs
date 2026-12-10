import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {verificationToken} from './helpers/verification.mjs';
import '../public/cognitive-inference.js';
const engine=globalThis.MemoraidCognitive;
const model=JSON.parse(await readFile(new URL('../public/models/cognitive-model.json',import.meta.url),'utf8'));
const fixture=JSON.parse(await readFile(new URL('./fixtures/cognitive-parity.json',import.meta.url),'utf8'));
const base='http://127.0.0.1:3106';let child,temp;
async function request(path,data,cookie){const response=await fetch(base+'/api/'+path,{method:data?'POST':'GET',headers:{...(data?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},body:data?JSON.stringify(data):undefined});return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};}
async function start(){child=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,PORT:'3106',DATA_DIR:temp,SMTP_HOST:'',NODE_ENV:'development',APP_URL:base},stdio:'ignore'});for(let i=0;i<300;i++){try{if((await request('health')).status===200)return;}catch{}await delay(100);}throw Error('Cognitive test server did not start');}
async function stop(){if(child?.exitCode===null){const exited=new Promise(r=>child.once('exit',r));child.kill();await exited;}}
before(async()=>{temp=await mkdtemp(join(tmpdir(),'memoraid-cognitive-'));await start();});
after(async()=>{await stop();await rm(temp,{recursive:true,force:true});});
async function account(email,role){const registered=await request('register',{name:'Research Test',email,password:'Research-test-123',role,...(role==='patient'?{age:75}:{})});assert.equal(registered.status,201);const verified=await request('verify-email',{token:await verificationToken(temp,email)});assert.equal(verified.status,200);return verified.cookie;}

test('portable cognitive model matches Python holdout predictions and margins',()=>{
 assert.equal(engine.validModel(model),true);assert.equal(fixture.features.length,50);
 fixture.features.forEach(([age,education,mmse],i)=>{const result=engine.predict(model,{age,education,mmse,documented:true});assert.equal(result.index,fixture.predictions[i]);result.scores.forEach((score,c)=>assert.ok(Math.abs(score-fixture.scores[i][c])<1e-10));});
});

test('cognitive inference rejects undocumented, invalid, and out-of-cohort inputs',()=>{
 const valid={age:75,education:4,mmse:27,documented:true};
 for(const input of [{...valid,documented:false},{...valid,mmse:'27'},{...valid,education:0},{...valid,mmse:31},{...valid,age:75.5}])assert.throws(()=>engine.predict(model,input),error=>error.status===400);
 for(const input of [{...valid,age:12},{...valid,age:97},{...valid,mmse:13}])assert.throws(()=>engine.predict(model,input),error=>error.status===422);
 assert.equal(engine.validModel(null),false);assert.equal(engine.validModel({...model,features:['memory','attention','reaction']}),false);
});

test('authenticated cognitive API saves separate model results and survives restart',async()=>{
 const input={age:75,education:4,mmse:27,documented:true};assert.equal((await request('cognitive-assessment',input)).status,401);
 const patient=await account('cognitive.patient@example.test','patient'),caregiver=await account('cognitive.caregiver@example.test','caregiver');
 assert.equal((await request('cognitive-assessment',input,caregiver)).status,403);
 for(const [data,status] of [[{...input,documented:false},400],[{...input,education:6},400],[{...input,age:8},422],[{...input,mmse:5},422]])assert.equal((await request('cognitive-assessment',data,patient)).status,status);
 assert.equal((await request('state',null,patient)).body.state.cognitiveTests.length,0);
 const saved=await request('cognitive-assessment',input,patient);assert.equal(saved.status,201);assert.equal(saved.body.result.category,engine.predict(model,input).category);assert.equal(saved.body.result.model,model.metadata.id);assert.equal(saved.body.result.clinicallyValidated,false);
 const state=(await request('state',null,patient)).body.state;assert.equal(state.tests.length,0);assert.equal(state.cognitiveTests.length,1);assert.equal(state.cognitiveTests[0].inputs.mmse,27);assert.equal(state.cognitiveTests[0].score,undefined);
 await stop();await start();assert.equal((await request('state',null,patient)).body.state.cognitiveTests[0].id,saved.body.result.id);
 assert.equal((await request('health')).body.assessmentModel,model.metadata.id);
});