// Inside the Memoraid Android app, the WebView has no working speechSynthesis and ignores downloads.
// The app provides MemoraidSpeech and MemoraidDownload channels; this file connects the web app to them.
// In a normal browser neither channel exists and this file does nothing.
(function(root){
 'use strict';
 const speechChannel=root.MemoraidSpeech,downloadChannel=root.MemoraidDownload,reminderChannel=root.MemoraidReminders;
 // Phone reminders that sound while the app is closed (Android app 1.2.0 and later).
 if(reminderChannel&&typeof reminderChannel.postMessage==='function'){
  const native={available:true,status:null,send(action,payload){reminderChannel.postMessage(JSON.stringify({action,payload}));}};
  root.MemoraidNativeReminders=native;
  root.__memoraidReminderStatus=status=>{native.status=status;root.dispatchEvent(new root.CustomEvent('memoraid-reminder-status',{detail:status}));};
 }
 if(speechChannel&&typeof speechChannel.postMessage==='function'){
  const waiting=new Map();let sequence=0,current='';
  function Utterance(text){this.text=String(text??'');this.rate=1;this.lang='en-US';this.onend=null;this.onerror=null;}
  const synth={speaking:false,pending:false,paused:false,
   speak(utterance){const id='u'+(++sequence);current=id;waiting.set(id,utterance);this.speaking=true;speechChannel.postMessage(JSON.stringify({action:'speak',id,text:utterance.text,rate:Number(utterance.rate)||1}));},
   cancel(){waiting.clear();current='';this.speaking=false;speechChannel.postMessage(JSON.stringify({action:'stop'}));},
   getVoices(){return [];},pause(){},resume(){},addEventListener(){},removeEventListener(){}};
  root.__memoraidSpeechDone=id=>{const utterance=waiting.get(id);waiting.delete(id);if(id===current){current='';synth.speaking=false;}if(utterance&&typeof utterance.onend==='function')utterance.onend({type:'end',utterance});};
  Object.defineProperty(root,'speechSynthesis',{value:synth,configurable:true,writable:true});
  root.SpeechSynthesisUtterance=Utterance;
 }
 if(downloadChannel&&typeof downloadChannel.postMessage==='function'){
  const toBase64=blob=>new Promise((resolve,reject)=>{const reader=new root.FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]||'');reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);});
  root.MemoraidNativeSave=async(name,blob)=>{downloadChannel.postMessage(JSON.stringify({name,mime:blob.type||'application/octet-stream',data:await toBase64(blob)}));};
  root.document.addEventListener('click',async event=>{
   const link=event.target.closest&&event.target.closest('a[download]');if(!link||!link.href||link.href.startsWith('blob:'))return;
   event.preventDefault();
   try{const response=await root.fetch(link.href);if(!response.ok)throw new Error('Download failed');await root.MemoraidNativeSave(link.getAttribute('download')||link.href.split('/').pop(),await response.blob());}
   catch{root.alert('The file could not be downloaded. Check the connection and try again.');}
  },true);
 }
})(window);
