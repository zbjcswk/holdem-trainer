@echo off
setlocal
chcp 65001 >nul
title River Poker
py -3 -X utf8 -B "%~dp0skills\holdem-trainer\scripts\web_server.py" --state-dir "%~dp0practice" --port 0 --open
if errorlevel 1 pause
