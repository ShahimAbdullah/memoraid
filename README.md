# MEMORAID

**Live web app: https://memoraid-puce.vercel.app**

Memory care for people with memory problems and their caregivers: a memory screening test, daily reminders,
games, location sharing and an SOS. It is one web application (also installable as an Android app) with a
Node.js API and a SQLite database. Academic prototype. **It does not diagnose dementia.**

## What the app does

**Sign-up:** a patient sets up their caregiver in the same form, so both accounts start linked. Passwords need a
capital letter, a small letter and a symbol. Pakistani phone numbers must be mobiles (03…).

**Patient**
- **Memory test:** 10 steps, about 5 minutes. Questions are read aloud; answers can be typed or spoken.
  The result shows a percentage, the points out of 28, a level and Memory / Orientation / Attention bars.
  A new test opens 15 days after the last one.
- **Reminders:** five namaz, meals, health and your own reminders, with an in-app alarm. Only the current namaz
  or meal can be marked done. The Android app can also speak them when it is closed.
- **Blood pressure:** record readings and see the history; a very high reading alerts the caregiver.
- **Journal:** private notes, typed or spoken.
- **Medicine:** schedules, doses taken or missed, stock, refill alerts, prescriptions and doctor details.
- **Activities:** memory games with levels and limited tries, stories read aloud, music, and a 15 minute walk
  with a start/stop timer and repeat reminders for an hour. A tick appears when an activity is done.
- **Location:** live location, saved places with navigation, sending the location to family, and choosing
  which caregivers can see it.
- **SOS:** shake the phone (or use the ☰ menu) and hold the red button for 2 seconds.
- **Progress:** daily, weekly and monthly summary, first test compared with the latest, PDF report.
- **Profile and settings:** photo, several emergency contacts, voice on/off, large text, change password,
  download my data.
- **Dementia stage check:** for a patient who already has an MMSE score from a doctor (☰ menu).

**Caregiver:** linked at sign-up, or later by scanning the patient's QR code or typing it. Sees results,
medicines, blood pressure, activities, alerts and the shared location. An SOS fills the screen with an alarm;
the Android app also notifies the caregiver when it is closed.

### What an SOS sends

| Where | Caregiver accounts | SMS | WhatsApp |
| --- | --- | --- | --- |
| Web browser | Alert with location | A button opens a ready message | A button per contact opens a ready message |
| Android app | Alert with location | Sent automatically to every emergency contact | Opens for the first contact; buttons for the others |

SMS sent by the Android app are **real messages** and normal charges apply. Tell your contacts before testing,
or use your own number. WhatsApp never sends by itself: press send inside WhatsApp. An SOS does not contact
emergency services.

## The memory test

The score uses the published **6CIT** (Six-item Cognitive Impairment Test): year, month, time, counting
20 to 1, months backwards, and repeating a name and address. Lower is better: 0–7 normal, 8–9 mild,
10–19 moderate, 20–28 high. The published test has one group for 10 and over (see a doctor); Memoraid splits
it into moderate and high. The app shows it as points answered correctly out of 28. Memoraid adds a picture-order task and a clock-reading question; they appear in the area
bars but are **not** part of the 28-point score and have not been clinically validated.

Reference: Brooke P, Bullock R. *Int J Geriatr Psychiatry* 1999;14(11):936-940
([PubMed](https://pubmed.ncbi.nlm.nih.gov/10556864/)).

## Dementia stage check

A logistic regression trained on the
[OASIS MRI and Alzheimer's dataset](https://www.kaggle.com/datasets/jboysen/mri-and-alzheimers)
(569 visits, 348 people aged 60 and over). Inputs are gender, age and MMSE; MRI measurements are not used.
It estimates no dementia, very mild, or mild/moderate. Five-fold cross-validation by participant gave
**69% accuracy**: 83% of "no dementia", 45% of "very mild" and 72% of "mild/moderate" were found.
Research use only. Retrain with `python ai/train_stages.py`.

[PRESENTATION-NOTES.md](PRESENTATION-NOTES.md) explains the whole project in plain language.

## Run on your computer

Needs Node.js 22.13 or newer.

```powershell
npm ci
```

```powershell
npm start
```

Open http://localhost:3000. On the original Windows PC you can also double-click `Start-Memoraid.cmd`.

New accounts must confirm their email. Without email settings, the verification and password-reset messages
are saved in `data/verification-outbox` and `data/reset-outbox`. See
[EMAIL-VERIFICATION.md](EMAIL-VERIFICATION.md) and [PASSWORD-RESET.md](PASSWORD-RESET.md).

To try both roles at once, create the patient in a normal window and the caregiver in a private window, then
enter the patient's code from the **Caregiver** screen.

## Android app

A Flutter shell around the web app, with Kotlin for the phone features (reminders when closed, text to
speech, speech input, SOS text, step counter, saving files, back button). It needs the server to be reachable.

Build a release APK for 64-bit phones (Android 7 or newer), pointing at your server:

```powershell
.\mobile\Build-Apk.ps1 -ServerUrl 'https://memoraid-puce.vercel.app'
```

The result is `Memoraid.apk`. The build needs the Android SDK and NDK. It is signed with the debug key, so it
is for demonstration, not for the Play Store. See [mobile/README.md](mobile/README.md) and
[mobile/INSTALL-APK.md](mobile/INSTALL-APK.md).

## Deploy

The live site runs on Vercel with a Turso database; every push to `main` of the connected repository deploys
again. Steps and environment variables: [DEPLOY-VERCEL.md](DEPLOY-VERCEL.md). A Docker/Caddy setup is also
included: [ONLINE-SETUP.md](ONLINE-SETUP.md).

## Tests

```powershell
npm test
```

API tests use temporary databases on local ports; UI tests run the real application code in a simulated
browser. They do not replace testing on a real phone.

## Data and security

Passwords are stored as salted scrypt hashes and session tokens as hashes, in HttpOnly SameSite cookies.
Caregivers need the patient's code, and the server checks roles and links on every change. Sign-in attempts
are rate limited. Health data is not encrypted at rest beyond what the database host provides, so treat this
as a prototype and do not collect real patient data without further protection. Never commit `.env` or
database files.

## Limitations

- Screening and care support only; no clinical validation.
- Screens are in English. Times use Pakistan time.
- Location updates while the app is open.
- Some phones stop background apps; allow "No restrictions" and Autostart if reminders do not arrive.
- Earlier research work (MRI image classifier and two MMSE models) is still in `ai/` and the model documents
  but is no longer part of the app's screens.
