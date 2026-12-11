import {verificationToken} from './helpers/verification.mjs';
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {readFile,mkdtemp,rm,readdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
let child,temp;const base='http://127.0.0.1:3100';const doms=[];
async function until(fn,label){for(let i=0;i<300;i++){if(fn())return;await delay(40);}throw new Error('UI timeout: '+label);}
before(async()=>{temp=await mkdtemp(join(tmpdir(),'memoraid-ui-'));child=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,PORT:'3100',DATA_DIR:temp,SMTP_HOST:'',NODE_ENV:'development',APP_URL:base},stdio:'ignore'});await until(asyncReady,'server');});
let ready=false;function asyncReady(){if(!ready)fetch(base+'/api/health').then(()=>ready=true).catch(()=>{});return ready;}
after(async()=>{for(const d of doms)d.window.close();child.kill();await new Promise(r=>child.once('exit',r));await rm(temp,{recursive:true,force:true});});
async function app(url=base){const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8'),script=await readFile(new URL('../public/app.js',import.meta.url),'utf8');const dom=new JSDOM(html,{url,runScripts:'outside-only',pretendToBeVisual:true});doms.push(dom);const w=dom.window;let cookie='';
 w.fetch=async(path,opts={})=>{const res=await fetch(base+path,{...opts,headers:{...opts.headers,Cookie:cookie}});const c=res.headers.get('set-cookie');if(c)cookie=c.split(';')[0];return res;};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};w.scrollTo=()=>{};w.print=()=>{w.printed=true;};w.eval(await readFile(new URL('../node_modules/libphonenumber-js/bundle/libphonenumber-max.js',import.meta.url),'utf8'));w.eval(await (await fetch(base+'/phone-data.js')).text());w.HTMLElement.prototype.scrollIntoView=function(){};w.HTMLMediaElement.prototype.play=async function(){w.lastPlayedAudio=this;w.audioPlayCount=(w.audioPlayCount||0)+1;};w.HTMLMediaElement.prototype.pause=function(){w.audioPauseCount=(w.audioPauseCount||0)+1;};w.eval(await readFile(new URL('../public/native-bridge.js',import.meta.url),'utf8'));w.eval(await readFile(new URL('../public/wellness-content.js',import.meta.url),'utf8'));w.MemoraidSplashMs=0;w.eval(await readFile(new URL('../public/medicine-schedule.js',import.meta.url),'utf8'));w.eval(await readFile(new URL('../public/library-content.js',import.meta.url),'utf8'));w.eval(script);await until(()=>w.document.querySelector(url.includes('#reset=')?'#reset-form':url.includes('#verify=')?'#verification-form, .shell':'#login-form'),'auth');return w;}
const click=(w,s)=>{const e=w.document.querySelector(s);assert.ok(e,'Missing '+s);e.click();};
function fill(w,selector,value){const e=w.document.querySelector(selector);assert.ok(e,'Missing '+selector);e.value=value;}
function completeSignup(w){
 const d=w.document,form=d.querySelector('#register-form'),value=n=>form.querySelector(`[name="${n}"]`),set=(n,v)=>{const e=value(n);if(e&&!e.value)e.value=v;};
 set('confirm',value('password').value);set('phone','0301 2345678');
 set('caregiverName','Care Person');set('caregiverEmail','care.'+(value('email').value.trim().toLowerCase()||'x@gmail.com'));set('caregiverPhone','0333 1234567');set('caregiverPassword','Care_Person1');set('caregiverConfirm','Care_Person1');
}
// Real browsers return the field named "id" from form.id. jsdom does not, which once hid a bug that stopped notes and contacts saving.
function submit(w,id){if(id==='#register-form')completeSignup(w);const form=w.document.querySelector(id),idField=form.querySelector('[name="id"]');if(idField)Object.defineProperty(form,'id',{configurable:true,get:()=>idField});form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));}
async function confirmUiEmail(w,email){await until(()=>w.document.querySelector('#verification-form'),'pending verification; error: '+w.document.querySelector('.form-error')?.textContent);w.location.hash='#verify='+await verificationToken(temp,email);}
async function activateAccount(email){const response=await fetch(base+'/api/verify-email',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:await verificationToken(temp,email)})});assert.equal(response.status,200);}

