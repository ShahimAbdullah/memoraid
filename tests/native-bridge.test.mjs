import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
const bridge=await readFile(new URL('../public/native-bridge.js',import.meta.url),'utf8');

function appWindow(channels){
 const dom=new JSDOM('<!doctype html><body><a id="song" href="/audio/quiet-piano.wav" download>Download</a></body>',{url:'http://localhost/',runScripts:'outside-only'});
 const w=dom.window;Object.assign(w,channels);return w;
}

test('in the Android app, speech is sent to native text-to-speech and finishing continues the reader',()=>{
 const sent=[],w=appWindow({MemoraidSpeech:{postMessage:m=>sent.push(JSON.parse(m))}});w.eval(bridge);
 const u=new w.SpeechSynthesisUtterance('It is time for your medicine.');u.rate=0.9;let ended=0;u.onend=()=>ended++;
 w.speechSynthesis.speak(u);assert.equal(w.speechSynthesis.speaking,true);
 assert.deepEqual(sent[0],{action:'speak',id:'u1',text:'It is time for your medicine.',rate:0.9});
 w.__memoraidSpeechDone('u1');assert.equal(ended,1);assert.equal(w.speechSynthesis.speaking,false);
 w.speechSynthesis.speak(new w.SpeechSynthesisUtterance('Page two'));w.speechSynthesis.cancel();
 assert.deepEqual(sent.at(-1),{action:'stop'});w.__memoraidSpeechDone('u2');assert.equal(ended,1,'cancelled speech does not trigger onend');
});

test('in the Android app, downloads are sent to the native save dialog as base64',async()=>{
 const sent=[],w=appWindow({MemoraidDownload:{postMessage:m=>sent.push(JSON.parse(m))}});
 w.fetch=async()=>({ok:true,blob:async()=>new w.Blob(['RIFF-test'],{type:'audio/wav'})});w.eval(bridge);
 await w.MemoraidNativeSave('story.txt',new w.Blob(['Once upon a time'],{type:'text/plain'}));
 assert.deepEqual(sent[0],{name:'story.txt',mime:'text/plain',data:Buffer.from('Once upon a time').toString('base64')});
 w.document.getElementById('song').dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true}));
 for(let i=0;i<20&&sent.length<2;i++)await new Promise(r=>setTimeout(r,10));
 assert.equal(sent[1].name,'quiet-piano.wav');assert.equal(sent[1].mime,'audio/wav');assert.equal(Buffer.from(sent[1].data,'base64').toString(),'RIFF-test');
});

test('in a normal browser the bridge changes nothing',()=>{
 const w=appWindow({});const before=w.speechSynthesis;w.eval(bridge);
 assert.equal(w.speechSynthesis,before);assert.equal(w.MemoraidNativeSave,undefined);
});
