@echo off
rem ALTA DE EMPRESA y ACTUALIZAR TODAS (asistente de consola). Guia: docs\PANEL.md
chcp 65001 >nul
cd /d "%~dp0"
node tools\desplegar.js menu
echo.
pause
