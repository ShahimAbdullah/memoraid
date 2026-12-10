import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readdir,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {verificationToken} from './helpers/verification.mjs';
let child,temp,db;const base='http://127.0.0.1:3102';
async function call(path,data,cookie){const res=await fetch(base+'/api/'+path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:data?JSON.stringify(data):undefined});return {status:res.status,body:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]};}
before(async()=>{temp=await mkdtemp(join(tmpdir(),'memoraid-verification-'));child=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,PORT:'3102',DATA_DIR:temp,NODE_ENV:'development',SMTP_HOST:'',APP_URL:base},stdio:'ignore'});for(let i=0;i<300;i++){try{if((await call('health')).status===200){db=new DatabaseSync(join(temp,process.env.MEMORAID_LIBSQL_FILE?'libsql.db':'memoraid.sqlite'));return;}}catch{}await delay(100);}throw new Error('Verification server did not start.');});
after(async()=>{db?.close();child.kill();await new Promise(resolve=>child.once('exit',resolve));await rm(temp,{recursive:true,force:true});});

test('new accounts require a private, unexpired, single-use email confirmation',async()=>{
 const email='verification@outlook.com',registered=await call('register',{name:'Verification Test',email,password:'Testpass_123',role:'patient',age:8});
 assert.equal(registered.status,201);assert.equal(registered.cookie,undefined);assert.equal(registered.body.verificationRequired,true);assert.equal(registered.body.delivery,'local');assert.equal(registered.body.user,undefined);assert.equal(registered.body.token,undefined);
 assert.equal((await call('me')).status,401);const pending=await call('login',{email,password:'Testpass_123'});assert.equal(pending.status,403);assert.equal(pending.body.verificationRequired,true);assert.equal(pending.cookie,undefined);
 const first=await verificationToken(temp,email),row=db.prepare('SELECT * FROM email_verifications').get();assert.equal(row.hash,createHash('sha256').update(first).digest('hex'));assert.notEqual(row.hash,first);
 assert.equal((await call('verify-email',{token:'not-a-token'})).status,400);assert.equal((await call('verify-email',{token:'a'.repeat(64)})).status,400);
 db.prepare('UPDATE email_verifications SET expires=0,sent_at=0').run();assert.equal((await call('verify-email',{token:first})).status,400);
 const known=await call('resend-verification',{email}),unknown=await call('resend-verification',{email:'unknown@icloud.com'});assert.deepEqual(known,unknown);assert.equal(known.status,202);assert.equal(known.body.token,undefined);
 const second=await verificationToken(temp,email,first);db.prepare('UPDATE email_verifications SET sent_at=0').run();await call('resend-verification',{email});const third=await verificationToken(temp,email,[first,second]);
 assert.equal((await call('verify-email',{token:second})).status,400);const verified=await call('verify-email',{token:third});assert.equal(verified.status,200);assert.ok(verified.cookie);assert.equal(verified.body.user.email,email);assert.equal((await call('me',null,verified.cookie)).status,200);
 assert.equal((await call('verify-email',{token:third})).status,400);assert.equal((await call('login',{email,password:'Testpass_123'})).status,200);
 assert.equal(db.prepare('SELECT hash FROM email_verifications').get().hash,null);
});

test('password recovery cannot bypass pending email verification',async()=>{
 const email='pending@icloud.com';await call('register',{name:'Pending',email,password:'Oldpass_123',role:'caregiver'});const verification=await verificationToken(temp,email);
 await call('forgot-password',{email});let reset;
 for(let i=0;i<40&&!reset;i++){const outbox=join(temp,'reset-outbox'),files=await readdir(outbox).catch(()=>[]);for(const file of files){const message=JSON.parse(await readFile(join(outbox,file),'utf8'));if(message.to===email)reset=message.text.match(/#reset=([a-f0-9]{64})/)[1];}if(!reset)await delay(25);}
 assert.ok(reset);assert.equal((await call('reset-password',{token:reset,password:'Newpass_123'})).status,200);assert.equal((await call('login',{email,password:'Newpass_123'})).status,403);
 assert.equal((await call('verify-email',{token:verification})).status,200);assert.equal((await call('login',{email,password:'Newpass_123'})).status,200);
});
