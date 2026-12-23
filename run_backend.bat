@echo off
TITLE MT5 Auto Trader - FastAPI Backend Service
color 0b
echo ========================================================
echo   MT5 AUTO TRADER — FASTAPI & METATRADER 5 BACKEND
echo ========================================================
echo.
echo [1/3] A verificar dependencias Python...
pip install -r requirements.txt
echo.
echo [2/3] A iniciar o servidor FastAPI na porta 8000...
echo.
python main.py
pause
