@echo off
rem ERP12 kesif (alis belgelerinde iskonto): sadece okur. Cift tikla.
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0kesif-iskonto.ps1"
