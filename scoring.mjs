// Academic exercise scoring only. No clinical prediction or dementia staging.
export function scoreAssessment(answers, now = new Date()) {
  if (!Array.isArray(answers) || answers.length !== 10) throw new Error('Complete all 10 questions.');
  if (answers.some(a => typeof a !== 'string' && typeof a !== 'number')) throw new Error('Invalid answers.');
  const clean = value => String(value).trim().toLowerCase();
  const date = new Intl.DateTimeFormat('en-US', {timeZone:'Asia/Karachi', month:'long', weekday:'long', year:'numeric'}).formatToParts(now);
  const part = type => date.find(p=>p.type === type).value.toLowerCase();
  const recall = new Set(clean(answers[9]).split(/[\s,;]+/));
  const memory = Math.round(['apple','house','book','tree','car'].filter(w=>recall.has(w)).length / 5 * 100);
  const expected = [part('weekday'), part('month'), part('year'), '93', '21', 'world', '6'];
  const orientation = Math.round(expected.slice(0,3).filter((v,i)=>clean(answers[i+1])===v).length / 3 * 100);
  const attention = Math.round(expected.slice(3).filter((v,i)=>clean(answers[i+4])===v).length / 4 * 100);
  const reactionMs = Number(answers[8]);
  if (!Number.isFinite(reactionMs) || reactionMs < 80 || reactionMs > 30000) throw new Error('Please complete the reaction test again.');
  const reaction = Math.round(Math.max(0, Math.min(100, (2000-reactionMs)/1500*100)));
  const score = Math.round((memory + orientation + attention + reaction) / 4);
  return {score, memory, orientation, attention, reaction, reactionMs, method:'exercise-score-v1', diagnostic:false,
    summary: score >= 75 ? 'Strong performance in this exercise' : score >= 50 ? 'Keep practicing at your own pace' : 'Some tasks were challenging today'};
}
