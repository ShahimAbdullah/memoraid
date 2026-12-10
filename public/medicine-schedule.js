(function(root){
 'use strict';
 // Shared by the server (missed-dose alerts) and the browser (timetable, reminders), so both agree on schedules.
 const TIME_ZONE='Asia/Karachi';
 const MISSED_AFTER_MINUTES=60;
 const MEALS={before:'Before meal',after:'After meal',with:'With meal',any:''};
 const DAY_NAMES=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
 const isTime=t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
 const isDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(Date.parse(d+'T00:00:00Z'));
 const minutes=t=>{const [h,m]=t.split(':').map(Number);return h*60+m;};
 function localNow(date=new Date()){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).map(p=>[p.type,p.value]));
  return {date:`${parts.year}-${parts.month}-${parts.day}`,time:`${parts.hour}:${parts.minute}`};
 }
 function addDays(date,n){const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
 const weekday=date=>new Date(date+'T00:00:00Z').getUTCDay();
 // Older reminders stored a single `time` and a `taken` list of dates; read them as one daily dose.
 function times(m){return (Array.isArray(m.times)&&m.times.length?m.times:[m.time]).filter(isTime).sort();}
 function days(m){return Array.isArray(m.days)&&m.days.length?m.days:[0,1,2,3,4,5,6];}
 function takenAt(m,date,time){
  const logged=m.doses?.[date]?.[time];if(logged)return logged;
  if(!m.doses&&Array.isArray(m.taken)&&m.taken.includes(date)&&time===times(m)[0])return date+'T'+time;
  return '';
 }
 function scheduledOn(m,date){
  if(m.startDate&&date<m.startDate)return false;
  if(m.endDate&&date>m.endDate)return false;
  if(m.createdAt&&date<localNow(new Date(m.createdAt)).date)return false;
  return days(m).includes(weekday(date));
 }
 function addedAfter(m,date,time){if(!m.createdAt)return false;const created=localNow(new Date(m.createdAt));return date===created.date&&time<=created.time;}
 function status(m,date,time,now=localNow()){
  if(takenAt(m,date,time))return 'taken';
  // A dose whose time had already passed when the medicine was added is never counted as missed.
  if(addedAfter(m,date,time))return 'pending';
  if(date<now.date||(date===now.date&&minutes(now.time)-minutes(time)>MISSED_AFTER_MINUTES))return 'missed';
  return 'pending';
 }
 function slot(time){const h=Number(time.slice(0,2));return h<12?'Morning':h<17?'Afternoon':'Night';}
 function dosesOn(medicines,date,now=localNow()){
  return (medicines||[]).filter(m=>scheduledOn(m,date)).flatMap(m=>times(m).filter(time=>date>=now.date||takenAt(m,date,time)||!addedAfter(m,date,time)).map(time=>({medicine:m,time,slot:slot(time),status:status(m,date,time,now),takenAt:takenAt(m,date,time)}))).sort((a,b)=>a.time.localeCompare(b.time)||a.medicine.name.localeCompare(b.medicine.name));
 }
 function completion(medicines,date,now=localNow()){
  const doses=dosesOn(medicines,date,now),taken=doses.filter(d=>d.status==='taken').length,missed=doses.filter(d=>d.status==='missed').length;
  return {total:doses.length,taken,missed,pending:doses.length-taken-missed,percent:doses.length?Math.round(taken/doses.length*100):null};
 }
 function lowStock(m){return Number.isFinite(m.quantity)&&m.quantity<=(Number.isFinite(m.lowStock)?m.lowStock:5);}
 function activeNames(medicines,date=localNow().date){return [...new Set((medicines||[]).filter(m=>!m.endDate||m.endDate>=date).map(m=>m.name.trim().toLowerCase()))].sort();}
 root.MemoraidMedicine={TIME_ZONE,MISSED_AFTER_MINUTES,MEALS,DAY_NAMES,isTime,isDate,minutes,localNow,addDays,weekday,times,days,takenAt,scheduledOn,status,slot,dosesOn,completion,lowStock,activeNames};

 // Daily routine reminders (namaz, meals, health). Namaz times are starting values for Karachi;
 // each family sets the times their local mosque uses.
 const ROUTINE_KINDS={namaz:{label:'Namaz',icon:'🕌'},meal:{label:'Meals',icon:'🍽️'},health:{label:'Health',icon:'❤️'},other:{label:'My reminders',icon:'🔔'}};
 const ROUTINE_DEFAULTS=[
  ['fajr','namaz','Fajr','05:45'],['zuhr','namaz','Zuhr','12:45'],['asr','namaz','Asr','16:00'],['maghrib','namaz','Maghrib','17:45'],['isha','namaz','Isha','19:30'],
  ['breakfast','meal','Breakfast','08:00'],['lunch','meal','Lunch','13:30'],['dinner','meal','Dinner','20:00'],
  ['water','health','Drink a glass of water','11:00'],['bp','health','Check blood pressure','09:30'],['walk','health','Take a 15 minute walk','16:00']
 ].map(([id,kind,name,time])=>({id,kind,name,time,enabled:true}));
 function routineItems(state){
  const items=Array.isArray(state?.routine?.items)?state.routine.items:ROUTINE_DEFAULTS;
  return items.filter(r=>ROUTINE_KINDS[r.kind]&&isTime(r.time)).slice().sort((a,b)=>minutes(a.time)-minutes(b.time));
 }
 function routineDone(state,date){return state?.routine?.done?.[date]||{};}
 // done | due (within the hour after its time) | missed | upcoming
 function routineStatus(item,state,now=localNow()){
  if(routineDone(state,now.date)[item.id])return 'done';
  const late=minutes(now.time)-minutes(item.time);
  return late<0?'upcoming':late<=MISSED_AFTER_MINUTES?'due':'missed';
 }
 // A reminder can be ticked only from its own time. A namaz or meal closes when the next one begins,
 // so only the current one can be marked; health and personal reminders stay open until midnight.
 function routineOpen(item,state,now=localNow()){
  const at=minutes(item.time),current=minutes(now.time);
  if(current<at)return false;
  if(item.kind!=='namaz'&&item.kind!=='meal')return true;
  const next=routineItems(state).find(r=>r.enabled!==false&&r.kind===item.kind&&minutes(r.time)>at);
  return !next||current<minutes(next.time);
 }
 root.MemoraidRoutine={KINDS:ROUTINE_KINDS,DEFAULTS:ROUTINE_DEFAULTS,items:routineItems,doneOn:routineDone,status:routineStatus,open:routineOpen};
})(typeof window==='object'?window:globalThis);
