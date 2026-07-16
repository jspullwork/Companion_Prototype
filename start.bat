@echo off
chcp 65001 >nul
title Hello, Bookshop - Setup
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\setup-and-run.ps1"
pause
