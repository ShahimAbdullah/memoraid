# Verification status

- Node.js server and client syntax checks: **passed**.
- Automated tests: **12 passed**, using temporary databases. Covers authentication, role restrictions, patient consent/linking, medicines, assessments, SOS acknowledgment, location clearing, all four games, report export, settings, logout, password recovery, trusted HTTPS origin handling, and secure HTTPS session cookies.
- Password recovery: **passed** local request-to-reset-to-login flow, confirmation validation, direct reset-link opening, account non-enumeration, token hashing, invalid/expired/reused/superseded links, rate limiting, and session revocation. Real SMTP delivery is **not verified**; provider credentials are required. Local messages are saved outside the public directory.
- Android startup: version **1.0.1**, build **2**, opens the web app directly instead of navigating from a Connect screen. Preference loading has a two-second timeout and cannot block opening the built-in URL. Older saved defaults are migrated when the built-in URL changes or on the first launch of this update. Connection settings are available through a gear icon. Dart analysis passed; the compiled APK contains the new launch handler. Physical phone runtime testing remains unverified; no ADB device was connected.
- Flutter static analysis: **passed, no issues found**, with Flutter 3.47.7 / Dart 3.13.5.
- Python research-training script: syntax compilation **passed**. Training and clinical evaluation were not run because no labeled dataset was supplied.
- Visual browser QA: **not verified**; the browser connection was unavailable in this environment. DOM tests do not establish visual correctness.
- Android APK packaging: **passed**. `:app:assembleDebug` completed successfully. `D:\Project\Memoraid-AutoStart-1.0.1.apk` and `D:\Project\Memoraid.apk` contain the same signed debug build, 378,149,987 bytes, package `pk.memoraid.memoraid_mobile`, version name `1.0.1`, version code `2`, min SDK 24, target/compile SDK 36, ARM64 and ARMv7. Package/version metadata was verified with aapt.
- APK signature: **passed** using `apksigner verify --verbose --print-certs`; APK Signature Scheme v2, 2048-bit RSA Android Debug certificate.
- APK alignment: **passed** using `zipalign -c -P 16 4`.
- APK SHA-256: `00a0b93bf3eefa2ca3d12fe1143ead9330d7e5959d9a485022ed08526c11bcea`.
- Android installation/runtime tests: **not verified**; no phone or emulator was connected for device testing.
- Cloud deployment: **not performed**. Docker deployment configuration and HTTPS instructions are supplied.
- Temporary internet demo: **running** through the documented localhost.run SSH tunnel at `https://ea72acf81721cb.lhr.life`. HTTPS health requests returned 200; login with invalid test credentials reached authentication (401); a login request from an untrusted origin was rejected (403). The tunnel launcher is registered at Windows sign-in, and repeated invocation reuses the live process. Physical phone testing from another network remains unverified. The temporary hostname may change after the tunnel restarts.
- Online deployment preparation: **passed** Docker image build, Compose syntax validation, production container startup, health endpoint, and served reset interface. The temporary container was stopped after validation. SMTP settings used placeholders for this startup check; no email was sent. `render.yaml` and `ONLINE-SETUP.md` are supplied; hosting and SMTP credentials are still needed.
- Windows sign-in startup: **enabled** for the supervisor demo. Scripts parsed and the Startup shortcut was verified. Existing Memoraid console listeners were replaced with the background server using the same database. Wi-Fi health check **passed** at `http://10.116.101.215:3000`; terminating the supervised server caused it to restart automatically and the Wi-Fi health check passed again. A full Windows reboot/sign-in test was not performed.
- Clinical prediction: **not configured**. Exercise scores are explicitly non-diagnostic.

Android packaging uses the original Gradle distribution path to avoid Kotlin script failures through a Windows junction. The build aligns plugin toolchain versions, disables failing incremental compilation caches, uses the project-local Java/SDK installation, and resolves verified Flutter runtime artifacts from a local Maven repository. The debug APK compresses its precompiled native libraries; it retains debug symbols and requires the running backend. Reversible NTFS compression of generated build files recovered disk space. Automatic approval review blocked cleanup deletion attempts with the reason “blocked by policy”; the APK was completed using compression instead. Previous failed Gradle caches were preserved.

The temporary SSH provider rotated its hostname while the process was running. The demo launcher now reads the last announced address and avoids restarting the server when the origin is unchanged. The APK's compiled startup handler and current HTTPS hostname were verified in its Dart asset. The final build completed in 1m 14s; signature, alignment, and version metadata checks passed.

## MRI and activities update (2026-11-03)

- Trained on the approved public MRI re-upload: 6,400 images; fixed image-level holdout of 1,280 images. Accuracy 93.5156%, balanced accuracy 93.1310%, macro F1 0.941044. No clinical or patient-level validation.
- Python pipeline and portable weights agree on all holdout predictions. Four Python fixtures verify browser preprocessing hashes and predictions.
- 33 API, auth, scoring, model, and UI tests passed with `node --test --test-concurrency=1 tests/*.test.mjs`. Syntax checks passed. Affected API/model tests passed again after adding media response lengths.
- Real headless Chrome at desktop and 390px phone width: books readable, music played, matching cards 147x118px, MRI decoded-image prediction matched Python. No horizontal overflow or browser exceptions in checked screens.
- Flutter analysis passed. Android 1.0.2 (build 3), ARM and ARM64 debug APK built. APK Signature Scheme v2 and 16KB package alignment checks passed. Physical-device image selection remains unverified.
- Updated APK is `D:\Project\memoraid\Memoraid.apk`. Models and source documentation are in `ai/README.md`.
## Documented-MMSE model update (2026-11-03)

- The user approved a questionnaire using a professionally documented MMSE total, age, and education.
- Retrieved the OASIS-1 source spreadsheet from the authors after Kaggle API downloads returned 404. The verified source hash, conversion, and acknowledgements are recorded in COGNITIVE-MODEL.md and model metadata.
- Trained on 148 older-adult participants and evaluated once on 50 participant-separated holdouts: accuracy 66%, balanced accuracy 57.9153%, macro F1 0.567677. Mild/moderate combined; no severe class. No clinical validation.
- All 37 tests passed, including all 50 Python/JavaScript holdout predictions and margins, rejected undocumented/out-of-range inputs, patient permissions, persistence through restart, and questionnaire/result/history UI.
- Real Chrome at desktop and 390px phone width completed the questionnaire, ran the model, saved a separate research record, and reopened it from Progress. No horizontal overflow or JavaScript exceptions in checked screens.
- Live health endpoint reports assessmentModel=oasis-mmse-research-logistic-v1. Existing exercise scoring and MRI research remain separate.
- Android 1.0.3 (build 4) packaged successfully. Final APK signature v2 and 16KB alignment checks passed; the binary contains the refreshed demo URL. Physical-device operation remains unverified.
