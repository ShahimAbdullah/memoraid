// 6CIT (Six-item Cognitive Impairment Test) screening, scored with the published weights and cut-offs:
// Brooke P, Bullock R. Validation of a 6 item cognitive impairment test with a view to primary care usage.
// Int J Geriatr Psychiatry 1999;14(11):936-940. The 6CIT is a screening test, not a diagnosis.
// The name and address to remember rotates between equivalent five-part versions to reduce practice effects
// when the test is repeated; the structure (first name / surname / number / street / town) is unchanged.

export const ADDRESSES = [
  ['John', 'Brown', '42', 'West Street', 'Bedford'],
  ['Ali', 'Khan', '27', 'Garden Road', 'Lahore'],
  ['Sara', 'Ahmed', '15', 'Park Lane', 'Karachi'],
  ['Omar', 'Malik', '38', 'Canal Road', 'Multan'],
  ['Ayesha', 'Butt', '61', 'Mall Road', 'Murree']
];
export const CATEGORIES = {
  normal: {label: 'Normal range', advice: 'No cognitive impairment was detected by this screening test. Repeat it if you notice changes.'},
  mild: {label: 'Mild cognitive impairment range', advice: 'This score can suggest mild cognitive impairment. Please arrange a review with a doctor.'},
  significant: {label: 'Significant cognitive impairment range', advice: 'This score suggests significant cognitive impairment. Please see a doctor for a full assessment.'}
};
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const TIME_ZONE = 'Asia/Karachi';

export function addressFor(attemptId) {
  const hex = String(attemptId ?? '').replace(/[^0-9a-f]/gi, '').slice(0, 8) || '0';
  return ADDRESSES[parseInt(hex, 16) % ADDRESSES.length];
}

function karachiNow(now) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone: TIME_ZONE, year: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(now).map(p => [p.type, p.value]));
  return {year: Number(parts.year), month: parts.month.toLowerCase(), minutes: Number(parts.hour) * 60 + Number(parts.minute)};
}

// Edit distance between two sequences: each missing, extra, or wrong item counts as one error.
export function sequenceErrors(given, expected) {
  const rows = given.length + 1, cols = expected.length + 1, d = Array.from({length: rows}, (_, i) => [i, ...Array(cols - 1).fill(0)]);
  for (let j = 1; j < cols; j++) d[0][j] = j;
  for (let i = 1; i < rows; i++) for (let j = 1; j < cols; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (given[i - 1] === expected[j - 1] ? 0 : 1));
  return d[rows - 1][cols - 1];
}

const sequencePoints = errors => errors === 0 ? 0 : errors === 1 ? 2 : 4;
const words = text => String(text).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);

export function scoreAssessment(answers, now = new Date(), address = ADDRESSES[0]) {
  if (!Array.isArray(answers) || answers.length !== 6) throw new Error('Complete all six questions.');
  if (answers.some(a => (typeof a !== 'string' && typeof a !== 'number') || String(a).length > 300)) throw new Error('Invalid answers.');
  const [yearAnswer, monthAnswer, timeAnswer, countAnswer, monthsAnswer, recallAnswer] = answers.map(a => String(a).trim());
  if (!yearAnswer || !monthAnswer || !timeAnswer || !countAnswer || !monthsAnswer || !recallAnswer) throw new Error('Answer every question before finishing.');
  const current = karachiNow(now);

  const year = Number(yearAnswer) === current.year ? 0 : 4;
  const month = monthAnswer.toLowerCase() === current.month ? 0 : 3;
  const time = (() => {
    const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(timeAnswer);
    if (!match) throw new Error('Enter the time as hours and minutes.');
    const diff = Math.abs(Number(match[1]) * 60 + Number(match[2]) - current.minutes);
    return Math.min(diff, 1440 - diff) <= 60 ? 0 : 3;
  })();
  const countErrors = sequenceErrors((countAnswer.match(/\d+/g) || []).map(Number), Array.from({length: 20}, (_, i) => 20 - i));
  const monthTokens = words(monthsAnswer).map(w => MONTHS.findIndex(m => w.length >= 3 && m.startsWith(w)));
  const monthErrors = sequenceErrors(monthTokens, Array.from({length: 12}, (_, i) => 11 - i));
  const recalled = words(recallAnswer), recalledText = ' ' + recalled.join(' ') + ' ';
  const remembered = address.filter(part => {
    const partWords = words(part);
    return partWords.length > 1 ? recalledText.includes(' ' + partWords[0] + ' ') : recalled.includes(partWords[0]);
  }).length;

  const items = [
    {id: 'year', label: 'What year is it?', points: year, max: 4},
    {id: 'month', label: 'What month is it?', points: month, max: 3},
    {id: 'time', label: 'About what time is it? (within 1 hour)', points: time, max: 3},
    {id: 'count', label: 'Count backwards from 20 to 1', points: sequencePoints(countErrors), max: 4, errors: countErrors},
    {id: 'months', label: 'Months of the year in reverse', points: sequencePoints(monthErrors), max: 4, errors: monthErrors},
    {id: 'recall', label: 'Repeat the name and address', points: (5 - remembered) * 2, max: 10, errors: 5 - remembered}
  ];
  const errorScore = items.reduce((sum, item) => sum + item.points, 0);
  const category = errorScore <= 7 ? 'normal' : errorScore <= 9 ? 'mild' : 'significant';
  return {method: '6cit-v1', errorScore, maxScore: 28, category, label: CATEGORIES[category].label, advice: CATEGORIES[category].advice,
    summary: CATEGORIES[category].label, items, address: address.join(', '), screening: true, diagnostic: false,
    reference: 'Brooke P, Bullock R. Int J Geriatr Psychiatry 1999;14(11):936-940'};
}
