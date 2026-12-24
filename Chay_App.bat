@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist ".git" (
  git pull --ff-only origin main || echo Bo qua git pull.
)
for /f "tokens=5" %%a in ('netstat -ano ^| findstr /C:":3000 " ^| findstr "LISTENING"') do (
  echo Dang tat server cu (PID: %%a)...
  taskkill /F /PID %%a >nul 2>&1
)
echo Dang khoi dong Local C++ Runner...
start "C++ Runner" /MIN cmd /c "python server.py || py -3 server.py"
set /a tries=0
:waitloop
set /a tries+=1
timeout /t 1 /nobreak >nul
curl -sf http://127.0.0.1:3000/health >nul 2>&1
if errorlevel 1 goto :notready
echo Server da san sang! Dang mo giao dien...
start https://leuyvu123456.github.io/cham-bai-cpp/
goto :done
:notready
if %tries% lss 10 goto :waitloop
echo Server chua phan hoi, van mo trinh duyet...
start https://leuyvu123456.github.io/cham-bai-cpp/
:done
pause
