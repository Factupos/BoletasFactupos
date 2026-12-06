@echo off
rem CENTRO DE CONTROL de BoletasDG: panel en su propia ventana (servidor local, solo este equipo). Guia: docs\PANEL.md
cd /d "%~dp0"
start "BOLETAS - Centro de control (no cerrar mientras publica)" /min cmd /c "chcp 65001 >nul & node tools\panel\servidor.js || pause"