test('real UI supports signup, assessment, medicine, games, settings, and logout',async()=>{
 const w=await app(),d=w.document;
 click(w,'[data-action="roles"]');assert.match(d.body.textContent,/Who are you/);click(w,'[data-action="register"]');
 for(const [n,v]of Object.entries({name:'UI Patient',email:'ui.patient@gmail.com',age:'8',password:'Securepass_123'}))fill(w,`[name="${n}"]`,v);submit(w,'#register-form');
 await confirmUiEmail(w,'ui.patient@gmail.com');await until(()=>d.querySelector('[data-action=start-exercise]'),'test intro');
 assert.match(d.body.textContent,/Let’s start the test/);assert.equal(d.querySelector('.bottom-nav'),null,'no bottom bar before the first result');
 click(w,'[data-action=start-exercise]');await until(()=>d.body.textContent.includes('Step 1 of 10'),'test after signup');
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Karachi',year:'numeric',month:'long',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(p=>[p.type,p.value]));
 const step=async(n,value)=>{await until(()=>d.body.textContent.includes(`Step ${n} of 10`),'step '+n);if(value!==undefined)fill(w,'#answer',value);click(w,'[data-action="next-question"]');};
 await step(1,parts.year);await step(2,parts.month);
 await until(()=>d.body.textContent.includes('Step 3 of 10'),'picture step');const pictures=[...d.querySelectorAll('.picture-row .picture-box')].map(x=>x.textContent.replace(/^\d/,''));assert.equal(pictures.length,5);assert.equal(d.querySelector('#countdown').textContent,'30');click(w,'[data-action="next-question"]');
 await until(()=>d.querySelector('.clock-face'),'clock step');const turn=cls=>Number(d.querySelector('.'+cls).getAttribute('transform').match(/rotate\(([\d.]+)/)[1]),minute=turn('minute-hand')/6,hour=Math.floor(turn('hour-hand')/30)||12;assert.equal(d.querySelectorAll('[data-clock]').length,4);click(w,`[data-clock="${hour}:${String(minute).padStart(2,'0')}"]`);click(w,'[data-action="next-question"]');
 await until(()=>d.body.textContent.includes('Step 5 of 10'),'address step');const address=[...d.querySelectorAll('.address-card span')].map(x=>x.textContent);assert.equal(address.length,5);
 assert.ok(d.querySelector('[data-action="toggle-voice"]'),'voice can be stopped');click(w,'[data-action="next-question"]');
 await step(6,`${parts.hour}:${parts.minute}`);await step(7,Array.from({length:20},(_,i)=>20-i).join(' '));await step(8,'December November October September August July June May April March February January');await step(9,address.join(' '));
 await until(()=>d.querySelector('.picture-options'),'picture order step');for(const picture of pictures)click(w,`[data-picture="${picture}"]`);click(w,'[data-action="next-question"]');
 await until(()=>d.querySelector('.sixcit-result'),'result');assert.equal(d.querySelector('.sixcit-score').textContent.trim(),'100%');assert.match(d.body.textContent,/Normal range/);assert.match(d.body.textContent,/You scored 28 out of 28/);assert.match(d.body.textContent,/screening test, not a diagnosis/);assert.match(d.body.textContent,/Picture order memory: 100%/);assert.doesNotMatch(d.body.textContent,/error point(?!s;)|✓ Correct/);
 click(w,'[data-action="home"]');assert.match(d.body.textContent,/Memory screening/);assert.match(d.body.textContent,/Next memory test/);assert.ok(d.querySelector('.bottom-nav'));assert.equal(d.querySelector('.sos-strip'),null);assert.equal(d.querySelector('[data-nav="research"]'),null);
 click(w,'.side-nav [data-nav="test"]');assert.match(d.body.textContent,/next one opens on/);assert.equal(d.querySelector('[data-action="start-exercise"]'),null,'15-day wait');click(w,'[data-action="home"]');
 assert.equal(d.querySelectorAll('.tile').length,6);assert.equal(d.querySelector('.tile[data-nav="settings"]'),null);
 // Notes on the dashboard: new, save, search, edit, delete.
 click(w,'[data-action="new-note"]');fill(w,'#note-form [name="title"]','Doctor visit');fill(w,'#note-form [name="text"]','Ask about sleep');submit(w,'#note-form');await until(()=>d.querySelectorAll('.note-item').length===1,'note saved');
 click(w,'[data-action="new-note"]');fill(w,'#note-form [name="text"]','Buy roti');submit(w,'#note-form');await until(()=>d.querySelectorAll('.note-item').length===2,'second note');
 const search=d.querySelector('#note-search');search.value='sleep';search.dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(d.querySelectorAll('.note-item').length,1);assert.match(d.querySelector('.note-item').textContent,/Doctor visit/);
 click(w,'[data-edit-note]');assert.equal(d.querySelector('#note-form [name="text"]').value,'Ask about sleep');fill(w,'#note-form [name="text"]','Ask about sleep and walking');submit(w,'#note-form');await until(()=>d.body.textContent.includes('Ask about sleep and walking')&&!d.querySelector('#modal').open,'note edited');
 w.confirm=()=>true;click(w,'[data-remove-note]');await until(()=>d.querySelectorAll('.note-item').length===1,'note deleted');
 click(w,'.tile[data-nav="medicine"]');click(w,'[data-action="add-medicine"]');fill(w,'#medicine-form [name="name"]','UI Vitamin');fill(w,'#medicine-form [name="time"]','08:00');submit(w,'#medicine-form');
 await until(()=>d.body.textContent.includes('UI Vitamin')&&!d.querySelector('#modal').open,'medicine saved');click(w,'[data-medicine]');await until(()=>d.querySelector('[data-medicine]')?.textContent==='Undo','taken');
 click(w,'.side-nav [data-nav="activities"]');click(w,'[data-action="games"]');click(w,'[data-game="attention"]');const symbols=[...d.querySelectorAll('[data-odd]')];const counts=symbols.reduce((m,e)=>m.set(e.textContent,(m.get(e.textContent)||0)+1),new Map());assert.equal(counts.size,2);const minority=[...counts].sort((x,y)=>x[1]-y[1])[0][0];assert.ok(counts.get(minority)>=1&&counts.get(minority)<=4);for(let n=0;n<4&&!d.body.textContent.includes('Well done');n++)[...d.querySelectorAll('[data-odd]:not([disabled])')].find(e=>e.textContent===minority).click();assert.match(d.body.textContent,/Well done/);click(w,'.side-nav [data-nav="activities"]');await until(()=>{if(!d.querySelector('.activity.done'))click(w,'.side-nav [data-nav="activities"]');return d.querySelector('.activity.done .done-mark');},'activity ticked by itself');
 click(w,'.side-nav [data-nav="activities"]');click(w,'[data-action="games"]');click(w,'[data-game="sequence"]');const seq=d.querySelector('.code').textContent.replace(/ · /g,' ');click(w,'[data-action="hide-game"]');fill(w,'#game-form [name="answer"]',seq);submit(w,'#game-form');assert.match(d.body.textContent,/Well done/);
 click(w,'[data-action="games"]');click(w,'[data-game="recall"]');assert.equal(d.querySelectorAll('.words .word-icon').length,3);const words=[...d.querySelectorAll('.words span b')].map(x=>x.textContent).join(' ');click(w,'[data-action="hide-game"]');fill(w,'#game-form [name="answer"]',words);submit(w,'#game-form');assert.match(d.body.textContent,/Well done/);
 click(w,'[data-action="games"]');click(w,'[data-game="pairs"]');const total=d.querySelectorAll('[data-card]').length;assert.equal(total,12);const matched=new Map();for(let i=0;i<total;i++){click(w,`[data-card="${i}"]`);const card=d.querySelector(`[data-card="${i}"]`);if(!card)break;const symbol=card.textContent;if(!matched.has(symbol))matched.set(symbol,[]);matched.get(symbol).push(i);if(i%2===1)await delay(900);}
 for(const indices of matched.values()){const remaining=indices.filter(i=>{const card=d.querySelector(`[data-card="${i}"]`);return card&&!card.disabled;});for(const i of remaining)click(w,`[data-card="${i}"]`);}assert.match(d.body.textContent,/Well done/);
 click(w,'.side-nav [data-nav="progress"]');click(w,'[data-action="export-report"]');assert.equal(w.printed,true);
 click(w,'.side-nav [data-nav="profile"]');assert.doesNotMatch(d.querySelector('.profile-page').textContent,/ui\.patient@gmail\.com|Medical information|Doctor/);
 click(w,'[data-action="add-contact"]');fill(w,'#contact-form [name="name"]','Fatima');fill(w,'#contact-form [name="relation"]','Sister');fill(w,'#contact-form [name="emergency"]','0301 2345678');submit(w,'#contact-form');await until(()=>d.querySelector('.emergency-card')?.textContent.includes('Fatima (Sister)')&&d.querySelector('.emergency-card').textContent.includes('Care Person (Caregiver)'),'first contact');
 click(w,'[data-action="add-contact"]');fill(w,'#contact-form [name="name"]','Ammi');fill(w,'#contact-form [name="relation"]','Mother');fill(w,'#contact-form [name="emergency"]','0321 1116336');submit(w,'#contact-form');await until(()=>d.querySelectorAll('.emergency-card [data-edit-contact]').length===3,'second contact');
 click(w,'[data-action="edit-profile"]');assert.equal(d.querySelector('[name="age"]').min,'');assert.equal(d.querySelector('[name="age"]').max,'');
 fill(w,'[name="gender"]','female');submit(w,'#profile-form');await until(()=>d.querySelector('#toast').textContent==='Profile saved.','profile saved');assert.match(d.body.textContent,/Female/);assert.equal(d.querySelectorAll('.emergency-card [data-edit-contact]').length,3,'caregiver from sign-up and two added contacts are kept');
 click(w,'[data-action="menu"]');click(w,'#modal [data-nav="settings"]');assert.match(d.body.textContent,/Change password/);assert.ok(d.querySelector('#voice-on'));assert.match(d.body.textContent,/Download my data/);const large=d.querySelector('#text-setting');large.checked=true;large.dispatchEvent(new w.Event('change',{bubbles:true}));await until(()=>d.body.classList.contains('large-text'),'large text');
 click(w,'[data-action="logout"]');await until(()=>d.querySelector('#login-form'),'logout');
});
test('caregiver signup opens the caregiver dashboard and can logout without patient operations',async()=>{
 const w=await app(),d=w.document;click(w,'[data-action="roles"]');click(w,'[data-role="caregiver"]');click(w,'[data-action="register"]');assert.equal(d.querySelector('[name="age"]'),null);
 for(const [n,v]of Object.entries({name:'UI Caregiver',email:'ui.caregiver@gmail.com',password:'Securepass_123'}))fill(w,`[name="${n}"]`,v);submit(w,'#register-form');await confirmUiEmail(w,'ui.caregiver@gmail.com');await until(()=>d.body.textContent.includes('Caregiver Dashboard'),'caregiver home');
 click(w,'[data-action="menu"]');click(w,'#modal [data-nav="settings"]');click(w,'[data-action="logout"]');await until(()=>d.querySelector('#login-form'),'caregiver logout');
});
test('forgot-password UI requests a link, validates confirmation and logs in with the replacement password',async()=>{
 const email='ui.reset@icloud.com';await fetch(base+'/api/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Reset Caregiver',email,password:'Original_123',role:'caregiver'})});await activateAccount(email);
 const w=await app(),d=w.document;click(w,'[data-action="forgot"]');fill(w,'#forgot-form [name="email"]',email);submit(w,'#forgot-form');
 await until(()=>d.body.textContent.includes('Check your email'),'reset request');assert.match(d.body.textContent,/Local testing/);
 const files=await readdir(join(temp,'reset-outbox'));const messages=await Promise.all(files.map(async f=>JSON.parse(await readFile(join(temp,'reset-outbox',f),'utf8'))));const message=messages.find(m=>m.to===email);assert.ok(message);
 w.location.hash='#reset='+message.text.match(/#reset=([a-f0-9]{64})/)[1];await until(()=>d.querySelector('#reset-form'),'reset link');assert.equal(w.location.hash,'');
 fill(w,'#reset-form [name="password"]','Replacement_123');fill(w,'#reset-form [name="confirm"]','different123');submit(w,'#reset-form');await until(()=>d.querySelector('.form-error').textContent.includes('do not match'),'confirmation validation');
 fill(w,'#reset-form [name="confirm"]','Replacement_123');submit(w,'#reset-form');await until(()=>d.querySelector('#login-form'),'reset success');assert.match(d.querySelector('#toast').textContent,/Password updated/);
 fill(w,'#login-form [name="email"]',email);fill(w,'#login-form [name="password"]','Replacement_123');submit(w,'#login-form');await until(()=>d.body.textContent.includes('Caregiver Dashboard'),'login after reset');
});
test('opening a reset link directly shows the reset form and rejects an invalid link',async()=>{
 const w=await app(base+'/#reset='+'a'.repeat(64)),d=w.document;assert.equal(w.location.hash,'');
 fill(w,'#reset-form [name="password"]','Replacement_123');fill(w,'#reset-form [name="confirm"]','Replacement_123');submit(w,'#reset-form');await until(()=>d.querySelector('.form-error').textContent.includes('invalid or expired'),'invalid link');
 click(w,'[data-action="forgot"]');assert.ok(d.querySelector('#forgot-form'));
});

