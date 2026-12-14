@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

if "%~1"=="" (
    python "%~dp0port_forward.py" --file "%~dp0ports.txt"
) else (
    python "%~dp0port_forward.py" %*
)

echo.
pause
