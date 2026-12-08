import {readdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
export async function verificationToken(directory,email,exclude=''){
 const excluded=new Set(Array.isArray(exclude)?exclude:[exclude]);
 for(let i=0;i<60;i++){
  const outbox=join(directory,'verification-outbox'),files=await readdir(outbox).catch(()=>[]);
  // A message that is still being written is skipped and read on the next pass.
  const messages=(await Promise.all(files.map(async file=>{try{return JSON.parse(await readFile(join(outbox,file),'utf8'));}catch{return null;}}))).filter(Boolean);
  messages.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  for(const message of messages){const token=message.text.match(/#verify=([a-f0-9]{64})/)?.[1];if(message.to===email.toLowerCase().trim()&&token&&!excluded.has(token))return token;}
  await delay(25);
 }
 throw new Error('No verification message found for test account.');
}
