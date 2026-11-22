@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Build-Apk.ps1" %*
