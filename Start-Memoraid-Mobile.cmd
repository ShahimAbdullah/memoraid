@echo off
set HOST=0.0.0.0
echo Connect your phone and computer to the same Wi-Fi.
echo Enter the computer Wi-Fi IPv4 address with port 3000 in the Memoraid app.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Start-Memoraid.ps1"
