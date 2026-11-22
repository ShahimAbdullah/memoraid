# Password recovery

On the login screen choose **Forgot password?**, enter the account email, and choose **Send reset link**. Open the link, enter and confirm a new password, then log in. This works for patient and caregiver accounts in both the browser and the Android app.

Links expire after 30 minutes, work once, and are replaced when another link is requested. A successful reset signs the account out on every device. Requests give the same reply whether the account exists or not. Reset tokens are stored as hashes in SQLite, and requests are rate limited.

## Test on this PC without email credentials

Restart the Memoraid server after updating the source. Without SMTP configuration, messages are saved as JSON files inside `data/reset-outbox`, outside the public website. After requesting a reset, open the file for your email in that folder and copy the link from its `text` field into the browser. This folder is for the server operator only: its messages contain temporary account-recovery links. Delete test messages once finished.

The default link points to `http://localhost:3000`. You can complete the reset on the PC, then log into the phone app with your new password. To open the link on a phone, copy `.env.example` to `.env`, set `APP_URL` to your PC's Wi-Fi address (for example `http://10.116.101.215:3000`), and restart using `Start-Memoraid-Mobile.cmd`. The phone and PC must share a network. The APK loads this shared interface, so an existing installation gets the new screens when the server is restarted and the app reopened; reinstalling the APK is unnecessary.

## Deliver real email

Copy `.env.example` to `.env`. Set these values to your provider's actual settings:

```dotenv
APP_URL=https://your-memoraid-domain.example
SMTP_HOST=smtp.your-provider.example
SMTP_PORT=587
SMTP_USER=your-account
SMTP_PASS=your-provider-app-password
MAIL_FROM=Memoraid <your-verified-sender@example.com>
```

Port 587 requires STARTTLS; port 465 uses TLS immediately. Use a sender your provider permits. Do not share or commit your `.env` file. Restart the server after changing these settings. SMTP delivery errors are reported in the server console without exposing account details to the requester. Production mode requires configured SMTP, `MAIL_FROM`, and an HTTPS `APP_URL`. Docker Compose reads these settings from `.env` as well.

SMTP sending uses [Nodemailer's documented SMTP transport](https://nodemailer.com/smtp). The automated tests exercise local delivery; real SMTP delivery needs your provider's credentials and has not been verified.
