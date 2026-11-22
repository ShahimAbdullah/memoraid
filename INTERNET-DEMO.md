# Temporary internet demo

Run `Start-Internet-Demo.cmd` and read the current HTTPS address from `data/DEMO-URL.txt`. Open it on the phone, or enter it in the Android app's gear/connection settings. Keep this PC on, awake, and online.

The launcher checks that an existing Pinggy connection actually reaches Memoraid. Otherwise it creates a new tunnel, saves its address as `APP_URL` without changing SMTP credentials, and restarts the app to apply the new trusted origin and email-link address. It supports both the installed and portable Node runtime. Tunnel keys and logs stay privately under `data/`.

Pinggy's free tunnels expire after 60 minutes and get a new random address on restart: https://pinggy.io/ . An expired hostname can show DNS_PROBE_FINISHED_NXDOMAIN or ERR_NAME_NOT_RESOLVED. Run the launcher again and update the phone's saved address. Request new verification or password-reset emails; previously sent messages still contain the old hostname.

A free Pinggy tunnel may show its introductory browser page before Memoraid loads. Programmatic health checks use a custom User-Agent as documented at https://pinggy.io/docs/http_tunnels/screening/ .

`Stop-Internet-Demo.cmd` stops this project's Pinggy SSH process and disables the existing internet-demo Windows startup shortcut. It leaves the local app available. To explicitly enable automatic Windows startup, run `Start-Internet-Demo.ps1 -EnableStartup`; an ordinary launch does not add startup entries.

For a permanent email-link address and operation while this PC is off, use a persistent hosted deployment described in `ONLINE-SETUP.md`. A temporary free tunnel cannot keep links working after its hostname expires. Email sending still requires SMTP configuration.
