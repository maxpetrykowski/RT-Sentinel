@echo off
setlocal
cd /d "%~dp0.."
if not defined QNX_SDP set "QNX_SDP=%USERPROFILE%\qnx800"
if not exist out mkdir out
call "%QNX_SDP%\qnxsdp-env.bat" >nul
@echo off
if errorlevel 1 exit /b 1
qcc -Vgcc_ntox86_64 -std=gnu11 -Wall -Wextra -Werror -O2 -s target\capture.c target\lab.c target\timeout.c -o out\rtlab
if errorlevel 1 exit /b 1
ntox86_64-readelf -h -l out\rtlab | findstr /C:"ELF64" /C:"Machine:" /C:"interpreter:"
exit /b %errorlevel%
