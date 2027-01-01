@echo off
cd /d "%~dp0.."
".\.venv\Scripts\python.exe" -m planshift_accounts import-history
pause
