# Setup SensorReadings table in DynamoDB
# PK: deviceId (S), SK: timestamp (N)

Write-Host "Creating SensorReadings table in DynamoDB..." -ForegroundColor Cyan

try {
    aws dynamodb create-table `
        --table-name SensorReadings `
        --attribute-definitions `
            AttributeName=deviceId,AttributeType=S `
            AttributeName=timestamp,AttributeType=N `
        --key-schema `
            AttributeName=deviceId,KeyType=HASH `
            AttributeName=timestamp,KeyType=RANGE `
        --billing-mode PAY_PER_REQUEST `
        --region ap-southeast-1 2>$null

    Write-Host "SensorReadings table created successfully!" -ForegroundColor Green
} catch {
    Write-Host "Table might already exist or error occurred" -ForegroundColor Yellow
}
