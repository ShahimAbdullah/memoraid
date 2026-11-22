# Online Memoraid server and reset email

Online hosting runs the backend independently of your PC. The browser and Android app connect to the same HTTPS address. The hosting account and SMTP provider credentials have not yet been supplied, so this project is prepared for deployment but is not hosted online yet.

## Existing VPS with Docker

Upload the project source, excluding `tools`, `node_modules`, and private `data`. Create `.env` alongside `compose.yaml` on the server:

```dotenv
DOMAIN=your-memoraid-domain.example
SMTP_HOST=smtp.your-provider.example
SMTP_PORT=587
SMTP_USER=your-smtp-user
SMTP_PASS=your-smtp-password
MAIL_FROM=Memoraid <your-verified-sender@example.com>
```

Point your domain's DNS to the VPS, allow inbound ports 80 and 443, and run:

```sh
docker compose up -d --build
docker compose logs --tail=50 app
```

Docker Compose supplies `APP_URL=https://YOUR-DOMAIN` automatically. Caddy handles HTTPS. The app and proxy restart automatically when Docker restarts; enable Docker's service on server boot. The named database volume persists across container restarts. Do not run `docker compose down -v`, which removes that volume.

## Optional Render deployment

`render.yaml` prepares a Docker web service with a persistent disk. It requests a **paid** service and disk; choose this only after reviewing the provider's charges. Push the source to your own repository and create a Render Blueprint from it. Enter the prompted environment values privately in the hosting dashboard; `APP_URL` must match the service's public HTTPS address. Change `SMTP_PORT` to 465 if your provider requires it. SMTP access must be allowed by your selected hosting plan and provider.

The persistent disk is required for this SQLite implementation. Render's [disk documentation](https://render.com/docs/disks) explains that disks require a paid service and that ordinary files are otherwise lost across restarts or redeployments. The configuration follows the [Blueprint reference](https://render.com/docs/blueprint-spec). No paid resources have been created.

If you have not chosen providers, a prepared option is Render's paid web service plus Brevo SMTP. Create accounts with those providers yourself and review their charges. Render's [free service restrictions](https://render.com/docs/free) block common SMTP ports and do not support this persistent-disk deployment.

In Brevo, verify your sender and obtain the SMTP login and SMTP key from its SMTP settings. Use `SMTP_HOST=smtp-relay.brevo.com`, `SMTP_PORT=587`, the displayed SMTP login as `SMTP_USER`, and the **SMTP key** as `SMTP_PASS`. Use your verified sender in `MAIL_FROM`. Follow [Brevo's SMTP setup instructions](https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP). Enter credentials only in the hosting environment settings or your private `.env` file.

## Connect the app and check delivery

1. Open `https://YOUR-DOMAIN/api/health` and confirm the server is healthy.
2. Enter `https://YOUR-DOMAIN` on the APK's connection screen and tap **Connect**. The app remembers the address. No PC server is needed after deployment.
3. Create an account using your real email and request a reset. Confirm receipt and complete the reset.
4. If an email does not arrive, inspect server logs and your provider's delivery log. SMTP authentication, permitted sender addresses, and domain authentication must be set up with your provider. A successful SMTP connection alone does not prove inbox delivery.

For a local SMTP connection check after filling `.env`, run:

```powershell
& .\tools\node-v22.14.0-win-x64\node.exe .\Check-Email.mjs
```

This checks authentication without sending an email. Restart the local server to apply changed credentials. Online deployment starts with an empty database unless you arrange a private migration of your existing data; never commit the local database to a repository.

## Optional PC startup

`Enable-Automatic-Server.cmd` enables a background supervisor at Windows sign-in. It leaves existing listeners on port 3000 alone and restarts the app if it exits. This requires the PC to stay awake. This option is currently enabled for the supervisor demo; online hosting is deferred. To disable it, use Windows Startup settings or remove the `Memoraid Server` shortcut from your Startup folder.
