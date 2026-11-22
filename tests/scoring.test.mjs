import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scoreAssessment} from '../scoring.mjs';
const now=new Date('2026-10-10T10:00:00Z');
const perfect=['memorized','Saturday','October','2026','93','21','world','6',500,'apple house book tree car'];
test('exercise scoring includes all domains without a clinical prediction',()=>{
 const r=scoreAssessment(perfect,now);assert.equal(r.score,100);assert.equal(r.memory,100);assert.equal(r.diagnostic,false);assert.equal(r.stage,undefined);
});
test('duplicate recall words cannot inflate memory score',()=>{
 const a=[...perfect];a[9]='apple apple apple apple apple';assert.equal(scoreAssessment(a,now).memory,20);
});
test('wrong orientation and attention reduce domain scores',()=>{
 const a=[...perfect];for(let i=1;i<=7;i++)a[i]='incorrect';const r=scoreAssessment(a,now);assert.equal(r.attention,0);assert.equal(r.orientation,0);assert.equal(r.score,50);
});
test('invalid reaction time and incomplete answers are rejected',()=>{
 assert.throws(()=>scoreAssessment([],now));const a=[...perfect];a[8]=-2;assert.throws(()=>scoreAssessment(a,now));a[8]='NaN';assert.throws(()=>scoreAssessment(a,now));
});
