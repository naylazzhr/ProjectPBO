@echo off
setlocal EnableExtensions

cd /d "%~dp0"

where javac >nul 2>nul
if errorlevel 1 (
    echo Java JDK tidak ditemukan. Pastikan javac sudah terpasang dan masuk ke PATH.
    exit /b 1
)

where java >nul 2>nul
if errorlevel 1 (
    echo Java tidak ditemukan. Pastikan java sudah terpasang dan masuk ke PATH.
    exit /b 1
)

set "CLASSES=%TEMP%\ProjectPBO-classes"
if not exist "%CLASSES%" mkdir "%CLASSES%"

javac -encoding UTF-8 -sourcepath src -d "%CLASSES%" src\hotel\MainApp.java
if errorlevel 1 (
    echo Kompilasi backend gagal.
    exit /b 1
)

java -cp "%CLASSES%" hotel.MainApp
