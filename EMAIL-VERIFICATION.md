# Email verification

New patient and caregiver accounts accept valid email addresses from any provider. Registration creates a pending account. Sign-in and account features remain unavailable until the user opens the verification link. Confirming the link signs the user in; a new patient starts the assessment.

Links expire after 24 hours, work once, and contain random tokens stored only as hashes in SQLite. The resend form replaces an older link, with a one-minute cooldown. Invalid and expired links show an error and offer a resend form. Password recovery does not bypass verification. Accounts created before this feature retain their previous access.

## Local testing

Without SMTP configuration, messages are saved privately as JSON under `data/verification-outbox`, outside the public website. Register an account, open the message matching its email address, and open the link in its `text` field. This simulates confirmation for development; it does not prove the real mailbox exists or that the person controls it. Tokens are never returned by the registration or resend API.

## Send real verification emails

A personal email account can send the messages if its provider supports the configured SMTP authentication method. The recipients can use any email provider. Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `MAIL_FROM` in the private `.env` file, and restart the server. Use an `APP_URL` reachable from the device opening the email; use HTTPS for internet deployment.

For a personal Gmail sender, if App Passwords are available for the account, enable 2-Step Verification and create an App Password for this app. Google's instructions: https://support.google.com/accounts/answer/185833?hl=en . Use the App Password in the server configuration; keep credentials out of chat and source control. Google's SMTP host is `smtp.gmail.com`; port 587 uses STARTTLS and port 465 uses TLS immediately.

```dotenv
APP_URL=http://localhost:3000
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-address@gmail.com
SMTP_PASS=your-app-password
MAIL_FROM=Memoraid <your-address@gmail.com>
```

Actual inbox delivery has not been tested. Local verification and password recovery share the existing SMTP transport but use separate local outboxes.

## Personal Hotmail / Outlook sender

Double-click `Start-Microsoft-Mail-Setup.cmd`, or run `npm run email:setup` and open http://localhost:3010 on this PC. The setup is separate from the patient application and listens only on the local loopback address.

The page guides the sender through a Microsoft app registration for personal accounts. Enable **Allow public client flows** under **Authentication**, then paste the public **Application (client) ID** into the page. No client secret, redirect URL, or mailbox password is required. If Microsoft requires a directory or denies application registration, the account-side registration must be resolved before connection can finish; the wizard does not bypass this requirement.

Choose **Connect Hotmail**. Open Microsoft's sign-in page, enter the displayed code, sign in with the sender account, and consent to sending email. Microsoft Authentication Library requests the delegated SMTP.Send permission and manages token renewal. The wizard checks SMTP authentication without sending a message, saves the connection, and updates `.env` only after the check succeeds. Restart the running Memoraid server to activate the settings, then register a test account or resend its verification email to confirm inbox delivery.

On Windows, the private MSAL cache at `data/microsoft-mail-cache.json` is encrypted with Windows DPAPI for the current Windows user. Reconnect when changing the machine or Windows user. On non-Windows systems the cache relies on private filesystem permissions; use encrypted persistent storage for a deployed server. Keep this file private and out of shared archives. Tokens are not shown in the setup page or logs.

The setup page must be closed when no longer needed. Stop its Node process or the terminal running `npm run email:setup`. A Microsoft connection failure preserves the previous email configuration. If Microsoft later revokes the connection, rerun the setup to reconnect.

References: [Microsoft SMTP OAuth](https://learn.microsoft.com/en-us/exchange/client-developer/legacy-protocols/how-to-authenticate-an-imap-pop-smtp-application-by-using-oauth), [public-client registration](https://learn.microsoft.com/en-us/azure/active-directory/develop/scenario-desktop-app-registration), and [MSAL token caching](https://learn.microsoft.com/en-us/entra/msal/javascript/node/caching).
