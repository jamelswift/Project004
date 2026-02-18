# สคริปต์สร้างตาราง DynamoDB สำหรับ sensor_log
# ตารางนี้จะเก็บข้อมูลเซ็นเซอร์ที่ส่งมาจาก ESP32 ผ่าน AWS IoT Core

$TABLE_NAME = "sensor_log"
$REGION = if ($env:AWS_REGION) { $env:AWS_REGION } else { "ap-southeast-1" }

Write-Host "Checking if table '$TABLE_NAME' exists..." -ForegroundColor Cyan

# ตรวจสอบว่าตารางมีอยู่แล้วหรือไม่
$tableExists = aws dynamodb describe-table --table-name $TABLE_NAME --region $REGION 2>&1

if ($LASTEXITCODE -eq 0) {
    Write-Host "SUCCESS: Table '$TABLE_NAME' already exists!" -ForegroundColor Green
    exit 0
}

Write-Host "Creating table '$TABLE_NAME'..." -ForegroundColor Yellow

# สร้างตาราง DynamoDB
aws dynamodb create-table `
    --table-name $TABLE_NAME `
    --attribute-definitions `
        AttributeName=mac_address,AttributeType=S `
        AttributeName=created_at,AttributeType=S `
    --key-schema `
        AttributeName=mac_address,KeyType=HASH `
        AttributeName=created_at,KeyType=RANGE `
    --billing-mode PAY_PER_REQUEST `
    --region $REGION

if ($LASTEXITCODE -eq 0) {
    Write-Host "SUCCESS: Table '$TABLE_NAME' created successfully!" -ForegroundColor Green
    Write-Host "Waiting for table to become active..." -ForegroundColor Yellow
    
    aws dynamodb wait table-exists --table-name $TABLE_NAME --region $REGION
    
    Write-Host "SUCCESS: Table is now active and ready to use!" -ForegroundColor Green
} else {
    Write-Host "ERROR: Failed to create table!" -ForegroundColor Red
    exit 1
}
