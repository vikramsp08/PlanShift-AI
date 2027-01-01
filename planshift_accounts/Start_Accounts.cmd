@echo off
cd /d "%~dp0.."
".\.venv\Scripts\python.exe" -m planshift_accounts
if errorlevel 1 pause