test('signup handles unavailable tunnels and network failures without losing form values or retrying',async()=>{
 const w=await app(),d=w.document;click(w,'[data-action="roles"]');click(w,'[data-action="register"]');
 for(const [n,v]of Object.entries({name:'Connection Test',email:'connection@gmail.com',age:'68',password:'Securepass_123'}))fill(w,`[name="${n}"]`,v);
 let requests=0;
 w.fetch=async()=>{requests++;return new Response('no tunnel',{status:502,headers:{'Content-Type':'text/plain'}});};
 submit(w,'#register-form');await until(()=>d.querySelector('.form-error').textContent.includes('Unable to reach Memoraid'),'tunnel error');
 assert.equal(requests,1);assert.equal(d.querySelector('[name="email"]').value,'connection@gmail.com');assert.equal(d.querySelector('[name="password"]').value,'Securepass_123');assert.equal(d.querySelector('[type="submit"]').disabled,false);assert.doesNotMatch(d.querySelector('.form-error').textContent,/JSON|Unexpected token/);
 d.querySelector('.form-error').textContent='';w.fetch=async()=>{requests++;throw new TypeError('Failed to fetch');};
 submit(w,'#register-form');await until(()=>d.querySelector('.form-error').textContent.includes('Unable to reach Memoraid'),'network error');
 assert.equal(requests,2);assert.equal(d.querySelector('[type="submit"]').disabled,false);assert.ok(d.querySelector('#register-form'));
});

