# สคริปต์สร้าง IoT Rule สำหรับส่งข้อมูลจาก MQTT ไปยัง DynamoDB
# Rule นี้จะรับข้อมูลจาก topic: esp32-relay-01/sensor/data

$RULE_NAME = "SensorDataToDynamoDB"
$TOPIC = "esp32-relay-01/sensor/data"
$TABLE_NAME = "sensor_log"
$REGION = if ($env:AWS_REGION) { $env:AWS_REGION } else { "ap-southeast-1" }
$ACCOUNT_ID = (aws sts get-caller-identity --query Account --output text)

Write-Host "Checking if IoT Rule '$RULE_NAME' exists..." -ForegroundColor Cyan

# ตรวจสอบว่า Rule มีอยู่แล้วหรือไม่
$ruleExists = aws iot get-topic-rule --rule-name $RULE_NAME --region $REGION 2>&1

if ($LASTEXITCODE -eq 0) {
    Write-Host "WARNING: Rule '$RULE_NAME' already exists. Deleting..." -ForegroundColor Yellow
    aws iot delete-topic-rule --rule-name $RULE_NAME --region $REGION
}

Write-Host "Creating IoT Rule '$RULE_NAME'..." -ForegroundColor Yellow

# สร้าง IAM Role สำหรับ IoT Rule (ถ้ายังไม่มี)
$ROLE_NAME = "IoTDynamoDBRole"
$roleTrustPolicy = @"
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Service": "iot.amazonaws.com"
      },
      "Action": "sts:AssumeRole"
    }
  ]
}
"@

$rolePolicy = @"
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "dynamodb:PutItem"
      ],
      "Resource": "arn:aws:dynamodb:${REGION}:${ACCOUNT_ID}:table/${TABLE_NAME}"
    }
  ]
}
"@

# สร้าง Role ถ้ายังไม่มี
$roleExists = aws iam get-role --role-name $ROLE_NAME 2>&1
if ($LASTEXITCODE -ne 0) {
    Write-Host "Creating IAM Role '$ROLE_NAME'..." -ForegroundColor Yellow
    $roleTrustPolicy | Out-File -FilePath "trust-policy.json" -Encoding utf8
    aws iam create-role --role-name $ROLE_NAME --assume-role-policy-document file://trust-policy.json
    Remove-Item "trust-policy.json"
    
    # Attach inline policy
    $rolePolicy | Out-File -FilePath "role-policy.json" -Encoding utf8
    aws iam put-role-policy --role-name $ROLE_NAME --policy-name "DynamoDBAccess" --policy-document file://role-policy.json
    Remove-Item "role-policy.json"
    
    Start-Sleep -Seconds 10
}

$ROLE_ARN = "arn:aws:iam::${ACCOUNT_ID}:role/${ROLE_NAME}"

# สร้าง IoT Rule
$rulePayload = @"
{
  "sql": "SELECT mac_address, created_at, temperature, humidity, light_intensity, soil_moisture, battery_level, rssi FROM '$TOPIC'",
  "description": "Send sensor data from ESP32 to DynamoDB sensor_log table",
  "actions": [
    {
      "dynamoDBv2": {
        "roleArn": "$ROLE_ARN",
        "putItem": {
          "tableName": "$TABLE_NAME"
        }
      }
    }
  ],
  "ruleDisabled": false
}
"@

$rulePayload | Out-File -FilePath "iot-rule.json" -Encoding utf8

aws iot create-topic-rule `
    --rule-name $RULE_NAME `
    --topic-rule-payload file://iot-rule.json `
    --region $REGION

Remove-Item "iot-rule.json"

if ($LASTEXITCODE -eq 0) {
    Write-Host "SUCCESS: IoT Rule '$RULE_NAME' created successfully!" -ForegroundColor Green
    Write-Host ""
    Write-Host "Rule Details:" -ForegroundColor Cyan
    Write-Host "   Topic: $TOPIC" -ForegroundColor White
    Write-Host "   Table: $TABLE_NAME" -ForegroundColor White
    Write-Host "   Action: DynamoDB PutItem" -ForegroundColor White
} else {
    Write-Host "ERROR: Failed to create IoT Rule!" -ForegroundColor Red
    exit 1
}
