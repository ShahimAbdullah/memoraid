import http from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseEnv} from 'node:util';
import {randomBytes} from 'node:crypto';
import nodemailer from 'nodemailer';
import {createMicrosoftClient,microsoftScopes,saveMicrosoftCache,validClientId} from './microsoft-mail.mjs';

const root=dirname(fileURLToPath(import.meta.url));
const defaultSender='shahimabdullah@hotmail.com';
export async function updateEmailEnv(envPath,values){
 let contents=await readFile(envPath,'utf8').catch(error=>{if(error.code==='ENOENT')return '';throw error;});
 const lines=contents.split(/\r?\n/);for(const [key,value] of Object.entries(values)){const index=lines.findIndex(line=>line.startsWith(key+'='));const line=key+'='+JSON.stringify(String(value));if(index<0)lines.push(line);else lines[index]=line;}
 await writeFile(envPath,lines.join('\n').replace(/\n+$/,'')+'\n',{encoding:'utf8',mode:0o600});
}

async function connectMicrosoft({clientId,sender,onCode}){
 const client=await createMicrosoftClient({clientId});
 const result=await client.acquireTokenByDeviceCode({scopes:microsoftScopes,deviceCodeCallback:code=>onCode({userCode:code.userCode,verificationUri:code.verificationUri,expiresAt:Date.now()+code.expiresIn*1000})});
 if(result?.account?.username?.toLowerCase()!==sender.toLowerCase()){const error=new Error();error.code='WRONG_SENDER';throw error;}
 const transport=nodemailer.createTransport({host:'smtp-mail.outlook.com',port:587,secure:false,requireTLS:true,auth:{type:'OAuth2',user:sender,accessToken:result.accessToken,expires:result.expiresOn?.getTime()},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000});
 try{await transport.verify();}finally{transport.close();}
 return {cache:client.getTokenCache().serialize()};
}
function friendlyError(error){
 if(error.code==='WRONG_SENDER')return 'Sign in with the Hotmail address shown on this page, then try again.';
 if(error.code==='EAUTH')return 'Microsoft sign-in completed, but SMTP authentication was refused. Check that the app can request the SMTP.Send permission, then reconnect.';
 if(['ECONNECTION','ETIMEDOUT','EDNS','ESOCKET'].includes(error.code))return 'The connection to Microsoft email failed. Check the internet connection and try again.';
 if(['authorization_declined','access_denied'].includes(error.errorCode))return 'Microsoft sign-in was canceled. Choose Connect Hotmail to try again.';
 if(['expired_token','device_code_expired','code_expired'].includes(error.errorCode))return 'The sign-in code expired. Choose Connect Hotmail to get a new code.';
 return 'Microsoft setup could not finish. Check the client ID, choose Personal Microsoft accounts in the app registration, and enable Allow public client flows under Authentication. Then try again.';
}

export async function createEmailSetupServer({projectRoot=root,sender=defaultSender,connect=connectMicrosoft,saveCache=saveMicrosoftCache}={}){
 const envPath=join(projectRoot,'.env'),initial=parseEnv(await readFile(envPath,'utf8').catch(()=>'')),dataDir=resolve(projectRoot,initial.DATA_DIR||'data');
 const nonce=randomBytes(32).toString('hex');let state={phase:'ready',sender,clientId:initial.MICROSOFT_CLIENT_ID||'',error:''};
 const server=http.createServer(async(req,res)=>{
  const port=server.address()?.port,hosts=new Set(['127.0.0.1:'+port,'localhost:'+port]),origin='http://'+req.headers.host;
  const reply=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
  try{
   res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
   if(!hosts.has(req.headers.host))return reply(403,{error:'Open this setup from localhost on this computer.'});
   const path=new URL(req.url,origin).pathname;
   if(path.startsWith('/api/')){
    if(req.headers['x-setup-token']!==nonce||(req.method==='POST'&&req.headers.origin!==origin))return reply(403,{error:'Reload the setup page before continuing.'});
    if(path==='/api/status'&&req.method==='GET')return reply(200,state);
    if(path==='/api/connect'&&req.method==='POST'){
     if(['connecting','waiting'].includes(state.phase))return reply(409,{error:'Finish the Microsoft sign-in already in progress.'});
     let body='';for await(const chunk of req){body+=chunk;if(body.length>4096)return reply(413,{error:'Request too large.'});}
     let values;try{values=JSON.parse(body);}catch{return reply(400,{error:'Enter the Application (client) ID.'});}
     const clientId=String(values.clientId||'').trim();if(!validClientId(clientId))return reply(400,{error:'Paste the Application (client) ID from the Microsoft app Overview page.'});
     state={phase:'connecting',sender,clientId,error:''};reply(202,state);
     void (async()=>{
      const result=await connect({clientId,sender,onCode:code=>{state={...state,phase:'waiting',...code};}});
      await saveCache(join(dataDir,'microsoft-mail-cache.json'),{clientId,sender,cache:result.cache});
      await updateEmailEnv(envPath,{SMTP_HOST:'smtp-mail.outlook.com',SMTP_PORT:'587',SMTP_AUTH:'microsoft',SMTP_USER:sender,SMTP_PASS:'',MAIL_FROM:`Memoraid <${sender}>`,MICROSOFT_CLIENT_ID:clientId});
      state={phase:'connected',sender,clientId,error:'',message:'Hotmail connected. The SMTP connection passed. Restart Memoraid to activate email sending.'};
     })().catch(error=>{state={phase:'error',sender,clientId,error:friendlyError(error)};});return;
    }
    return reply(404,{error:'Not found.'});
   }
   const asset=path==='/'?'index.html':path==='/setup.js'?'setup.js':path==='/setup.css'?'setup.css':null;if(!asset)return reply(404,{error:'Not found.'});
   let contents=await readFile(join(root,'email-setup',asset),'utf8');if(asset==='index.html')contents=contents.replace('SETUP_NONCE',nonce);res.writeHead(200,{'Content-Type':asset.endsWith('.js')?'text/javascript; charset=utf-8':asset.endsWith('.css')?'text/css; charset=utf-8':'text/html; charset=utf-8'});res.end(contents);
  }catch{return reply(500,{error:'Setup could not save its settings. Check that the project data folder is writable.'});}
 });
 return {server,status:()=>({...state})};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const {server}=await createEmailSetupServer();server.on('error',error=>{console.error(error.code==='EADDRINUSE'?'Email setup is already running at http://localhost:3010.':'Email setup could not start.');process.exitCode=1;});server.listen(3010,'127.0.0.1',()=>console.log('Microsoft email setup: http://localhost:3010'));
}