test('login uses the supplied logo and invalid email shows an inline error before any request',async()=>{
 const w=await app(),d=w.document;let requests=0;w.fetch=async()=>{requests++;throw new Error('Unexpected request');};
 const logo=d.querySelector('.auth-card .auth-logo img');assert.equal(logo.getAttribute('src'),'/memoraid-logo.png');assert.equal(logo.alt,'Memoraid logo');
 fill(w,'[name="password"]','Testpass_123');
 for(const email of ['not-email','test@outlook','test..user@gmail.com']){
  fill(w,'[name="email"]',email);submit(w,'#login-form');
  assert.equal(d.querySelector('.form-error').textContent,'Enter the correct email.');assert.equal(d.querySelector('[name="email"]').getAttribute('aria-invalid'),'true');
 }
 assert.equal(requests,0);
 const email=d.querySelector('[name="email"]');email.dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(email.hasAttribute('aria-invalid'),false);assert.equal(d.querySelector('.form-error').textContent,'');
 email.value='broken';assert.equal(d.querySelector('#login-form').checkValidity(),false);assert.equal(d.querySelector('.form-error').textContent,'Enter the correct email.');
 click(w,'[data-action="roles"]');click(w,'[data-action="register"]');
 const age=d.querySelector('[name="age"]');assert.equal(age.min,'');assert.equal(age.max,'');age.value='8';assert.equal(age.checkValidity(),true);age.value='150';assert.equal(age.checkValidity(),true);
 for(const [name,value] of Object.entries({name:'Child',email:'child@outlook',password:'Testpass_123'}))fill(w,`[name="${name}"]`,value);
 submit(w,'#register-form');assert.equal(d.querySelector('.form-error').textContent,'Enter the correct email.');assert.equal(requests,0);
 click(w,'[data-action="roles"]');click(w,'[data-action="login"]');click(w,'[data-action="forgot"]');fill(w,'[name="email"]','test@outlook');submit(w,'#forgot-form');assert.equal(d.querySelector('.form-error').textContent,'Enter the correct email.');assert.equal(requests,0);
});

