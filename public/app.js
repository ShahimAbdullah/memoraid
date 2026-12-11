const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const validEmail=email=>{
 if(email.length>254)return false;const parts=email.split('@');if(parts.length!==2)return false;const [local,domain]=parts,labels=domain.split('.');
 return local.length>0&&local.length<=64&&/^[a-z0-9!#$%&'*+/=?^_`{|}~.-]+$/i.test(local)&&!local.startsWith('.')&&!local.endsWith('.')&&!local.includes('..')&&labels.length>1&&labels.every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))&&/^[a-z]{2,63}$/i.test(labels.at(-1));
};
const emailError='Enter the correct email.';
const PASSWORD_HINT='At least 8 characters with a capital letter, a small letter and a symbol (such as @ or _).';
const strongPassword=p=>p.length>=8&&/[a-z]/.test(p)&&/[A-Z]/.test(p)&&/[^A-Za-z0-9]/.test(p);
function checkNewPassword(password,confirm,who=''){if(!strongPassword(password))throw new Error(who+'Password needs: '+PASSWORD_HINT);if(password!==confirm)throw new Error(who+'The two passwords do not match.');}
const authLogo=()=>'<div class="auth-logo"><img src="/memoraid-logo.png" alt="Memoraid logo" width="1280" height="1280"></div>';
const day=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi'}).format(new Date());
const date=(s,options={month:'short',day:'numeric'})=>new Date(s).toLocaleDateString('en-US',{timeZone:'Asia/Karachi',...options});
const clock=t=>{const [h,m]=t.split(':').map(Number);return `${h%12||12}:${String(m).padStart(2,'0')} ${h<12?'AM':'PM'}`;};
const icons={vitals:'🩺',journal:'📝',home:'⌂',test:'✎',medicine:'💊',progress:'📊',location:'📍',activities:'🗓️',caregiver:'👥',profile:'♙',reminders:'⏰',settings:'⚙',games:'🎮',alerts:'🔔'};
let user=null,state=null,patients=[],caregivers=[],view='login',role='patient',selectedPatient='',tabPeriod='Weekly',lastResult=null;
let q=0,answers=[],attempt='',reactionReady=false,reactionStarted=0,reactionTimer,locationWatch=null,pollTimer,holdingTimer,toastTimer;
let game=null,gameData={},gameTimer,booted=false,pending=false;
let selectedBook=null,bookChapter=0,activeTrack='',musicPlaying=false;
const calmingAudio=new Audio();calmingAudio.loop=true;calmingAudio.volume=0.3;
let waitingKey='',caregiverToConfirm='';
let resetToken='',resetDelivery='',verificationEmail='',verificationDelivery='',verificationError='';
const screens={vitals:'Blood Pressure',journal:'Journal & Notes',home:'Home',test:'Memory Test',stage:'Dementia stage check',medicine:'Medicine Reminder',reminders:'Reminders',progress:'Your Progress',location:'Live Location',activities:'Recommended Activities',caregiver:'Caregiver Dashboard',profile:'Profile',settings:'Settings',games:'Memory Games',books:'Books & Stories',music:'Music','test-intro':'Memory Test',result:'Your Result',analyzing:'Analyzing Your Results'};
async function api(path,data,method=data?'POST':'GET'){
 const connectionMessage='Unable to reach Memoraid. Check your internet connection and the app server address, then try again.';
 let res,body;
 try{
  res=await fetch('/api/'+path,{method,credentials:'same-origin',headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined});
  body=await res.text();
 }catch{throw new Error(connectionMessage);}
 let result;
 try{result=JSON.parse(body);}catch{throw new Error(connectionMessage);}
 if(!result||typeof result!=='object'||Array.isArray(result))throw new Error(connectionMessage);
 if(!res.ok){if(res.status===401&&user){stopLocation(false);user=null;view='login';render();}throw Object.assign(new Error(typeof result.error==='string'?result.error:'Request failed. Please try again.'),{verificationRequired:result.verificationRequired,delivery:result.delivery,waitKey:result.waitKey});}return result;
}
function toast(message){clearTimeout(toastTimer);$('#toast').textContent=message;$('#toast').classList.add('show');toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),4500);}
function field(label,name,type='text',value='',extra=''){const input=`<input name="${name}" type="${type}" value="${esc(value)}" ${extra}>`;return `<label class="field"><span>${label}</span>${type==='password'?`<span class="password-wrap">${input}<button type="button" class="password-toggle" data-toggle-password aria-label="Show password" aria-pressed="false">👁</button></span>`:input}</label>`;}
const countryNames=new Intl.DisplayNames(['en'],{type:'region'});
const phoneCountries=window.memoraidPhoneCountries.map(item=>({...item,name:countryNames.of(item.country)})).sort((a,b)=>a.name.localeCompare(b.name));
function parseContact(value,country){try{if(value.length>80||!/^\+?[0-9\s().-]+$/.test(value))return null;const number=window.libphonenumber.parsePhoneNumberFromString(value,{defaultCountry:country,extract:false});return number?.isValid()&&!number.ext?number:null;}catch{return null;}}
function phoneField(label,name,value='',required=false){
 const number=parseContact(String(value??''),'PK'),country=number?.country||'PK',info=phoneCountries.find(item=>item.country===country);
 return `<div class="field phone-field"><label for="${name}">${label}${required?'':' <small>(optional)</small>'}</label><div class="phone-input"><select id="${name}-country" name="${name}Country" data-phone-country="${name}" aria-label="${label} country code">${phoneCountries.map(item=>`<option value="${item.country}" ${item.country===country?'selected':''}>+${item.dial} ${esc(item.name)}</option>`).join('')}</select><input id="${name}" name="${name}" type="tel" inputmode="tel" autocomplete="tel-national" value="${esc(number?.country?number.formatNational():value)}" ${required?'required':''} placeholder="${esc(info.example)}" aria-describedby="${name}-hint ${name}-error" data-contact="${name}"></div><small id="${name}-hint">Example: ${esc(info.example)} or ${esc(info.international)}</small><div id="${name}-error" class="contact-error" role="alert"></div></div>`;
}
function contactError(input,message=''){input.setAttribute('aria-invalid',String(Boolean(message)));input.form.querySelector('#'+input.name+'-error').textContent=message;}
function updatePhoneHint(select){const input=select.form.elements.namedItem(select.dataset.phoneCountry),info=phoneCountries.find(item=>item.country===select.value);input.placeholder=info.example;select.form.querySelector('#'+input.name+'-hint').textContent=`Example: ${info.example} or ${info.international}`;contactError(input);}
function validateContact(input){const raw=input.value.trim();if(!raw){if(input.required){const message='Enter the phone number.';contactError(input,message);throw new Error(message);}contactError(input);return '';}
 const select=input.form.elements.namedItem(input.name+'Country'),number=parseContact(raw,select.value);
 if(!number){const info=phoneCountries.find(item=>item.country===select.value),message=`Enter a valid ${input.name==='emergency'?'emergency contact number':'phone number'} for ${info.name}. Example: ${info.example}.`;contactError(input,message);throw new Error(message);}
 if(number.country==='PK'&&input.form.getAttribute('id')!=='doctor-form'&&!number.number.startsWith('+923')){const message='Enter a Pakistani mobile number starting with 03.';contactError(input,message);throw new Error(message);}
 if(number.country){select.value=number.country;updatePhoneHint(select);input.value=number.formatNational();}else input.value=number.formatInternational();contactError(input);return number.number;
}
function button(label,action,style=''){return `<button class="btn ${style}" data-action="${action}">${label}</button>`;}
function empty(message,ic='🧠'){return `<div class="empty"><div class="badge-icon">${ic}</div>${message}</div>`;}
async function refresh(){if(!user)return;const r=await api('state');state=r.state;patients=r.patients;caregivers=r.caregivers;if(patients.length&&!patients.some(p=>p.user.id===selectedPatient))selectedPatient=patients[0].user.id;document.body.classList.toggle('large-text',state.settings.largeText);document.documentElement.lang=state.settings.language;syncPhoneReminders();requestSteps();syncWatch();}
function current(){return user.role==='caregiver'?patients.find(p=>p.user.id===selectedPatient)?.state:state;}
function currentUser(){return user.role==='caregiver'?patients.find(p=>p.user.id===selectedPatient)?.user:user;}
function latest(s=current()){return s?.tests.at(-1);}
const viewStack=[];
const TEST_VIEWS=['test','test-intro','analyzing','result'];
function hideBottomNav(){return TEST_VIEWS.includes(view)||(user.role==='patient'&&!state.tests.length&&!(state.cognitiveTests||[]).length);}
function go(to,remember=true){clearInterval(stepTimer);if(to!=='profile')editingProfile=false;if(to==='activities')selectedBook=null;clearTimeout(reactionTimer);clearTimeout(gameTimer);stopSpeaking();game=null;if(to==='test'){startTest();return;}if(remember&&view!==to&&!TEST_VIEWS.includes(view))viewStack.push(view);if(to==='home'||to==='caregiver')viewStack.length=0;view=to;render();window.scrollTo(0,0);}
const rootView=()=>user?.role==='caregiver'?'caregiver':'home';
// The phone's back button (and the on-screen Back) goes one step back inside the app.
// Returns false when there is nowhere left to go, so the phone can close the app.
function goBack(){
 if($('#modal').open){hideModal();return true;}
 if(!user){if(view==='login')return false;view='login';render();return true;}
 if(view==='games'&&game){clearTimeout(gameTimer);stopSpeaking();game=null;render();return true;}
 if(view==='books'&&selectedBook){stopReading();selectedBook=null;render();return true;}
 if(view==='test'){action('exit-test');return true;}
 if(view==='profile'&&editingProfile){editingProfile=false;render();return true;}
 if(view===rootView())return false;
 let to=viewStack.pop();while(to&&(to===view||['login','register','roles'].includes(to)))to=viewStack.pop();
 go(to||rootView(),false);return true;
}
window.__memoraidBack=goBack;
window.history.pushState({memoraid:1},'');
window.addEventListener('popstate',()=>{if(goBack())window.history.pushState({memoraid:1},'');});
function authFrame(content){return `<div class="auth-wrap"><aside class="auth-art"><div class="brand"><img src="/memoraid-mark-192.png" alt="">MEMORAID</div><div>${authLogo()}<h1>A little care.<br>A stronger tomorrow.</h1><p>Memory exercises, everyday reminders, and a helping hand — all in one familiar place.</p><span class="pill">MEMORY CARE, EVERY DAY</span></div><small>Designed for patients. Connected with caregivers.</small></aside><main class="auth-area"><div class="auth-card">${content}</div></main></div>`;}
function authContent(){
 if(view==='verifying')return authFrame(`<h1>Verifying your email</h1><p>Please wait while we confirm your address.</p><div class="spinner" role="status" aria-label="Verifying email"></div>`);
 if(['verify-sent','verify-error','verify-request'].includes(view))return authFrame(`<h1>${view==='verify-error'?'Verification link unavailable':'Verify your email'}</h1>${verificationError?`<p class="form-error" role="alert">${esc(verificationError)}</p>`:''}<p>Confirm your email address before signing in. Open the verification link in your email; it expires in 24 hours.</p>${caregiverToConfirm?`<div class="notice">We also sent a link to your caregiver at <b>${esc(caregiverToConfirm)}</b>. They need to open it, then log in with the password you chose for them.</div>`:''}${waitingKey?`<p><b>Keep this screen open.</b> It continues by itself when the link is opened, even on another phone.</p>${button('I have confirmed — continue','continue-after-verify','full')}`:''}${verificationDelivery==='local'?'<div class="notice">Local testing: email delivery is not configured. The verification message is saved privately in data/verification-outbox on the PC running Memoraid. The server operator can open the link to test confirmation.</div>':''}<form id="verification-form">${field('Email address','email','email',verificationEmail,'required autocomplete="email" placeholder="you@example.com"')}<div class="form-error" role="alert"></div><button class="btn full" type="submit">Resend verification email</button></form><small>Allow one minute between requests. Check your spam folder when email delivery is enabled.</small><p class="center" style="margin-top:16px"><button class="text-btn" data-action="login">Back to login</button></p>`);

 if(view==='forgot')return authFrame(`<h1>Forgot password?</h1><p class="muted">Enter your account email to request a password reset link.</p><form id="forgot-form">${field('Email address','email','email','','required autocomplete="email" placeholder="you@example.com"')}<div class="form-error" role="alert"></div><button class="btn full" type="submit">Send reset link</button></form><p class="center" style="margin-top:20px"><button class="text-btn" data-action="login">Back to login</button></p>`);
 if(view==='reset-sent')return authFrame(`<h1>Check your email</h1><p role="status">If an account uses this email, a reset link has been sent. The link expires in 30 minutes.</p>${resetDelivery==='local'?'<p class="muted">Local testing: email delivery is not configured. The PC running Memoraid saves reset messages in its private data/reset-outbox folder. Ask the person running the server to open your message.</p>':''}<p class="center">${button('Back to login','login','full')}</p><p class="center"><button class="text-btn" data-action="forgot">Request another link</button></p>`);
 if(view==='reset')return authFrame(`<h1>Reset password</h1><p class="muted">Choose a new password for your Memoraid account.</p><form id="reset-form">${field('New password','password','password','','required minlength="8" maxlength="128" autocomplete="new-password"')}${field('Confirm new password','confirm','password','','required minlength="8" maxlength="128" autocomplete="new-password"')}<div class="form-error" role="alert"></div><button class="btn full" type="submit">Save new password</button></form><p class="center" style="margin-top:20px"><button class="text-btn" data-action="forgot">Request a new link</button></p>`);
 if(view==='roles')return authFrame(`<div class="eyebrow">LET’S GET STARTED</div><h1>Who are you?</h1><p class="muted">Sets up the right experience for you.</p>${['patient','caregiver'].map(r=>`<button class="role-card ${role===r?'active':''}" data-role="${r}"><div class="badge-icon">${r==='patient'?'🧑‍🦳':'🩺'}</div><div><b>I'm ${r==='patient'?'the Patient':'a Caregiver'}</b><small>${r==='patient'?'Memory tests & reminders':'Monitor a loved one'}</small></div><span class="check">${role===r?'●':'○'}</span></button>`).join('')}${button('Continue →','register','full')}<p class="center" style="margin-top:16px"><button class="text-btn" data-action="login">Back to login</button></p>`);
 if(view==='register')return authFrame(`<h1>Create Account</h1><p class="muted">Your journey to everyday memory care.</p><div class="seg">${['patient','caregiver'].map(r=>`<button data-role="${r}" class="${role===r?'active':''}">${r==='patient'?'Patient':'Caregiver'}</button>`).join('')}</div><form id="register-form">${field('Full Name','name','text','','required autocomplete="name"')}${field('Email address','email','email','','required autocomplete="email" placeholder="you@example.com"')}${role==='patient'?field('Age','age','number','','required step="1"')+'<label class="field"><span>Gender</span><select name="gender"><option value="">Select</option><option value="female">Female</option><option value="male">Male</option></select></label>':''}${phoneField('Your Phone','phone','',true)}${field('Password','password','password','','required minlength="8" maxlength="128" autocomplete="new-password"')}<small class="password-hint">${PASSWORD_HINT}</small>${field('Type the password again','confirm','password','','required maxlength="128" autocomplete="new-password"')}${role==='patient'?`<fieldset class="caregiver-signup"><legend>Your caregiver</legend><p class="muted">A family member or helper. They get your SOS alerts and can see your progress.</p>${field('Caregiver’s name','caregiverName','text','','required maxlength="120"')}${field('Caregiver’s email','caregiverEmail','email','','required placeholder="their own email"')}${phoneField('Caregiver’s phone','caregiverPhone','',true)}${field('Password for the caregiver','caregiverPassword','password','','required minlength="8" maxlength="128" autocomplete="new-password"')}${field('Type it again','caregiverConfirm','password','','required maxlength="128" autocomplete="new-password"')}<small>If your caregiver already has a Memoraid account, use its email: their password stays the same.</small></fieldset>`:''}<div class="form-error" role="alert"></div><button class="btn full" type="submit">Create Account</button></form><p class="center" style="margin:16px 0 0"><button class="text-btn" data-action="roles">Back to role selection</button></p>`);
 return authFrame(`${authLogo()}<div class="center"><div class="brand" style="justify-content:center">MEMORAID</div><h1 style="margin-top:24px">Welcome Back!</h1><p class="muted">A familiar place for your memory care.</p></div><form id="login-form">${field('Email address','email','email','','required autocomplete="email" placeholder="you@example.com"')}${field('Password','password','password','','required autocomplete="current-password" placeholder="Enter your password"')}<div class="form-error" role="alert"></div><button class="btn full" type="submit">Login</button></form><p class="center" style="margin-top:16px"><button class="text-btn" data-action="forgot">Forgot password?</button></p><p class="center" style="margin:22px 0 0"><small>Don't have an account?</small> <button class="text-btn" data-action="roles">Sign Up</button></p><p class="footer-note">Academic prototype · Exercise scores are not a diagnosis.</p>`);
}
function navItems(){return user.role==='patient'?['home','test','progress','reminders','medicine','vitals','journal','activities','location','caregiver']:['caregiver','progress','reminders','medicine','vitals','location'];}
function shell(content){const unread=unreadCount();return `<div class="shell"><aside class="sidebar"><div class="brand"><img src="/memoraid-mark-192.png" alt="">MEMORAID</div><div class="caption">EVERYDAY MEMORY CARE</div><nav class="side-nav">${navItems().map(v=>`<button class="${view===v?'active':''}" data-nav="${v}"><span>${icons[v]}</span>${screens[v]}</button>`).join('')}</nav><div class="side-bottom"><div class="care-note"><b>One day at a time 🌱</b>Small steps make a difference. Make a little time for yourself today.</div><nav class="side-nav"><button data-nav="profile" class="${['profile','settings'].includes(view)?'active':''}">♙ Profile & Settings</button></nav><div class="user-chip">${avatar(user.name,user.role==='patient'?state.photoId:'')}<div><b>${esc(user.name)}</b><small>${user.role==='patient'?'Patient':'Caregiver'} account</small></div></div></div></aside><main class="workspace"><header class="topbar"><span class="desktop-date">${new Date().toLocaleDateString('en-US',{timeZone:'Asia/Karachi',weekday:'long',day:'numeric',month:'long',year:'numeric'})}</span><div class="mobile-brand"><div class="brand"><img src="/memoraid-mark-192.png" alt="">MEMORAID</div></div><div class="top-actions"><button class="icon-btn menu-btn" aria-label="Open menu" data-action="menu">☰${unread?`<sup>${unread}</sup>`:''}</button></div></header>${content}<div class="footer-note">MEMORAID · Academic prototype · Not a medical diagnosis</div></main>${hideBottomNav()?'':`<nav class="bottom-nav" aria-label="Main navigation">${(user.role==='patient'?['home','test','reminders','profile']:['caregiver','reminders','location','profile']).map(v=>`<button data-nav="${v}" class="${view===v||(v==='profile'&&view==='settings')?'active':''}"><i>${icons[v]}</i>${v==='reminders'?'REMINDER':v==='caregiver'?'HOME':v.toUpperCase()}</button>`).join('')}</nav>`}</div>`;}
function heading(title,desc,action=''){const back=user&&![rootView(),'test','result','analyzing','test-intro'].includes(view)?'<button class="back-btn" data-action="back" aria-label="Go back">‹ Back</button>':'';return `<div class="heading"><div>${back}<div class="eyebrow">${user.role==='patient'?'YOUR EVERYDAY CARE':'CONNECTED CARE'}</div><h1>${title}</h1><p>${desc}</p></div>${action}</div>`;}
function tile(v,title,desc,color){return `<button class="tile" data-nav="${v}" style="--accent:${color}"><span class="badge-icon">${icons[v]}</span><b>${title}</b><small>${desc}</small></button>`;}
function home(){const t=latest(),completed=(state.activities[day()]||[]).length,taken=state.medicines.filter(m=>m.taken.includes(day())).length;return `${heading(`Hello ${esc(user.name.split(' ')[0])}!`,'How are you feeling today?',`<span class="pill">🌿 A little progress, every day</span>`)}<div class="dashboard-layout"><div><section class="hero"><div><div style="font-size:11px;letter-spacing:1.5px;opacity:.8;margin-bottom:10px">YOUR MEMORY MATTERS</div><h2>Let’s keep your mind active.</h2><p>A few minutes of practice today.<br>A positive step for tomorrow.</p>${nextTestDate()?`<div class="hero-note">Next memory test: <b>${longDay(nextTestDate())}</b></div>`:button(t?'Retake your memory test →':'Take your first memory test →','start-test')}</div><div class="hero-art" aria-hidden="true">🧠</div></section><div class="section-label"><h3>Your care, at a glance</h3><small>Made for your day</small></div><div class="tiles">${tile('progress','Progress','View your results','#4a90d9')}${tile('medicine','Medicine','Your daily reminders','#e2574c')}${tile('location','GPS Location','Share your live location','#d4a13a')}${tile('activities','Activities','Recommended for you','#8b6fd1')}${tile('caregiver','Caregiver','Stay connected','#d16fa0')}${tile('journal','Journal','Notes to remember','#3f9d8f')}</div>${notesPanel(3)}</div><aside class="aside-panels"><div class="panel"><h3>Your latest check-in</h3>${t?(is6cit(t)?`<div style="font-size:38px;font-weight:700;color:${levelInfo(t).color};margin-top:18px">${percentOf(t)}%</div><small>Memory screening · ${date(t.at)}</small><div class="meter"><i style="width:${percentOf(t)}%"></i></div><p class="muted">${levelInfo(t).label}</p>`:`<div style="font-size:38px;font-weight:700;color:var(--dark);margin-top:18px">${t.score}<span style="font-size:16px;color:var(--muted)"> / 100</span></div><small>Older exercise score · ${date(t.at)}</small><div class="meter"><i style="width:${t.score}%"></i></div><p class="muted">${esc(t.summary)}</p>`)+`${button('View progress','progress','outline full small')}`:empty('Your first test will appear here.')}<div class="row"><span>🗓️</span><div><b>Activities</b><small>${completed} of 4 completed today</small></div></div><div class="row"><span>💊</span><div><b>Medicine</b><small>${taken} of ${state.medicines.length} taken today</small></div></div></div><div class="panel"><h3>How are you feeling?</h3><small>A moment to check in with yourself.</small><div class="moods">${[['good','😊','Good'],['okay','😐','Okay'],['low','😔','Low']].map(([v,i,l])=>`<button data-mood="${v}" class="${state.mood?.day===day()&&state.mood.value===v?'active':''}">${i}<small>${l}</small></button>`).join('')}</div></div></aside></div>`;}
const MONTH_NAMES=['January','February','March','April','May','June','July','August','September','October','November','December'];
const questions=[
 {id:'year',title:'What year is it?',hint:'Type the year.',type:'number',answer:true},
 {id:'month',title:'What month is it?',hint:'Choose the month.',select:MONTH_NAMES,answer:true},
 {id:'pictures',title:'Remember these pictures in order',hint:'You have 30 seconds. You will be asked for them again near the end.',pictures:true,seconds:30},
 {id:'clock',title:'What time does this clock show?',hint:'Tap the right time.',clock:true},
 {id:'address',title:'Remember this name and address',hint:'You have 30 seconds. You will be asked to repeat it later.',address:true,seconds:30},
 {id:'time',title:'About what time is it?',hint:'Please do not look at a clock or your phone. Enter your best guess.',type:'time',answer:true},
 {id:'count',title:'Count backwards from 20 to 1',hint:'Type or say the numbers in order, for example: 20 19 18.',type:'text',answer:true,voice:true},
 {id:'months',title:'Say the months of the year backwards',hint:'Start with December. Type or say them in order.',type:'text',answer:true,voice:true},
 {id:'recall',title:'Now repeat the name and address',hint:'Type or say the full name and address you were asked to remember.',type:'text',answer:true,voice:true},
 {id:'picture-order',title:'Choose the pictures in the same order',hint:'Tap the pictures you saw, first one first. Tap a filled box to remove it.',order:true}
];
let testAddress=[];
const is6cit=t=>t?.method==='6cit-v1';
const CATEGORY_COLORS={normal:'var(--teal)',mild:'#b7791f',significant:'var(--danger)'};
let testPictures=null,pictureAnswer=[],clockAnswer='',voiceMuted=false,stepTimer=null,secondsLeft=0,lastStageResult=null;
const RETEST_DAYS=15;
function nextTestDate(){const last=(state?.tests||[]).filter(is6cit).at(-1);if(!last)return null;const next=new Date(new Date(last.at).getTime()+RETEST_DAYS*86400000);return next>new Date()?next:null;}
const longDay=d=>d.toLocaleDateString('en-GB',{timeZone:'Asia/Karachi',day:'numeric',month:'long'});
function testIntroScreen(){
 const next=nextTestDate();
 return `<div class="content-narrow test-intro-page"><section class="test-intro"><div class="intro-logo"><img src="/memoraid-mark-192.png" alt=""></div>${next?`<h1>Well done</h1><p>You have taken your memory test. The next one opens on <b>${longDay(next)}</b>, ${RETEST_DAYS} days after your last test.</p>${button('See my last result','last-result')}`:`<h1>Let’s start the test</h1>${button('Start →','start-exercise')}<label class="voice-choice"><input type="checkbox" id="voice-on" ${voiceOn()?'checked':''}> Read questions aloud</label>`}</section>${state.tests.length?button('Go to Dashboard','home','outline full'):''}</div>`;
}
function clockFace({hour,minute}){
 const hand=(cls,angle,length,width)=>`<line class="${cls}" x1="60" y1="60" x2="60" y2="${60-length}" stroke="#1b2321" stroke-width="${width}" stroke-linecap="round" transform="rotate(${angle} 60 60)"/>`;
 return `<svg class="clock-face" viewBox="0 0 120 120" role="img" aria-label="A clock face"><circle cx="60" cy="60" r="56" fill="#fff" stroke="#147a6d" stroke-width="5"/>${Array.from({length:12},(_,i)=>{const n=i+1,a=n*Math.PI/6;return `<text x="${(60+43*Math.sin(a)).toFixed(1)}" y="${(60-43*Math.cos(a)+4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="#1b2321">${n}</text>`;}).join('')}${hand('hour-hand',(hour%12)*30+minute/2,24,5)}${hand('minute-hand',minute*6,36,3)}<circle cx="60" cy="60" r="3.5" fill="#1b2321"/></svg>`;
}
function testScreen(){
 const x=questions[q],answerIndex=questions.slice(0,q).filter(s=>s.answer).length,value=x.answer?answers[answerIndex]||'':'';
 let input;
 if(x.pictures)input=`<div class="picture-row">${testPictures.order.map((p,i)=>`<span class="picture-box"><small>${i+1}</small>${p}</span>`).join('')}</div>`;
 else if(x.clock)input=`${clockFace(testPictures.clock)}<div class="clock-options">${testPictures.clock.options.map(o=>`<button class="btn ${clockAnswer===o?'':'outline'}" data-clock="${o}" aria-pressed="${clockAnswer===o}">${o}</button>`).join('')}</div>`;
 else if(x.address)input=`<div class="address-card">${testAddress.map(part=>`<span>${esc(part)}</span>`).join('')}</div>`;
 else if(x.order)input=`<div class="picture-row answer-row">${testPictures.order.map((_,i)=>`<button class="picture-box slot" data-picture-slot="${i}" aria-label="Box ${i+1}${pictureAnswer[i]?' filled, tap to remove':' empty'}"><small>${i+1}</small>${pictureAnswer[i]||''}</button>`).join('')}</div><div class="picture-options">${testPictures.options.map(p=>`<button class="picture-box" data-picture="${p}" ${pictureAnswer.includes(p)?'disabled':''} aria-label="Picture ${p}">${p}</button>`).join('')}</div>`;
 else if(x.select)input=`<label class="field"><span>Your answer</span><select id="answer"><option value="">Select a month</option>${x.select.map(v=>`<option ${value===v?'selected':''}>${v}</option>`).join('')}</select></label>`;
 else input=field('Your answer','answer',x.type,value,`id="answer" autocomplete="off" enterkeyhint="next" ${x.type==='number'?'inputmode="numeric"':''}`)+(x.voice&&canListen()?'<button class="btn outline full mic-btn" data-action="speak-answer">🎤 Speak my answer</button>':'');
 return `<div class="content-narrow test-page"><section class="test-card"><div class="test-top"><small>Step ${q+1} of ${questions.length}</small><button class="text-btn" data-action="toggle-voice">${voiceMuted?'🔊 Play voice':'⏹ Stop voice'}</button></div><div class="meter"><i style="width:${(q+1)/questions.length*100}%"></i></div><h2>${x.title}</h2><p class="muted">${x.hint}</p>${x.seconds?`<div class="countdown" role="timer"><b id="countdown">${secondsLeft}</b> seconds</div>`:''}${input}<div class="test-footer"><button class="text-btn" data-action="exit-test">Exit test</button><button class="btn" data-action="next-question">${q===questions.length-1?'Finish test':x.seconds?'I have memorised it →':'Next →'}</button></div></section><p class="footer-note">Screening test, not a diagnosis</p></div>`;
}
function questionSpeech(){const x=questions[q];return x.address?`${x.title}. ${testAddress.join(', ')}.`:`${x.title}. ${x.hint}`;}
function speakStep(){if(!voiceMuted&&view==='test')say(questionSpeech());}
async function saveVoice(on){state.settings={...state.settings,voice:on};await api('settings',state.settings,'PATCH');if(!on)stopSpeaking();}
function showStep(){
 clearInterval(stepTimer);const x=questions[q];secondsLeft=x.seconds||0;render();window.scrollTo(0,0);speakStep();
 if(x.seconds){const step=q;stepTimer=setInterval(()=>{if(view!=='test'||q!==step){clearInterval(stepTimer);return;}secondsLeft--;const c=$('#countdown');if(c)c.textContent=Math.max(0,secondsLeft);if(secondsLeft<=0){clearInterval(stepTimer);if(!$('#modal').open)nextQuestion().catch(err=>toast(err.message));}},1000);}
}
async function startExercise(){
 if(user.role!=='patient')return toast('Only patients can take assessments.');
 const started=await api('assessment/start',{});attempt=started.id;testAddress=started.address||[];testPictures=started.pictures;pictureAnswer=[];clockAnswer='';q=0;answers=[];voiceMuted=!voiceOn();view='test';showStep();
}
async function nextQuestion(){
 const x=questions[q];
 if(x.answer){const index=questions.slice(0,q).filter(s=>s.answer).length,value=($('#answer')?.value||'').trim();if(!value)return toast('Please enter or select an answer.');answers[index]=value;}
 if(x.clock&&!clockAnswer)return toast('Tap the time you see.');
 if(x.order&&!pictureAnswer.filter(Boolean).length)return toast('Tap the pictures you remember.');
 if(q<questions.length-1){q++;showStep();return;}
 clearInterval(stepTimer);stopSpeaking();view='analyzing';render();
 try{const response=await api('assessment',{attempt,answers,picture:testPictures.order.map((_,i)=>pictureAnswer[i]||''),clock:clockAnswer});lastResult=response.result;await refresh();view='result';viewStack.length=0;render();window.scrollTo(0,0);if(!voiceMuted)autoSay(resultSpeech(lastResult));}
 catch(err){view='test';render();toast(err.message);}
}
// ---- Speaking an answer (optional; typing always works) ----
const canListen=()=>Boolean(window.MemoraidListen||window.SpeechRecognition||window.webkitSpeechRecognition);
// Numbers said quickly arrive run together ("2019"); show them separately, as the scoring reads them.
const spaceNumbers=text=>String(text).replace(/\d+/g,run=>{if(Number(run)<=20)return run;const out=[];for(let i=0;i<run.length;){const two=Number(run.slice(i,i+2)),size=run.length-i>=2&&two>=10&&two<=20?2:1;out.push(run.slice(i,i+size));i+=size;}return out.join(' ');});
window.__memoraidHeard=heard=>{const input=$('#answer')||$('#game-form [name="answer"]')||$('#note-text');if(!input||!heard)return;const text=view==='test'&&questions[q]?.id==='count'?spaceNumbers(heard):heard;input.value=(input.value?input.value+' ':'')+text;};
function listen(){
 stopSpeaking();
 if(window.MemoraidListen){window.MemoraidListen.postMessage('listen');return;}
 const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;if(!Recognition)return toast('Speaking is not supported on this device. Please type.');
 const r=new Recognition();r.lang='en-US';r.onresult=e=>window.__memoraidHeard(e.results[0][0].transcript);r.onerror=()=>toast('I could not hear that. Please try again or type.');r.start();toast('Listening…');
}
// ---- Results ----
// Shown levels. The 6CIT's published lines are kept (0–7 normal, 8–9 mild, 10 and over needs a doctor);
// Memoraid splits the last group into moderate (10–19 error points) and high (20–28).
const LEVELS={
 normal:{label:'Normal range',color:'var(--teal)',note:'No sign of memory problems on this screening.',doctor:''},
 mild:{label:'Mild concern',color:'#b7791f',note:'Early signs can be helped when found early.',doctor:'Talk to your doctor'},
 moderate:{label:'Moderate concern',color:'#d2691e',note:'Please arrange a visit to your doctor.',doctor:'Please see your doctor'},
 high:{label:'High concern',color:'var(--danger)',note:'Please contact your doctor soon.',doctor:'Please contact your doctor'}
};
const screenLevel=t=>t.errorScore<=7?'normal':t.errorScore<=9?'mild':t.errorScore<=19?'moderate':'high';
const levelInfo=t=>LEVELS[screenLevel(t)];
// One score everywhere: points answered correctly out of 28, and the same thing as a percentage.
const pointsOf=t=>28-t.errorScore;
function areaScores(t){
 if(t.areas)return t.areas;
 const share=ids=>{const list=t.items.filter(i=>ids.includes(i.id));return Math.round((1-list.reduce((n,i)=>n+i.points,0)/list.reduce((n,i)=>n+i.max,0))*100);};
 return {memory:share(['recall']),orientation:share(['year','month','time']),attention:share(['count','months'])};
}
const percentOf=t=>Math.round(pointsOf(t)/28*100);
function testHeadline(t){return is6cit(t)?`${percentOf(t)}% · ${levelInfo(t).label}`:`Exercise score ${t.score}/100`;}
function stats(t){
 if(!is6cit(t))return `<div class="stat-grid">${[['Memory',t.memory],['Attention',t.attention],['Orientation',t.orientation],['Reaction',t.reaction]].map(([l,v])=>`<div class="stat"><small>${l} Score</small><b>${v}%</b><div class="meter"><i style="width:${v}%"></i></div></div>`).join('')}</div><p class="muted">Older memory exercise (before the 6CIT screening test).</p>`;
 const a=areaScores(t);
 return `<div class="area-bars">${[['🧠','Memory',a.memory],['🗓️','Orientation (date and time)',a.orientation],['🎯','Attention',a.attention]].map(([icon,label,v])=>`<div class="area"><span>${icon} ${label}</span><b>${v}%</b><div class="meter"><i style="width:${v}%"></i></div></div>`).join('')}</div>`;
}
const resultSpeech=t=>`Your memory score is ${percentOf(t)} percent. ${levelInfo(t).label}. ${levelInfo(t).note}`;
function resultScreen(){
 const t=lastResult||latest();
 if(!t)return testIntroScreen();
 if(!is6cit(t))return `<div class="content-narrow">${heading('Your Result','Older memory exercise result.')}<div class="panel center"><h2>${esc(t.summary)}</h2></div>${stats(t)}<div class="actions">${button('Go to Dashboard','home','full')}</div></div>`;
 const key=screenLevel(t),level=LEVELS[key],percent=percentOf(t),color=level.color,next=nextTestDate(),doctor=state.doctor?.phone;
 return `<div class="content-narrow sixcit-result">${heading('Your Result','Memory screening')}
 <div class="panel center"><div class="score-ring" style="--p:${percent};--ring:${color}" role="img" aria-label="${percent} percent"><span class="sixcit-score">${percent}%</span></div><h2 style="color:${color}">${level.label}</h2><p class="score-line">You scored <b>${pointsOf(t)} out of 28</b> points</p><div class="level-scale" aria-label="Levels">${[['high','High','0–8'],['moderate','Moderate','9–18'],['mild','Mild','19–20'],['normal','Normal','21–28']].map(([id,name,range])=>`<span class="${id===key?'on':''}" style="--c:${LEVELS[id].color}"><b>${name}</b><small>${range}</small></span>`).join('')}</div><p>${level.note}</p>${level.doctor?`<div class="doctor-box ${key}"><b>${level.doctor}</b>${doctor?`<div class="actions"><a class="btn small" href="tel:${esc(doctor)}">📞 Call doctor</a></div>`:''}</div>`:''}<button class="text-btn" data-say="${esc(resultSpeech(t))}">🔊 Read again</button></div>
 <section class="panel">${stats(t)}${Number.isFinite(t.picturePercent)?`<p class="muted">Picture order memory: <b>${t.picturePercent}%</b></p>`:''}</section>
 <div class="actions">${button('Go to Dashboard','home','full')}${button('View progress','progress','outline full')}</div>
 ${next?`<p class="center muted">Next test: ${longDay(next)}</p>`:''}
 <div class="notice"><b>This is a screening test, not a diagnosis.</b> Only a doctor can diagnose dementia. Score based on the 6CIT screening test (${esc(t.reference)}).</div></div>`;
}
// ---- Dementia stage check from a doctor's MMSE score (OASIS data from Kaggle) ----
function stageScreen(){
 const r=lastStageResult,sex=user.gender==='male'?'M':user.gender==='female'?'F':'';
 return `<div class="content-narrow stage-page">${heading('Dementia stage check','For a score your doctor has given you (MMSE, out of 30).')}${r?`<section class="panel center stage-result"><span class="eyebrow">RESEARCH ESTIMATE</span><h2>${esc(r.label)}</h2><p>${r.category==='none'?'If you are worried about your memory, speak to a doctor anyway.':'Please discuss this with your doctor.'}</p><small>From MMSE ${r.inputs.mmse}/30, age ${r.inputs.age}. Correct for about ${Math.round(r.metrics.accuracy*100)} in 100 research cases; very mild dementia is often missed. Not a diagnosis.</small></section>`:''}<section class="panel"><form id="stage-form"><label class="field"><span>Gender</span><select name="sex" required><option value="">Select</option><option value="F" ${sex==='F'?'selected':''}>Female</option><option value="M" ${sex==='M'?'selected':''}>Male</option></select></label>${field('Age','age','number',user.age??'','required min="0" step="1"')}${field('MMSE score from your doctor (out of 30)','mmse','number','','required min="0" max="30" step="1"')}<label class="research-consent"><input name="documented" type="checkbox" required><span>A doctor or other professional gave me this score.</span></label><div class="form-error" role="alert"></div><button class="btn full" type="submit">Check stage</button></form><small>For ages 60 and over. Data: <a href="https://www.kaggle.com/datasets/jboysen/mri-and-alzheimers" target="_blank" rel="noopener">OASIS MRI and Alzheimer’s dataset</a> (MRI measurements are not used).</small></section></div>`;
}
function cognitiveHistory(){const entries=current()?.cognitiveTests||[];return entries.length?`<section class="panel"><h3>Stage check history</h3>${entries.slice().reverse().slice(0,10).map(result=>`<div class="row"><div><b>${esc(result.label)}</b><small>${date(result.at)} · MMSE ${result.inputs.mmse}/30 · Research only</small></div></div>`).join('')}</section>`:'';}
function activityScreen(){
 const done=state.activities[day()]||[],walks=state.walks?.[day()]||[],minutes=walks.reduce((sum,walk)=>sum+walk.minutes,0);
 const cards=[['games','🎮','Memory Games','Enjoy a game. Pick any one you like.','Play','games'],['walk','🚶','Daily Walk',walkSummary(minutes),'Start walk','log-walk'],['read','📖','Books & Stories','Read a story, or listen to it.','Open books','open-books'],['music','🎵','Music','Songs for memory, calm and comfort.','Open music','open-music']];
 return `<div class="content-narrow activities-page">${heading('Activities','A green tick appears when you have done one.')}${cards.map(([id,icon,title,description,label,action])=>`<div class="activity ${done.includes(id)?'done':''}"><div class="badge-icon">${icon}</div><div class="description"><b>${title}</b><p>${description}</p>${done.includes(id)?'<span class="done-mark">✓ Done today</span>':''}</div><div class="actions">${button(label,action,done.includes(id)?'outline':'')}</div></div>`).join('')}</div>`;
}
let stepsToday=null,stepStatus='';
function walkSummary(minutes){if(walkStartedAt())return 'Walking now…';if(stepsToday!==null)return `${stepsToday.toLocaleString('en-US')} steps today`;return minutes?`${minutes} minutes today`:window.MemoraidSteps?'Count my steps':'Add your walk';}
function requestSteps(ask=false){if(window.MemoraidSteps&&user?.role==='patient')window.MemoraidSteps.postMessage(ask?'ask':'read');}
window.__memoraidSteps=result=>{
 stepsToday=Number.isFinite(result?.steps)?result.steps:null;stepStatus=result?.error||'';
 if(stepsToday!==null&&stepsToday>=500)markActivity('walk').catch(()=>{});
 if(view==='activities'&&!$('#modal').open)render();
 const line=$('#step-line');if(line)line.textContent=stepsToday!==null?`${stepsToday} steps today`:stepStatus;
};
async function markActivity(id){if(user.role!=='patient'||(state.activities[day()]||[]).includes(id))return;await api('activity',{id});await refresh();}
const Lib=window.MemoraidLibrary;
let musicCategory='all',musicQuery='',bookCategory='all',bookQuery='',readerPage=0,readerReading=false,readerSize=1,readToken=0,voiceSpeedIndex=1,melodyStop=null,activeMelody='';
const revealedSongs=new Set(),READER_SIZES=['Normal','Large','Extra large'],VOICE_SPEEDS=[['Slow',0.8],['Normal',1],['Fast',1.2]];
const NOTE_INDEX={C:-9,'C#':-8,D:-7,'D#':-6,E:-5,F:-4,'F#':-3,G:-2,'G#':-1,A:0,'A#':1,B:2};
function allBooks(){return [...Lib.stories,...window.MemoraidWellness.books.map(b=>({id:b.id,category:'short',title:b.title,theme:b.subtitle,icon:'📚',author:b.author,pages:b.chapters.flatMap(c=>c.paragraphs.map((text,i)=>({heading:i===0?c.title:'',text})))}))];}
const pageOf=p=>typeof p==='string'?{heading:'',text:p}:p;
function chips(list,active,attr){return `<div class="chip-row">${list.map(([id,title,icon])=>`<button class="chip ${active===id?'active':''}" ${attr}="${id}">${icon} ${esc(title)}</button>`).join('')}</div>`;}
function searchBar(id,value,placeholder){return `<label class="search-bar"><span aria-hidden="true">🔍</span><input id="${id}" type="search" value="${esc(value)}" placeholder="${placeholder}" aria-label="${placeholder}" autocomplete="off"></label>`;}
function musicScreen(){
 const q=musicQuery.trim().toLowerCase(),cats=Lib.music.categories,catTitle=id=>cats.find(c=>c.id===id)?.title||'';
 const songs=Lib.music.songs.filter(s=>(musicCategory==='all'||s.category===musicCategory)&&(!q||`${s.guess&&!revealedSongs.has(s.id)?'':s.title} ${s.artist} ${catTitle(s.category)}`.toLowerCase().includes(q)));
 const sections=cats.filter(c=>musicCategory==='all'||c.id===musicCategory).map(c=>{const list=songs.filter(s=>s.category===c.id);return list.length?`<section class="panel music-category"><div class="section-label"><h2>${c.icon} ${c.title}</h2><span class="pill">${list.length} songs</span></div><p class="muted"><b>Purpose:</b> ${c.purpose}<br><b>Activity:</b> ${c.activity} <button class="text-btn" data-say="${esc(c.activity)}" aria-label="Read the activity aloud">🔊</button></p>${list.map(songRow).join('')}</section>`:'';}).join('');
 return `<div class="content-narrow library-page">${heading('Music','Songs for memory, calm, happiness, thinking and comfort.',button('Back to activities','activities','outline small'))}
 ${searchBar('music-search',musicQuery,'Search songs, singers or categories')}
 ${q?`<p class="muted search-note">${songs.length} result${songs.length===1?'':'s'} in Memoraid · <a href="https://www.youtube.com/results?search_query=${encodeURIComponent(musicQuery.trim())}" target="_blank" rel="noopener">Search YouTube for “${esc(musicQuery.trim())}” ↗</a></p>`:''}
 ${chips([['all','All music','🎵'],...cats.map(c=>[c.id,c.title,c.icon])],musicCategory,'data-music-category')}
 ${sections||`<div class="panel">${empty('No songs in Memoraid match your search. Use the YouTube link above to search online.','🎵')}</div>`}
 <label class="field music-volume"><span>Music volume</span><input id="music-volume" type="range" min="0" max="100" value="${Math.round(calmingAudio.volume*100)}" aria-label="Music volume"></label>
 <div class="notice">Songs marked ↗ open on YouTube or Quran.com and need an internet connection. They are not stored in Memoraid, so they cannot be downloaded here. Memoraid’s own melodies and instrumentals can be downloaded.</div></div>`;
}
function songRow(s){
 const playing=(s.type==='file'&&activeTrack===s.id&&musicPlaying)||(s.type==='melody'&&activeMelody===s.id),hidden=s.guess&&!revealedSongs.has(s.id),title=hidden?'Guess this tune!':s.title;
 const play=s.type==='link'?`<a class="btn small" href="${esc(s.url)}" target="_blank" rel="noopener" aria-label="Listen to ${esc(title)} online">Listen ↗</a>`:`<button class="btn small ${playing?'outline':''}" ${s.type==='file'?`data-track="${s.id}"`:`data-melody="${s.id}"`} aria-label="${playing?'Pause':'Play'} ${esc(title)}">${playing?'Pause':'Play'}</button>`;
 const download=s.type==='file'?`<a class="btn outline small" href="${esc(s.src)}" download aria-label="Download ${esc(title)}">⬇ Download</a>`:s.type==='melody'?`<button class="btn outline small" data-download-melody="${s.id}" aria-label="Download ${esc(title)}">⬇ Download</button>`:'';
 return `<div class="row song-row"><div class="badge-icon">${s.type==='link'?'↗':'♪'}</div><div><b>${esc(title)}</b><small>${hidden?'Listen, then name the song':esc(s.artist)}</small></div><div class="end actions">${play}${hidden?`<button class="btn outline small" data-reveal-song="${s.id}">Show name</button>`:''}${download}</div></div>`;
}
function noteFreq(n){const m=/^([A-G]#?)(\d)$/.exec(n);return 440*2**((NOTE_INDEX[m[1]]+(Number(m[2])-4)*12)/12);}
function parseMelody(s){return s.notes.split(',').map(x=>{const [n,b]=x.trim().split(/\s+/);return {freq:noteFreq(n),beats:Number(b)};});}
function scheduleMelody(ctx,s,dest,start){
 const beat=60/s.tempo;let t=start;
 for(const {freq,beats} of parseMelody(s)){
  const dur=beats*beat,o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=freq;
  if(s.voice==='flute'){o.type='sine';const lfo=ctx.createOscillator(),depth=ctx.createGain();lfo.frequency.value=5;depth.gain.value=4;lfo.connect(depth).connect(o.frequency);lfo.start(t);lfo.stop(t+dur);g.gain.setValueAtTime(0.0001,t);g.gain.linearRampToValueAtTime(0.28,t+0.08);g.gain.setValueAtTime(0.28,t+dur*0.8);g.gain.linearRampToValueAtTime(0.0001,t+dur);}
  else{o.type='triangle';g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(0.4,t+0.02);g.gain.exponentialRampToValueAtTime(0.0001,t+Math.max(0.3,dur*0.95));}
  o.connect(g).connect(dest);o.start(t);o.stop(t+dur+0.05);t+=dur;
 }
 return t-start;
}
function stopMelody(){if(melodyStop)melodyStop();melodyStop=null;activeMelody='';}
function playMelodySong(id){
 const s=Lib.music.songs.find(x=>x.id===id);if(!s)return;if(activeMelody===id){stopMelody();render();return;}
 markActivity('music').catch(()=>{});
 stopMelody();if(musicPlaying){calmingAudio.pause();musicPlaying=false;}
 const C=window.AudioContext||window.webkitAudioContext;if(!C){toast('Playing melodies is not supported on this device.');return;}
 const ctx=new C(),master=ctx.createGain();master.gain.value=Math.max(0.05,calmingAudio.volume*2);master.connect(ctx.destination);
 const length=scheduleMelody(ctx,s,master,ctx.currentTime+0.1),timer=setTimeout(()=>{stopMelody();render();},length*1000+500);
 activeMelody=id;melodyStop=()=>{clearTimeout(timer);ctx.close().catch(()=>{});};render();
}
function wavBlob(buffer){
 const data=buffer.getChannelData(0),view=new DataView(new ArrayBuffer(44+data.length*2)),text=(o,s)=>[...s].forEach((c,i)=>view.setUint8(o+i,c.charCodeAt(0)));
 text(0,'RIFF');view.setUint32(4,36+data.length*2,true);text(8,'WAVE');text(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,buffer.sampleRate,true);view.setUint32(28,buffer.sampleRate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);text(36,'data');view.setUint32(40,data.length*2,true);
 for(let i=0;i<data.length;i++)view.setInt16(44+i*2,Math.max(-1,Math.min(1,data[i]))*32767,true);
 return new Blob([view],{type:'audio/wav'});
}
function saveFile(name,blob){if(window.MemoraidNativeSave){window.MemoraidNativeSave(name,blob);return;}const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);}
const fileName=title=>title.replace(/[^\w]+/g,'-').replace(/^-|-$/g,'');
async function downloadMelody(id){
 const s=Lib.music.songs.find(x=>x.id===id),O=window.OfflineAudioContext||window.webkitOfflineAudioContext;if(!s)return;if(!O)throw new Error('Downloading melodies is not supported on this device.');
 const rate=22050,seconds=parseMelody(s).reduce((sum,n)=>sum+n.beats*60/s.tempo,0)+1,ctx=new O(1,Math.ceil(rate*seconds),rate);
 scheduleMelody(ctx,s,ctx.destination,0.05);saveFile(fileName(s.title)+'.wav',wavBlob(await ctx.startRendering()));toast('Melody downloaded.');
}
function booksScreen(){
 if(selectedBook)return readerScreen();
 const q=bookQuery.trim().toLowerCase(),items=[...allBooks(),...Lib.quranLinks].filter(b=>(bookCategory==='all'||b.category===bookCategory)&&(!q||`${b.title} ${b.theme}`.toLowerCase().includes(q)));
 const sections=Lib.bookCategories.filter(c=>bookCategory==='all'||c.id===bookCategory).map(c=>{const list=items.filter(b=>b.category===c.id);return list.length?`<section class="wellness-section"><div class="section-label"><h2>${c.icon} ${c.title}</h2><span class="pill">${list.length}</span></div><p class="muted">${c.description}</p><div class="book-grid">${list.map(bookCard).join('')}</div></section>`:'';}).join('');
 return `<div class="content-narrow library-page">${heading('Books & Stories','Read or listen. Every story can be read aloud.',button('Back to activities','activities','outline small'))}
 ${searchBar('book-search',bookQuery,'Search stories and books')}
 ${chips([['all','All books','📚'],...Lib.bookCategories.map(c=>[c.id,c.title,c.icon])],bookCategory,'data-book-category')}
 ${sections||`<div class="panel">${empty('No books match your search.','📚')}</div>`}</div>`;
}
function bookCard(b){return `<article class="panel book-card"><div class="book-cover" aria-hidden="true">${b.icon}</div><h3>${esc(b.title)}</h3><p class="muted">${esc(b.theme)}</p>${b.url?`<small>Arabic text, translation and audio on Quran.com</small><a class="btn outline full" href="${esc(b.url)}" target="_blank" rel="noopener">Open on Quran.com ↗</a>`:`<small>${b.pages.length} pages · Read aloud available</small><button class="btn outline full" data-book="${b.id}">Read story</button>`}</article>`;}
function readerScreen(){
 const b=allBooks().find(x=>x.id===selectedBook);if(!b){selectedBook=null;return booksScreen();}
 const p=pageOf(b.pages[readerPage]),last=readerPage>=b.pages.length-1;
 return `<div class="content-narrow reader-page">${heading(esc(b.title),esc(b.author),button('Back to books','close-book','outline small'))}
 <div class="reader-meta">${b.icon} ${esc(b.title)} · Page ${readerPage+1} of ${b.pages.length}</div>
 <article class="reader-card reader-size-${readerSize}" aria-live="polite">${p.heading?`<h3>${esc(p.heading)}</h3>`:''}<p>${esc(p.text)}</p></article>
 <button class="btn full reader-main" data-action="${readerReading?'stop-reading':'read-aloud'}">${readerReading?'⏸ Stop reading':'▶ Read aloud'}</button>
 <div class="reader-grid"><button class="btn outline" data-page="${readerPage-1}" ${readerPage>0?'':'disabled'}>◀ Back</button>${last?button('Finish reading','finish-reading',''):`<button class="btn outline" data-page="${readerPage+1}">Next ▶</button>`}<button class="btn outline" data-action="text-size">Text size: ${READER_SIZES[readerSize]}</button><button class="btn outline" data-action="voice-speed">Voice: ${VOICE_SPEEDS[voiceSpeedIndex][0]}</button><button class="btn outline full-span" data-action="download-book">⬇ Download story</button></div>
 ${musicPlaying?`<div class="panel music-now"><span>Playing: ${esc(trackById(activeTrack)?.title)}</span>${button('Pause music','pause-music','outline small')}</div>`:''}</div>`;
}
function stopReading(){readerReading=false;readToken++;stopSpeaking();}
function readPage(){
 markActivity('read').catch(()=>{});
 const b=allBooks().find(x=>x.id===selectedBook);
 if(!b||!('speechSynthesis' in window)){readerReading=false;render();toast('Read aloud is not supported on this device.');return;}
 const token=++readToken,p=pageOf(b.pages[readerPage]),u=new SpeechSynthesisUtterance((p.heading?p.heading+'. ':'')+p.text);
 u.rate=VOICE_SPEEDS[voiceSpeedIndex][1]*0.9;
 u.onend=()=>{if(token!==readToken||!readerReading||selectedBook!==b.id)return;if(readerPage<b.pages.length-1){readerPage++;render();readPage();}else{readerReading=false;render();}};
 window.speechSynthesis.cancel();window.speechSynthesis.speak(u);
}
function downloadBook(){const b=allBooks().find(x=>x.id===selectedBook);if(!b)return;const text=[b.title,b.author,'',...b.pages.map((pg,i)=>{const p=pageOf(pg);return `Page ${i+1}\n${p.heading?p.heading+'\n':''}${p.text}\n`;})].join('\n');saveFile(fileName(b.title)+'.txt',new Blob([text],{type:'text/plain;charset=utf-8'}));toast('Story downloaded.');}
const trackById=id=>Lib.music.songs.find(item=>item.id===id&&item.type==='file');
async function toggleMusic(id){const track=trackById(id);if(!track)return;if(activeTrack===id&&musicPlaying){calmingAudio.pause();musicPlaying=false;}else{if(activeTrack!==id){calmingAudio.src=track.src;activeTrack=id;}await calmingAudio.play();musicPlaying=true;markActivity('music').catch(()=>{});}render();}
const WALK_GOAL=15;
const walkedToday=()=>(state.walks?.[day()]||[]).reduce((sum,w)=>sum+w.minutes,0);
const walkStartedAt=()=>Number(localStorage.getItem('memoraid.walkStart'))||0;
const stopwatch=ms=>{const t=Math.max(0,Math.floor(ms/1000));return `${String(Math.floor(t/60)).padStart(2,'0')}:${String(t%60).padStart(2,'0')}`;};
let walkTicker=null;
function logWalk(){
 const walks=state.walks?.[day()]||[],started=walkStartedAt();requestSteps(true);
 showModal(`<h2>Daily walk</h2><p class="muted">Walk for ${WALK_GOAL} minutes. Press Start when you set off and Stop when you finish.</p>
 <div class="walk-timer"><b id="walk-clock">${started?stopwatch(Date.now()-started):'00:00'}</b>${started?button('■ Stop walk','stop-walk','danger full'):button('▶ Start walk','start-walk','full')}</div>
 ${stepsToday!==null?`<p class="step-line" id="step-line">${stepsToday} steps today</p>`:''}
 <details><summary>Add a walk by hand</summary><form id="walk-form">${field('Walking time (minutes)','minutes','number','','required min="1" max="1440" step="1" inputmode="numeric" placeholder="e.g. 15"')}${field('Start time (optional)','time','time')}<div class="form-error" role="alert"></div><button class="btn full" type="submit">Save walk</button></form></details>
 ${walks.length?`<h3 style="margin-top:18px">Today’s walks · ${walkedToday()} minutes</h3>${walks.map(walk=>`<div class="row"><div><b>${walk.minutes} minutes</b><small>${walk.time?clock(walk.time):'Time not entered'}</small></div><button class="text-btn end" data-delete-walk="${walk.id}" aria-label="Remove ${walk.minutes} minute walk">Remove</button></div>`).join('')}`:''}`);
 clearInterval(walkTicker);
 if(started)walkTicker=setInterval(()=>{const clockText=$('#walk-clock');if(!clockText||!walkStartedAt()){clearInterval(walkTicker);return;}const elapsed=Date.now()-walkStartedAt();clockText.textContent=stopwatch(elapsed);if(elapsed>=WALK_GOAL*60000&&!notified.has('walk-goal')){notified.add('walk-goal');playAlarm();say(`Well done. You have walked for ${WALK_GOAL} minutes.`);}},1000);
}
function startWalk(){localStorage.setItem('memoraid.walkStart',String(Date.now()));notified.delete('walk-goal');hideModal();logWalk();say('Your walk has started.');}
async function stopWalk(){
 const started=walkStartedAt();if(!started)return;
 const minutes=Math.min(1440,Math.max(1,Math.round((Date.now()-started)/60000)));
 await api('walk',{minutes,time:Med.localNow(new Date(started)).time});localStorage.removeItem('memoraid.walkStart');clearInterval(walkTicker);
 await refresh();hideModal();render();toast(`Well done. You walked ${minutes} minute${minutes===1?'':'s'}.`);say(`Well done. You walked ${minutes} minutes.`);
}
function nudgeWalk(now){
 const walk=Routine.items(state).find(r=>r.id==='walk'&&r.enabled);if(!walk||walkStartedAt()||walkedToday()>=WALK_GOAL)return false;
 const late=Med.minutes(now.time)-Med.minutes(walk.time);if(late<0||late>=60||beforeStart(walk.time,now)&&late>=15)return false;
 const key=`${now.date}|walk|${Math.floor(late/15)}`;
 if(notified.has(key)||(snoozedDoses.get(key)||0)>Date.now())return false;
 notified.add(key);
 showModal(`<div class="center med-reminder"><span class="eyebrow">WALK TIME</span><div class="reminder-big-icon">🚶</div><h2>Time for a ${WALK_GOAL} minute walk</h2><p class="muted">I will remind you again in 15 minutes until you have walked.</p><div class="actions"><button class="btn full" data-action="start-walk">▶ Start walk</button><button class="btn outline full" data-action="close-modal">Later</button></div></div>`);
 playAlarm();if(state.settings.voiceReminders!==false)say(`It is time for your ${WALK_GOAL} minute walk.`);
 return true;
}

function patientPicker(){return user.role==='caregiver'&&patients.length?`<label class="field"><span>Patient</span><select id="patient-picker">${patients.map(p=>`<option value="${p.user.id}" ${p.user.id===selectedPatient?'selected':''}>${esc(p.user.name)}</option>`).join('')}</select></label>`:'';}
const Med=window.MemoraidMedicine;
let medTab='today',medPhotoId='',medPhotoPreview='',prescriptionData='',prescriptionPreview='',reminderKey='';
const snoozedDoses=new Map();
const MED_TABS=[['today','Today'],['week','Week'],['list','Medicines'],['history','History'],['prescriptions','Prescriptions'],['doctor','Doctor']];
const medImg=(id,alt,cls='med-photo')=>id?`<img class="${cls}" src="/api/image?id=${encodeURIComponent(id)}" alt="${esc(alt)}" loading="lazy">`:`<div class="${cls} med-photo-empty" aria-hidden="true">💊</div>`;
const mealText=m=>Med.MEALS[m.meal]||'';
const medStatus=st=>`<span class="pill med-${st}">${{taken:'✓ Taken',missed:'✗ Missed',pending:'• Pending'}[st]}</span>`;
const timeOf=iso=>iso&&iso.length>16?new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Karachi',hour:'numeric',minute:'2-digit'}).format(new Date(iso)):'';
const longDate=d=>new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
const daysUntil=d=>Math.round((Date.parse(d+'T00:00:00Z')-Date.parse(Med.localNow().date+'T00:00:00Z'))/86400000);
const drugInfoLink=name=>`https://vsearch.nlm.nih.gov/vivisimo/cgi-bin/query-meta?v%3Aproject=medlineplus&v%3Asources=medlineplus-bundle&query=${encodeURIComponent(name)}`;
const telLink=(label,number)=>number?`<a class="btn outline small" href="tel:${esc(number)}">📞 ${esc(label)}</a>`:'';

function medicineScreen(){
 const s=current(),now=Med.localNow();
 if(!s)return `<div class="content-narrow">${heading('Medicine','Reminders, schedule and records.')}${patientPicker()}${empty('Link a patient to manage their reminders.')}</div>`;
 s.medicines||=[];const c=Med.completion(s.medicines,now.date,now),tabView=({today:medToday,week:medWeek,list:medList,history:medHistory,prescriptions:medPrescriptions,doctor:medDoctor})[medTab]||medToday;
 return `<div class="content-narrow medicine-page">${heading('Medicine',`Today, ${longDate(now.date)}`,button('+ Add medicine','add-medicine','small'))}${patientPicker()}
 <section class="panel med-summary"><div><span class="eyebrow">DAILY COMPLETION</span><h2>${c.total?`${c.taken} of ${c.total} doses taken`:'No doses scheduled today'}</h2><small>${c.missed} missed · ${c.pending} pending</small></div>${c.total?`<div class="med-progress" role="img" aria-label="${c.percent}% of today's doses taken"><div style="width:${c.percent}%"></div></div><b class="med-percent">${c.percent}%</b>`:''}</section>
 ${medNotices(s,now)}
 <div class="seg med-tabs">${MED_TABS.map(([id,label])=>`<button data-med-tab="${id}" class="${medTab===id?'active':''}">${label}</button>`).join('')}</div>
 ${tabView(s,now)}
 ${medContacts(s)}
 ${user.role==='patient'?`<section class="panel"><h3>Reminder settings</h3><label class="research-consent"><input type="checkbox" id="voice-setting" ${state.settings.voiceReminders!==false?'checked':''}><span>Speak the medicine name and dosage aloud 5 minutes before and at reminder time</span></label>${button('Enable notifications','enable-notifications','outline full')}</section>`:''}
 <div class="notice">Reminders, alarms and spoken reminders work while Memoraid is open. This app does not prescribe medicines or doses. Follow your doctor's instructions.</div></div>`;
}
function medNotices(s,now){
 const notes=[];
 for(const m of s.medicines){
  if(Med.lowStock(m))notes.push(`<div class="notice med-warning"><b>Low stock:</b> ${esc(m.name)} has ${m.quantity} left. Arrange a refill.</div>`);
  if(m.refillDate&&daysUntil(m.refillDate)<=3)notes.push(`<div class="notice"><b>Refill:</b> ${esc(m.name)} by ${longDate(m.refillDate)}.</div>`);
  if(m.renewalDate&&daysUntil(m.renewalDate)<=7)notes.push(`<div class="notice"><b>Prescription renewal:</b> ${esc(m.name)} by ${longDate(m.renewalDate)}.</div>`);
 }
 const appt=s.doctor?.nextAppointment;if(appt&&daysUntil(appt.slice(0,10))>=0&&daysUntil(appt.slice(0,10))<=3)notes.push(`<div class="notice"><b>Doctor appointment:</b> ${esc(s.doctor.name||'Doctor')} on ${longDate(appt.slice(0,10))} at ${clock(appt.slice(11,16))}.</div>`);
 const names=Med.activeNames(s.medicines,now.date),reviewed=s.interactionReview&&JSON.stringify(s.interactionReview.names)===JSON.stringify(names);
 if(names.length>1)notes.push(reviewed?`<div class="notice med-ok">✓ This medicine combination was reviewed by a pharmacist or doctor (recorded by ${esc(s.interactionReview.by)} on ${new Date(s.interactionReview.at).toLocaleDateString('en-US',{timeZone:'Asia/Karachi'})}).</div>`:`<div class="notice med-warning"><b>Possible interaction check needed.</b> ${names.length} medicines are taken together. Ask a pharmacist or doctor to review this combination for interactions. Memoraid cannot check interactions itself.<div class="actions" style="margin-top:10px">${button('Mark as reviewed by pharmacist/doctor','med-review','outline small')}</div></div>`);
 return notes.join('');
}
function doseRow(d){
 const m=d.medicine,taken=d.status==='taken';
 return `<div class="row med-dose">${medImg(m.imageId,m.name)}<div><b>${esc(m.name)}</b><small>${esc(m.dose)}${m.dose?' · ':''}${clock(d.time)}${mealText(m)?' · '+esc(mealText(m)):''}</small><div>${medStatus(d.status)}${taken&&timeOf(d.takenAt)?` <small>at ${timeOf(d.takenAt)}</small>`:''}</div></div><div class="end actions">${user.role==='patient'?`<button class="btn small ${taken?'outline':''}" data-medicine="${m.id}" data-time="${d.time}">${taken?'Undo':'Taken'}</button><button class="text-btn" data-speak-medicine="${m.id}" aria-label="Read ${esc(m.name)} aloud">🔊</button>`:''}</div></div>`;
}
function medToday(s,now){
 const doses=Med.dosesOn(s.medicines,now.date,now);
 if(!doses.length)return `<div class="panel">${empty(s.medicines.length?'No doses scheduled today.':'No medicines added. Add your prescribed medicine and schedule.','💊')}</div>`;
 return [['Morning','🌅'],['Afternoon','☀️'],['Night','🌙']].map(([slot,ic])=>{const list=doses.filter(d=>d.slot===slot);return list.length?`<section class="panel"><h3>${ic} ${slot}</h3>${list.map(doseRow).join('')}</section>`:'';}).join('');
}
function medWeek(s,now){
 const start=Med.addDays(now.date,-Med.weekday(now.date)),dates=Array.from({length:7},(_,i)=>Med.addDays(start,i)),rows=s.medicines.flatMap(m=>Med.times(m).map(t=>({m,t})));
 if(!rows.length)return `<div class="panel">${empty('No medicines added yet.','📅')}</div>`;
 return `<section class="panel"><h3>Weekly schedule</h3><div class="table-scroll"><table class="med-week"><thead><tr><th>Medicine</th>${dates.map(d=>`<th class="${d===now.date?'today':''}">${Med.DAY_NAMES[Med.weekday(d)]}<br><small>${Number(d.slice(8))}</small></th>`).join('')}</tr></thead><tbody>${rows.map(({m,t})=>`<tr><td><b>${esc(m.name)}</b><br><small>${clock(t)}${mealText(m)?' · '+esc(mealText(m)):''}</small></td>${dates.map(d=>{if(!Med.scheduledOn(m,d))return '<td class="off">–</td>';const st=d>now.date?'upcoming':Med.status(m,d,t,now);return `<td class="med-${st}" title="${st}">${{taken:'✓',missed:'✗',pending:'•',upcoming:'○'}[st]}</td>`;}).join('')}</tr>`).join('')}</tbody></table></div><small>✓ taken · ✗ missed · • due today · ○ upcoming · – not scheduled</small></section>`;
}
function medList(s){
 if(!s.medicines.length)return `<div class="panel">${empty('No medicines added. Add your prescribed medicine and schedule.','💊')}</div>`;
 return s.medicines.map(m=>`<article class="panel med-card"><div class="med-card-head">${medImg(m.imageId,m.name,'med-photo large')}<div><h3>${esc(m.name)}</h3><p>${esc(m.dose||'Dosage not entered')}${m.purpose?` · <b>For:</b> ${esc(m.purpose)}`:''}</p><small>${Med.times(m).map(clock).join(', ')} · ${Med.days(m).length===7?'Every day':Med.days(m).map(d=>Med.DAY_NAMES[d]).join(', ')}${mealText(m)?' · '+esc(mealText(m)):''}</small><br><small>${m.startDate?'From '+longDate(m.startDate):'Started '+(m.createdAt?new Date(m.createdAt).toLocaleDateString('en-US',{timeZone:'Asia/Karachi'}):'')}${m.endDate?' until '+longDate(m.endDate):' · no end date'}</small></div></div>
  ${m.instructions?`<p><b>Doctor's instructions:</b> ${esc(m.instructions)}</p>`:''}${m.sideEffects?`<p><b>Possible side effects (from leaflet/doctor):</b> ${esc(m.sideEffects)}</p>`:''}
  <p class="muted">${Number.isFinite(m.quantity)?`<b>${m.quantity}</b> left · ${m.perDose??1} per dose · alert at ${m.lowStock??5}`:'Stock not tracked'}${m.refillDate?` · refill by ${longDate(m.refillDate)}`:''}${m.renewalDate?` · renew prescription by ${longDate(m.renewalDate)}`:''}</p>
  <div class="actions"><a class="btn outline small" href="${drugInfoLink(m.name)}" target="_blank" rel="noopener">Verified drug information (MedlinePlus) ↗</a><button class="btn outline small" data-edit-medicine="${m.id}">Edit</button><button class="btn outline small danger-text" data-delete-medicine="${m.id}" aria-label="Delete ${esc(m.name)}">Delete</button></div></article>`).join('');
}
function medHistory(s,now){
 const rows=Array.from({length:14},(_,i)=>Med.addDays(now.date,-i)).map(d=>({d,c:Med.completion(s.medicines,d,now),missed:Med.dosesOn(s.medicines,d,now).filter(x=>x.status==='missed')})).filter(r=>r.c.total);
 if(!rows.length)return `<div class="panel">${empty('Medicine history will appear here.','📋')}</div>`;
 return `<section class="panel"><h3>Medicine history · last 14 days</h3><div class="table-scroll"><table><thead><tr><th>Date</th><th>Taken</th><th>Missed</th><th>Completion</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${longDate(r.d)}</td><td>${r.c.taken}/${r.c.total}</td><td>${r.missed.length?r.missed.map(x=>`${esc(x.medicine.name)} ${clock(x.time)}`).join(', '):'—'}</td><td>${r.c.percent}%</td></tr>`).join('')}</tbody></table></div></section>`;
}
function medPrescriptions(s){
 const list=(s.prescriptions||[]).slice().reverse();
 return `<section class="panel"><h3>Upload a prescription</h3><p class="muted">Take a photo with the camera or choose one from the gallery.</p><form id="prescription-form"><div class="actions"><label class="btn outline small file-btn">📷 Take photo<input type="file" accept="image/*" capture="environment" data-prescription-file hidden></label><label class="btn outline small file-btn">🖼️ Choose from gallery<input type="file" accept="image/jpeg,image/png,image/webp" data-prescription-file hidden></label></div>${prescriptionPreview?`<div class="mri-preview"><img src="${prescriptionPreview}" alt="Selected prescription"></div>`:''}${field('Note (optional)','note','text','','maxlength="200" placeholder="e.g. Dr. Ahmed, November visit"')}<div class="form-error" role="alert"></div><button class="btn full" type="submit" ${prescriptionData?'':'disabled'}>Save prescription</button></form></section>
 <section class="panel"><h3>Saved prescriptions</h3>${list.length?`<div class="prescription-grid">${list.map(p=>`<figure class="prescription-card"><a href="/api/image?id=${encodeURIComponent(p.imageId)}" target="_blank" rel="noopener">${medImg(p.imageId,'Prescription','prescription-thumb')}</a><figcaption><b>${esc(p.note||'Prescription')}</b><small>${new Date(p.at).toLocaleDateString('en-US',{timeZone:'Asia/Karachi'})} · ${esc(p.by)}</small><button class="text-btn" data-delete-prescription="${p.id}">Remove</button></figcaption></figure>`).join('')}</div>`:empty('No prescriptions uploaded yet.','📄')}</section>`;
}
function medDoctor(s){
 const d=s.doctor||{};
 return `<section class="panel"><h3>Doctor information</h3>${d.name||d.phone?`<p><b>${esc(d.name||'Doctor')}</b>${d.clinic?`<br>${esc(d.clinic)}`:''}${d.phone?`<br>${esc(d.phone)}`:''}${d.nextAppointment?`<br>Next appointment: <b>${longDate(d.nextAppointment.slice(0,10))} at ${clock(d.nextAppointment.slice(11,16))}</b>`:''}</p><div class="actions">${telLink('Call doctor',d.phone)}</div>`:'<p class="muted">Add the doctor\'s name, contact and next appointment.</p>'}
 <form id="doctor-form">${field('Doctor name','name','text',d.name||'','maxlength="120"')}${field('Clinic or hospital','clinic','text',d.clinic||'','maxlength="160"')}${phoneField('Doctor phone','phone',d.phone||'')}${field('Next appointment','nextAppointment','datetime-local',d.nextAppointment||'')}<div class="form-error" role="alert"></div><button class="btn full" type="submit">Save doctor information</button></form></section>`;
}
function medContacts(s){
 const p=currentUser(),d=s.doctor||{},links=user.role==='patient'?[telLink('Emergency contact',user.emergency),...caregivers.filter(c=>c.phone).map(c=>telLink('Caregiver '+c.name,c.phone)),telLink('Doctor',d.phone)]:[telLink('Call '+(p?.name||'patient'),p?.phone),telLink('Patient emergency contact',p?.emergency),telLink('Doctor',d.phone)];
 const shown=links.filter(Boolean);
 return `<section class="panel"><h3>Emergency contact</h3>${shown.length?`<div class="actions">${shown.join('')}</div>`:'<p class="muted">Add phone numbers in Profile or Doctor information to call quickly from here.</p>'}${user.role==='patient'?`<small style="display:block;margin-top:10px">In an emergency, shake your phone to open SOS.</small>`:''}</section>`;
}
function addMedicine(m=null){
 medPhotoId=m?.imageId||'';medPhotoPreview='';
 const times=m?Med.times(m):['08:00'],days=m?Med.days(m):[0,1,2,3,4,5,6],v=(k,f='')=>m?.[k]??f;
 showModal(`<h2>${m?'Edit medicine':'Add medicine'}</h2><p class="muted">Enter the schedule prescribed for ${esc(currentUser()?.name)}.</p><form id="medicine-form" class="med-form">${m?`<input type="hidden" name="id" value="${m.id}">`:''}
 ${field('Medicine Name','name','text',v('name'),'required maxlength="120"')}${field('Dosage (as prescribed)','dose','text',v('dose'),'placeholder="e.g. 1 tablet" maxlength="80"')}${field('Purpose of medicine','purpose','text',v('purpose'),'placeholder="e.g. Blood pressure" maxlength="200"')}
 <fieldset class="mri-optional"><legend>Reminder times</legend>${field('Reminder Time','time','time',times[0]||'08:00','required')}${field('Second time (optional, e.g. afternoon)','time2','time',times[1]||'')}${field('Third time (optional, e.g. night)','time3','time',times[2]||'')}
 <div class="day-picks" role="group" aria-label="Days of the week">${Med.DAY_NAMES.map((n,i)=>`<label><input type="checkbox" name="day" value="${i}" ${days.includes(i)?'checked':''}>${n}</label>`).join('')}</div></fieldset>
 <label class="field"><span>Meal instruction</span><select name="meal">${Object.entries({any:'No meal instruction',before:'Before meal',after:'After meal',with:'With meal'}).map(([k,l])=>`<option value="${k}" ${v('meal','any')===k?'selected':''}>${l}</option>`).join('')}</select></label>
 <div class="form-grid">${field('Start date','startDate','date',v('startDate'))}${field('End date (optional)','endDate','date',v('endDate'))}</div>
 <label class="field"><span>Doctor's instructions</span><textarea name="instructions" maxlength="400" rows="2">${esc(v('instructions'))}</textarea></label>
 <label class="field"><span>Possible side effects (from the leaflet or doctor)</span><textarea name="sideEffects" maxlength="400" rows="2">${esc(v('sideEffects'))}</textarea></label>
 <fieldset class="mri-optional"><legend>Stock and refill</legend><div class="form-grid">${field('Remaining quantity','quantity','number',v('quantity'),'min="0" step="1"')}${field('Amount per dose','perDose','number',v('perDose',1),'min="0.25" step="0.25"')}${field('Low-stock alert at','lowStock','number',v('lowStock',5),'min="0" step="1"')}${field('Refill date','refillDate','date',v('refillDate'))}${field('Prescription renewal date','renewalDate','date',v('renewalDate'))}</div></fieldset>
 <label class="field"><span>Medicine photo (optional)</span><input type="file" id="medicine-photo" accept="image/*"></label><div id="medicine-photo-preview">${medPhotoId?medImg(medPhotoId,'Medicine photo','med-photo large'):''}</div>
 <div class="form-error" role="alert"></div><button class="btn full">${m?'Save changes':'Save reminder'}</button></form>`);
}
async function readImage(file,max){
 if(!file)return '';if(!/^image\/(jpeg|png|webp)$/.test(file.type))throw new Error('Choose a JPEG, PNG, or WebP photo.');if(file.size>20*1024*1024)throw new Error('Choose a photo smaller than 20 MB.');
 const source=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('This photo could not be read.'));reader.readAsDataURL(file);});
 const image=await new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(new Error('This photo could not be read.'));i.src=source;});
 const scale=Math.min(1,max/Math.max(image.naturalWidth||1,image.naturalHeight||1)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
 canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);return canvas.toDataURL('image/jpeg',0.82);
}
async function uploadImage(data){return (await api('image',{data,patient:selectedPatient})).id;}
function playAlarm(){try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;const ctx=new C();[0,0.6,1.2].forEach(t=>{const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=880;g.gain.setValueAtTime(0.0001,ctx.currentTime+t);g.gain.exponentialRampToValueAtTime(0.35,ctx.currentTime+t+0.03);g.gain.exponentialRampToValueAtTime(0.0001,ctx.currentTime+t+0.4);o.connect(g).connect(ctx.destination);o.start(ctx.currentTime+t);o.stop(ctx.currentTime+t+0.45);});setTimeout(()=>ctx.close(),2500);}catch{}}
function speakMedicine(m,early=false){if(!m)return false;return say([early?'Your medicine time is in 5 minutes.':'It is time for your medicine.',`${m.name}.`,m.dose?`Dosage: ${m.dose}.`:'',Med.MEALS[m.meal]?Med.MEALS[m.meal]+'.':''].filter(Boolean).join(' '));}
function showMedicineReminder(d){
 const m=d.medicine;reminderKey=`${Med.localNow().date}|${m.id}|${d.time}`;
 showModal(`<div class="center med-reminder"><span class="eyebrow">MEDICINE REMINDER · ${clock(d.time)}</span>${medImg(m.imageId,m.name,'med-photo large')}<h2>${esc(m.name)}</h2><p>${esc(m.dose||'')}${mealText(m)?' · '+esc(mealText(m)):''}</p>${m.instructions?`<p class="muted">${esc(m.instructions)}</p>`:''}<div class="actions"><button class="btn full" data-medicine="${m.id}" data-time="${d.time}">✓ I have taken it</button><button class="btn outline full" data-snooze="${reminderKey}">Snooze 10 minutes</button><button class="btn outline full" data-speak-medicine="${m.id}">🔊 Repeat aloud</button></div></div>`);
 playAlarm();if(state.settings.voiceReminders!==false)speakMedicine(m);
 if(state.settings.notifications&&'Notification' in window&&Notification.permission==='granted')new Notification('Memoraid medicine reminder',{body:`${m.name} ${m.dose||''}`.trim(),icon:'/memoraid-mark-192.png'});
}
// No reminder pop-ups during the test or before the first one, so a new account starts quietly.
const popupsAllowed=()=>user?.role==='patient'&&!$('#modal').open&&!TEST_VIEWS.includes(view)&&state.tests.length>0;
// Reminders from earlier than the first time this phone saw the account are not replayed.
function beforeStart(time,now){
 const key='memoraid.since.'+user.id;let since=localStorage.getItem(key);
 if(!since){since=`${now.date} ${now.time}`;localStorage.setItem(key,since);}
 const [startDate,startTime]=since.split(' ');return startDate===now.date&&time<startTime;
}
function checkMedicineReminders(){
 if(!popupsAllowed())return;
 const now=Med.localNow();
 for(const d of Med.dosesOn(state.medicines,now.date,now)){
  if(beforeStart(d.time,now))continue;
  const key=`${now.date}|${d.medicine.id}|${d.time}`,late=Med.minutes(now.time)-Med.minutes(d.time);
  if(d.status==='pending'&&late>=-5&&late<0&&!notified.has('pre|'+key)){notified.add('pre|'+key);toast(`In 5 minutes: ${d.medicine.name}${d.medicine.dose?' · '+d.medicine.dose:''}`);playAlarm();if(state.settings.voiceReminders!==false)speakMedicine(d.medicine,true);continue;}
  if(d.status!=='pending'||late<0||late>120||notified.has(key)||(snoozedDoses.get(key)||0)>Date.now())continue;
  notified.add(key);showMedicineReminder(d);return;
 }
}
// ---- Patient photo ----
const Routine=window.MemoraidRoutine;
function avatar(name,photoId='',cls=''){return photoId?`<img class="avatar photo ${cls}" src="/api/image?id=${encodeURIComponent(photoId)}" alt="Photo of ${esc(name)}">`:`<div class="avatar ${cls}" aria-hidden="true">${esc(String(name||'?').charAt(0))}</div>`;}
function photoPicker(name,photoId){return `<button type="button" class="photo-picker" data-action="photo-menu" aria-label="${photoId?'Change or remove':'Add'} photo of ${esc(name)}">${avatar(name,photoId,'large')}</button>`;}
function photoMenu(){
 const photoId=current()?.photoId;
 showModal(`<h2>Photo</h2><div class="actions column"><label class="btn full file-btn">${photoId?'Choose a new photo':'Add a photo'}<input type="file" accept="image/jpeg,image/png,image/webp" data-patient-photo hidden></label>${photoId?button('Remove photo','remove-photo','outline full'):''}</div>`);
}
// ---- Daily reminders: namaz, meals, health ----
const ROUTINE_STATUS={done:['✓ Done','med-ok'],due:['Due now','due'],missed:['Missed','missed'],upcoming:['Upcoming','']};
const isPressure=r=>r.id==='bp'||/blood pressure/i.test(r.name);
function routineAction(r,s,now,st){
 if(user.role!=='patient')return '';
 if(st==='done')return `<button class="btn small outline" data-routine-done="${esc(r.id)}">Undo</button>`;
 if(!Routine.open(r,s,now))return `<span class="locked" title="Only at its time">🔒</span>`;
 if(isPressure(r))return `<button class="btn small" data-nav="vitals">Enter reading</button>`;
 return `<button class="btn small" data-routine-done="${esc(r.id)}">Mark done</button>`;
}
function routineRow(r,s,now){
 const st=Routine.status(r,s,now),[label,cls]=ROUTINE_STATUS[st];
 return `<div class="row routine-row ${st}"><div class="badge-icon">${Routine.KINDS[r.kind].icon}</div><div><b>${esc(r.name)}</b><small>${clock(r.time)} <span class="status-pill ${cls}">${label}</span></small></div><div class="end actions">${routineAction(r,s,now,st)}</div></div>`;
}
function remindersScreen(){
 const s=current();
 if(!s)return `<div class="content-narrow">${heading('Reminders','Daily reminders for your loved one.')}<div class="panel">${empty('Link a patient to see their reminders.','⏰')}${button('Link a patient','link-patient','full')}</div></div>`;
 const now=Med.localNow(),items=Routine.items(s),on=items.filter(r=>r.enabled),off=items.length-on.length,med=Med.completion(s.medicines||[],now.date,now),done=on.filter(r=>Routine.status(r,s,now)==='done').length,next=on.find(r=>['due','upcoming'].includes(Routine.status(r,s,now)));
 const section=kind=>{const list=on.filter(r=>r.kind===kind),k=Routine.KINDS[kind];return `<section class="panel"><div class="panel-head"><h3>${k.icon} ${k.label}</h3><small>${list.filter(r=>Routine.status(r,s,now)==='done').length}/${list.length} done</small></div>${list.length?list.map(r=>routineRow(r,s,now)).join(''):`<p class="muted">No ${k.label.toLowerCase()} reminders turned on.</p>`}</section>`;};
 return `<div class="content-narrow reminders-page">${heading('Reminders',`Today, ${longDate(now.date)}`,`<div class="heading-actions">${button('+ Add reminder','add-reminder','small')}${button('✎ Edit','edit-routine','outline small')}</div>`)}${patientPicker()}
 <section class="panel reminder-summary"><span class="eyebrow">NEXT REMINDER</span><h2>${next?`${Routine.KINDS[next.kind].icon} ${esc(next.name)} · ${clock(next.time)}`:'All done for today 🌙'}</h2><p class="muted">${done} of ${on.length} daily reminders done today.</p></section>
 ${phoneReminderPanel()}
 <button class="panel reminder-medicine" data-nav="vitals"><span class="badge-icon">🩺</span><span><b>Blood pressure</b><small>${s.vitals?.length?`Last: ${s.vitals.at(-1).systolic}/${s.vitals.at(-1).diastolic} on ${date(s.vitals.at(-1).at)}`:'No readings yet'}</small></span><span class="end">Open →</span></button>
 <button class="panel reminder-medicine" data-nav="medicine"><span class="badge-icon">💊</span><span><b>Medicine</b><small>${med.total?`${med.taken} of ${med.total} doses taken today${med.missed?` · ${med.missed} missed`:''}`:'No doses scheduled today'}</small></span><span class="end">Open →</span></button>
 ${['namaz','meal','health','other'].filter(k=>k!=='other'||on.some(r=>r.kind==='other')).map(section).join('')}
 <div class="notice">Namaz times start with typical Karachi times. Tap “Edit” to match your local mosque timetable.${off?` ${off} reminder${off===1?' is':'s are'} turned off.`:''}${phoneReminders()?'':' In a web browser, reminders sound only while Memoraid is open.'}</div></div>`;
}
function editRoutine(){
 const s=current();if(!s)return;
 const row=r=>`<div class="routine-edit ${['health','other'].includes(r.kind)?'editable':''}" data-routine-row data-id="${esc(r.id)}" data-kind="${r.kind}"><input type="checkbox" data-field="enabled" ${r.enabled?'checked':''} aria-label="Turn on ${esc(r.name)}">${['health','other'].includes(r.kind)?`<input type="text" class="routine-name" data-field="name" value="${esc(r.name)}" maxlength="80" required aria-label="Reminder name"><button type="button" class="text-btn" data-remove-routine aria-label="Remove ${esc(r.name)}">✕</button>`:`<b class="routine-name">${esc(r.name)}<input type="hidden" data-field="name" value="${esc(r.name)}"></b>`}<input type="time" data-field="time" value="${r.time}" required aria-label="${esc(r.name)} time"></div>`;
 const rows=Object.entries(Routine.KINDS).map(([kind,k])=>`<h3 class="routine-group">${k.icon} ${k.label}</h3>${Routine.items(s).filter(r=>r.kind===kind).map(row).join('')}`).join('');
 showModal(`<h2>Edit reminders</h2><p class="muted">Turn reminders on or off and set their times for ${esc(currentUser()?.name||'')}.</p><form id="routine-form"><div class="routine-list">${rows}</div>
 <fieldset class="mri-optional"><legend>Add a health reminder</legend><div class="form-grid">${field('Reminder','newName','text','','maxlength="80" placeholder="e.g. Check blood sugar"')}${field('Time','newTime','time','')}</div></fieldset>
 <div class="form-error" role="alert"></div><button class="btn full" type="submit">Save reminders</button></form>`);
}
function speakRoutine(r){if(!r)return false;return say(routineSpeech(r));}
function showRoutineReminder(r,key){
 const k=Routine.KINDS[r.kind];
 showModal(`<div class="center med-reminder"><span class="eyebrow">${k.label.toUpperCase()} REMINDER · ${clock(r.time)}</span><div class="reminder-big-icon">${k.icon}</div><h2>${esc(r.name)}</h2><p class="muted">${r.kind==='namaz'?'It is time for prayer.':r.kind==='meal'?'It is time to eat.':'Time for your health reminder.'}</p><div class="actions">${isPressure(r)?'<button class="btn full" data-nav="vitals">Enter my reading</button>':`<button class="btn full" data-routine-done="${esc(r.id)}">✓ Done</button>`}<button class="btn outline full" data-snooze="${key}">Snooze 10 minutes</button><button class="btn outline full" data-speak-routine="${esc(r.id)}">🔊 Repeat aloud</button></div></div>`);
 playAlarm();if(state.settings.voiceReminders!==false)speakRoutine(r);
 if(state.settings.notifications&&'Notification' in window&&Notification.permission==='granted')new Notification(`Memoraid ${k.label.toLowerCase()} reminder`,{body:r.name,icon:'/memoraid-mark-192.png'});
}
function checkRoutineReminders(){
 if(!popupsAllowed())return;
 const now=Med.localNow();
 if(nudgeWalk(now))return;
 for(const r of Routine.items(state)){
  if(r.id==='walk'||!r.enabled||Routine.status(r,state,now)!=='due'||beforeStart(r.time,now))continue;
  const key=`${now.date}|routine|${r.id}`;
  if(notified.has(key)||(snoozedDoses.get(key)||0)>Date.now())continue;
  notified.add(key);showRoutineReminder(r,key);return;
 }
}
// Android app, caregiver: keep watching for the patient's SOS while Memoraid is closed.
let watching=null;
function syncWatch(){
 if(!window.MemoraidWatch)return;
 const on=user?.role==='caregiver';if(on===watching)return;watching=on;window.MemoraidWatch.postMessage(on?'on':'off');
}
// ---- Phone reminders while the app is closed (Android app only) ----
const phoneReminders=()=>window.MemoraidNativeReminders;
const phoneRemindersOn=()=>localStorage.getItem('memoraid.phoneReminders')==='on';
let lastPhoneSync='';
function routineSpeech(r){return r.kind==='namaz'?`It is time for ${r.name} prayer.`:r.kind==='meal'?`It is time for ${r.name}.`:`Reminder: ${r.name}.`;}
function medicineSpeech(m){return ['It is time for your medicine.',`${m.name}.`,m.dose?`Dosage: ${m.dose}.`:'',Med.MEALS[m.meal]?Med.MEALS[m.meal]+'.':''].filter(Boolean).join(' ');}
// Everything the phone should announce. Today's done namaz/meals and taken doses are skipped.
function phoneReminderItems(){
 if(user?.role!=='patient'||!state)return [];
 const now=Med.localNow(),done=Routine.doneOn(state,now.date),taken=new Set(Med.dosesOn(state.medicines||[],now.date,now).filter(d=>d.status==='taken').map(d=>d.medicine.id+'|'+d.time));
 const routine=Routine.items(state).filter(r=>r.enabled).map(r=>({id:'r-'+r.id,title:`${Routine.KINDS[r.kind].label} reminder`,body:`${r.name} · ${clock(r.time)}`,speech:routineSpeech(r),time:r.time,days:[0,1,2,3,4,5,6],start:'',end:'',skip:done[r.id]?now.date:''}));
 const meds=(state.medicines||[]).flatMap(m=>Med.times(m).map(t=>({id:`m-${m.id}-${t}`,title:'Medicine reminder',body:`${m.name}${m.dose?' · '+m.dose:''} · ${clock(t)}`,speech:medicineSpeech(m),time:t,days:Med.days(m),start:m.startDate||'',end:m.endDate||'',skip:taken.has(m.id+'|'+t)?now.date:''})));
 // Repeat the walk reminder every 15 minutes for an hour, until it has been done.
 const walk=Routine.items(state).find(r=>r.id==='walk'&&r.enabled),again=walk?[15,30,45].map(extra=>{const t=Med.minutes(walk.time)+extra;return {id:'r-walk-'+extra,title:'Walk reminder',body:'Time for your 15 minute walk',speech:'It is time for your 15 minute walk.',time:`${String(Math.floor(t/60)%24).padStart(2,'0')}:${String(t%60).padStart(2,'0')}`,days:[0,1,2,3,4,5,6],start:'',end:'',skip:walkedToday()>=15||done.walk?now.date:''};}):[];
 return [...routine,...again,...meds];
}
function syncPhoneReminders(force=false){
 const n=phoneReminders();if(!n)return;
 const on=Boolean(user&&user.role==='patient'&&phoneRemindersOn()),payload={enabled:on,items:on?phoneReminderItems():[]};
 const text=JSON.stringify(payload);if(!force&&text===lastPhoneSync)return;lastPhoneSync=text;n.send('sync',payload);
}
function phoneReminderPanel(){
 if(user.role!=='patient')return '';
 const n=phoneReminders();
 if(!n)return `<section class="panel"><h3>📱 Phone reminders</h3><p class="muted" style="margin:0">Install the Memoraid Android app to hear reminders spoken aloud even when the app is closed.</p></section>`;
 const on=phoneRemindersOn(),st=n.status||{};
 return `<section class="panel phone-reminders"><div class="settings-row"><label for="phone-reminders"><b>📱 Remind me when the app is closed</b><small>The phone shows a notification and speaks each namaz, meal, health and medicine reminder aloud.</small></label><input type="checkbox" id="phone-reminders" ${on?'checked':''}></div>
 ${on&&st.notifications===false?'<div class="notice">Notifications are blocked for Memoraid. Allow them in the phone’s Settings → Apps → Memoraid → Notifications.</div>':''}
 ${on?`<div class="actions" style="margin-top:12px">${button('🔊 Test reminder','test-phone-reminder','outline small')}</div><small style="display:block;margin-top:10px">${Number.isFinite(st.count)?`${st.count} reminder${st.count===1?'':'s'} set on this phone. `:''}Some phones stop apps to save battery. If reminders do not arrive, set Memoraid’s battery use to “No restrictions” and allow Autostart.</small>`:''}</section>`;
}
window.addEventListener('memoraid-reminder-status',e=>{if(e.detail?.error)toast('Phone reminders could not be updated. '+e.detail.error);if(view==='reminders'&&!$('#modal').open)render();});
function periodSummary(record,days){
 const today=Med.localNow().date,dates=Array.from({length:days},(_,i)=>Med.addDays(today,-i));
 const activities=dates.reduce((n,d)=>n+(record.activities?.[d]?.length||0),0);
 const walked=dates.reduce((n,d)=>n+(record.walks?.[d]||[]).reduce((m,w)=>m+w.minutes,0),0);
 const doses=(record.medicines||[]).reduce((n,m)=>n+dates.reduce((k,d)=>k+Object.keys(m.doses?.[d]||{}).length,0),0);
 const reminders=dates.reduce((n,d)=>n+Object.keys(record.routine?.done?.[d]||{}).length,0);
 return [['🎮','Activities done',activities],['🚶','Minutes walked',walked],['💊','Medicine doses taken',doses],['⏰','Reminders done',reminders]];
}
function trendCard(first,last){
 const change=percentOf(last)-percentOf(first),[word,cls,arrow]=change>=5?['Getting better','up','↑']:change<=-5?['Lower than before','down','↓']:['About the same','same','→'];
 return `<section class="panel trend-card ${cls}"><div><small>First test · ${date(first.at)}</small><b>${percentOf(first)}%</b></div><span aria-hidden="true">${arrow}</span><div><small>Latest · ${date(last.at)}</small><b>${percentOf(last)}%</b></div><p>${word}</p></section>`;
}
function progressScreen(){
 const s=current(),days={Daily:1,Weekly:7,Monthly:30}[tabPeriod],all=(s?.tests||[]),screens=all.filter(is6cit),t=all.at(-1);
 const time=t=>`${date(t.at)} ${new Date(t.at).toLocaleTimeString('en-US',{timeZone:'Asia/Karachi',hour:'numeric',minute:'2-digit'})}`;
 return `<div class="content-narrow progress-page"><div class="report-only"><h1>MEMORAID · Progress report</h1><p>${esc(currentUser()?.name||'')} · Generated ${date(new Date(),{year:'numeric',month:'long',day:'numeric'})}</p></div>${heading('Your Progress','',s?button('Save as PDF ↓','export-report','outline small'):'')}${patientPicker()}
 <div class="seg">${['Daily','Weekly','Monthly'].map(p=>`<button data-period="${p}" class="${tabPeriod===p?'active':''}">${p}</button>`).join('')}</div>
 ${s?`<div class="stat-grid">${periodSummary(s,days).map(([icon,label,value])=>`<div class="stat"><small>${icon} ${label}</small><b>${value}</b></div>`).join('')}</div>`:''}
 ${screens.length>1?trendCard(screens[0],screens.at(-1)):''}
 ${t?`<section class="panel"><h3>Latest test: ${esc(testHeadline(t))}</h3><small>${time(t)}</small>${stats(t)}</section>`:empty('No test yet.','📊')}
 ${screens.length?`<div class="panel"><div class="panel-head"><h3>Memory score over time</h3><small>Higher is better</small></div><div class="chart" role="img" aria-label="Memory score history: ${screens.map(t=>`${date(t.at)} ${percentOf(t)} percent`).join(', ')}">${screens.slice(-14).map(t=>`<div class="chart-col"><b>${percentOf(t)}%</b><div class="chart-bar" style="height:${Math.max(4,percentOf(t))}%;background:${levelInfo(t).color}"></div><small>${date(t.at)}</small></div>`).join('')}</div></div>`:''}
 ${cognitiveHistory()}
 ${all.length?`<div class="panel"><h3>Test history</h3><div class="table-scroll"><table><thead><tr><th>Date</th><th>Score</th><th>Level</th></tr></thead><tbody>${all.slice().reverse().map(t=>is6cit(t)?`<tr><td>${time(t)}</td><td>${percentOf(t)}%</td><td>${levelInfo(t).label}</td></tr>`:`<tr><td>${time(t)}</td><td>${t.score}/100</td><td>Older exercise</td></tr>`).join('')}</tbody></table></div></div>`:''}
 <div class="notice">A screening test, not a diagnosis. Only a doctor can diagnose dementia.</div></div>`;
}
function mapBlock(loc){if(!loc)return `<div class="map"><div><div style="font-size:35px">📍</div><p>No location shared yet.</p><small>Share location with permission from the patient’s device.</small></div></div>`;const span=.005,bbox=`${loc.lng-span},${loc.lat-span},${loc.lng+span},${loc.lat+span}`;return `<div class="map"><iframe title="Shared location map" loading="lazy" src="https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${loc.lat},${loc.lng}"></iframe></div><p class="location-label">${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)} · accuracy ±${Math.round(loc.accuracy)} m<br>Last shared ${new Date(loc.at).toLocaleString('en-US',{timeZone:'Asia/Karachi'})}. ${Date.now()-new Date(loc.at).getTime()>120000?'This location may be out of date.':''}</p>`;}
const PLACE_ICONS={home:'🏠',hospital:'🏥',school:'🎓',work:'💼',market:'🛒',mosque:'🕌',restaurant:'🍽️',other:'📍'};
const navigateLink=p=>`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(Number.isFinite(p.lat)?`${p.lat},${p.lng}`:p.address)}`;
function locationScreen(){
 const record=current(),loc=record?.location,places=record?.places||[],patient=user.role==='patient';
 return `<div class="content-narrow location-page">${heading('Location','Where you are and the places you go.')} ${patientPicker()}
 <section class="panel"><div class="panel-head"><h3>${patient?'Current location':esc(currentUser()?.name||'Patient')+'’s location'}</h3><span class="pill">${locationWatch!==null?'SHARING':loc?'LAST SHARED':'NOT SHARING'}</span></div>${mapBlock(loc)}<div class="actions">${patient?button(locationWatch!==null?'Stop sharing':'Share live location',locationWatch!==null?'stop-location':'share-location','full'):''}${loc?`<a class="btn outline full" href="${navigateLink(loc)}" target="_blank" rel="noopener">🧭 Navigate</a>`:''}${patient?button('📤 Send my location to someone','share-link','outline full'):''}</div></section>
 ${record?`<section class="panel"><h3>Where do you want to go?</h3><form id="goto-form" class="goto-form"><input name="destination" required maxlength="60" placeholder="e.g. Jinnah Hospital" aria-label="Destination" enterkeyhint="go"><button class="btn" type="submit">Go</button></form><small>Each place you search is saved below for next time.</small><div class="form-error" role="alert"></div></section>`:''}
 ${record?`<section class="panel"><div class="panel-head"><h3>Saved places</h3>${button('+ Add place','add-place','small')}</div>${places.length?places.map(p=>`<div class="row"><span class="place-icon">${PLACE_ICONS[p.type]||'📍'}</span><div><b>${esc(p.name)}</b><small>${esc(p.address||'Saved map position')}</small></div><div class="end actions"><a class="btn small" href="${navigateLink(p)}" target="_blank" rel="noopener">Go</a><button class="text-btn" data-remove-place="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">✕</button></div></div>`).join(''):'<p class="muted">Add home, hospital, college or any place you visit.</p>'}</section>`:''}
 ${patient?`<section class="panel"><h3>Who can see my location</h3>${caregivers.length?caregivers.map(c=>`<label class="research-consent"><input type="checkbox" data-share-with="${esc(c.id)}" ${(state.hiddenFrom||[]).includes(c.id)?'':'checked'}><span>${esc(c.name)}</span></label>`).join(''):'<p class="muted">No caregiver is linked yet.</p>'+button('Link a caregiver','caregiver','outline full small')}<small>An SOS always includes your location.</small></section>`:''}</div>`;
}
function addPlace(){
 showModal(`<h2>Add a place</h2><form id="place-form">${field('Name','name','text','','required maxlength="60" placeholder="e.g. My home"')}<label class="field"><span>Type</span><select name="type">${Object.entries(PLACE_ICONS).map(([id,icon])=>`<option value="${id}">${icon} ${id[0].toUpperCase()+id.slice(1)}</option>`).join('')}</select></label>${field('Address (leave empty to use where you are now)','address','text','','maxlength="160"')}<div class="form-error" role="alert"></div><button class="btn full" type="submit">Save place</button></form>`);
}
// Opens directions straight away, then remembers the destination.
async function goTo(destination){
 const name=destination.trim();if(!name)return;
 const known=(current()?.places||[]).find(p=>p.name.toLowerCase()===name.toLowerCase());
 window.open(navigateLink(known||{address:name}),'_blank','noopener');
 if(!known){const places=[{name,type:'other',address:name},...(current()?.places||[])].slice(0,20);await api('places',{places,patient:selectedPatient},'PUT');await refresh();}
 render();
}
async function savePlace(values){
 const place={name:values.name,type:values.type,address:String(values.address||'').trim()};
 if(!place.address){const here=await currentPosition();if(!here)throw new Error('Your position could not be read. Type the address instead.');place.lat=here.lat;place.lng=here.lng;}
 await api('places',{places:[...(current()?.places||[]),place],patient:selectedPatient},'PUT');hideModal();await refresh();render();toast('Place saved.');
}
async function shareLink(){
 const here=await currentPosition();if(!here)return toast('Your position could not be read. Allow location and try again.');
 const message=`I am here: https://maps.google.com/?q=${here.lat},${here.lng}`,text=encodeURIComponent(message);
 const row=c=>{const number=c.phone.replace(/[^+\d]/g,'');return `<div class="row"><div><b>${esc(c.name)}</b><small>${esc(c.relation||c.phone)}</small></div><div class="end actions"><a class="btn small" href="https://wa.me/${number.replace('+','')}?text=${text}" target="_blank" rel="noopener">WhatsApp</a><a class="btn outline small" href="sms:${esc(number)}?body=${text}">SMS</a></div></div>`;};
 const family=emergencyContacts();
 showModal(`<h2>Send my location</h2>${family.length?family.map(row).join(''):'<p class="muted">Add family members as emergency contacts in Profile to send to them in one tap.</p>'}<div class="actions"><a class="btn outline full" href="https://wa.me/?text=${text}" target="_blank" rel="noopener">Someone else on WhatsApp</a></div>`);
}
// The patient's connection code as a QR picture.
function qrCode(code){
 if(!window.qrcode)return '';
 const qr=window.qrcode(0,'M');qr.addData('MEMORAID:'+code);qr.make();
 return `<div class="qr-box" role="img" aria-label="QR code for connecting a caregiver">${qr.createSvgTag({cellSize:5,margin:10,scalable:true})}</div>`;
}
// Reads the QR code from a photo taken with the camera.
async function linkFromPhoto(file){
 const source=await readImage(file,1200);
 const image=await new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=reject;i.src=source;});
 const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
 const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(image,0,0);
 const found=window.jsQR?.(context.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);
 const code=/^MEMORAID:([A-Z0-9]{12})$/i.exec(found?.data||'')?.[1];
 if(!code)throw new Error('No Memoraid QR code found. Hold the camera steady and try again.');
 await api('link',{code});hideModal();await refresh();render();toast('Patient connected.');
}
function pressureWord(v){return v.systolic>=140||v.diastolic>=90?['High','missed']:v.systolic<90||v.diastolic<60?['Low','due']:['Normal','med-ok'];}
function vitalsScreen(){
 const record=current(),list=[...(record?.vitals||[])].reverse(),last=list[0];
 return `<div class="content-narrow vitals-page">${heading('Blood pressure','Write down each reading and see your record.')}${patientPicker()}
 ${last?`<section class="panel center"><span class="eyebrow">LAST READING</span><div class="bp-big">${last.systolic}<small>/${last.diastolic}</small></div><span class="status-pill ${pressureWord(last)[1]}">${pressureWord(last)[0]}</span><p class="muted">${new Date(last.at).toLocaleString('en-US',{timeZone:'Asia/Karachi',dateStyle:'medium',timeStyle:'short'})}${last.pulse?` · Pulse ${last.pulse}`:''}</p></section>`:''}
 ${record?`<section class="panel"><h3>New reading</h3><form id="vitals-form"><div class="form-grid two">${field('Upper number','systolic','number','','required min="60" max="260" inputmode="numeric" placeholder="120"')}${field('Lower number','diastolic','number','','required min="30" max="180" inputmode="numeric" placeholder="80"')}</div>${field('Pulse (optional)','pulse','number','','min="30" max="220" inputmode="numeric" placeholder="72"')}${field('Note (optional)','note','text','','maxlength="200" placeholder="e.g. after breakfast"')}<div class="form-error" role="alert"></div><button class="btn full" type="submit">Save reading</button></form></section>
 <section class="panel"><h3>My record</h3>${list.length?`<div class="table-scroll"><table><thead><tr><th>Date</th><th>Pressure</th><th>Pulse</th><th></th></tr></thead><tbody>${list.slice(0,30).map(v=>`<tr><td>${date(v.at)}</td><td><b>${v.systolic}/${v.diastolic}</b> ${pressureWord(v)[0]}</td><td>${v.pulse||'–'}</td><td><button class="text-btn" data-remove-vital="${v.id}" aria-label="Remove reading">✕</button></td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">Your readings will appear here.</p>'}</section>`:''}
 <div class="notice">Normal is usually about 120/80. If it is 180/110 or higher, or you feel unwell, contact a doctor straight away.</div></div>`;
}
let noteQuery='';
const noteDate=n=>new Date(n.updatedAt||n.at).toLocaleString('en-US',{timeZone:'Asia/Karachi',dateStyle:'medium',timeStyle:'short'});
// Newest first; with a limit (the dashboard) only the latest few show until the person searches.
function noteList(limit=0){
 const all=[...(state.notes||[])].sort((a,b)=>(b.updatedAt||b.at).localeCompare(a.updatedAt||a.at)),query=noteQuery.trim().toLowerCase();
 const found=all.filter(n=>!query||`${n.title||''} ${n.text}`.toLowerCase().includes(query));
 if(!all.length)return '<p class="muted">No notes yet. Tap “New note” to write your first one.</p>';
 if(!found.length)return '<p class="muted">No note matches your search.</p>';
 const shown=limit&&!query?found.slice(0,limit):found;
 return shown.map(n=>`<article class="note-item"><b>${esc(n.title||n.text.split('\n')[0].slice(0,40))}</b><p>${esc(n.text)}</p><div class="note-foot"><small>${noteDate(n)}</small><button class="text-btn" data-say="${esc(`${n.title||''}. ${n.text}`)}" aria-label="Read note aloud">🔊</button><button class="btn outline small" data-edit-note="${n.id}">✎ Edit</button><button class="btn outline small note-delete" data-remove-note="${n.id}">🗑 Delete</button></div></article>`).join('')+(shown.length<found.length?`<button class="text-btn" data-nav="journal">See all ${found.length} notes →</button>`:'');
}
function notesPanel(limit=0){
 return `<section class="panel notes-panel"><div class="panel-head"><h3>📝 Notes &amp; Journal</h3>${button('+ New note','new-note','small')}</div>${state.notes?.length?`<label class="search-bar"><span aria-hidden="true">🔍</span><input id="note-search" type="search" value="${esc(noteQuery)}" placeholder="Search notes" aria-label="Search notes" autocomplete="off"></label>`:''}<div id="note-list" data-limit="${limit}">${noteList(limit)}</div></section>`;
}
function noteForm(id=''){
 const n=(state.notes||[]).find(x=>x.id===id)||{};
 showModal(`<h2>${n.id?'Edit note':'New note'}</h2><form id="note-form"><input type="hidden" name="id" value="${esc(n.id||'')}">${field('Title (optional)','title','text',n.title||'','maxlength="120"')}<label class="field"><span>Note</span><textarea name="text" id="note-text" rows="6" maxlength="2000" required placeholder="Today I…">${esc(n.text||'')}</textarea></label>${canListen()?'<button type="button" class="btn outline full mic-btn" data-action="speak-answer">🎤 Speak my note</button>':''}<div class="form-error" role="alert"></div><button class="btn full" type="submit">Save note</button></form>`);
}
function journalScreen(){
 return `<div class="content-narrow journal-page">${heading('Journal & Notes','Write what you want to remember. Only you can see it.')}${notesPanel()}</div>`;
}
function caregiverScreen(){if(user.role==='patient')return `<div class="content-narrow">${heading('Caregiver','Your care is better together.')}<div class="panel"><h3>Connect your caregiver</h3><p class="muted">Give this private code to someone you trust. When they enter it in their caregiver account, they can view your progress, medicine schedule, alerts, and shared location.</p>${qrCode(user.linkCode)}<p class="center muted">Your caregiver can scan this, or type the code:</p><code class="code">${esc(user.linkCode)}</code><div class="actions">${button('Copy code','copy-code','small')}${button('Replace code','rotate-code','outline small')}</div><small style="display:block;margin-top:12px">Replacing the code prevents new connections with the old code. Existing connections stay until removed below.</small></div><div class="panel"><h3>Linked caregivers</h3>${caregivers.length?caregivers.map(c=>`<div class="row"><div class="avatar">${esc(c.name.charAt(0))}</div><div><b>${esc(c.name)}</b><small>${esc(c.phone||'No phone saved')}</small></div><div class="end actions">${c.phone?`<a class="btn outline small" href="tel:${esc(c.phone.replace(/[^+\d]/g,''))}">Call</a>`:''}<button class="text-btn" data-unlink="${c.id}">Remove</button></div></div>`).join(''):empty('No caregiver connected yet.','👥')}</div></div>`;
 const p=patients.find(x=>x.user.id===selectedPatient),s=p?.state,t=s?.tests.at(-1),completed=(s?.activities[day()]||[]).length,taken=s?.medicines.filter(m=>m.taken.includes(day())).length||0;
 return `<div class="content-narrow">${heading('Caregiver Dashboard','An everyday overview of your loved one.',patients.length?button('+ Link patient','link-patient','small'):'')}${patientPicker()}${p?`<div class="panel"><div class="row" style="padding-top:0">${photoPicker(p.user.name,s.photoId)}<div><h3>${esc(p.user.name)}</h3><small>Age ${p.user.age} · ${t?(is6cit(t)?`Latest memory test ${percentOf(t)}% · ${levelInfo(t).label}`:'Latest exercise score '+t.score+'%'):'No screening yet'}</small></div></div><div class="row"><div class="badge-icon">🗓️</div><div><b>Today's Activity</b><small>${completed}/4 completed</small></div></div><div class="row"><div class="badge-icon">💊</div><div><b>Medicine Taken</b><small>${taken}/${s.medicines.length} done</small></div></div><h3 style="margin-top:24px">Live Location</h3>${mapBlock(s.location)}${button('Track Live Location','location','outline full')}<div class="actions" style="margin-top:18px">${p.user.phone?`<a class="btn" href="tel:${esc(p.user.phone.replace(/[^+\d]/g,''))}">Call Patient</a><a class="btn outline" href="sms:${esc(p.user.phone.replace(/[^+\d]/g,''))}">Message</a>`:'<small>Ask the patient to add their phone in Profile.</small>'}</div></div><div class="panel"><h3>Patient alerts</h3>${s.alerts.length?s.alerts.slice().reverse().map(a=>alertRow(a,p.user.id)).join(''):empty('No alerts to show.','🔔')}</div><button class="text-btn" data-unlink="${p.user.id}">Disconnect this patient</button>`:`<div class="panel">${empty('Link a patient using the private code in their Caregiver screen.','👥')}${button('Link a patient','link-patient','full')}</div>`}<small style="display:block;margin-top:20px">Refreshes every 15 seconds while the app is open. Alerts are delivered inside Memoraid; SMS and background push are not connected.</small></div>`;
}
function alertRow(a,id){return `<div class="alert ${a.acknowledged?'ack':''}"><b>${esc(a.message)}</b><p style="margin:4px 0 8px">${new Date(a.at).toLocaleString('en-US',{timeZone:'Asia/Karachi'})}</p>${a.location?`<a href="https://www.google.com/maps/search/?api=1&query=${a.location.lat},${a.location.lng}" target="_blank" rel="noopener">View location ↗</a> `:''}${a.acknowledged?'<span class="pill">Acknowledged</span>':user.role==='caregiver'?`<button class="btn small" data-ack="${a.id}" data-patient="${id}">Acknowledge</button>`:a.info?'<small>Shared with your caregiver</small>':'<small>Awaiting caregiver acknowledgment</small>'}</div>`;}
let editingProfile=false;
const APP_VERSION='1.4.0';
const telButton=(number,label='Call')=>number?`<a class="btn outline small end" href="tel:${esc(String(number).replace(/[^+\d]/g,''))}">📞 ${label}</a>`:'';
const detail=(label,value)=>`<div class="detail"><small>${label}</small><b>${value?esc(value):'<span class="muted">Not added</span>'}</b></div>`;
function emergencyContacts(){
 const saved=state.profile?.contacts;
 return saved||(user.emergency?[{id:'first',name:state.profile?.emergencyName||'Emergency contact',relation:state.profile?.emergencyRelation||'',phone:user.emergency}]:[]);
}
const RELATIONS=['Mother','Father','Sister','Brother','Daughter','Son','Husband','Wife','Friend','Caregiver','Other'];
function contactForm(id=''){
 const c=emergencyContacts().find(x=>x.id===id)||{};
 showModal(`<h2>${id?'Edit':'Add'} emergency contact</h2><form id="contact-form"><input type="hidden" name="id" value="${esc(id)}">${field('Name','name','text',c.name||'','required maxlength="80"')}<label class="field"><span>Relation</span><select name="relation">${RELATIONS.map(r=>`<option ${c.relation===r?'selected':''}>${r}</option>`).join('')}</select></label>${phoneField('Phone number','emergency',c.phone||'')}<div class="form-error" role="alert"></div><button class="btn full" type="submit">Save contact</button></form>${id?`<button class="text-btn" data-remove-contact="${esc(id)}">Remove this contact</button>`:''}`);
}
async function saveContacts(list){await api('contacts',{contacts:list,patient:selectedPatient},'PUT');user=(await api('me')).user;await refresh();render();}
function profileScreen(){
 const patient=user.role==='patient',info=state.profile||{};
 const picture=patient?photoPicker(user.name,state.photoId):avatar(user.name,'','large');
 if(!editingProfile)return `<div class="content-narrow profile-page">${heading('Profile','')}<section class="panel center profile-top">${picture}<h2>${esc(user.name)}</h2>${patient?`<small>${user.age} years</small>`:''}<div>${button('Edit profile','edit-profile','small')}</div></section>
 ${patient?`<section class="panel emergency-card"><h3>Emergency contacts</h3>${emergencyContacts().map(c=>`<div class="row"><div><b>${esc(c.name)}${c.relation?` (${esc(c.relation)})`:''}</b><small>${esc(c.phone)}</small></div><div class="end actions">${telButton(c.phone)}<button class="text-btn" data-edit-contact="${esc(c.id)}" aria-label="Edit ${esc(c.name)}">Edit</button></div></div>`).join('')||'<p class="muted">No contact yet.</p>'}${button('+ Add emergency contact','add-contact','outline full small')}</section>`:''}
 <section class="panel"><h3>Personal details</h3>${detail('Phone',user.phone)}${patient?detail('Date of birth',info.dob?date(info.dob+'T12:00:00Z',{day:'numeric',month:'long',year:'numeric'}):'')+detail('Gender',info.gender?info.gender[0].toUpperCase()+info.gender.slice(1):''):''}</section>
 ${patient?`<section class="panel"><h3>Caregivers</h3>${caregivers.map(c=>`<div class="row"><div><b>${esc(c.name)}</b></div>${telButton(c.phone)}</div>`).join('')}${button('Add or change caregiver','caregiver','outline full small')}</section>`:''}</div>`;
 return `<div class="content-narrow profile-page">${heading('Edit profile','')}<div class="panel"><div class="center" style="margin-bottom:16px">${picture}</div><form id="profile-form">${field('Full Name','name','text',user.name,'required')}
 ${patient?field('Age','age','number',user.age,'step="1" required')+field('Date of birth','dob','date',info.dob||'')+`<label class="field"><span>Gender</span><select name="gender"><option value="">Select</option>${[['female','Female'],['male','Male']].map(([v,l])=>`<option value="${v}" ${info.gender===v?'selected':''}>${l}</option>`).join('')}</select></label>`:''}
 ${phoneField('Your Phone','phone',user.phone)}
 <div class="form-error" role="alert"></div><button type="submit" class="btn full">Save Profile</button></form></div></div>`;
}
function settingsScreen(){
 const row=(label,small,control)=>`<div class="settings-row"><label><b>${label}</b>${small?`<small>${small}</small>`:''}</label>${control}</div>`;
 const group=(title,rows)=>`<h3 class="settings-group">${title}</h3><div class="panel">${rows}</div>`;
 return `<div class="content-narrow settings-page">${heading('Settings','')}
 ${group('Account',row('Change password','',button('Change','change-password','outline small'))+row('Email',esc(user.email),''))}
 ${group('General',`<div class="settings-row"><label for="notification-setting"><b>Notifications</b><small>Reminders while this app is open</small></label><input type="checkbox" id="notification-setting" ${state.settings.notifications?'checked':''}></div><div class="settings-row"><label for="text-setting"><b>Large text</b><small>Easier reading</small></label><input type="checkbox" id="text-setting" ${state.settings.largeText?'checked':''}></div>`+`<div class="settings-row"><label for="voice-on"><b>Voice</b><small>Read screens and questions aloud</small></label><input type="checkbox" id="voice-on" ${voiceOn()?'checked':''}></div>`+row('Language','English',''))}
 ${group('Privacy and data',row('Who can see my data',user.role==='patient'?(caregivers.length?caregivers.map(c=>esc(c.name)).join(', '):'Only you'):'Your linked patients share with you',button('View','caregiver','outline small'))+row('Download my data','A copy of what Memoraid has saved',button('Download','download-data','outline small')))}
 ${group('Help',row('Frequently asked questions','',button('Open','faq','outline small')))}
 ${group('About',row('App version',APP_VERSION,''))}
 ${button('Log out','logout','danger full')}</div>`;
}
const FAQ=[['How do I call for help?','Shake your phone, then hold the red SOS button. You can also open SOS from the ☰ menu. In the Android app your emergency contacts get a text, and WhatsApp opens with the message ready: press send. SMS charges may apply.'],['When can I take the test again?','15 days after your last test.'],['Is the test a diagnosis?','No. It is a screening test. Only a doctor can diagnose dementia.'],['Reminders do not sound','Turn on “Remind me when the app is closed” on the Reminders page and allow notifications.']];
function downloadData(){
 const data={profile:{name:user.name,email:user.email,age:user.age,phone:user.phone,emergency:user.emergency,history:user.history,...(state.profile||{})},records:state,downloadedAt:new Date().toISOString()};
 saveFile('Memoraid-my-data.json',new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));toast('Your data is being saved.');
}
const GAMES=[
 ['pairs','🃏','Matching Pairs','Find six matching picture pairs.'],
 ['sequence','🔢','Remember the Sequence','Recall a short number pattern.'],
 ['attention','🔎','Find the Odd One','Spot the pictures that are different.'],
 ['recall','🍎','Word Recall','Remember three words with pictures.'],
 ['piano','🎹','Piano Melody','Listen to a short tune and play it back.'],
 ['letters','🔤','Letter Fun','Match letters and find what comes next.'],
 ['music','🎼','Music Card Pairs','Match colourful music-symbol cards.'],
 ['count','🧮','Count the Pictures','Count the pictures and pick the number.']
];
const GAME_TITLES=Object.fromEntries(GAMES.map(([id,,title])=>[id,title]));
const gameLevels={},MAX_LEVEL=3;
const levelOf=id=>gameLevels[id]||1;
function gamesScreen(){
 if(!game)return `<div class="content-narrow games-page">${heading('Memory Games','Tap a game to play.')}<div class="mini-grid">${GAMES.map(([id,ic,title])=>`<button class="mini-card game-tile" data-game="${id}"><span class="mini-icon" aria-hidden="true">${ic}</span><b>${title}</b><small>Level ${levelOf(id)}</small></button>`).join('')}</div></div>`;
 const over=gameData.won||gameData.lost;
 return `<div class="content-narrow games-page playing"><div class="game-head"><button class="back-btn" data-action="games">‹ Games</button><h2>${GAME_TITLES[game]}</h2><span class="pill level-pill">Level ${gameData.level}</span></div><div class="panel game-area">${gameMarkup()}</div>${over?'':`<div class="game-foot"><button class="btn outline small" data-action="toggle-game-voice">${gameVoiceMuted?'🔊 Play voice':'⏹ Stop voice'}</button><button class="btn outline small" data-action="replay-game">🔄 New game</button></div>`}</div>`;
}
function gameMarkup(){
 if(gameData.won||gameData.lost)return `<div class="center game-over"><div style="font-size:50px">${gameData.won?'🌟':'🙂'}</div><h2>${gameData.won?'Well done!':'No tries left'}</h2><p>${esc(gameData.message)}</p><div class="actions">${gameData.won&&gameData.level<MAX_LEVEL?button(`Next level (${gameData.level+1}) →`,'next-level','full'):''}${button(gameData.won?'Play again':'Try again','replay-game',gameData.won&&gameData.level<MAX_LEVEL?'outline full':'full')}${button('Choose another game','games','outline full')}</div></div>`;
 if(game==='pairs'||game==='music')return `<small>Find all ${gameData.cards.length/2} pairs · <b class="tries">${gameData.tries} tries left</b></small><div class="pair-grid cards-${gameData.cards.length} ${game==='music'?'music-cards':''}">${gameData.cards.map((v,i)=>{const shown=gameData.open.includes(i)||gameData.matched.includes(i),label=game==='music'?musicCardName(v):v;return `<button data-card="${i}" class="${gameData.matched.includes(i)?'matched':''}" ${game==='music'&&shown?`style="background:${musicCardColor(v)}"`:''} aria-label="Card ${i+1}${shown?': '+esc(label):''}" ${gameData.matched.includes(i)?'disabled':''}>${shown?(game==='music'?`<span class="music-symbol">${v}</span><small>${esc(label)}</small>`:v):'?'}</button>`;}).join('')}</div>`;
 if(game==='sequence')return `<h3>${gameData.hidden?'What was the sequence?':'Remember these numbers'}</h3>${gameData.hidden?`<form id="game-form">${field('Your sequence','answer','text','','required placeholder="e.g. 1 2 3 4"')}<button class="btn full">Check</button><div class="form-error" role="alert"></div></form>`:`<div class="code game-code">${gameData.sequence.join(' · ')}</div>${button('I’m ready','hide-game','full')}`}`;
 if(game==='attention'){const left=gameData.odd.length-gameData.found.length;return `<h3>Find the ${gameData.odd.length===1?'picture that is':gameData.odd.length+' pictures that are'} different</h3><small>${left} left to find</small><div class="pair-grid">${gameData.symbols.map((v,i)=>`<button data-odd="${i}" class="${gameData.found.includes(i)?'matched':''}" ${gameData.found.includes(i)?'disabled':''} aria-label="Picture ${i+1}: ${v}">${v}</button>`).join('')}</div><p id="game-feedback" role="status"></p>`;}
 if(game==='piano')return `<h3>${gameData.listening?'Listen and watch the keys…':gameData.played.length?`Keep going: ${gameData.played.length} of ${gameData.melody.length} notes`:`Play the ${gameData.melody.length} notes you heard`}</h3><div class="piano" role="group" aria-label="Piano keys">${PIANO_KEYS.map((k,i)=>`<button class="piano-key ${gameData.lit===i?'lit':''}" style="--key:${k.color}" data-piano="${i}" ${gameData.listening?'disabled':''} aria-label="Key ${k.name}"><span>${k.name}</span></button>`).join('')}</div><p id="game-feedback" role="status">${esc(gameData.feedback||'')}</p>${button('🔊 Listen again','piano-listen','outline full')}`;
 if(game==='letters'){const q=gameData.questions[gameData.index];return `<small>Question ${gameData.index+1} of ${gameData.questions.length}</small><h3>${q.prompt}</h3><div class="letter-target">${q.show}</div><div class="letter-options">${q.options.map((o,i)=>`<button class="letter-bubble" style="--bubble:${LETTER_COLORS[i%LETTER_COLORS.length]}" data-letter="${o}">${o}</button>`).join('')}</div><p id="game-feedback" role="status"></p>`;}
 if(game==='count'){const q=gameData.questions[gameData.index];return `<small>Round ${gameData.index+1} of ${gameData.questions.length}</small><h3>How many ${q.name} can you count?</h3><div class="count-board" aria-label="${q.count} pictures">${Array.from({length:q.count},()=>`<span>${q.icon}</span>`).join('')}</div><div class="letter-options">${q.options.map((o,i)=>`<button class="letter-bubble" style="--bubble:${LETTER_COLORS[(i+2)%LETTER_COLORS.length]}" data-count="${o}">${o}</button>`).join('')}</div><p id="game-feedback" role="status"></p>`;}
 return `<h3>${gameData.hidden?`Which ${gameData.words.length} words did you see?`:'Remember these words'}</h3>${gameData.hidden?`<form id="game-form">${field('Remembered words','answer','text','','required placeholder="Separate words with spaces"')}${canListen()?'<button type="button" class="btn outline full mic-btn" data-action="speak-answer">🎤 Speak my answer</button>':''}<button class="btn full">Check</button><div class="form-error" role="alert"></div></form>`:`<div class="words" style="grid-template-columns:repeat(3,1fr)">${gameData.words.map((w,i)=>`<span><em class="word-icon" aria-hidden="true">${gameData.icons[i]}</em><b>${w}</b></span>`).join('')}</div>${button('I’m ready','hide-game','full')}`}`;
}
function render(){
 if(!user){$('#app').innerHTML=authContent();return;}
 const components={home,vitals:vitalsScreen,journal:journalScreen,'test-intro':testIntroScreen,stage:stageScreen,test:testScreen,result:resultScreen,activities:activityScreen,medicine:medicineScreen,reminders:remindersScreen,progress:progressScreen,location:locationScreen,caregiver:caregiverScreen,profile:profileScreen,settings:settingsScreen,games:gamesScreen,books:booksScreen,music:musicScreen};
 const content=view==='analyzing'?`<div class="content-narrow"><div class="panel center" style="padding:90px 25px"><h2>Analyzing Your Results</h2><p class="muted">Please wait…</p><div class="spinner" style="margin:30px auto"></div><small>Calculating your exercise scores</small></div></div>`:(components[view]||home)();
 $('#app').innerHTML=shell(content);
}
function showModal(content){const d=$('#modal');d.innerHTML=`<button class="close" data-action="close-modal" aria-label="Close dialog">×</button>${content}`;d.showModal();}
function hideModal(){clearTimeout(holdingTimer);$('#modal').close();}
async function startTest(){if(user.role!=='patient')return toast('Only patients can take assessments.');if(view!=='test-intro'&&!TEST_VIEWS.includes(view))viewStack.push(view);view='test-intro';render();window.scrollTo(0,0);if(!nextTestDate())autoSay('Let’s start the test.');}
function setupReaction(){clearTimeout(reactionTimer);reactionReady=false;reactionTimer=setTimeout(()=>{if(view!=='test'||q!==8)return;reactionReady=true;reactionStarted=performance.now();const b=$('#reaction');if(b){b.classList.add('ready');b.textContent='Tap now!';}},1800+Math.random()*2000);}
function sosModal(){
 const contact=emergencyContacts().map(c=>c.name).join(', ');
 showModal(`<div class="sos-modal"><h2>Emergency SOS</h2><p>Press and hold the red button for 2 seconds.</p><button class="sos-button" id="sos-hold" aria-label="Hold to send SOS">SOS</button><p id="sos-status" role="status">${contact?`Your location will be sent to ${esc(contact)}`:'Add an emergency contact in Profile to send them your location.'}${caregivers.length?` and ${caregivers.length} caregiver account(s).`:''}</p><div id="sos-follow"></div>${emergencyContacts().map(c=>`<p><a class="btn outline full" href="tel:${esc(c.phone.replace(/[^+\d]/g,''))}">📞 Call ${esc(c.name)}</a></p>`).join('')}<small>This does not contact emergency services.</small></div>`);
}
const currentPosition=()=>new Promise(resolve=>{if(!navigator.geolocation)return resolve(null);navigator.geolocation.getCurrentPosition(p=>resolve({lat:p.coords.latitude,lng:p.coords.longitude,accuracy:p.coords.accuracy}),()=>resolve(null),{enableHighAccuracy:true,timeout:8000,maximumAge:30000});});
async function sendSOS(){
 const hold=$('#sos-hold'),status=$('#sos-status');if(hold){hold.disabled=true;hold.classList.remove('holding');}if(status)status.textContent='Sending your location…';
 const here=await currentPosition();if(here)await api('location',here).catch(()=>{});
 const r=await api('sos',{});await refresh();
 const spot=here||r.alert.location,link=spot?`https://maps.google.com/?q=${spot.lat},${spot.lng}`:'';
 const message=`${user.name} needs help (Memoraid SOS).${link?' Location: '+link:' Location unavailable.'}`,numbers=emergencyContacts().map(c=>c.phone.replace(/[^+\d]/g,'')).filter(Boolean),number=numbers[0]||'';
 if(status)status.textContent=`${r.recipients?`Alert sent to ${r.recipients} caregiver account(s).`:'No caregiver account is linked.'}${here?'':' Your current location could not be read.'}`;
 if(number){
  const contacts=emergencyContacts(),text=encodeURIComponent(message),whatsApp=n=>`https://wa.me/${n.replace(/\D/g,'')}?text=${text}`;
  const follow=$('#sos-follow');if(follow)follow.innerHTML=`<p><b>Also send on WhatsApp</b> (press send in WhatsApp)</p>${contacts.map(c=>`<p><a class="btn full whatsapp" href="${whatsApp(c.phone)}" target="_blank" rel="noopener">WhatsApp ${esc(c.name)}</a></p>`).join('')}<p><a class="btn outline full" href="sms:${esc(numbers.join(','))}?body=${text}">✉ Send location by SMS</a></p>`;
  // The Android app texts each contact in turn, then opens WhatsApp for the first one.
  if(window.MemoraidSos){sosTexts={waiting:[...numbers],message,sent:0,failed:0,whatsApp:whatsApp(numbers[0])};sendNextSms();}
 }
 toast('SOS sent.');
}
let sosTexts=null;
// One at a time, so the phone's SMS permission question is only asked once.
function sendNextSms(){window.MemoraidSos.postMessage(JSON.stringify({number:sosTexts.waiting.shift(),message:sosTexts.message}));}
window.__memoraidSmsResult=ok=>{
 if(!sosTexts)return;
 if(ok)sosTexts.sent++;else sosTexts.failed++;
 if(sosTexts.waiting.length){sendNextSms();return;}
 const {sent,failed,whatsApp}=sosTexts;sosTexts=null;
 const status=$('#sos-status');if(status)status.textContent+=`${sent?` SMS with your location sent to ${sent} contact${sent===1?'':'s'}.`:''}${failed?' Some SMS could not be sent. Use the buttons below.':''}`;
 window.location.href=whatsApp;
};
// Shaking the phone opens SOS.
let shakeHits=[],lastShakeOpen=0,lastAcceleration=null;
window.addEventListener('devicemotion',e=>{
 const a=e.accelerationIncludingGravity;if(!a||a.x===null||user?.role!=='patient')return;
 const previous=lastAcceleration;lastAcceleration={x:a.x,y:a.y,z:a.z};if(!previous)return;
 if(Math.abs(a.x-previous.x)+Math.abs(a.y-previous.y)+Math.abs(a.z-previous.z)<28)return;
 const now=Date.now();shakeHits=[...shakeHits.filter(t=>now-t<1200),now];
 if(shakeHits.length>=3&&now-lastShakeOpen>4000&&!$('#sos-hold')){lastShakeOpen=now;shakeHits=[];if($('#modal').open)hideModal();navigator.vibrate?.(200);sosModal();}
});
function stopLocation(clear=true){if(locationWatch!==null){navigator.geolocation.clearWatch(locationWatch);locationWatch=null;}if(clear&&user?.role==='patient')return api('location',{stop:true});}
async function shareLocation(){
 if(!navigator.geolocation)return toast('Location is unavailable on this device.');
 if(!window.isSecureContext)return toast('Location needs HTTPS or localhost.');
 if(locationWatch!==null)return;
 const send=async p=>{try{await api('location',{lat:p.coords.latitude,lng:p.coords.longitude,accuracy:p.coords.accuracy});await refresh();if(view==='location'&&!$('#modal').open)render();}catch(e){toast(e.message);}};
 const failed=e=>{
  if(e.code===1){stopLocation(false);toast('Location is blocked. Allow Location for Memoraid in your phone’s settings.');if(view==='location')render();return;}
  toast('Still looking for your position. Turn on Location (GPS) and wait a moment.');
 };
 toast('Finding your location…');
 // A rough position arrives quickly, even indoors; the watch then improves it.
 navigator.geolocation.getCurrentPosition(send,()=>{}, {enableHighAccuracy:false,maximumAge:60000,timeout:15000});
 locationWatch=navigator.geolocation.watchPosition(send,failed,{enableHighAccuracy:true,maximumAge:10000,timeout:30000});
 render();
}
async function enableNotifications(){if(!('Notification' in window))return toast('System notifications are unavailable. In-app reminders still work.');const permission=await Notification.requestPermission();state.settings.notifications=permission==='granted';await api('settings',state.settings,'PATCH');toast(permission==='granted'?'Notifications enabled while the app is open.':'Notification permission was not granted.');if(view==='settings')render();}
function menuModal(){
 const unread=unreadCount();
 const item=(attr,icon,label,extra='')=>`<button class="menu-item" ${attr}><span aria-hidden="true">${icon}</span>${label}${extra}</button>`;
 showModal(`<h2>Menu</h2><nav class="menu-list">${item('data-action="alerts"','🔔','Notifications',unread?`<b class="menu-count">${unread}</b>`:'')}${item('data-nav="profile"','♙','Profile')}${item('data-nav="settings"','⚙','Settings')}${navItems().filter(v=>v!=='home'&&v!=='test').map(v=>item(`data-nav="${v}"`,icons[v],screens[v])).join('')}${user.role==='patient'?item('data-nav="stage"','🩺','Dementia stage check')+item('data-action="sos"','🆘','Emergency SOS'):''}${item('data-action="logout"','⎋','Log out')}</nav>`);
}
// Notifications count as read once the list has been opened on this device.
const seenKey=()=>'memoraid.seenAlerts.'+user.id;
function seenAlerts(){try{return new Set(JSON.parse(localStorage.getItem(seenKey())||'[]'));}catch{return new Set();}}
const myAlerts=()=>user.role==='patient'?state.alerts.map(a=>({...a,patient:user.id})):patients.flatMap(p=>p.state.alerts.map(a=>({...a,patient:p.user.id})));
function unreadCount(){const seen=seenAlerts();return myAlerts().filter(a=>!a.info&&!a.acknowledged&&!seen.has(a.id)).length;}
function markAlertsSeen(){localStorage.setItem(seenKey(),JSON.stringify(myAlerts().map(a=>a.id).slice(-300)));}
function alertsModal(){const alerts=myAlerts();markAlertsSeen();render();showModal(`<h2>Alerts</h2>${alerts.length?alerts.sort((a,b)=>b.at.localeCompare(a.at)).map(a=>alertRow(a,a.patient)).join(''):empty('No alerts to show.','🔔')}`);}
const gameIcons=['🍎','🏠','📖','🌳','🌙','⭐','🌸','🐦','🐱','☕','🚲','⚽','🎈','🍌','🕌','🌻','🐟','🚗','🎵','🍉','🧸','⏰','☂️','🍇'];
const oddPairs=[['🌻','🌼','flower'],['🍎','🍅','red fruit'],['🐟','🐠','fish'],['🌙','⭐','night sky shape'],['🚗','🚕','car'],['☕','🍵','cup'],['🐤','🐦','bird'],['🍊','🍋','fruit'],['🌳','🌲','tree'],['🏠','🏡','house']];
const recallWords=[['Apple','🍎'],['River','🏞️'],['Chair','🪑'],['Flower','🌸'],['Window','🪟'],['Garden','🌳'],['Table','🍽️'],['Bread','🍞'],['Clock','⏰'],['Bird','🐦'],['Moon','🌙'],['Book','📖'],['Cat','🐱'],['Tea','☕'],['Key','🔑'],['Shoe','👞']];
const musicSymbols=[['♩','Quarter note','#d9c2ff'],['♪','Eighth note','#f1f78b'],['♫','Two notes','#8fd6ff'],['♬','Four notes','#8ff0c9'],['♭','Flat','#ffc8d9'],['♯','Sharp','#ffd59e'],['♮','Natural','#c9e7a6'],['𝄞','Treble clef','#b8e3ff'],['𝄢','Bass clef','#ffd1f3'],['𝄐','Pause (fermata)','#e2d4ff']];
const musicCardName=v=>musicSymbols.find(m=>m[0]===v)?.[1]||'';
const musicCardColor=v=>musicSymbols.find(m=>m[0]===v)?.[2]||'#fff';
const countItems=[['🍎','apples'],['⭐','stars'],['🌸','flowers'],['🐟','fish'],['🎈','balloons'],['🐱','cats'],['🚗','cars'],['🍌','bananas'],['☕','cups'],['🐦','birds']];
const LETTER_COLORS=['#ff8a80','#ffd54f','#81d4fa','#a5d6a7','#ce93d8','#ffab91'];
const PIANO_KEYS=[['C',261.63,'#ff8a80'],['D',293.66,'#ffb74d'],['E',329.63,'#ffd54f'],['F',349.23,'#a5d6a7'],['G',392.00,'#81d4fa'],['A',440.00,'#9fa8da'],['B',493.88,'#ce93d8']].map(([name,freq,color])=>({name,freq,color}));
const pairCount=6;
const lastGameItems={};
function freshItems(gameId,pool,count,key=item=>item){const previous=new Set(lastGameItems[gameId]||[]),available=pool.filter(item=>!previous.has(key(item))),source=available.length>=count?available:pool,picked=source.map(v=>({v,r:Math.random()})).sort((a,b)=>a.r-b.r).map(x=>x.v).slice(0,count);lastGameItems[gameId]=picked.map(key);return picked;}
const shuffled=a=>a.map(v=>({v,r:Math.random()})).sort((a,b)=>a.r-b.r).map(x=>x.v);
const randomInt=(min,max)=>min+Math.floor(Math.random()*(max-min+1));
let pianoAudio=null;
function playTone(freq,ms=420){try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;pianoAudio||=new C();if(pianoAudio.state==='suspended')pianoAudio.resume();const o=pianoAudio.createOscillator(),g=pianoAudio.createGain(),t=pianoAudio.currentTime;o.type='triangle';o.frequency.value=freq;g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(0.4,t+0.02);g.gain.exponentialRampToValueAtTime(0.0001,t+ms/1000);o.connect(g).connect(pianoAudio.destination);o.start(t);o.stop(t+ms/1000+0.05);}catch{}}
function playMelody(){
 clearTimeout(gameTimer);gameData.listening=true;gameData.played=[];gameData.feedback='';gameData.lit=-1;render();
 let i=0;const step=()=>{if(game!=='piano')return;if(i>=gameData.melody.length){gameData.lit=-1;gameData.listening=false;render();return;}gameData.lit=gameData.melody[i];playTone(PIANO_KEYS[gameData.lit].freq);render();i++;gameTimer=setTimeout(()=>{gameData.lit=-1;render();gameTimer=setTimeout(step,180);},520);};
 gameTimer=setTimeout(step,400);
}
function letterQuestions(){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''),targets=freshItems('letters',alphabet.slice(0,24),5);
 return targets.map((letter,n)=>{
  const idx=alphabet.indexOf(letter),answer=n%2===0?letter:alphabet[idx+2];
  const distractors=shuffled(alphabet.filter(x=>x!==answer)).slice(0,3);
  return n%2===0?{prompt:'Tap the same letter',show:letter,answer,options:shuffled([answer,...distractors])}:{prompt:'Which letter comes next?',show:`${letter} ${alphabet[idx+1]} ?`,answer,options:shuffled([answer,...distractors])};
 });
}
function countQuestions(){
 return freshItems('count',countItems,5,item=>item[0]).map(([icon,name])=>{const count=randomInt(2,9),options=new Set([count]);while(options.size<4){const o=count+randomInt(-3,3);if(o>=1&&o<=12)options.add(o);}return {icon,name,count,options:shuffled([...options])};});
}
let gameVoiceMuted=false;
function startGame(id){
 clearTimeout(gameTimer);game=id;const level=levelOf(id);
 if(id==='pairs'){const icons=freshItems('pairs',gameIcons,pairCount+(level-1)*2);gameData={cards:shuffled([...icons,...icons]),open:[],matched:[],moves:0,locked:false,tries:icons.length+2};}
 if(id==='music'){const symbols=freshItems('music',musicSymbols,4+level,m=>m[0]).map(m=>m[0]);gameData={cards:shuffled([...symbols,...symbols]),open:[],matched:[],moves:0,locked:false,tries:symbols.length+2};}
 if(id==='sequence')gameData={sequence:Array.from({length:3+level},()=>Math.floor(Math.random()*9)+1),hidden:false,tries:3};
 if(id==='attention'){const cells=8+level*4,[common,different,hint]=freshItems('attention',oddPairs,1,pair=>pair[2])[0],swap=Math.random()<.5,main=swap?different:common,other=swap?common:different,odd=shuffled(Array.from({length:cells},(_,i)=>i)).slice(0,randomInt(1,4)).sort((a,b)=>a-b);gameData={odd,found:[],hint,tries:3,symbols:Array.from({length:cells},(_,i)=>odd.includes(i)?other:main)};}
 if(id==='recall'){const picked=freshItems('recall',recallWords,2+level,word=>word[0]);gameData={words:picked.map(([w])=>w),icons:picked.map(([,i])=>i),hidden:false,tries:3};}
 if(id==='piano'){const length=level===1?randomInt(3,4):3+level;let melody;do{melody=Array.from({length},()=>randomInt(0,6));}while(JSON.stringify(melody)===JSON.stringify(lastGameItems.piano));lastGameItems.piano=melody;gameData={melody,played:[],lit:-1,listening:false,feedback:'',level,tries:3};render();playMelody();return;}
 if(id==='letters')gameData={questions:letterQuestions(),index:0,mistakes:0};
 if(id==='count')gameData={questions:countQuestions(),index:0,mistakes:0};
 gameData.level=level;render();speakGame();
}
function speakGame(){if(!gameVoiceMuted&&view==='games'&&game&&game!=='piano')autoSay(gameInstructions());}
// A wrong answer uses one try; when none are left the game starts again.
function loseTry(){gameData.tries--;if(gameData.tries>0)return false;gameData.lost=true;gameData.message='Have a rest, then try this level again.';render();return true;}
function win(message){gameData.won=true;gameData.message=message;render();if(!gameVoiceMuted)autoSay('Well done! '+message);markActivity('games').catch(()=>{});}
function answerRound(correct,next,finalMessage){
 const feedback=$('#game-feedback');
 if(!correct){gameData.mistakes++;if(feedback)feedback.textContent='Not quite — try another one.';return;}
 if(gameData.index+1>=gameData.questions.length){win(finalMessage(gameData.mistakes));return;}
 gameData.index++;render();next?.();
}
let speechRate=1;
const voiceOn=()=>state?.settings?.voice!==false;
// say() is for things the person asked to hear; autoSay() respects the voice setting.
function autoSay(text){return voiceOn()&&say(text);}
function say(text){if(!text||!('speechSynthesis' in window))return false;const u=new SpeechSynthesisUtterance(text);u.rate=speechRate*0.9;window.speechSynthesis.cancel();window.speechSynthesis.speak(u);return true;}
function stopSpeaking(){if('speechSynthesis' in window)window.speechSynthesis.cancel();}
function gameInstructions(){
 if(!game)return 'Choose a game to play.';if(gameData.won)return 'Well done! '+gameData.message;
 const q=gameData.questions?.[gameData.index];
 return {pairs:'Turn over two cards at a time and find the matching pictures.',music:'Turn over two cards at a time and match the music symbols.',
  sequence:gameData.hidden?'Type the numbers you remember.':'Remember these numbers: '+(gameData.sequence||[]).join(', '),
  attention:`Find the ${gameData.odd?.length===1?'picture that is':(gameData.odd?.length||1)+' pictures that are'} different.`,
  recall:gameData.hidden?'Type the words you remember.':'Remember these words: '+(gameData.words||[]).join(', '),
  piano:'Listen to the tune, then press the same piano keys in the same order.',
  letters:q?(q.prompt.startsWith('Tap')?`Tap the same letter: ${q.show}`:`Which letter comes after ${q.show.replace(' ?','').split(' ').join(', ')}?`):'',
  count:q?`How many ${q.name} can you count?`:''}[game]||'';
}
async function action(name){switch(name){
 case 'continue-after-verify':await continueAfterVerify(true);break;
 case 'forgot':case 'login':case 'roles':case 'register':case 'verify-request':view=name;render();break;
 case 'open-books':selectedBook=null;go('books');break;
 case 'open-music':go('music');break;
 case 'new-note':noteForm();break;
 case 'log-walk':logWalk();break;
 case 'start-walk':startWalk();break;
 case 'stop-walk':await stopWalk();break;
 case 'close-book':stopReading();selectedBook=null;render();window.scrollTo(0,0);break;
 case 'read-aloud':readerReading=true;render();readPage();break;
 case 'stop-reading':stopReading();render();break;
 case 'text-size':readerSize=(readerSize+1)%READER_SIZES.length;render();break;
 case 'voice-speed':voiceSpeedIndex=(voiceSpeedIndex+1)%VOICE_SPEEDS.length;speechRate=VOICE_SPEEDS[voiceSpeedIndex][1];if(readerReading)readPage();render();break;
 case 'download-book':downloadBook();break;
 case 'finish-reading':if(!(state.activities[day()]||[]).includes('read'))await api('activity',{id:'read'});await refresh();stopReading();selectedBook=null;render();toast('Reading saved for today.');break;
 case 'pause-music':calmingAudio.pause();musicPlaying=false;render();break;
 case 'close-modal':hideModal();break;
 case 'back':goBack();break;
 case 'add-contact':contactForm();break;
 case 'edit-profile':editingProfile=true;render();window.scrollTo(0,0);break;
 case 'change-password':showModal(`<h2>Change password</h2><form id="password-form">${field('Current password','current','password','','required autocomplete="current-password"')}${field('New password','password','password','','required minlength="8" autocomplete="new-password"')}${field('Confirm new password','confirm','password','','required minlength="8" autocomplete="new-password"')}<div class="form-error" role="alert"></div><button class="btn full" type="submit">Save new password</button></form>`);break;
 case 'faq':showModal(`<h2>Questions</h2>${FAQ.map(([question,answer])=>`<details><summary>${question}</summary><p>${answer}</p></details>`).join('')}`);break;
 case 'download-data':downloadData();break;
 case 'add-place':addPlace();break;
 case 'share-link':await shareLink();break;
 case 'steps':requestSteps(true);break;
 case 'menu':menuModal();break;
 case 'start-test':await startTest();break;
 case 'start-exercise':await startExercise();break;
 case 'last-result':lastResult=null;view='result';render();window.scrollTo(0,0);break;
 case 'toggle-voice':voiceMuted=!voiceMuted;if(voiceMuted)stopSpeaking();else speakStep();render();break;
 case 'speak-answer':listen();break;
 case 'exit-test':showModal(`<h2>Exit this test?</h2><p>This unfinished test won’t be added to your history.</p><div class="actions">${button('Keep going','close-modal','outline')}${button('Exit','confirm-exit')}</div>`);break;
 case 'confirm-exit':hideModal();clearInterval(stepTimer);view=state.tests.length?'home':'test-intro';stopSpeaking();render();break;
 case 'next-question':await nextQuestion();break;
 case 'add-medicine':addMedicine();break;
 case 'edit-routine':editRoutine();break;
 case 'add-reminder':showModal(`<h2>Add a reminder</h2><form id="reminder-form">${field('What should I remind you about?','name','text','','required maxlength="80" placeholder="e.g. Call my daughter"')}${field('Time','time','time','','required')}<label class="field"><span>Type</span><select name="kind">${Object.entries(Routine.KINDS).reverse().map(([id,k])=>`<option value="${id}">${k.icon} ${k.label}</option>`).join('')}</select></label><div class="form-error" role="alert"></div><button class="btn full" type="submit">Save reminder</button></form>`);break;
 case 'test-phone-reminder':phoneReminders()?.send('test');toast('Playing a test reminder…');break;
 case 'photo-menu':photoMenu();break;
 case 'remove-photo':hideModal();await api('photo',{imageId:'',patient:selectedPatient},'PUT');await refresh();render();toast('Photo removed.');break;
 case 'med-review':await api('medicine/review',{patient:selectedPatient});await refresh();render();toast('Review recorded.');break;
 case 'link-patient':showModal(`<h2>Link a patient</h2><p class="muted">Open the Caregiver screen on the patient’s phone.</p><label class="btn full file-btn">📷 Scan their QR code<input type="file" accept="image/*" capture="environment" data-qr-file hidden></label><div class="form-error" id="qr-error" role="alert"></div><p class="center muted">or type the code</p><form id="link-form">${field('Patient Code','code','text','','required maxlength="12" minlength="12" autocapitalize="characters"')}<div class="form-error" role="alert"></div><button class="btn full">Connect patient</button></form>`);break;
 case 'copy-code':try{await navigator.clipboard.writeText(user.linkCode);toast('Code copied. Share it only with a trusted caregiver.');}catch{toast('Copy the code displayed above.');}break;
 case 'rotate-code':user=(await api('rotate-code',{})).user;render();toast('A new connection code is ready.');break;
 case 'sos':sosModal();break;
 case 'alerts':if($('#modal').open)hideModal();alertsModal();break;
 case 'share-location':await shareLocation();break;
 case 'stop-location':await stopLocation();await refresh();render();break;
 case 'enable-notifications':await enableNotifications();break;
 case 'export-report':if(window.MemoraidExport){const record=current();window.MemoraidExport.postMessage(JSON.stringify({name:currentUser()?.name,generated:date(new Date(),{year:'numeric',month:'long',day:'numeric'}),period:tabPeriod,summary:periodSummary(record,{Daily:1,Weekly:7,Monthly:30}[tabPeriod]).map(([,label,value])=>[label,String(value)]),tests:(record?.tests||[]).slice().reverse().map(t=>[date(t.at,{year:'numeric',month:'short',day:'numeric'}),is6cit(t)?`${percentOf(t)}% (${pointsOf(t)} of 28)`:`${t.score}/100`,is6cit(t)?levelInfo(t).label:'Older exercise'])}));}else window.print();break;
 case 'logout':watching=false;window.MemoraidWatch?.postMessage('off');if(phoneReminders()){lastPhoneSync='';phoneReminders().send('sync',{enabled:false,items:[]});}stopMelody();stopReading();lastStageResult=null;lastResult=null;clearInterval(stepTimer);calmingAudio.pause();musicPlaying=false;activeTrack='';await stopLocation();await api('logout',{});clearTimeout(reactionTimer);clearTimeout(gameTimer);hideModal();user=null;state=null;view='login';render();break;
 case 'hide-game':gameData.hidden=true;render();speakGame();break;
 case 'next-level':gameLevels[game]=Math.min(MAX_LEVEL,gameData.level+1);startGame(game);break;
 case 'toggle-game-voice':gameVoiceMuted=!gameVoiceMuted;if(gameVoiceMuted)stopSpeaking();else speakGame();render();break;
 case 'replay-game':startGame(game);break;
 case 'piano-listen':playMelody();break;
 default:if(screens[name])go(name);
}}
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.togglePassword!==undefined){e.preventDefault();const input=b.parentElement.querySelector('input'),show=input.type==='password';input.type=show?'text':'password';b.textContent=show?'🙈':'👁';b.setAttribute('aria-label',show?'Hide password':'Show password');b.setAttribute('aria-pressed',String(show));input.focus();return;}try{
 if(b.dataset.nav){if($('#modal').open)hideModal();go(b.dataset.nav);return;}
 if(b.dataset.action){const lock=b.dataset.action==='next-question'&&q===questions.length-1;if(lock&&pending)return;if(lock)pending=true;try{await action(b.dataset.action);}finally{if(lock)pending=false;}return;}
 if(b.dataset.role){role=b.dataset.role;render();return;}
 if(b.dataset.picture){const free=testPictures.order.findIndex((_,i)=>!pictureAnswer[i]);if(free>=0){pictureAnswer[free]=b.dataset.picture;render();}return;}
 if(b.dataset.clock){clockAnswer=b.dataset.clock;render();return;}
 if(b.dataset.pictureSlot!==undefined){delete pictureAnswer[Number(b.dataset.pictureSlot)];render();return;}
 if(b.dataset.period){tabPeriod=b.dataset.period;render();return;}
 if(b.dataset.mood){await api('mood',{mood:b.dataset.mood});await refresh();render();return;}
 if(b.dataset.book){stopReading();selectedBook=b.dataset.book;readerPage=0;if(view!=='books'){view='books';}if(voiceOn()&&'speechSynthesis' in window)readerReading=true;render();window.scrollTo(0,0);if(readerReading)readPage();return;}
 if(b.dataset.page!==undefined){const reading=readerReading;stopReading();readerPage=Number(b.dataset.page);render();window.scrollTo(0,0);if(reading){readerReading=true;render();readPage();}return;}
 if(b.dataset.musicCategory){musicCategory=b.dataset.musicCategory;render();return;}
 if(b.dataset.bookCategory){bookCategory=b.dataset.bookCategory;render();return;}
 if(b.dataset.melody){playMelodySong(b.dataset.melody);return;}
 if(b.dataset.downloadMelody){await downloadMelody(b.dataset.downloadMelody);return;}
 if(b.dataset.revealSong){revealedSongs.add(b.dataset.revealSong);render();return;}
 if(b.dataset.say){if(!say(b.dataset.say))toast('Read aloud is not supported on this device.');return;}
 if(b.dataset.track){stopMelody();await toggleMusic(b.dataset.track);return;}
 if(b.dataset.deleteWalk){await api('walk',{id:b.dataset.deleteWalk},'DELETE');await refresh();render();logWalk();return;}
 if(b.dataset.activity){await api('activity',{id:b.dataset.activity});await refresh();render();return;}
 if(b.dataset.medicine){const fromReminder=$('#modal').open&&b.closest('.med-reminder');if(b.dataset.time)await api('medicine/dose',{id:b.dataset.medicine,time:b.dataset.time});else await api('medicine/toggle',{id:b.dataset.medicine});if(fromReminder){hideModal();toast('Dose recorded. Well done.');}await refresh();render();return;}
 if(b.dataset.routineDone){const fromReminder=$('#modal').open&&b.closest('.med-reminder');const r=await api('routine/done',{id:b.dataset.routineDone});if(fromReminder)hideModal();if(r.done)toast(fromReminder?'Well done.':'Marked as done.');await refresh();render();return;}
 if(b.dataset.speakRoutine){if(!speakRoutine(Routine.items(state).find(r=>r.id===b.dataset.speakRoutine)))toast('Spoken reminders are not supported on this device.');return;}
 if(b.dataset.removeRoutine!==undefined){b.closest('[data-routine-row]').remove();return;}
 if(b.dataset.editContact){contactForm(b.dataset.editContact);return;}
 if(b.dataset.removeContact){hideModal();await saveContacts(emergencyContacts().filter(c=>c.id!==b.dataset.removeContact));toast('Contact removed.');return;}
 if(b.dataset.removeVital){await api('vitals',{id:b.dataset.removeVital,patient:selectedPatient},'DELETE');await refresh();render();return;}
 if(b.dataset.editNote){noteForm(b.dataset.editNote);return;}
 if(b.dataset.removeNote){if(!confirm('Delete this note?'))return;await api('notes',{id:b.dataset.removeNote},'DELETE');await refresh();render();return;}
 if(b.dataset.removePlace){await api('places',{places:(current()?.places||[]).filter(p=>p.id!==b.dataset.removePlace),patient:selectedPatient},'PUT');await refresh();render();return;}
 if(b.dataset.medTab){medTab=b.dataset.medTab;render();return;}
 if(b.dataset.editMedicine){const m=current()?.medicines.find(x=>x.id===b.dataset.editMedicine);if(m)addMedicine(m);return;}
 if(b.dataset.speakMedicine){const m=current()?.medicines.find(x=>x.id===b.dataset.speakMedicine);if(!speakMedicine(m))toast('Spoken reminders are not supported on this device.');return;}
 if(b.dataset.snooze){snoozedDoses.set(b.dataset.snooze,Date.now()+10*60000);notified.delete(b.dataset.snooze);hideModal();toast('Reminder snoozed for 10 minutes.');return;}
 if(b.dataset.deletePrescription){if(!confirm('Remove this prescription photo?'))return;await api('prescription',{id:b.dataset.deletePrescription,patient:selectedPatient},'DELETE');await refresh();render();toast('Prescription removed.');return;}
 if(b.dataset.deleteMedicine){showModal(`<h2>Remove reminder?</h2><p>This removes the schedule from Memoraid.</p><div class="actions">${button('Cancel','close-modal','outline')}<button class="btn danger" data-confirm-delete="${b.dataset.deleteMedicine}">Remove</button></div>`);return;}
 if(b.dataset.confirmDelete){await api('medicine',{id:b.dataset.confirmDelete,patient:selectedPatient},'DELETE');hideModal();await refresh();render();return;}
 if(b.dataset.unlink){showModal(`<h2>Disconnect this account?</h2><p>The caregiver will lose access to the patient’s data.</p><div class="actions">${button('Cancel','close-modal','outline')}<button class="btn danger" data-confirm-unlink="${b.dataset.unlink}">Disconnect</button></div>`);return;}
 if(b.dataset.confirmUnlink){await api('unlink',{id:b.dataset.confirmUnlink});hideModal();await refresh();render();return;}
 if(b.dataset.ack){await api('alert/ack',{id:b.dataset.ack,patient:b.dataset.patient});await refresh();hideModal();render();toast('Alert acknowledged.');return;}
 if(b.dataset.game){startGame(b.dataset.game);return;}
 if(b.dataset.card!==undefined){const i=Number(b.dataset.card);if(gameData.locked||gameData.open.includes(i)||gameData.matched.includes(i))return;gameData.open.push(i);if(gameData.open.length===2){gameData.moves++;const[a,c]=gameData.open;if(gameData.cards[a]===gameData.cards[c]){gameData.matched.push(a,c);gameData.open=[];if(gameData.matched.length===gameData.cards.length){win(game==='music'?`You matched all the music cards in ${gameData.moves} moves.`:`You found all ${pairCount} pairs in ${gameData.moves} moves.`);return;}}else{if(loseTry())return;gameData.locked=true;gameTimer=setTimeout(()=>{if(!['pairs','music'].includes(game))return;gameData.open=[];gameData.locked=false;render();},850);}}render();return;}
 if(b.dataset.odd!==undefined){const i=Number(b.dataset.odd);if(gameData.found.includes(i))return;if(gameData.odd.includes(i)){gameData.found.push(i);if(gameData.found.length===gameData.odd.length){win(`You found ${gameData.odd.length===1?'the different picture':'all '+gameData.odd.length+' different pictures'}.`);return;}render();$('#game-feedback').textContent='Good! Keep looking.';}else if(!loseTry())$('#game-feedback').textContent=`Look for the ${gameData.hint} that is a little different. ${gameData.tries} tries left.`;return;}
 if(b.dataset.piano!==undefined){if(gameData.listening)return;const k=Number(b.dataset.piano);playTone(PIANO_KEYS[k].freq);if(k!==gameData.melody[gameData.played.length]){if(loseTry())return;gameData.played=[];gameData.feedback=`Not quite. Press “Listen again”. ${gameData.tries} tries left.`;render();return;}gameData.played.push(k);gameData.feedback='';if(gameData.played.length===gameData.melody.length){win('You played the whole melody!');return;}render();return;}
 if(b.dataset.letter!==undefined){const q=gameData.questions[gameData.index];answerRound(b.dataset.letter===q.answer,null,m=>m?`You finished all the letter questions with ${m} retr${m===1?'y':'ies'}.`:'You answered every letter question correctly!');return;}
 if(b.dataset.count!==undefined){const q=gameData.questions[gameData.index];answerRound(Number(b.dataset.count)===q.count,null,m=>m?`You counted all five rounds with ${m} retr${m===1?'y':'ies'}.`:'You counted every picture correctly!');return;}
 }catch(err){toast(err.message);}});
