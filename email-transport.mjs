import nodemailer from 'nodemailer';
import {join} from 'node:path';
import {createMicrosoftTokenProvider} from './microsoft-mail.mjs';

export function createMailTransport(env,dataDir,{createTransport=nodemailer.createTransport,tokenProvider}={}){
 if(!env.SMTP_HOST)return null;
 const microsoft=env.SMTP_AUTH==='microsoft';
 if(microsoft&&(!env.SMTP_USER||!env.MICROSOFT_CLIENT_ID))throw new Error('Finish Microsoft email setup before enabling Microsoft SMTP.');
 const transport=createTransport({host:env.SMTP_HOST,port:Number(env.SMTP_PORT||587),secure:env.SMTP_PORT==='465',requireTLS:env.SMTP_PORT!=='465',auth:env.SMTP_USER?(microsoft?{type:'OAuth2',user:env.SMTP_USER}:{user:env.SMTP_USER,pass:env.SMTP_PASS}):undefined,connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000,disableFileAccess:true,disableUrlAccess:true});
 if(microsoft){const provide=tokenProvider||createMicrosoftTokenProvider({clientId:env.MICROSOFT_CLIENT_ID,sender:env.SMTP_USER,cachePath:join(dataDir,'microsoft-mail-cache.json')});transport.set('oauth2_provision_cb',(user,renew,callback)=>{if(user.toLowerCase()!==env.SMTP_USER.toLowerCase())return callback(new Error('Microsoft sender does not match the configured email address.'));provide(renew).then(result=>callback(null,result.accessToken,result.expires),error=>callback(error));});}
 return transport;
}