test('country codes update number examples and invalid phone numbers show errors before signup',async()=>{
 const w=await app(),d=w.document;click(w,'[data-action="roles"]');click(w,'[data-role="caregiver"]');click(w,'[data-action="register"]');
 const country=d.querySelector('[name="phoneCountry"]');assert.ok(country.options.length>200);country.value='US';country.dispatchEvent(new w.Event('change',{bubbles:true}));
 assert.match(d.querySelector('#phone-hint').textContent,/201/);assert.equal(d.querySelector('[name="phone"]').placeholder,'(201) 555-0123');
 for(const [name,value] of Object.entries({name:'International Caregiver',email:'ui.international@outlook.com',phone:'123',password:'Testpass_123'}))fill(w,`[name="${name}"]`,value);
 let requests=0;const original=w.fetch;w.fetch=async(...args)=>{requests++;return original(...args);};submit(w,'#register-form');
 assert.equal(requests,0);assert.match(d.querySelector('#phone-error').textContent,/Enter a valid phone number/);assert.equal(d.querySelector('[name="phone"]').getAttribute('aria-invalid'),'true');
 fill(w,'[name="phone"]','(201) 555-0123');d.querySelector('[name="phone"]').dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(d.querySelector('#phone-error').textContent,'');
 submit(w,'#register-form');await confirmUiEmail(w,'ui.international@outlook.com');await until(()=>d.body.textContent.includes('Caregiver Dashboard'),'international caregiver signup');click(w,'.side-nav [data-nav="profile"]');click(w,'[data-action="edit-profile"]');
 assert.equal(d.querySelector('[name="phoneCountry"]').value,'US');assert.equal(d.querySelector('[name="phone"]').value,'(201) 555-0123');
 fill(w,'[name="phone"]','+44 7400 123456');d.querySelector('[name="phone"]').dispatchEvent(new w.Event('focusout',{bubbles:true}));assert.equal(d.querySelector('[name="phoneCountry"]').value,'GB');assert.equal(d.querySelector('[name="phone"]').value,'07400 123456');
 submit(w,'#profile-form');await until(()=>d.querySelector('#toast').textContent==='Profile saved.','international profile save');
 const stored=await (await w.fetch('/api/me')).json();assert.equal(stored.user.phone,'+447400123456');
});

test('signup requires email confirmation and a verification link works in a new browser session',async()=>{
 const w=await app(),d=w.document,email='ui.verify@icloud.com';click(w,'[data-action="roles"]');click(w,'[data-role="caregiver"]');click(w,'[data-action="register"]');
 for(const [name,value] of Object.entries({name:'Verify Caregiver',email,password:'Testpass_123'}))fill(w,`[name="${name}"]`,value);submit(w,'#register-form');
 await until(()=>d.querySelector('#verification-form'),'verification prompt');assert.match(d.body.textContent,/Local testing/);assert.equal(d.querySelector('.shell'),null);assert.equal((await w.fetch('/api/me')).status,401);
 click(w,'[data-action="login"]');fill(w,'[name="email"]',email);fill(w,'[name="password"]','Testpass_123');submit(w,'#login-form');await until(()=>d.querySelector('#verification-form'),'unverified login');
 submit(w,'#verification-form');await until(()=>d.querySelector('#toast').textContent.includes('pending account'),'resend request');
 const token=await verificationToken(temp,email),confirmed=await app(base+'/#verify='+token);assert.equal(confirmed.location.hash,'');assert.match(confirmed.document.body.textContent,/Caregiver Dashboard/);
 const reused=await app(base+'/#verify='+token);assert.match(reused.document.body.textContent,/invalid or expired/);assert.ok(reused.document.querySelector('#verification-form'));
});

