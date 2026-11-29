# Deploy Memoraid on Vercel (with a Turso database)

Vercel runs Memoraid's server as serverless functions, which have no lasting disk. Data is therefore stored in a
[Turso](https://turso.tech) database (hosted SQLite). On your PC, Memoraid still uses the local `data/memoraid.sqlite`
file unless `TURSO_DATABASE_URL` is set.

## 1. Create the Turso database (your account)

1. Sign up at [turso.tech](https://turso.tech) and create a database. Choose a region close to your users (for example Mumbai).
2. Copy the database URL (starts with `libsql://`).
3. Create a database token and copy it. Keep it private.

## 2. Copy your existing data (optional)

On the PC, in PowerShell from the project folder:

```powershell
$env:TURSO_DATABASE_URL = "libsql://YOUR-DATABASE.turso.io"
$env:TURSO_AUTH_TOKEN = "YOUR-TOKEN"
node scripts/migrate-to-turso.mjs
```

It copies users, caregiver links, records, screening attempts, pending email verifications and photos. Everyone signs in
again with their existing email and password. Running it twice is safe.

## 3. Create the Vercel project (your account)

1. At [vercel.com/new](https://vercel.com/new), import the GitHub repository `ShahimAbdullah/memoraid`.
2. Leave the framework as **Other**. `vercel.json` already sets the output folder and API routes.
3. Before the first deploy, add these **Environment Variables** (Production):

| Name | Value |
| --- | --- |
| `TURSO_DATABASE_URL` | the `libsql://…` URL from step 1 |
| `TURSO_AUTH_TOKEN` | the Turso token from step 1 |
| `APP_URL` | your Vercel address, for example `https://memoraid.vercel.app` (used in email links) |
| `SMTP_HOST` | `smtp.gmail.com` |
| `SMTP_PORT` | `587` |
| `SMTP_AUTH` | `password` |
| `SMTP_USER` | the Gmail address used to send email |
| `SMTP_PASS` | the Gmail **app password** (same as in your local `.env`) |
| `MAIL_FROM` | for example `Memoraid <your-gmail-address>` |

4. Deploy. Open `https://YOUR-ADDRESS/api/health`: it should show `"storage":"turso"`.
5. If the Vercel address differs from the `APP_URL` you entered, update `APP_URL` and redeploy, otherwise email links point to the wrong site.

Every push to `main` then redeploys automatically.

## 4. Point the Android app at Vercel

Open the app, tap the gear icon, enter `https://YOUR-ADDRESS`, and tap **Connect**. The PC and tunnel are no longer needed.

## Notes

- Login rate limiting is kept in memory per serverless instance, so it is less strict than on a single server.
- Request bodies are limited to 4.5 MB by Vercel; Memoraid's largest upload (a prescription photo) is resized well below that.
- Test the full flow (sign-up email, login, medicine, 6CIT) after the first deploy.
