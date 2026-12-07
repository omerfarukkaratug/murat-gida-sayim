@echo off
rem Stok kontrol: uygulamadaki stok ERP gercegiyle ayni mi? Sadece okur. Cift tikla.
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0stok-kontrol.ps1"
