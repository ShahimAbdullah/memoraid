import {existsSync} from 'node:fs';
import nodemailer from 'nodemailer';
if(existsSync(new URL('.env',import.meta.url)))process.loadEnvFile(new URL('.env',import.meta.url));
if(!process.env.SMTP_HOST||!process.env.MAIL_FROM){console.error('Set SMTP_HOST and MAIL_FROM in .env first. See PASSWORD-RESET.md.');process.exit(1);}
const transport=nodemailer.createTransport({host:process.env.SMTP_HOST,port:Number(process.env.SMTP_PORT||587),secure:process.env.SMTP_PORT==='465',requireTLS:process.env.SMTP_PORT!=='465',auth:process.env.SMTP_USER?{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS}:undefined,connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000});
try{await transport.verify();console.log('SMTP connection and authentication passed. Restart Memoraid, then request a password reset for your registered email.');}catch(err){console.error('SMTP check failed:',err.code||'unknown error','Check the provider settings and app password.');process.exitCode=1;}finally{transport.close();}
