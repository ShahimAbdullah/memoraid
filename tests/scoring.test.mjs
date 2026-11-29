import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scoreAssessment,addressFor,sequenceErrors,ADDRESSES} from '../scoring.mjs';
// 10:00 UTC = 15:00 in Karachi, Saturday 10 October 2026.
const now=new Date('2026-10-10T10:00:00Z');
const address=ADDRESSES[0];
const countdown=Array.from({length:20},(_,i)=>20-i).join(' ');
const monthsBack='December November October September August July June May April March February January';
const perfect=['2026','October','15:20',countdown,monthsBack,'John Brown, 42 West Street, Bedford'];

test('a fully correct 6CIT scores 0 (normal range) and is labelled as screening, not diagnosis',()=>{
 const r=scoreAssessment(perfect,now,address);
 assert.equal(r.method,'6cit-v1');assert.equal(r.errorScore,0);assert.equal(r.maxScore,28);assert.equal(r.category,'normal');
 assert.equal(r.screening,true);assert.equal(r.diagnostic,false);assert.deepEqual(r.items.map(i=>i.max),[4,3,3,4,4,10]);
});

test('published 6CIT weights: year 4, month 3, time 3 (within one hour)',()=>{
 const a=[...perfect];a[0]='2025';a[1]='March';a[2]='16:30';
 const r=scoreAssessment(a,now,address);assert.deepEqual(r.items.slice(0,3).map(i=>i.points),[4,3,3]);assert.equal(r.errorScore,10);assert.equal(r.category,'significant');
 const near=[...perfect];near[2]='14:05';assert.equal(scoreAssessment(near,now,address).items[2].points,0,'55 minutes away is within one hour');
 const midnight=new Date('2026-10-10T18:50:00Z');// 23:50 Karachi
 const late=[...perfect];late[2]='00:30';assert.equal(scoreAssessment(late,midnight,address).items[2].points,0,'time wraps around midnight');
});

test('counting and months backwards: one error scores 2, more errors score 4',()=>{
 const one=[...perfect];one[3]=countdown.replace(' 13 ',' ');assert.equal(scoreAssessment(one,now,address).items[3].points,2);
 const two=[...perfect];two[3]='20 19 18 16 15 14 13 12 11 10 9 8 7 6 5 4 3 1';assert.equal(scoreAssessment(two,now,address).items[3].points,4);
 const abbrev=[...perfect];abbrev[4]='Dec, Nov, Oct, Sep, Aug, Jul, Jun, May, Apr, Mar, Feb, Jan';assert.equal(scoreAssessment(abbrev,now,address).items[4].points,0);
 const swapped=[...perfect];swapped[4]=monthsBack.replace('July June','June July');assert.equal(scoreAssessment(swapped,now,address).items[4].points,4);
 assert.equal(sequenceErrors([3,2,1],[3,2,1]),0);assert.equal(sequenceErrors([3,1],[3,2,1]),1);
});

test('address recall scores 2 points per missing part, up to 10',()=>{
 const partial=[...perfect];partial[5]='John, 42 Bedford';assert.equal(scoreAssessment(partial,now,address).items[5].points,4);
 const none=[...perfect];none[5]='I cannot remember';assert.equal(scoreAssessment(none,now,address).items[5].points,10);
 const street=[...perfect];street[5]='john brown 42 west st bedford';assert.equal(scoreAssessment(street,now,address).items[5].points,0);
});

test('cut-offs: 0-7 normal, 8-9 mild, 10-28 significant',()=>{
 const mild=[...perfect];mild[0]='2020';mild[5]='John Brown 42 Bedford';// 4 + 2 = 6 → normal
 assert.equal(scoreAssessment(mild,now,address).category,'normal');
 mild[1]='May';// +3 = 9 → mild
 const r=scoreAssessment(mild,now,address);assert.equal(r.errorScore,9);assert.equal(r.category,'mild');
});

test('rotating addresses are deterministic per attempt, and invalid answers are rejected',()=>{
 assert.deepEqual(addressFor('0000000a-x'),addressFor('0000000a-y'));assert.ok(ADDRESSES.some(a=>a!==addressFor('00000001')));
 assert.throws(()=>scoreAssessment([],now,address));assert.throws(()=>scoreAssessment([...perfect.slice(0,5),''],now,address));
 const badTime=[...perfect];badTime[2]='quarter past';assert.throws(()=>scoreAssessment(badTime,now,address));
});
