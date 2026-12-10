import {verificationToken} from './helpers/verification.mjs';
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readdir,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
const base='http://127.0.0.1:3101';let child,temp;
async function call(path,data,cookie){const res=await fetch(base+'/api/'+path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:data?JSON.stringify(data):undefined});const result={status:res.status,body:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]};if(path==='register'&&result.status===201&&result.body.verificationRequired){const verified=await call('verify-email',{token:await verificationToken(temp,data.email)});assert.equal(verified.status,200);return {...verified,status:201};}return result;}
before(async()=>{temp=await mkdtemp(join(tmpdir(),'memoraid-reset-'));child=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,PORT:'3101',DATA_DIR:temp,NODE_ENV:'development',SMTP_HOST:'',APP_URL:base},stdio:'ignore'});for(let i=0;i<300;i++){try{if((await call('health')).status===200)return;}catch{}await delay(100);}throw new Error('Reset test server did not start.');});
after(async()=>{child.kill();await new Promise(r=>child.once('exit',r));await rm(temp,{recursive:true,force:true});});
async function resetToken(){await delay(50);const files=await readdir(join(temp,'reset-outbox'));const messages=await Promise.all(files.map(async file=>JSON.parse(await readFile(join(temp,'reset-outbox',file),'utf8'))));messages.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));return messages[0].text.match(/#reset=([a-f0-9]{64})/)[1];}
test('password recovery preserves privacy, revokes sessions and rejects expired or reused links',async()=>{
 const email='reset@outlook.com';const registered=await call('register',{name:'Reset Patient',email,password:'Old-password1',role:'patient',age:65});assert.equal(registered.status,201);
 const known=await call('forgot-password',{email}),unknown=await call('forgot-password',{email:'unknown@gmail.com'});assert.deepEqual(known,unknown);assert.equal(known.status,200);assert.equal(Object.hasOwn(known.body,'token'),false);
 const token=await resetToken();const db=new DatabaseSync(join(temp,process.env.MEMORAID_LIBSQL_FILE?'libsql.db':'memoraid.sqlite'));
 assert.equal(db.prepare('SELECT hash FROM password_resets').get().hash,createHash('sha256').update(token).digest('hex'));
 assert.equal((await fetch(base+'/data/reset-outbox')).status,404);
 assert.equal((await call('reset-password',{token:'wrong',password:'New-password1'})).status,400);
 assert.equal((await call('reset-password',{token,password:'short'})).status,400);
 const success=await call('reset-password',{token,password:'New-password1'});assert.equal(success.status,200);
 assert.equal((await call('me',null,registered.cookie)).status,401);
 assert.equal((await call('login',{email,password:'Old-password1'})).status,401);
 assert.equal((await call('login',{email,password:'New-password1'})).status,200);
 assert.equal((await call('reset-password',{token,password:'Another-password1'})).status,400);
 await call('forgot-password',{email});const expired=await resetToken();db.prepare('UPDATE password_resets SET expires=0').run();assert.equal((await call('reset-password',{token:expired,password:'Another-password1'})).status,400);
 await call('forgot-password',{email});const superseded=await resetToken();await call('forgot-password',{email});const fresh=await resetToken();assert.notEqual(fresh,superseded);
 assert.equal((await call('reset-password',{token:superseded,password:'Another-password1'})).status,400);
 assert.equal((await call('reset-password',{token:fresh,password:'Final-password1'})).status,200);db.close();
 let limited=false;for(let i=0;i<41;i++){const r=await call('forgot-password',{email:'unknown@gmail.com'});if(r.status===429){limited=true;break;}assert.equal(r.status,200);}assert.ok(limited,'Recovery requests must be rate limited');
});