test('activities provide readable books and manually recorded walking time',async()=>{
 const w=await app(),d=w.document,email='ui.wellness@gmail.com';click(w,'[data-action="roles"]');click(w,'[data-action="register"]');
 for(const [name,value] of Object.entries({name:'Wellness Patient',email,age:'12',password:'Testpass_123'}))fill(w,`[name="${name}"]`,value);submit(w,'#register-form');await confirmUiEmail(w,email);await until(()=>d.querySelector('[data-action=start-exercise]'),'wellness test intro');click(w,'[data-action=start-exercise]');await until(()=>d.body.textContent.includes('Step 1 of 10'),'wellness patient verified');
 click(w,'[data-action="exit-test"]');click(w,'[data-action="confirm-exit"]');click(w,'.side-nav [data-nav="activities"]');
 click(w,'[data-action="open-books"]');assert.match(d.body.textContent,/Books & Stories/);
 for(const title of ['Grandma’s Magical Story','A Journey by Train','The Smell of Fresh Roti','A Beautiful Village','The Kind Farmer','Stories of the Prophets','The Story of Hajj','Daily Duas Book'])assert.ok(d.body.textContent.includes(title),'book listed: '+title);
 assert.ok(d.querySelectorAll('[data-book]').length>=23,'many stories available');assert.equal(d.querySelectorAll('.book-card a[href^="https://quran.com/"]').length,5);
 const search=d.querySelector('#book-search');search.value='train';search.dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(d.querySelectorAll('[data-book]').length,1);assert.equal(d.activeElement.id,'book-search');
 d.querySelector('#book-search').value='';d.querySelector('#book-search').dispatchEvent(new w.Event('input',{bubbles:true}));click(w,'[data-book-category="short"]');assert.equal(d.querySelectorAll('[data-book]').length,3);
 click(w,'[data-book="garden"]');assert.match(d.body.textContent,/The Open Gate/);assert.match(d.body.textContent,/Page 1 of 9/);
 click(w,'[data-action="read-aloud"]');await until(()=>d.querySelector('#toast').textContent.includes('Read aloud is not supported'),'read-aloud fallback in jsdom');
 click(w,'[data-action="text-size"]');assert.ok(d.querySelector('.reader-size-2'));click(w,'[data-action="voice-speed"]');assert.match(d.body.textContent,/Voice: Fast/);
 for(let i=1;i<9;i++)click(w,`[data-page="${i}"]`);assert.match(d.body.textContent,/Page 9 of 9/);click(w,'[data-action="finish-reading"]');await until(()=>d.body.textContent.includes('Reading saved'),'reading saved');
 click(w,'.side-nav [data-nav="activities"]');assert.equal(d.querySelectorAll('.activities-page .activity').length,4,'games, walk, books and music');assert.ok(d.querySelector('[data-action="open-music"]'));assert.doesNotMatch(d.body.textContent,/Your daily plan|Mark done/);
 click(w,'[data-action="log-walk"]');fill(w,'#walk-form [name="minutes"]','17');fill(w,'#walk-form [name="time"]','09:30');submit(w,'#walk-form');await until(()=>d.body.textContent.includes('17 minutes today')&&!d.querySelector('#modal').open,'walk saved');
 const state=await (await w.fetch('/api/state')).json(),walks=Object.values(state.state.walks).flat();assert.equal(walks.length,1);assert.equal(walks[0].minutes,17);assert.equal(walks[0].time,'09:30');
 click(w,'[data-action="log-walk"]');click(w,'[data-delete-walk]');await until(()=>!d.querySelector('[data-delete-walk]'),'walk removed');click(w,'[data-action="close-modal"]');
});


test('dementia stage check uses a documented MMSE score and saves the history',async()=>{
 const w=await app(),d=w.document;
 fill(w,'#login-form [name="email"]','ui.patient@gmail.com');fill(w,'#login-form [name="password"]','Securepass_123');submit(w,'#login-form');await until(()=>d.querySelector('.shell'),'patient login');
 click(w,'[data-action="menu"]');click(w,'#modal [data-nav="stage"]');assert.ok(d.querySelector('#stage-form'));assert.equal(d.querySelector('[name="etiv"]'),null,'no MRI inputs');
 for(const [name,value] of Object.entries({sex:'F',age:'75',mmse:'29'}))fill(w,`#stage-form [name="${name}"]`,value);d.querySelector('#stage-form [name="documented"]').checked=true;submit(w,'#stage-form');
 await until(()=>d.querySelector('.stage-result'),'stage result');assert.match(d.querySelector('.stage-result h2').textContent,/dementia/i);assert.match(d.body.textContent,/Not a diagnosis/);
 const stored=(await(await w.fetch('/api/state')).json()).state.cognitiveTests;assert.equal(stored.at(-1).type,'oasis-stage-research');assert.equal(stored.at(-1).inputs.mmse,29);
 for(const [name,value] of Object.entries({sex:'F',age:'40',mmse:'29'}))fill(w,`#stage-form [name="${name}"]`,value);d.querySelector('#stage-form [name="documented"]').checked=true;submit(w,'#stage-form');await until(()=>d.querySelector('#stage-form .form-error').textContent.includes('outside the research data'),'age outside data');
});