document.addEventListener('invalid',e=>{if(e.target.name!=='email')return;e.preventDefault();e.target.setAttribute('aria-invalid','true');const error=e.target.form?.querySelector('.form-error');if(error)error.textContent=emailError;e.target.focus();},true);
document.addEventListener('input',e=>{if(e.target.id==='note-search'){noteQuery=e.target.value;const list=$('#note-list');list.innerHTML=noteList(Number(list.dataset.limit));return;}if(e.target.id==='music-search'||e.target.id==='book-search'){const id=e.target.id;if(id==='music-search')musicQuery=e.target.value;else bookQuery=e.target.value;render();const input=document.getElementById(id);if(input){input.focus();input.setSelectionRange(input.value.length,input.value.length);}return;}if(e.target.id==='music-volume'){calmingAudio.volume=Number(e.target.value)/100;return;}if(e.target.matches('[data-contact]')){contactError(e.target);const error=e.target.form.querySelector('.form-error');if(error?.textContent.startsWith('Enter a valid '))error.textContent='';return;}if(e.target.name!=='email')return;e.target.removeAttribute('aria-invalid');const error=e.target.form?.querySelector('.form-error');if(error?.textContent===emailError)error.textContent='';});
document.addEventListener('focusout',e=>{if(e.target.matches('[data-contact]')){try{validateContact(e.target);}catch{}}});
document.addEventListener('keydown',e=>{if(e.key!=='Enter'||e.isComposing||view!=='test'||e.target.id!=='answer')return;e.preventDefault();e.target.blur();action('next-question').catch(err=>toast(err.message));});
document.addEventListener('submit',async e=>{e.preventDefault();const form=e.target,formId=form.getAttribute('id'),values=Object.fromEntries(new FormData(form)),submit=form.querySelector('[type=submit]')||form.querySelector('button:not([data-toggle-password])');if(submit.disabled)return;submit.disabled=true;const error=form.querySelector('.form-error');if(error)error.textContent='';try{
 if(['login-form','register-form','forgot-form','verification-form'].includes(formId)){values.email=String(values.email??'').trim().toLowerCase();if(!validEmail(values.email)){const email=form.elements.namedItem('email');email.setAttribute('aria-invalid','true');email.focus();throw new Error(emailError);}}
 if(['register-form','profile-form','doctor-form','contact-form'].includes(formId)){for(const input of form.querySelectorAll('[data-contact]')){try{values[input.name]=validateContact(input);values[input.name+'Country']=form.elements.namedItem(input.name+'Country').value;}catch(err){input.focus();throw err;}}}
 if(formId==='verification-form'){const result=await api('resend-verification',{email:values.email});verificationEmail=values.email;verificationDelivery=result.delivery;verificationError='';view='verify-sent';render();toast(result.message);}
 if(formId==='forgot-form'){const result=await api('forgot-password',{email:values.email});resetDelivery=result.delivery;view='reset-sent';render();}
 if(formId==='reset-form'){checkNewPassword(values.password,values.confirm);await api('reset-password',{token:resetToken,password:values.password});resetToken='';user=null;stopLocation(false);view='login';render();toast('Password updated. Log in with your new password.');}
 if(formId==='login-form'||formId==='register-form'){const isRegister=formId==='register-form';if(isRegister){checkNewPassword(values.password,values.confirm);if(role==='patient')checkNewPassword(values.caregiverPassword,values.caregiverConfirm,'Caregiver: ');}
  const registration=isRegister?{name:values.name,email:values.email,password:values.password,role,age:values.age,gender:values.gender,phone:values.phone,phoneCountry:values.phoneCountry,...(role==='patient'?{caregiver:{name:values.caregiverName,email:values.caregiverEmail.trim().toLowerCase(),phone:values.caregiverPhone,phoneCountry:values.caregiverPhoneCountry,password:values.caregiverPassword}}:{})}:values;
  const result=await api(isRegister?'register':'login',isRegister?registration:values);
  waitingKey=result.waitKey||'';caregiverToConfirm=result.caregiver?.isNew?result.caregiver.email:'';if(result.verificationRequired){verificationEmail=values.email;verificationDelivery=result.delivery;verificationError='';user=null;view='verify-sent';render();}else{user=result.user;await refresh();view=user.role==='patient'?(state.tests.length?'home':'test-intro'):'caregiver';render();}}
 if(formId==='profile-form'){user=(await api('profile',values,'PATCH')).user;editingProfile=false;await refresh();render();window.scrollTo(0,0);toast('Profile saved.');}
 if(formId==='password-form'){checkNewPassword(values.password,values.confirm);await api('change-password',{current:values.current,password:values.password});hideModal();toast('Password changed.');}
 if(formId==='place-form'){await savePlace(values);}
 if(formId==='goto-form'){await goTo(values.destination);}
 if(formId==='contact-form'){const entry={id:values.id,name:values.name,relation:values.relation,phone:values.emergency,phoneCountry:values.emergencyCountry},list=emergencyContacts(),at=list.findIndex(c=>c.id===values.id);if(at>=0)list.splice(at,1,entry);else list.push(entry);await saveContacts(list);hideModal();toast('Contact saved.');}
 if(formId==='vitals-form'){await api('vitals',{...values,patient:selectedPatient});const bp=Routine.items(current()||state).find(isPressure);if(user.role==='patient'&&bp&&!Routine.doneOn(state,Med.localNow().date)[bp.id]&&Routine.open(bp,state))await api('routine/done',{id:bp.id});await refresh();render();window.scrollTo(0,0);toast('Reading saved.');}
 if(formId==='note-form'){await api('notes',{id:values.id,title:values.title,text:values.text},values.id?'PUT':'POST');hideModal();noteQuery='';await refresh();render();toast('Note saved.');}
 if(formId==='walk-form'){await api('walk',{minutes:Number(values.minutes),time:values.time});hideModal();await refresh();render();toast('Walking time saved.');}
 if(formId==='stage-form'){const r=await api('stage-check',{sex:values.sex,age:Number(values.age),mmse:Number(values.mmse),documented:form.querySelector('[name="documented"]').checked});lastStageResult=r.result;await refresh();render();window.scrollTo(0,0);}
 if(formId==='medicine-form'){const data={...values,days:[...form.querySelectorAll('[name="day"]:checked')].map(x=>Number(x.value)),imageId:medPhotoId,patient:selectedPatient};delete data.day;await api('medicine',data,values.id?'PUT':'POST');hideModal();await refresh();render();toast(values.id?'Medicine updated.':'Reminder saved.');}
 if(formId==='reminder-form'){await api('routine',{items:[...Routine.items(current()),{id:'',kind:values.kind,name:values.name,time:values.time,enabled:true}],patient:selectedPatient},'PUT');hideModal();await refresh();render();toast('Reminder added.');}
 if(formId==='routine-form'){const items=[...form.querySelectorAll('[data-routine-row]')].map(row=>({id:row.dataset.id,kind:row.dataset.kind,name:row.querySelector('[data-field=name]').value.trim(),time:row.querySelector('[data-field=time]').value,enabled:row.querySelector('[data-field=enabled]').checked}));const newName=String(values.newName||'').trim();if(newName||values.newTime){if(!newName||!values.newTime)throw new Error('Enter both a name and a time for the new reminder.');items.push({id:'',kind:'health',name:newName,time:values.newTime,enabled:true});}await api('routine',{items,patient:selectedPatient},'PUT');hideModal();await refresh();render();toast('Reminders saved.');}
 if(formId==='prescription-form'){if(!prescriptionData)throw new Error('Take or choose a prescription photo first.');const imageId=await uploadImage(prescriptionData);await api('prescription',{imageId,note:values.note,patient:selectedPatient});prescriptionData='';prescriptionPreview='';await refresh();render();toast('Prescription saved.');}
 if(formId==='doctor-form'){await api('doctor',{...values,patient:selectedPatient},'PUT');await refresh();render();toast('Doctor information saved.');}
 if(formId==='link-form'){await api('link',values);hideModal();await refresh();render();toast('Patient connected.');}
 if(formId==='game-form'){const words=values.answer.trim().toLowerCase().split(/[\s,;]+/);if(game==='sequence'){if(words.join('')===gameData.sequence.join(''))win('You remembered the complete sequence.');else if(!loseTry())error.textContent=`Not quite. ${gameData.tries} tries left.`;}else{const n=gameData.words.filter(w=>words.includes(w.toLowerCase())).length;if(n===gameData.words.length)win(`You remembered all ${n===3?'three':n} words.`);else if(!loseTry())error.textContent=`You remembered ${n} of ${gameData.words.length} words. ${gameData.tries} tries left.`;}}
 }catch(err){if(err.verificationRequired){waitingKey=err.waitKey||'';verificationEmail=values.email;verificationDelivery=err.delivery;verificationError='';user=null;view='verify-sent';render();}else if(error)error.textContent=err.message;else toast(err.message);}finally{submit.disabled=false;}});
