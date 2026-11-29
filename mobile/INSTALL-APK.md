# Install and connect Memoraid

This APK is a signed debug build for project testing, supporting Android 7.0 (API 24) and newer on ARM and ARM64 phones. It uses the same Memoraid server and accounts as the browser app.

1. Copy `Memoraid.apk` (version 1.1.0) to your phone and install it over the previous version. Allow installation from your file manager when Android asks. Confirm **Memoraid · 1.1.0** in the app's top bar. Installing over the previous version keeps the server address you last set with the gear icon.
2. The demo PC now starts Memoraid in the background when you sign into Windows. To enable this on the same PC again, double-click `Enable-Automatic-Server.cmd`. Keep the PC on and awake. On another PC, use `Start-Memoraid-Mobile.cmd` and keep its window open.
3. The demo's HTTPS tunnel allows the phone and PC to use different networks, including mobile data on the phone. Keep the laptop on and connected to the internet.
4. Open Memoraid on the phone. The app opens directly, without a Connect screen. On upgrade it migrates older saved defaults to `https://ea72acf81721cb.lhr.life`. To change the address later, use the gear icon. Check `../data/DEMO-URL.txt` if the temporary tunnel address changes. See `../INTERNET-DEMO.md`.
5. Tap **Sign Up** to create a patient or caregiver account, or use your existing browser account. There is no preset login.

The login screen now includes **Forgot password?**. Restart the updated PC server and reopen the app to see it; the APK shares the server's interface. See `../PASSWORD-RESET.md` for local reset links and real email configuration.

The app remembers the server address. Tap the top gear icon to change it. The server must be running and reachable; this APK does not bundle the Node/SQLite backend. For access away from your computer's network, deploy the backend on HTTPS and enter that URL.

If connection fails, check the address, server window, Windows firewall, and Wi-Fi isolation. Try the same address in your phone's browser. For a USB-connected phone you can instead run `adb reverse tcp:3000 tcp:3000` and enter `http://localhost:3000`.

Location sharing needs permission and may require HTTPS or USB localhost forwarding. Reminders and caregiver updates operate while the app is open. Exercise scores are an academic prototype, with no validated dementia diagnosis.

## New in 1.1.0

- **Read aloud and spoken reminders** use the phone's text-to-speech engine. If nothing is heard, check that a text-to-speech engine (for example Speech Services by Google) is installed and the media volume is up.
- **Downloads** (stories, Memoraid melodies and instrumentals) open Android's save dialog, so you choose where the file is stored.
- **Take photo** on the Prescriptions page opens the camera; **Choose from gallery** opens the photo picker.
- Links to YouTube, Quran.com and MedlinePlus open in the phone's browser or app.
