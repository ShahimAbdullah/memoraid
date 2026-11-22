import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {parseEnv} from 'node:util';
import {createEmailSetupServer,updateEmailEnv} from '../setup-microsoft-mail.mjs';
const clientId='00000000-0000-0000-0000-000000000001';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function setup(connect){const directory=await mkdtemp(join(tmpdir(),'memoraid-mail-setup-'));await writeFile(join(directory,'.env'),'APP_URL=http://localhost:3000\n# Keep this comment\n');let saved;const result=await createEmailSetupServer({projectRoot:directory,connect,saveCache:async(path,contents)=>{saved={path,contents};}});result.server.listen(0,'127.0.0.1');await once(result.server,'listening');const base='http://127.0.0.1:'+result.server.address().port,html=await (await fetch(base)).text(),token=html.match(/name="setup-token" content="([a-f0-9]+)"/)[1];return {...result,directory,base,token,saved:()=>saved,close:async()=>{await new Promise(r=>result.server.close(r));await rm(directory,{recursive:true,force:true});}};}
function post(s,body,extra={}){return fetch(s.base+'/api/connect',{method:'POST',headers:{Origin:s.base,'X-Setup-Token':s.token,'Content-Type':'application/json',...extra},body:JSON.stringify(body)});}

test('email setup rejects cross-origin, missing-token, and invalid-client requests',async()=>{
 let called=false;const s=await setup(async()=>{called=true;return {cache:'secret'};});try{assert.equal((await post(s,{clientId},{Origin:'https://attacker.invalid'})).status,403);assert.equal((await post(s,{clientId},{'X-Setup-Token':''})).status,403);assert.equal((await post(s,{clientId:'invalid'})).status,400);assert.equal(called,false);assert.equal((await fetch(s.base+'/api/status')).status,403);}finally{await s.close();}
});

test('Hotmail settings activate only after sign-in and SMTP verification finish',async()=>{
 let finish;const s=await setup(async({onCode})=>{onCode({userCode:'TEST-CODE',verificationUri:'https://microsoft.com/devicelogin'});return new Promise(r=>finish=r);});
 try{assert.equal((await post(s,{clientId})).status,202);assert.equal(parseEnv(await readFile(join(s.directory,'.env'),'utf8')).SMTP_HOST,undefined);assert.equal((await post(s,{clientId})).status,409);assert.equal(s.status().phase,'waiting');assert.equal(JSON.stringify(s.status()).includes('refresh-token'),false);finish({cache:'private-refresh-token'});for(let i=0;i<30&&s.status().phase!=='connected';i++)await delay(20);assert.equal(s.status().phase,'connected');const env=parseEnv(await readFile(join(s.directory,'.env'),'utf8'));assert.equal(env.SMTP_AUTH,'microsoft');assert.equal(env.SMTP_HOST,'smtp-mail.outlook.com');assert.equal(env.MICROSOFT_CLIENT_ID,clientId);assert.equal(env.APP_URL,'http://localhost:3000');assert.equal(s.saved().contents.cache,'private-refresh-token');assert.equal(JSON.stringify(s.status()).includes('private-refresh-token'),false);}finally{await s.close();}
});

test('failed sign-in leaves local delivery configuration intact and hides sensitive errors',async()=>{
 const s=await setup(async()=>{throw new Error('private-token-must-not-appear');});try{await post(s,{clientId});for(let i=0;i<20&&s.status().phase!=='error';i++)await delay(10);assert.equal(s.status().phase,'error');assert.doesNotMatch(s.status().error,/private-token/);assert.equal(parseEnv(await readFile(join(s.directory,'.env'),'utf8')).SMTP_HOST,undefined);assert.equal(s.saved(),undefined);}finally{await s.close();}
});

test('saving email configuration preserves unrelated settings and comments',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'memoraid-mail-env-'));try{const file=join(directory,'.env');await writeFile(file,'# existing\nAPP_URL=http://localhost:3000\nSMTP_USER=old@example.test\n');await updateEmailEnv(file,{SMTP_USER:'new@hotmail.com',MAIL_FROM:'Memoraid <new@hotmail.com>'});const text=await readFile(file,'utf8'),env=parseEnv(text);assert.match(text,/# existing/);assert.equal(env.APP_URL,'http://localhost:3000');assert.equal(env.SMTP_USER,'new@hotmail.com');assert.equal(env.MAIL_FROM,'Memoraid <new@hotmail.com>');}finally{await rm(directory,{recursive:true,force:true});}
});
