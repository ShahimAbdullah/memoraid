import {mkdir,readFile,writeFile,rename,unlink} from 'node:fs/promises';
import {dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';

export const microsoftScopes=['https://outlook.office.com/SMTP.Send'];
export const validClientId=value=>/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(String(value||''));
const reconnect='Microsoft email needs to be connected again. Open the Microsoft email setup on this computer.';

function windowsProtect(value,decrypt=false){
 const operation=decrypt?'Unprotect':'Protect';
 const script=`Add-Type -AssemblyName System.Security; $taskBytes=[Convert]::FromBase64String([Console]::In.ReadToEnd()); $taskResult=[Security.Cryptography.ProtectedData]::${operation}($taskBytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($taskResult));`;
 return new Promise((resolve,reject)=>{const child=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,stdio:['pipe','pipe','pipe']});let output='';child.stdout.on('data',part=>output+=part);child.stderr.resume();child.once('error',()=>reject(new Error('Unable to protect Microsoft email credentials.')));child.once('exit',code=>code===0?resolve(decrypt?Buffer.from(output.trim(),'base64').toString('utf8'):output.trim()):reject(new Error('Unable to access Microsoft email credentials for this Windows user.')));child.stdin.on('error',()=>{});child.stdin.end(decrypt?value:Buffer.from(value,'utf8').toString('base64'));});
}

export async function saveMicrosoftCache(cachePath,{clientId,sender,cache}){
 const protectedCache=process.platform==='win32'?await windowsProtect(cache):cache;
 const contents=JSON.stringify({version:1,clientId,sender:sender.toLowerCase(),protection:process.platform==='win32'?'windows-user':'file-permissions',cache:protectedCache});
 await mkdir(dirname(cachePath),{recursive:true,mode:0o700});const temporary=cachePath+'.'+randomUUID()+'.tmp';
 try{await writeFile(temporary,contents,{encoding:'utf8',mode:0o600,flag:'wx'});await rename(temporary,cachePath);}finally{await unlink(temporary).catch(()=>{});}
}

export async function loadMicrosoftCache(cachePath,clientId,sender){
 let saved;try{saved=JSON.parse(await readFile(cachePath,'utf8'));}catch(error){if(error.code==='ENOENT')return null;throw new Error(reconnect);}
 if(saved.clientId!==clientId||saved.sender!==sender.toLowerCase())return null;
 if(saved.protection==='windows-user'){if(process.platform!=='win32')throw new Error(reconnect);return windowsProtect(saved.cache,true);}
 if(saved.protection!=='file-permissions'||typeof saved.cache!=='string')throw new Error(reconnect);return saved.cache;
}

export async function createMicrosoftClient({clientId,cachePlugin,Client}){
 if(!validClientId(clientId))throw new Error('Enter the Application (client) ID from your Microsoft app registration.');
 if(!Client)({PublicClientApplication:Client}=await import('@azure/msal-node'));
 return new Client({auth:{clientId,authority:'https://login.microsoftonline.com/consumers'},cache:cachePlugin?{cachePlugin}:undefined,system:{loggerOptions:{piiLoggingEnabled:false,loggerCallback:()=>{}}}});
}

export function createMicrosoftTokenProvider({clientId,sender,cachePath,Client}){
 if(!validClientId(clientId))throw new Error('Finish Microsoft email setup with a valid Application (client) ID.');
 let clientPromise;const getClient=()=>clientPromise||(clientPromise=createMicrosoftClient({clientId,Client,cachePlugin:{
  beforeCacheAccess:async context=>{const saved=await loadMicrosoftCache(cachePath,clientId,sender);if(saved)context.tokenCache.deserialize(saved);},
  afterCacheAccess:async context=>{if(context.cacheHasChanged)await saveMicrosoftCache(cachePath,{clientId,sender,cache:context.tokenCache.serialize()});}
 }}));
 let inFlight;
 return function token(forceRefresh=false){
  if(!inFlight)inFlight=(async()=>{try{const client=await getClient(),accounts=await client.getTokenCache().getAllAccounts(),account=accounts.find(item=>item.username?.toLowerCase()===sender.toLowerCase());if(!account)throw new Error(reconnect);const result=await client.acquireTokenSilent({account,scopes:microsoftScopes,forceRefresh});if(!result?.accessToken)throw new Error(reconnect);return {accessToken:result.accessToken,expires:result.expiresOn?.getTime()};}catch{throw new Error(reconnect);}})().finally(()=>{inFlight=null;});return inFlight;
 };
}
