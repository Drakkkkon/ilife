@echo off
chcp 65001 >nul
title iLife 3.0.0
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Proverka_Windows11.ps1"