test('game icons and words change on every new round',async()=>{
 const w=await app(),d=w.document;
 fill(w,'#login-form [name="email"]','ui.patient@gmail.com');fill(w,'#login-form [name="password"]','Securepass_123');submit(w,'#login-form');await until(()=>d.querySelector('.shell'),'patient login');
 click(w,'.side-nav [data-nav="activities"]');click(w,'[data-action="games"]');
 let previous=null;
 for(let round=0;round<6;round++){click(w,'[data-game="attention"]');const icons=new Set([...d.querySelectorAll('[data-odd]')].map(e=>e.textContent));assert.equal(icons.size,2);if(previous)assert.ok([...icons].every(i=>!previous.has(i)),'odd-one icons repeated');previous=icons;click(w,'[data-action="games"]');}
 previous=null;
 for(let round=0;round<6;round++){click(w,'[data-game="recall"]');const words=new Set([...d.querySelectorAll('.words span b')].map(e=>e.textContent)),icons=[...d.querySelectorAll('.words .word-icon')].map(e=>e.textContent);assert.equal(words.size,3);assert.equal(icons.length,3);if(previous)assert.ok([...words].every(x=>!previous.has(x)),'recall words repeated');previous=words;click(w,'[data-action="hide-game"]');fill(w,'#game-form [name="answer"]',[...words].join(' '));submit(w,'#game-form');assert.match(d.body.textContent,/Well done/);click(w,'[data-action="games"]');}
});

test('password fields have an eye button that shows and hides the password',async()=>{
 const w=await app(),d=w.document;await until(()=>d.querySelector('#login-form'),'login form');
 const input=d.querySelector('#login-form [name="password"]'),toggle=d.querySelector('#login-form [data-toggle-password]');assert.ok(toggle,'eye button present');
 fill(w,'#login-form [name="password"]','secret-value');toggle.click();assert.equal(input.type,'text');assert.equal(toggle.getAttribute('aria-label'),'Hide password');
 toggle.click();assert.equal(input.type,'password');assert.equal(toggle.getAttribute('aria-pressed'),'false');
 click(w,'[data-action="roles"]');click(w,'[data-action="register"]');assert.equal(d.querySelectorAll('#register-form [data-toggle-password]').length,4);
});

test('new games: piano melody, letters, music cards and counting can be completed, with read-aloud and new-game buttons',async()=>{
 const w=await app(),d=w.document;
 fill(w,'#login-form [name="email"]','ui.patient@gmail.com');fill(w,'#login-form [name="password"]','Securepass_123');submit(w,'#login-form');await until(()=>d.querySelector('.shell'),'patient login');
 click(w,'.side-nav [data-nav="activities"]');click(w,'[data-action="games"]');assert.equal(d.querySelectorAll('.game-tile').length,8);
 click(w,'[data-game="letters"]');assert.ok(d.querySelector('[data-action="toggle-game-voice"]'));assert.ok(d.querySelector('[data-action="replay-game"]'));
 for(let i=0;i<5;i++){const target=d.querySelector('.letter-target').textContent.trim(),prompt=d.querySelector('.game-area h3').textContent,abc='ABCDEFGHIJKLMNOPQRSTUVWXYZ';const answer=prompt.startsWith('Tap')?target:abc[abc.indexOf(target.split(' ')[1])+1];click(w,`[data-letter="${answer}"]`);}
 assert.match(d.body.textContent,/Well done/);
 click(w,'[data-action="games"]');click(w,'[data-game="count"]');
 for(let i=0;i<5;i++){const n=d.querySelectorAll('.count-board span').length;click(w,`[data-count="${n}"]`);}
 assert.match(d.body.textContent,/Well done/);
 click(w,'[data-action="games"]');click(w,'[data-game="music"]');assert.equal(d.querySelectorAll('[data-card]').length,10);
 const seen=new Map();for(let i=0;i<10;i++){click(w,`[data-card="${i}"]`);const card=d.querySelector(`[data-card="${i}"]`);const v=card.querySelector('.music-symbol')?.textContent||card.textContent;seen.set(v,[...(seen.get(v)||[]),i]);if(i%2===1)await delay(900);}
 for(const idx of seen.values()){for(const i of idx){const card=d.querySelector(`[data-card="${i}"]`);if(card&&!card.disabled)card.click();}}
 assert.match(d.body.textContent,/matched all the music cards/);
 click(w,'[data-action="games"]');click(w,'[data-game="piano"]');assert.equal(d.querySelectorAll('[data-piano]').length,7);
 const melody=[];let previousLit=-1;for(let t=0;t<200;t++){const lit=[...d.querySelectorAll('[data-piano]')].findIndex(k=>k.classList.contains('lit'));if(lit>=0&&previousLit<0)melody.push(lit);previousLit=lit;if(t>5&&!d.querySelector('[data-piano]').disabled)break;await delay(40);}
 assert.ok(melody.length>=3&&melody.length<=4,'heard a 3-4 note melody: '+melody);
 for(const k of melody)click(w,`[data-piano="${k}"]`);assert.match(d.body.textContent,/played the whole melody/);
});

