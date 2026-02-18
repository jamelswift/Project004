# AWS IoT Core + DynamoDB Setup Guide

## ภาพรวม
ระบบนี้ส่งข้อมูลจาก ESP32 Gateway ไปยัง AWS IoT Core แล้วเก็บลงใน DynamoDB table ชื่อ `sensor_log`

## 📋 ขั้นตอนการติดตั้ง

### 1. สร้างตาราง DynamoDB

```powershell
.\setup-sensor-log-table.ps1
```

**รายละเอียดตาราง:**
- **ชื่อตาราง:** `sensor_log`
- **Partition Key:** `mac_address` (String)
- **Sort Key:** `created_at` (String - ISO 8601 timestamp)
- **Billing Mode:** PAY_PER_REQUEST

**Schema ของข้อมูล:**
```json
{
  "mac_address": "A4:C1:38:12:34:56",
  "created_at": "2026-02-17T20:40:00Z",
  "temperature": 28.5,
  "humidity": 70.2,
  "light_intensity": 350,
  "soil_moisture": 520,
  "battery_level": 3.95,
  "rssi": -65
}
```

### 2. สร้าง IoT Rule เพื่อส่งข้อมูลไป DynamoDB

```powershell
.\setup-iot-rule-sensor-log.ps1
```

**IoT Rule จะทำอะไร:**
- **รับข้อมูลจาก:** topic `esp32-relay-01/sensor/data`
- **SQL Query:**
  ```sql
  SELECT mac_address, created_at, temperature, humidity, 
         light_intensity, soil_moisture, battery_level, rssi 
  FROM 'esp32-relay-01/sensor/data'
  ```
- **Action:** เขียนข้อมูลลง DynamoDB table `sensor_log`

### 3. ตั้งค่า Environment Variables

ใน `backend/.env`:
```env
AWS_REGION=ap-southeast-1
AWS_ACCESS_KEY_ID=<your-access-key>
AWS_SECRET_ACCESS_KEY=<your-secret-key>
AWS_IOT_ENDPOINT=a2zdea8txl0m71-ats.iot.ap-southeast-1.amazonaws.com
```

### 4. Build และ Flash ESP32 Gateway

```powershell
cd ESP32-C6-Gateway
idf.py build flash monitor
```

**การเชื่อมต่อ:**
- ESP32 จะเชื่อมต่อกับ AWS IoT Core ผ่าน MQTT over TLS (port 8883)
- ใช้ certificates ใน `certificates/` folder
- ส่งข้อมูลไปที่ topic: `esp32-relay-01/sensor/data`

## 📊 API Endpoints (Backend)

### 1. ดึงข้อมูล Sensor Logs ทั้งหมด
```http
GET /api/sensor-logs?limit=50
```

**Query Parameters:**
- `mac_address`: กรองตาม MAC Address (optional)
- `limit`: จำนวนข้อมูลสูงสุด (default: 50, max: 100)
- `startDate`: เริ่มจากวันที่ (ISO 8601)
- `endDate`: ถึงวันที่ (ISO 8601)

**Response:**
```json
{
  "success": true,
  "count": 10,
  "data": [
    {
      "mac_address": "A4:C1:38:12:34:56",
      "created_at": "2026-02-17T20:40:00Z",
      "temperature": 28.5,
      "humidity": 70.2,
      "light_intensity": 350,
      "soil_moisture": 520,
      "battery_level": 3.95,
      "rssi": -65
    }
  ]
}
```

### 2. ดึงข้อมูลของ Sensor ตัวล่าสุด
```http
GET /api/sensor-logs/:mac_address/latest
```

**Example:**
```http
GET /api/sensor-logs/A4:C1:38:12:34:56/latest
```

**Response:**
```json
{
  "success": true,
  "data": {
    "mac_address": "A4:C1:38:12:34:56",
    "created_at": "2026-02-17T20:40:00Z",
    "temperature": 28.5,
    "humidity": 70.2,
    "light_intensity": 350,
    "soil_moisture": 520,
    "battery_level": 3.95,
    "rssi": -65
  }
}
```

### 3. ดึงข้อมูลของ MAC Address ที่ระบุ
```http
GET /api/sensor-logs?mac_address=A4:C1:38:12:34:56&limit=20
```

## 🔍 การตรวจสอบ

### ดูข้อมูลใน DynamoDB (AWS CLI)
```powershell
# Scan ข้อมูลทั้งหมด
aws dynamodb scan --table-name sensor_log --max-items 10

# Query ข้อมูลตาม MAC Address
aws dynamodb query --table-name sensor_log `
    --key-condition-expression "mac_address = :mac" `
    --expression-attribute-values '{":mac":{"S":"A4:C1:38:12:34:56"}}'
```

### ดู MQTT Messages (AWS IoT Console)
1. เข้า AWS IoT Console
2. ไปที่ **Test** → **MQTT test client**
3. Subscribe to topic: `esp32-relay-01/sensor/data`
4. รอดูข้อมูลที่ส่งมาจาก ESP32

### ดู Logs ของ IoT Rule
```powershell
aws logs tail /aws/iot/SensorDataToDynamoDB --follow
```

## 🛠️ Troubleshooting

### ESP32 ไม่สามารถเชื่อมต่อ AWS IoT
1. ตรวจสอบ certificates ใน `certificates/` folder
2. ตรวจสอบ `secrets.h` ว่า endpoint ถูกต้อง
3. ดู serial monitor: `idf.py monitor`

### ข้อมูลไม่เข้า DynamoDB
1. ตรวจสอบ IoT Rule ว่าทำงานหรือไม่:
   ```powershell
   aws iot get-topic-rule --rule-name SensorDataToDynamoDB
   ```
2. ตรวจสอบ IAM Role permissions
3. ดู CloudWatch Logs ของ IoT Rule

### Backend API ไม่ทำงาน
1. ตรวจสอบ AWS credentials ใน `.env`
2. ตรวจสอบว่า DynamoDB table มีอยู่จริง
3. ดู backend logs: `npm run dev`

## 📝 Notes

- **Billing:** ใช้ PAY_PER_REQUEST ไม่มีค่าใช้จ่ายคงที่
- **Data Retention:** ไม่มี TTL ตั้งไว้ ข้อมูลจะเก็บไว้ตลอด
- **Scaling:** DynamoDB auto-scaling รองรับ traffic สูง
- **Security:** ใช้ mTLS (Mutual TLS) authentication กับ AWS IoT

## 🔗 เอกสารเพิ่มเติม

- [AWS IoT Core Documentation](https://docs.aws.amazon.com/iot/)
- [DynamoDB Developer Guide](https://docs.aws.amazon.com/dynamodb/)
- [ESP-IDF MQTT Client](https://docs.espressif.com/projects/esp-idf/en/latest/esp32/api-reference/protocols/mqtt.html)
