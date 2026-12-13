@echo off
setlocal
cd /d "%~dp0.."
if not defined QNX_SDP set "QNX_SDP=%USERPROFILE%\qnx800"
if not exist out mkdir out
call "%QNX_SDP%\qnxsdp-env.bat" >nul
@echo off
if errorlevel 1 exit /b 1
set "CFLAGS=-Vgcc_ntox86_64 -std=gnu11 -Wall -Wextra -Werror -O2"
qcc %CFLAGS% -c target\rts3.c -o out\rts3.o
if errorlevel 1 exit /b 1
ntox86_64-ar rcs out\librts3.a out\rts3.o
if errorlevel 1 exit /b 1
qcc %CFLAGS% -s target\audio_index.c out\librts3.a -o out\audio-index
if errorlevel 1 exit /b 1
qcc %CFLAGS% -s target\watch.c out\librts3.a -o out\watch-index
if errorlevel 1 exit /b 1
qcc %CFLAGS% -c target\feed.c -o out\feed.o
if errorlevel 1 exit /b 1
ntox86_64-ar rcs out\librtsfeed.a out\feed.o
if errorlevel 1 exit /b 1
qcc %CFLAGS% -s target\send.c out\librtsfeed.a out\librts3.a -o out\rt-feed
exit /b %errorlevel%