test('SOS texts every emergency contact in turn and offers WhatsApp with the same message',async()=>{
 const w=await app(),d=w.document;
 fill(w,'#login-form [name="email"]','ui.patient@gmail.com');fill(w,'#login-form [name="password"]','Securepass_123');submit(w,'#login-form');await until(()=>d.querySelector('.shell'),'patient login');
 const texts=[];let busy=false;w.MemoraidSos={postMessage(m){assert.equal(busy,false,'one SMS at a time');busy=true;texts.push(JSON.parse(m));setTimeout(()=>{busy=false;w.__memoraidSmsResult(true);},30);}};
 click(w,'[data-action="menu"]');click(w,'#modal [data-action="sos"]');
 d.querySelector('#sos-hold').dispatchEvent(new w.Event('pointerdown',{bubbles:true,cancelable:true}));
 await until(()=>d.querySelector('#sos-status')?.textContent.includes('sent to 3 contacts'),'both texts sent');
 assert.deepEqual(texts.map(t=>t.number).sort(),['+923012345678','+923211116336','+923331234567']);assert.match(texts[0].message,/needs help/);
 const links=[...d.querySelectorAll('#sos-follow a.whatsapp')];assert.equal(links.length,3);for(const link of links){assert.match(link.href,/^https:\/\/wa\.me\/92\d+\?text=/);assert.match(decodeURIComponent(link.href),/needs help/);}
});

test('sign-up needs matching strong passwords and creates the caregiver account already linked',async()=>{
 const w=await app(),d=w.document;click(w,'[data-action="roles"]');click(w,'[data-action="register"]');
 assert.equal(d.querySelector('#register-form [name="emergency"]'),null,'no emergency contact box at sign-up');assert.ok(d.querySelector('[name="phone"]').required);
 const fillAll=values=>{for(const [n,v] of Object.entries(values))fill(w,`#register-form [name="${n}"]`,v);};
 const base={name:'Linked Patient',email:'ui.linked@gmail.com',age:'70',phone:'0301 7654321',caregiverName:'Sana',caregiverEmail:'ui.sana@gmail.com',caregiverPhone:'0345 1234567',caregiverPassword:'Sana_Care1',caregiverConfirm:'Sana_Care1'};
 const send=()=>d.querySelector('#register-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true})),error=()=>d.querySelector('#register-form .form-error').textContent;
 fillAll({...base,password:'weakpass1',confirm:'weakpass1'});send();await until(()=>/Password needs/.test(error()),'weak password refused');
 fillAll({password:'Strong_pass1',confirm:'Strong_pass2'});send();await until(()=>/do not match/.test(error()),'mismatch refused');
 fillAll({confirm:'Strong_pass1',phone:'051 2345678'});send();await until(()=>/starting with 03/.test(d.body.textContent),'landline refused');
 fillAll({phone:'0301 7654321'});send();await confirmUiEmail(w,'ui.linked@gmail.com');await until(()=>d.querySelector('[data-action=start-exercise]'),'patient signed in');
 await activateAccount('ui.sana@gmail.com');
 const c=await app(),cd=c.document;fill(c,'#login-form [name="email"]','ui.sana@gmail.com');fill(c,'#login-form [name="password"]','Sana_Care1');submit(c,'#login-form');
 await until(()=>cd.body.textContent.includes('Linked Patient'),'caregiver already sees the patient');
 // The patient's SOS fills the caregiver's screen.
 await (await w.fetch('/api/sos',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).json();
 await until(()=>cd.querySelector('#sos-urgent')?.textContent.includes('Linked Patient needs help'),'urgent SOS on caregiver screen');
});

test('the phone that signed up continues by itself when the email link is opened somewhere else',async()=>{
 const w=await app(),d=w.document,email='ui.waiting@gmail.com';click(w,'[data-action="roles"]');click(w,'[data-role="caregiver"]');click(w,'[data-action="register"]');
 for(const [name,value] of Object.entries({name:'Waiting Caregiver',email,password:'Testpass_123'}))fill(w,`[name="${name}"]`,value);submit(w,'#register-form');
 await until(()=>d.querySelector('[data-action="continue-after-verify"]'),'waiting screen');assert.equal((await w.fetch('/api/me')).status,401,'not signed in before confirming');
 const forged=await w.fetch('/api/verification-wait',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:'abc.def'})});assert.equal(forged.status,400);
 await activateAccount(email);
 await until(()=>d.body.textContent.includes('Caregiver Dashboard'),'signed in without touching this phone');
});

test('every music file in the library exists and plays from the Music page',async()=>{
 const w=await app(),d=w.document;
 fill(w,'#login-form [name="email"]','ui.patient@gmail.com');fill(w,'#login-form [name="password"]','Securepass_123');submit(w,'#login-form');await until(()=>d.querySelector('.shell'),'patient login');
 click(w,'.side-nav [data-nav="activities"]');click(w,'[data-action="open-music"]');
 const files=w.MemoraidLibrary.music.songs.filter(s=>s.type==='file');assert.equal(files.length,10);
 for(const song of files){assert.ok(d.querySelector(`[data-track="${song.id}"]`),'listed: '+song.title);const res=await fetch(base+song.src);assert.equal(res.status,200,song.src);assert.match(res.headers.get('content-type'),/^audio\//,song.src);await res.arrayBuffer();}
 click(w,'[data-track="nocturne-eflat"]');await until(()=>d.querySelector('[data-track="nocturne-eflat"]').textContent==='Pause','playing');assert.match(w.lastPlayedAudio.src,/chopin-nocturne-op9-no2\.mp3$/);
});
