# Memoraid: explanation for the presentation

## What the app is
Memoraid is a memory-care app for people with memory problems and their caregivers. It runs as a website
(https://memoraid-puce.vercel.app) and as an Android app. It screens memory, reminds the patient about daily
life, and keeps family informed. **It does not diagnose dementia.**

## How a patient uses it
1. Sign up (name, age, gender, emergency contact) and confirm the email.
2. Take the memory test ("Let's start the test").
3. See the result, then use the dashboard.
4. Retake the test after 15 days and compare progress.

## The memory test (10 steps, about 5 minutes)
| Step | Question | Area | Counts in the score out of 28? |
| --- | --- | --- | --- |
| 1, 2 | Year and month | Orientation | Yes (6CIT) |
| 3 | Remember 5 pictures in order (30 seconds) | Memory | No (shown separately) |
| 4 | Read a clock face | Attention | No |
| 5 | Remember a name and address (30 seconds) | Memory | Scored at step 9 |
| 6 | About what time is it? | Orientation | Yes (6CIT) |
| 7 | Count backwards 20 to 1 | Attention | Yes (6CIT) |
| 8 | Months of the year backwards | Attention | Yes (6CIT) |
| 9 | Repeat the name and address | Memory | Yes (6CIT) |
| 10 | Put the 5 pictures back in order | Memory | No |

Questions are read aloud (it can be turned off), and answers can be typed or spoken.

**Scoring** uses the published 6CIT (Six-item Cognitive Impairment Test). Lower is better:
0–7 normal range, 8–9 mild (early signs), 10–28 high concern (see a doctor).
The app also shows a percentage and separate Memory, Orientation and Attention bars. The percentage is a
friendlier way of showing the same 6CIT score. The picture and clock steps are Memoraid's own practice
items: they appear in the area bars but have not been clinically validated.

## Why 6CIT and not MMSE
According to PubMed, a study of 287 people found that the 6CIT detected mild dementia better than the MMSE
(sensitivity about 79% against 51%, both with 100% specificity).
Brooke P, Bullock R. *Validation of a 6 item cognitive impairment test with a view to primary care usage.*
Int J Geriatr Psychiatry 1999;14(11):936-940.
[DOI](https://doi.org/10.1002/(SICI)1099-1166(199911)14:11%3C936::AID-GPS39%3E3.0.CO;2-1) ·
[PubMed](https://pubmed.ncbi.nlm.nih.gov/10556864/)

The MMSE is also a licensed, paid test, so it is not built into the app.

## Dementia stage check (machine learning)
- **Where:** ☰ menu → Dementia stage check. Used only when a doctor has already given an MMSE score.
- **Data:** the OASIS MRI and Alzheimer's dataset, https://www.kaggle.com/datasets/jboysen/mri-and-alzheimers
  (original source: https://sites.wustl.edu/oasisbrains/). This is real research data, not synthetic data.
- **Rows used:** 569 visits from 348 people aged 60 and over. Rows without a dementia rating were left out.
- **Inputs:** gender, age, MMSE score. MRI measurements are not used.
- **Output:** no dementia, very mild, or mild/moderate (from the doctor's Clinical Dementia Rating).
- **Method:** logistic regression, tested with five-fold cross-validation, with each person kept on one side.
- **Accuracy:** 69% overall. It finds 83% of "no dementia", 45% of "very mild" and 72% of "mild/moderate".
- **Limits:** a small research group, no clinical validation, too few moderate cases to separate, no severe cases.
- **Training code:** `ai/train_stages.py`.

## Other features
- **Reminders:** five namaz, meals, health and your own reminders; medicine schedule. The Android app can
  speak them when it is closed.
- **SOS:** shake the phone, hold the red button. Location goes to linked caregivers. The Android app also texts
  the emergency contacts and opens WhatsApp with the message ready to send.
- **Location:** live location, saved places with navigation, send to family, choose which caregivers see it.
- **Activities:** memory games with levels and limited tries, stories read aloud, daily walk with step count
  on phones that have a step sensor.
- **Progress:** daily, weekly and monthly summary, first test against the latest, PDF report.
- **Caregiver account:** linked with a private code; sees results, medicines, alerts and shared location.

## Technology
Web app in plain JavaScript, Node.js server, SQLite database (Turso when online), hosted on Vercel.
Android app built with Flutter and Kotlin. Machine-learning training in Python with scikit-learn.

## Say this clearly if asked
- It is a screening and care tool, not a diagnosis.
- The test result and the stage check are separate: the test cannot be converted into a dataset stage,
  because the dataset has no results for this test.
