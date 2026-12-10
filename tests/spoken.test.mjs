import {test} from 'node:test';
import assert from 'node:assert/strict';
import {countedNumbers,scoreAssessment} from '../scoring.mjs';
const countdown=Array.from({length:20},(_,i)=>20-i);

test('numbers that speech recognition runs together are counted one by one',()=>{
 // Exactly what a phone typed for a correct spoken countdown.
 assert.deepEqual(countedNumbers('2019 18 17 16 15 14 13 12 11 10 9876 54321'),countdown);
 assert.deepEqual(countedNumbers('twenty nineteen 18, 17'),[20,19,18,17]);
 assert.deepEqual(countedNumbers(countdown.join(' ')),countdown);
 // A real mistake is still a mistake.
 assert.notDeepEqual(countedNumbers('2019 17 16'),countdown);
 const now=new Date('2026-06-15T07:00:00Z');
 const result=scoreAssessment(['2026','June','12:00','2019 18 17 16 15 14 13 12 11 10 9876 54321','December November October September August July June May April March February January','John Brown 42 West Street Bedford'],now);
 assert.equal(result.errorScore,0);
});
