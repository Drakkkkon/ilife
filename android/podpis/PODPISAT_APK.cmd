@echo off
chcp 65001 >nul
title iLife: podpis APK
powershell -NoProfile -ExecutionPolicy Bypass -STA -File "%~dp0Podpisat_APK.ps1"
