@echo off
REM สคริปต์สำหรับ Setup AWS IoT + DynamoDB ทั้งหมด
REM รันสคริปต์นี้เพื่อติดตั้งระบบครั้งเดียว

echo ========================================
echo AWS IoT + DynamoDB Setup
echo ========================================
echo.

REM ตรวจสอบว่ามี AWS CLI หรือไม่
where aws >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] AWS CLI not found! Please install AWS CLI first.
    echo Download from: https://aws.amazon.com/cli/
    pause
    exit /b 1
)

echo [1/2] Creating DynamoDB table: sensor_log
echo ----------------------------------------
powershell -ExecutionPolicy Bypass -File "%~dp0setup-sensor-log-table.ps1"

if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Failed to create DynamoDB table!
    pause
    exit /b 1
)

echo.
echo [2/2] Creating IoT Rule: SensorDataToDynamoDB
echo ----------------------------------------
powershell -ExecutionPolicy Bypass -File "%~dp0setup-iot-rule-sensor-log.ps1"

if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Failed to create IoT Rule!
    pause
    exit /b 1
)

echo.
echo ========================================
echo Setup Completed Successfully!
echo ========================================
echo.
echo Next steps:
echo 1. Build and flash ESP32 Gateway
echo    cd ESP32-C6-Gateway
echo    idf.py build flash monitor
echo.
echo 2. Start backend server
echo    cd backend
echo    npm run dev
echo.
echo 3. Test API endpoint
echo    http://localhost:3001/api/sensor-logs
echo.
pause
