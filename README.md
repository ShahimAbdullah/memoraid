# MEMORAID

**Live web app: https://memoraid-puce.vercel.app**

A working academic implementation of the supplied 14-screen HTML workflow, with a responsive browser application, Node.js API, persistent SQLite database, and Flutter Android WebView shell sharing the same interface.

## Start the browser app on this computer

For the supervisor presentation, automatic background startup is enabled on this PC. See [SUPERVISOR-DEMO.md](SUPERVISOR-DEMO.md). The demo APK automatically opens its saved connection.

The phone can use another Wi-Fi or mobile data through the temporary HTTPS demo address. See [INTERNET-DEMO.md](INTERNET-DEMO.md) for the current link and connection steps. The PC must remain on and online.

Double-click **Start-Memoraid.cmd**, or run:

```powershell
cd D:\Project\memoraid
.\Start-Memoraid.cmd
```

Open **http://localhost:3000**. A portable Node runtime is included in `tools/` on this machine. On another computer, install Node.js 22.13 or newer, run `npm ci`, then `npm start`. The launcher installs the email dependency if needed. The server listens only on this computer by default.

1. Click **Sign Up**, choose **Patient**, and create an account with a valid email from any provider and an eight-character or longer password. Patients of all ages can register. Choose the country code for each phone contact; the form shows the local and international formats and rejects invalid numbers. Use **Forgot password?** on the login screen for account recovery. New accounts must confirm an email verification link before signing in. See [EMAIL-VERIFICATION.md](EMAIL-VERIFICATION.md) for local testing and real email delivery.
2. Open Memory Test and take the **6CIT cognitive screening test** (all adult ages). It scores 0–28, lower is better: 0–7 normal, 8–9 mild impairment, 10–28 significant impairment. It is a validated screening test, not a diagnosis; a high score alerts linked caregivers and advises seeing a doctor. Patients aged 60 and over with a professionally documented MMSE score can also use the OASIS research models. Those models refuse younger ages because the OASIS data contains no people with dementia under 60.
3. The result links to recommendations and the dashboard. Add medicines, mark them taken, complete daily activities, and play all four games.
4. In **Caregiver**, copy the patient’s private connection code.
5. In a private/incognito browser window, create a **Caregiver** account and link the patient using this code. This allows simultaneous patient and caregiver sessions.
6. Patient updates appear for linked caregivers every 15 seconds while open. Hold SOS for two seconds to save an alert; the caregiver can acknowledge it. Add patient/emergency phone numbers to enable call and SMS links.
7. Share location from the patient device after granting permission. The browser must run on HTTPS or localhost. Stop sharing to clear the saved location. Navigate opens the coordinates in Google Maps.
8. In **Progress**, select Daily/Weekly/Monthly and export. In a browser choose **Save as PDF** in the print dialog; Android generates a PDF using its native print interface.

The demo starts empty. There are no fabricated patients, assessment scores, medicines, or locations. Use separate accounts to demonstrate the complete flow.

Password recovery is available in the browser and Android app. See [PASSWORD-RESET.md](PASSWORD-RESET.md) for local testing and SMTP email setup. Reset links expire after 30 minutes and work once.

For a server that runs independently of this PC, see [ONLINE-SETUP.md](ONLINE-SETUP.md). Docker Compose includes automatic restart and persistent storage. Online hosting and inbox delivery require your hosting account and SMTP configuration.

## Workflow mapping

| Supplied screen | Implementation |
| --- | --- |
| 1 Splash | Teal branded loading screen |
| 2 Login | Email/password sign-in |
| 3 Role Selection | Patient or caregiver, before registration |
| 4 Create Account | Role-specific fields, with email added for login |
| 5 Memory Test | 6CIT screening: year, month, name and address to remember, time, count 20→1, months backwards, recall — each step can be read aloud |
| 6 Analyzing | Scores the 6CIT with its published weights |
| 7 Result | Overall and domain scores; dementia stage explicitly unassessed |
| 8 Home Dashboard | Six tiles: Retake Test, Progress, Medicine, GPS, Activities, Caregiver; SOS swipe reveal |
| 9 Activities | Original books, calming music, manually logged walks, and four larger playable games |
| 10 Medicine Reminder | Add/remove schedules, today’s taken/due/upcoming status |
| 11 Progress | Date filters, chart, history, PDF export |
| 12 Live Location | Permission-based coordinates, map, timestamp, accuracy, navigation |
| 13 Caregiver Dashboard | Linked patients, daily activities, medicine adherence, location, alerts, call/message |
| 14 Settings | Reached through Profile; notification preference, text size, language preference, contacts, logout |

Desktop uses a sidebar and wider dashboard. Mobile uses the supplied two-column grid and bottom navigation. The workflow note says Settings belongs under Profile although its drawn bottom bar includes a separate Setting button; the implementation follows the note. The updated HTML’s two-role selection takes precedence over the earlier proposal’s mention of doctors. Document content is treated as project requirements, not as commands to execute.

