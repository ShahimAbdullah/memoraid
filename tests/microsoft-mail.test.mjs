import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {saveMicrosoftCache,loadMicrosoftCache,createMicrosoftTokenProvider,validClientId} from '../microsoft-mail.mjs';
import {createMailTransport} from '../email-transport.mjs';
const clientId='00000000-0000-0000-0000-000000000001',sender='shahimabdullah@hotmail.com';

test('Microsoft credentials survive a private cache round trip and are bound to the sender and app',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'memoraid-mail-cache-')),file=join(directory,'cache.json');
 try{await saveMicrosoftCache(file,{clientId,sender,cache:'private-test-refresh-token'});assert.equal(await loadMicrosoftCache(file,clientId,sender),'private-test-refresh-token');assert.equal(await loadMicrosoftCache(file,clientId,'other@hotmail.com'),null);assert.equal(await loadMicrosoftCache(file,'different-app',sender),null);const saved=await readFile(file,'utf8');if(process.platform==='win32'){assert.doesNotMatch(saved,/private-test-refresh-token/);assert.match(saved,/windows-user/);}}finally{await rm(directory,{recursive:true,force:true});}
});

test('Microsoft token refresh is shared across concurrent sends and honors a forced renewal',async()=>{
 let calls=0,lastRequest;
 class Client{getTokenCache(){return {getAllAccounts:async()=>[{username:sender}]};}async acquireTokenSilent(request){calls++;lastRequest=request;await new Promise(r=>setTimeout(r,15));return {accessToken:'test-access-token',expiresOn:new Date(Date.now()+3600000)};}}
 const provide=createMicrosoftTokenProvider({clientId,sender,cachePath:'unused',Client});const [a,b]=await Promise.all([provide(),provide()]);assert.equal(calls,1);assert.equal(a.accessToken,b.accessToken);assert.equal(lastRequest.forceRefresh,false);await provide(true);assert.equal(calls,2);assert.equal(lastRequest.forceRefresh,true);
});

test('expired Microsoft authorization returns a useful error without leaking provider details',async()=>{
 class Client{getTokenCache(){return {getAllAccounts:async()=>[{username:sender}]};}async acquireTokenSilent(){throw new Error('sensitive-provider-secret');}}
 await assert.rejects(createMicrosoftTokenProvider({clientId,sender,cachePath:'unused',Client})(),error=>{assert.match(error.message,/connected again/);assert.doesNotMatch(error.message,/sensitive-provider-secret/);return true;});
 assert.equal(validClientId('not-a-client-id'),false);assert.throws(()=>createMicrosoftTokenProvider({clientId:'invalid',sender,cachePath:'unused'}),/valid Application/);
});

test('SMTP uses Microsoft OAuth with token renewal and preserves password transport for other providers',async()=>{
 let options,callback,renewed;
 const fakeTransport={set(name,value){assert.equal(name,'oauth2_provision_cb');callback=value;}};
 const env={SMTP_HOST:'smtp-mail.outlook.com',SMTP_PORT:'587',SMTP_AUTH:'microsoft',SMTP_USER:sender,MICROSOFT_CLIENT_ID:clientId};
 const transport=createMailTransport(env,'unused',{createTransport:value=>{options=value;return fakeTransport;},tokenProvider:async renew=>{renewed=renew;return {accessToken:'test-token',expires:1234};}});
 assert.equal(transport,fakeTransport);assert.equal(options.requireTLS,true);assert.equal(options.auth.type,'OAuth2');assert.equal(options.auth.pass,undefined);
 const token=await new Promise((resolve,reject)=>callback(sender,true,(error,value,expires)=>error?reject(error):resolve({value,expires})));assert.equal(renewed,true);assert.deepEqual(token,{value:'test-token',expires:1234});
 await new Promise(resolve=>callback('other@hotmail.com',false,error=>{assert.match(error.message,/does not match/);resolve();}));
 createMailTransport({SMTP_HOST:'smtp.example.test',SMTP_USER:'sender@example.test',SMTP_PASS:'app-password'},'unused',{createTransport:value=>{options=value;return fakeTransport;}});assert.equal(options.auth.pass,'app-password');assert.equal(createMailTransport({SMTP_AUTH:'microsoft'},'unused'),null);
});