document.addEventListener('change',async e=>{try{if(e.target.id==='voice-on'){await saveVoice(e.target.checked);render();toast(e.target.checked?'Voice is on.':'Voice is off.');return;}if(e.target.matches('[data-qr-file]')){const file=e.target.files?.[0];if(!file)return;try{await linkFromPhoto(file);}catch(err){const box=$('#qr-error');if(box)box.textContent=err.message;else toast(err.message);}return;}if(e.target.dataset.shareWith){await api('location/share',{caregivers:[...document.querySelectorAll('[data-share-with]:checked')].map(x=>x.dataset.shareWith)},'PUT');await refresh();toast('Saved.');return;}if(e.target.id==='phone-reminders'){localStorage.setItem('memoraid.phoneReminders',e.target.checked?'on':'off');if(e.target.checked)phoneReminders()?.send('enable');syncPhoneReminders(true);toast(e.target.checked?'Phone reminders turned on.':'Phone reminders turned off.');render();return;}if(e.target.matches('[data-patient-photo]')){const file=e.target.files?.[0];if(!file)return;if($('#modal').open)hideModal();toast('Uploading photo…');const imageId=await uploadImage(await readImage(file,480));await api('photo',{imageId,patient:selectedPatient},'PUT');await refresh();render();toast('Photo saved.');return;}if(e.target.id==='medicine-photo'){const box=$('#medicine-photo-preview');box.textContent='Uploading photo…';try{medPhotoId=await uploadImage(await readImage(e.target.files?.[0],480));box.innerHTML=medImg(medPhotoId,'Medicine photo','med-photo large');}catch(err){box.textContent=err.message;}return;}if(e.target.matches('[data-prescription-file]')){prescriptionData=await readImage(e.target.files?.[0],1400);prescriptionPreview=prescriptionData;render();return;}if(e.target.id==='voice-setting'){state.settings={...state.settings,voiceReminders:e.target.checked};await api('settings',state.settings,'PATCH');toast(e.target.checked?'Spoken reminders on.':'Spoken reminders off.');return;}if(e.target.matches('[data-phone-country]')){updatePhoneHint(e.target);return;}if(e.target.id==='patient-picker'){selectedPatient=e.target.value;render();}if(['notification-setting','text-setting'].includes(e.target.id)){if(e.target.id==='notification-setting'&&e.target.checked){await enableNotifications();return;}state.settings={notifications:$('#notification-setting').checked,largeText:$('#text-setting').checked,language:'en',voiceReminders:state.settings.voiceReminders!==false,voice:voiceOn()};await api('settings',state.settings,'PATCH');await refresh();render();}}catch(err){toast(err.message);}});
function startHold(e){if(e.target.id!=='sos-hold'||e.target.disabled)return;e.preventDefault();e.target.classList.add('holding');clearTimeout(holdingTimer);holdingTimer=setTimeout(()=>sendSOS().catch(err=>toast(err.message)),2000);}
function endHold(){clearTimeout(holdingTimer);$('#sos-hold')?.classList.remove('holding');}
document.addEventListener('pointerdown',startHold);document.addEventListener('pointerup',endHold);document.addEventListener('pointercancel',endHold);document.addEventListener('pointerleave',e=>{if(e.target.id==='sos-hold')endHold();},true);
document.addEventListener('keydown',e=>{if(e.target.id==='sos-hold'&&[' ','Enter'].includes(e.key)&&!e.repeat)startHold(e);});document.addEventListener('keyup',e=>{if(e.target.id==='sos-hold')endHold();});$('#modal').addEventListener('close',endHold);
const notified=new Set(),urgentShown=new Set();
let ticking=false;
// A patient's SOS (or a worrying test result) fills the caregiver's screen with sound and vibration.
function checkUrgentAlerts(){
 if(user?.role!=='caregiver'||$('#sos-urgent'))return;
 const dayAgo=Date.now()-86400000;
 for(const p of patients)for(const a of [...p.state.alerts].reverse()){
  if(a.acknowledged||!['sos','screening'].includes(a.type)||urgentShown.has(a.id)||new Date(a.at).getTime()<dayAgo)continue;
  urgentShown.add(a.id);
  const sos=a.type==='sos',spot=a.location||p.state.location,phone=(p.user.phone||'').replace(/[^+\d]/g,'');
  if($('#modal').open)hideModal();
  showModal(`<div class="urgent ${sos?'sos':''}" id="sos-urgent" role="alert"><div class="urgent-icon">${sos?'🆘':'⚠️'}</div><h2>${sos?esc(p.user.name)+' needs help':'Memory test alert'}</h2><p>${esc(a.message)}</p><p class="muted">${new Date(a.at).toLocaleString('en-US',{timeZone:'Asia/Karachi'})}</p><div class="actions column">${phone?`<a class="btn full" href="tel:${esc(phone)}">📞 Call ${esc(p.user.name)}</a>`:''}${sos&&spot?`<a class="btn outline full" href="https://www.google.com/maps/dir/?api=1&destination=${spot.lat},${spot.lng}" target="_blank" rel="noopener">📍 Go to their location</a>`:''}<button class="btn outline full" data-ack="${a.id}" data-patient="${p.user.id}">✓ I have seen this</button></div></div>`);
  if(sos){playAlarm();navigator.vibrate?.([500,200,500,200,500]);say(`${p.user.name} needs help.`);}
  return;
 }
}
async function tick(){if(!user||document.hidden||ticking)return;ticking=true;try{await refresh();checkUrgentAlerts();if(['home','caregiver','progress','location','reminders'].includes(view)&&!$('#modal').open&&!document.activeElement?.matches('input,textarea,select'))render();const now=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Karachi',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date());checkMedicineReminders();checkRoutineReminders();if(user.role==='caregiver')for(const p of patients)for(const a of p.state.alerts){if(a.acknowledged||notified.has(a.id))continue;notified.add(a.id);toast(a.message);if(state.settings.notifications&&'Notification'in window&&Notification.permission==='granted')new Notification('Memoraid caregiver alert',{body:a.message,icon:'/memoraid-mark-192.png'});}}catch(err){console.warn(err.message);}finally{ticking=false;}}
// Caregivers check every 5 seconds, so an SOS shows almost at once.
setInterval(()=>{if(user?.role==='caregiver')tick();},5000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick();});
// The email link may be opened on a different device. This phone then signs in by itself.
async function continueAfterVerify(tell=false){
 if(!waitingKey||user)return;
 try{
  const result=await api('verification-wait',{key:waitingKey});
  if(!result.verified){if(tell)toast('Not confirmed yet. Open the link in the email first.');return;}
  if(user)return;user=result.user;waitingKey='';await refresh();view=user.role==='patient'?(state.tests.length?'home':'test-intro'):'caregiver';render();toast('Email confirmed. Welcome to Memoraid.');playAlarm();
 }catch(err){if(tell)toast(err.message);}
}
setInterval(()=>{if(view==='verify-sent'&&!document.hidden)continueAfterVerify();},4000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&view==='verify-sent')continueAfterVerify();});
function openResetLink(){if(!location.hash.startsWith('#reset='))return false;resetToken=location.hash.slice(7);history.replaceState(null,'',location.pathname);user=null;view='reset';render();return true;}
function openVerificationLink(){if(!location.hash.startsWith('#verify='))return false;const token=location.hash.slice(8);history.replaceState(null,'',location.pathname);stopLocation(false);user=null;view='verifying';render();void (async()=>{try{user=(await api('verify-email',{token})).user;await refresh();if(user.role==='patient')await startTest();else{view='caregiver';render();}toast('Email verified. Welcome to Memoraid.');}catch(err){user=null;verificationError=err.message;view='verify-error';render();}})();return true;}
function openAuthLink(){return openResetLink()||openVerificationLink();}
window.addEventListener('hashchange',openAuthLink);
async function boot(){const shown=new Promise(r=>setTimeout(r,window.MemoraidSplashMs??1800));if(!openAuthLink()){try{user=(await api('me')).user;await refresh();view=user.role==='patient'?(state.tests.length?'home':'test-intro'):'caregiver';}catch{user=null;view='login';}await shown;render();}booted=true;pollTimer=setInterval(tick,15000);}
setTimeout(boot,650);