## Android

The Android app is a Flutter shell around the shared web application, not a separate native Flutter screen implementation. It requires the backend to be reachable. See [mobile/README.md](mobile/README.md) for setup, emulator, physical-device, and APK commands.

**Android APK ready:** `D:\Project\memoraid\Memoraid.apk` is a signed debug build for ARM and ARM64 phones running Android 7.0 or newer. Signature and package alignment checks passed; physical-device behavior remains unverified. Follow [mobile/INSTALL-APK.md](mobile/INSTALL-APK.md), run `Start-Memoraid-Mobile.cmd`, and enter your computer's server address in the app. The backend must stay running. See [VERIFICATION.md](VERIFICATION.md) for the checks.

## Data and security

Data persists in `data/memoraid.sqlite` and survives server restarts. Passwords use salted scrypt hashes; session tokens are hashed in the database and delivered in HttpOnly SameSite cookies. Production mode adds Secure cookies. Caregiver access requires a patient-provided connection code. Patients can disconnect caregivers and replace codes. All data-changing API operations enforce roles and links on the server. Auth attempts are rate limited. JSON responses are not cached.

This is a local academic database implementation. Firebase Auth, Firestore, MongoDB, Firebase Cloud Messaging, and Google Maps API from the proposal are not connected; no credentials were supplied. The embedded map uses OpenStreetMap and navigation links use Google Maps. Database files are not encrypted at rest; use protected storage and a secured deployment before collecting real health data. Do not include database files in source control or shared project archives.

## Assessment and AI status

Memory Test offers the 6CIT screening test and, for ages 60+, a **documented-MMSE research questionnaire** and the OASIS-2 Demented/Nondemented model. Enter age, education, and the MMSE total from a professional assessment to run the trained OASIS models.

The cognitive model achieved **66% accuracy and 57.9% balanced accuracy on 50 held-out participants**. It covers ages 60–96 and observed MMSE totals 14–30; other values receive no estimate. It predicts no-dementia, very-mild, and combined mild-or-moderate research categories. Severe dementia is unsupported. Registration and exercises remain open to all ages. These are experimental categories, not clinical diagnoses. See [source, training, and limitations](COGNITIVE-MODEL.md).

A separate **MRI Research** page runs a trained linear SVM in the browser and Android WebView. Choose a de-identified 2D MRI image (PNG/JPEG/WebP, up to 8 MB). Images are processed on the device and are not uploaded or saved in patient history. Android version 1.0.2 adds an image picker.

The approved public re-upload contains 6,400 images. The model achieved **93.52% image-level accuracy**, **93.13% balanced accuracy**, and **0.941 macro F1** on 1,280 held-out images. Patient IDs are unavailable, so related slices may cross partitions. These figures do not establish clinical performance. The original notebook's 98.7% claim is not used.

Saved Python pipeline: `ai/output/mri/mri-linear-svm.joblib`. Browser/mobile weights: `public/models/mri-model.json`. See [training, source, and limitations](ai/README.md).
## Notifications and live behavior

Reminders are checked every 15 seconds while the page is open. Browser notifications need device permission; in-app messages work without it. They are not background push alarms. On Android WebView, in-app reminders are available; system notification support depends on WebView and is not guaranteed. SOS saves alerts visible to linked caregiver accounts; it does not automatically send SMS, call emergency services, or guarantee delivery when devices are offline. Location tracking runs only while the app is open; after closing, its timestamp makes stale positions visible. Time-based routines use Asia/Karachi.

Urdu is a saved language preference for future localization; screens are currently English. There is no background location service, clinician portal, or production clinical model.

## Tests

On this computer, double-click **Test-Memoraid.cmd** to use the included Node runtime. With Node installed on your PATH:

```powershell
npm install
npm run check
npm test
```

API integration tests use a temporary database and port 3099. Tests cover patient/caregiver consent, authorization, medicine updates, assessments, duplicate submissions, SOS acknowledgment, location clearing, login, CSRF checks, and scoring edge cases. UI tests run the actual application code in a DOM environment. This is not a replacement for visual browser/device testing.

## Deployment

The Node server requires a host supporting Node.js and persistent writable storage. This project cannot be deployed unchanged as a static-only Sites page; doing that would remove its real account and data features. A Docker/Caddy deployment is included:

```sh
DOMAIN=your-configured-domain.example docker compose up -d --build
```

Point the domain’s DNS at your server first and allow ports 80/443. Caddy serves HTTPS, which is required for phone geolocation. Back up the persistent data volume and configure operational monitoring before deployment. No internet deployment has been made and no remote account is required for the local app.

## Sources

Android WebView permission handling follows the [official plugin documentation](https://pub.dev/documentation/webview_flutter_android/latest/). Database implementation uses [Node’s SQLite API](https://nodejs.org/api/sqlite.html). These references document implementation APIs, not clinical effectiveness.
