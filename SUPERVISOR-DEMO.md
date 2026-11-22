# Supervisor demo

Memoraid is configured to run on this PC in the background and start automatically when you sign into Windows. You do not need to open a server console. A background supervisor restarts the server if it exits. An HTTPS demo tunnel now allows the phone to use a different network. The PC must remain on, awake, and connected to the internet during the presentation. See [INTERNET-DEMO.md](INTERNET-DEMO.md).

1. Install `D:\Project\Memoraid-AutoStart-1.0.1.apk` over the existing app. Keep your existing accounts and app data.
2. Open Memoraid from any internet-connected network. Version **1.0.1** opens the app directly at `https://ea72acf81721cb.lhr.life`, replacing older saved connection defaults. No Connect button is needed on startup.
3. Log in with your existing account or choose **Sign Up**. There is no preset username or password.
4. Use the browser at `http://localhost:3000` to demonstrate the caregiver account alongside the patient account on the phone.

If the connection fails, check the current public address in `data/DEMO-URL.txt` and use the gear icon to edit the app's server address. The temporary address can change while the tunnel is running or when it restarts. Check the app before the meeting. Phone-only use while the PC is off will require online hosting later.

To re-enable automatic startup on this PC, double-click `Enable-Automatic-Server.cmd`. Logs are in `data/server-logs`. To disable startup, disable or remove the **Memoraid Server** shortcut in your Windows Startup folder. To stop the current background supervisor and server, end the associated Memoraid PowerShell and Node processes; disabling startup alone takes effect at the next sign-in.

Password recovery is implemented. Real inbox delivery still requires SMTP credentials; until configured, reset messages remain in the PC's private `data/reset-outbox` folder. See `PASSWORD-RESET.md`.

This APK is a signed debug build for the demonstration. Play Store publication, release signing, online hosting, and clinical validation remain separate future work.
