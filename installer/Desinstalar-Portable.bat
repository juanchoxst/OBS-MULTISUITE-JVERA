@echo off
title Desinstalar JVERA OBS MultiSuite (Portable)
echo ====================================================================
echo   Desinstalador Limpio — JVERA OBS MultiSuite (Version Portable)
echo   Elimina UNICAMENTE nuestros modulos. NUNCA toca OBS Studio.
echo ====================================================================
echo.
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0Desinstalar-Portable.ps1"
echo.
pause
