# Setup IoT Rule (Manual - ใช้ role ที่มีอยู่แล้ว)
# สคริปต์นี้สร้าง IoT Rule โดยใช้ IAM Role ที่มีอยู่แล้ว

$RULE_NAME = "SensorDataToDynamoDB"
$TOPIC = "esp32-relay-01/sensor/data"
$TABLE_NAME = "sensor_log"
$REGION = if ($env:AWS_REGION) { $env:AWS_REGION } else { "ap-southeast-1" }
$ACCOUNT_ID = (aws sts get-caller-identity --query Account --output text)

Write-Host "Checking existing IAM Roles..." -ForegroundColor Cyan

# ตรวจสอบ role ที่มีอยู่
$existingRoles = aws iam list-roles --query "Roles[?contains(RoleName, 'IoT') || contains(RoleName, 'DynamoDB')].RoleName" --output text

if ($existingRoles) {
    Write-Host "Found existing roles:" -ForegroundColor Yellow
    $existingRoles -split "`t" | ForEach-Object { Write-Host "  - $_" -ForegroundColor White }
    Write-Host ""
}

# ถ้าไม่มี role ให้แจ้งผู้ใช้สร้างเอง
$ROLE_NAME = "IoTDynamoDBRole"
$roleExists = aws iam get-role --role-name $ROLE_NAME 2>&1

if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR: Role '$ROLE_NAME' does not exist!" -ForegroundColor Red
    Write-Host ""
    Write-Host "Please create the role manually in AWS Console:" -ForegroundColor Yellow
    Write-Host "1. Go to IAM > Roles > Create role" -ForegroundColor White
    Write-Host "2. Select 'AWS service' > 'IoT'" -ForegroundColor White
    Write-Host "3. Name: $ROLE_NAME" -ForegroundColor White
    Write-Host "4. Attach policy with this JSON:" -ForegroundColor White
    Write-Host ""
    Write-Host @"
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["dynamodb:PutItem"],
      "Resource": "arn:aws:dynamodb:${REGION}:${ACCOUNT_ID}:table/${TABLE_NAME}"
    }
  ]
}
"@ -ForegroundColor Cyan
    Write-Host ""
    Write-Host "After creating the role, run this script again." -ForegroundColor Yellow
    exit 1
}

Write-Host "SUCCESS: Found IAM Role '$ROLE_NAME'" -ForegroundColor Green

# ลบ rule เก่าถ้ามี
$ruleExists = aws iot get-topic-rule --rule-name $RULE_NAME --region $REGION 2>&1
if ($LASTEXITCODE -eq 0) {
    Write-Host "Deleting existing rule..." -ForegroundColor Yellow
    aws iot delete-topic-rule --rule-name $RULE_NAME --region $REGION
}

$ROLE_ARN = "arn:aws:iam::${ACCOUNT_ID}:role/${ROLE_NAME}"

Write-Host "Creating IoT Rule '$RULE_NAME'..." -ForegroundColor Yellow

# สร้าง JSON payload (UTF-8 no BOM)
$rulePayload = @{
    sql = "SELECT mac_address, created_at, temperature, humidity, light_intensity, soil_moisture, battery_level, rssi FROM '$TOPIC'"
    description = "Send sensor data from ESP32 to DynamoDB sensor_log table"
    actions = @(
        @{
            dynamoDBv2 = @{
                roleArn = $ROLE_ARN
                putItem = @{
                    tableName = $TABLE_NAME
                }
            }
        }
    )
    ruleDisabled = $false
} | ConvertTo-Json -Depth 10

# บันทึกเป็น UTF-8 no BOM
[System.IO.File]::WriteAllText("$PWD\iot-rule-temp.json", $rulePayload, [System.Text.UTF8Encoding]::new($false))

# สร้าง IoT Rule
aws iot create-topic-rule `
    --rule-name $RULE_NAME `
    --topic-rule-payload file://iot-rule-temp.json `
    --region $REGION

Remove-Item "iot-rule-temp.json" -ErrorAction SilentlyContinue

if ($LASTEXITCODE -eq 0) {
    Write-Host ""
    Write-Host "SUCCESS: IoT Rule created successfully!" -ForegroundColor Green
    Write-Host ""
    Write-Host "Rule Details:" -ForegroundColor Cyan
    Write-Host "  Name: $RULE_NAME"
    Write-Host "  Topic: $TOPIC"
    Write-Host "  Table: $TABLE_NAME"
    Write-Host "  Action: DynamoDB PutItem"
} else {
    Write-Host "ERROR: Failed to create IoT Rule!" -ForegroundColor Red
    exit 1
}
