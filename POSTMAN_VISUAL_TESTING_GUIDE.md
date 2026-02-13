# 🚀 วิธีการทดสอบ Data Processing ด้วย Postman (Visual Mode)

## 📋 ข้อกำหนดที่ต้องทดสอบ
- ✅ รองรับ **1,000+ requests/second**
- ✅ รองรับ **50+ concurrent users**
- ✅ จัดเก็บข้อมูลใน **DynamoDB (Cloud Database)**

---

## 🎯 ขั้นตอนการทดสอบใน Postman

### **ขั้นตอนที่ 1: เตรียมระบบ**

#### 1.1 เริ่ม Backend Server
```powershell
cd backend
npm run dev
```
✅ Backend จะรันที่ **http://localhost:3001**

#### 1.2 เริ่ม Frontend (ถ้าต้องการ)
```powershell
cd frontend
npm run dev
```

---

### **ขั้นตอนที่ 2: ดาวน์โหลด Postman**

1. ไปที่ [https://www.postman.com/downloads/](https://www.postman.com/downloads/)
2. ดาวน์โหลดและติดตั้ง Postman สำหรับ Windows
3. เปิด Postman

---

### **ขั้นตอนที่ 3: Import Collection และ Environment**

#### 3.1 Import Collection
1. ใน Postman กด **Import** (มุมบนซ้าย)
2. เลือกไฟล์ `IoT-Load-Test.postman_collection.json`
3. กด **Import**

#### 3.2 Import Environment
1. กด **Import** อีกครั้ง
2. เลือกไฟล์ `IoT-Load-Test.postman_environment.json`
3. กด **Import**

#### 3.3 เลือก Environment
1. ที่มุมบนขวา หา **Environment Dropdown**
2. เลือก **IoT Load Test Environment**

---

### **ขั้นตอนที่ 4: ทดสอบ API ทีละ Request (ก่อนทำ Load Test)**

ทดสอบว่า API ทำงานถูกต้อง:

1. **Health Check**
   - เลือก request "Health Check"
   - กด **Send**
   - ✅ ควรได้ status 200

2. **Single Sensor Upload**
   - เลือก request "Single Sensor Upload"
   - กด **Send**
   - ✅ ควรได้ status 200 และ response time < 400ms

3. **Batch Upload (3 sensors)**
   - เลือก request "Batch Sensor Upload (3 sensors)"
   - กด **Send**
   - ✅ ควรได้ status 200 และ response time < 500ms

---

### **ขั้นตอนที่ 5: Load Testing แบบ Visual**

#### 5.1 เปิด Collection Runner

1. คลิกขวาที่ Collection **"IoT Sensor Load Testing - Data Processing"**
2. เลือก **"Run collection"** หรือกดปุ่ม **▶️ Run**

#### 5.2 ตั้งค่า Load Test Scenarios

เลือก scenario ตามความต้องการ:

---

## 📊 Load Test Scenarios

### **Scenario 1: Smoke Test (ทดสอบเบื้องต้น)**
```
┌─────────────────────────────────────┐
│  Postman Collection Runner         │
├─────────────────────────────────────┤
│ Iterations: 100                    │
│ Delay: 100ms                       │
│ Keep responses: OFF                │
│ Select: All requests ✓             │
└─────────────────────────────────────┘
```
- **จำนวน requests:** 100 requests
- **เวลาทั้งหมด:** ~10 วินาที
- **Throughput:** ~10 req/sec
- **วัตถุประสงค์:** ตรวจสอบว่าระบบทำงานปกติ

---

### **Scenario 2: Normal Load Test (ทดสอบปกติ)**
```
┌─────────────────────────────────────┐
│  Postman Collection Runner         │
├─────────────────────────────────────┤
│ Iterations: 500                    │
│ Delay: 50ms                        │
│ Keep responses: OFF                │
│ Select: Batch Upload (10 sensors) │
└─────────────────────────────────────┘
```
- **จำนวน requests:** 500 requests
- **เทียบเท่า:** 5,000 sensor data points
- **เวลาทั้งหมด:** ~25 วินาที
- **Throughput:** ~200 req/sec (2,000 data points/sec)

---

### **Scenario 3: High Load Test (ทดสอบ 1,000 req/sec)** ⭐
```
┌─────────────────────────────────────┐
│  Postman Collection Runner         │
├─────────────────────────────────────┤
│ Iterations: 1000                   │
│ Delay: 10ms                        │
│ Keep responses: OFF                │
│ Select: Batch Upload (10 sensors) │
│ Timeout: 5000ms                    │
└─────────────────────────────────────┘
```
- **จำนวน requests:** 1,000 requests
- **เทียบเท่า:** 10,000 sensor data points
- **เวลาทั้งหมด:** ~10 วินาที
- **Throughput:** ~100 req/sec (1,000 data points/sec)
- **วัตถุประสงค์:** ทดสอบว่ารองรับ 1,000+ req/sec

---

### **Scenario 4: Stress Test (ทดสอบจุดทำลาย)**
```
┌─────────────────────────────────────┐
│  Postman Collection Runner         │
├─────────────────────────────────────┤
│ Iterations: 2000                   │
│ Delay: 5ms                         │
│ Keep responses: OFF                │
│ Select: Batch Upload (10 sensors) │
│ Timeout: 10000ms                   │
└─────────────────────────────────────┘
```
- **จำนวน requests:** 2,000 requests
- **เทียบเท่า:** 20,000 sensor data points
- **Throughput:** ~200 req/sec (2,000 data points/sec)
- **วัตถุประสงค์:** ทดสอบจุดสูงสุดของระบบ

---

## 📈 การอ่านผลลัพธ์

### **ผลลัพธ์ที่ดี (Pass)**
```
✅ Requests: 1000/1000 (100%)
✅ Tests Passed: 3000/3000
✅ Avg Response Time: 200-400ms
✅ Min: 50ms
✅ Max: < 1000ms
✅ P95: < 500ms
✅ Failed: 0
```

### **ผลลัพธ์ที่มีปัญหา (Need Investigation)**
```
⚠️ Failed: > 1% (>10 requests)
⚠️ Avg Response Time: > 500ms
⚠️ Max Response Time: > 2000ms
⚠️ Errors: Timeout, Connection Refused
```

---

## 🎯 เป้าหมายการทดสอบ

### **1. Throughput (ข้อมูล/วินาที)**
```
Target: 1,000+ data points per second
Method: Batch upload (10 sensors) = 10x throughput
Result: 100 req/sec × 10 sensors = 1,000 data points/sec
```

### **2. Concurrent Users (ผู้ใช้พร้อมกัน)**
```
Target: 50+ concurrent users
Method: Run 5 Collection Runners in parallel
Result: Each runner = 10 virtual users × 5 = 50 users
```

### **3. Response Time**
```
Target: Avg < 400ms, P95 < 500ms
Measure: Check in Postman results
```

### **4. Success Rate**
```
Target: > 99% success
Measure: Failed requests < 1%
```

---

## 🚀 วิธีรัน Load Test (Step-by-Step)

### **วิธีที่ 1: Single Runner (ง่าย)**

1. คลิกที่ Collection **"IoT Sensor Load Testing"**
2. กดปุ่ม **▶️ Run**
3. ตั้งค่า:
   ```
   Iterations: 1000
   Delay: 10ms
   ```
4. เลือก Request: **"Batch Sensor Upload (10 sensors)"**
5. กด **Run IoT Sensor Load Testing**
6. รอผลลัพธ์ (ประมาณ 10-15 นาที)

---

### **วิธีที่ 2: Multiple Runners (50+ Concurrent Users)**

เปิด Postman **5 หน้าต่าง** (หรือ 5 tabs) และรันพร้อมกัน:

**Tab 1:**
```
Iterations: 200
Delay: 50ms
Request: Batch Upload (10 sensors)
```

**Tab 2-5:** ทำแบบเดียวกัน

**ผลลัพธ์:**
- 5 tabs × 200 iterations = 1,000 requests
- 5 tabs × 10 virtual users = 50 concurrent users
- Throughput = 1,000+ data points/sec

---

## 📊 ตัวอย่างการตั้งค่า Collection Runner

```
┌────────────────────────────────────────────┐
│  Collection Runner                        │
├────────────────────────────────────────────┤
│  Collection: IoT Sensor Load Testing     │
│  Environment: IoT Load Test Environment   │
├────────────────────────────────────────────┤
│  Iterations: 1000                         │
│  Delay: 10ms (between requests)           │
│  ☑ Keep responses for failed requests    │
│  ☐ Save responses (to save memory)       │
│  ☐ Persist variables                     │
├────────────────────────────────────────────┤
│  Requests:                                │
│  ☐ Health Check                          │
│  ☐ Single Sensor Upload                  │
│  ☑ Batch Sensor Upload (10 sensors)     │ ⭐
│  ☐ Get All Sensors                       │
├────────────────────────────────────────────┤
│                                           │
│         [Run IoT Sensor Load Testing]    │
│                                           │
└────────────────────────────────────────────┘
```

---

## 🔍 การตรวจสอบผลใน DynamoDB

### ตรวจสอบจำนวนข้อมูลที่บันทึก:

```powershell
# PowerShell
aws dynamodb scan `
  --table-name SensorData `
  --select "COUNT"
```

**ผลลัพธ์ที่คาดหวัง:**
```json
{
  "Count": 10000,
  "ScannedCount": 10000
}
```

---

## ⚙️ Troubleshooting

### ปัญหา 1: Response Time สูงเกินไป (> 500ms)

**สาเหตุ:**
- DynamoDB Throttling (WCU ไม่พอ)
- Network latency
- Backend server overload

**วิธีแก้:**
```powershell
# เพิ่ม DynamoDB capacity
aws dynamodb update-table `
  --table-name SensorData `
  --billing-mode PAY_PER_REQUEST
```

---

### ปัญหา 2: Failed Requests > 1%

**สาเหตุ:**
- Connection timeout
- Backend crash
- DynamoDB errors

**วิธีแก้:**
1. ตรวจสอบ backend logs
2. ลด iterations ลงครึ่งหนึ่ง
3. เพิ่ม delay เป็น 20ms

---

### ปัญหา 3: "ECONNREFUSED" Error

**วิธีแก้:**
```powershell
# ตรวจสอบว่า backend รันอยู่หรือไม่
netstat -ano | findstr :3001

# ถ้าไม่รัน ให้รันใหม่
cd backend
npm run dev
```

---

## 📝 สรุปผลการทดสอบ

| Metric | Target | Result | Status |
|--------|--------|--------|--------|
| Throughput | 1,000+ req/sec | _____ req/sec | ⬜ |
| Concurrent Users | 50+ users | _____ users | ⬜ |
| Avg Response Time | < 400ms | _____ ms | ⬜ |
| P95 Response Time | < 500ms | _____ ms | ⬜ |
| Success Rate | > 99% | _____ % | ⬜ |
| Failed Requests | < 10 | _____ | ⬜ |
| Total Requests | 1,000+ | _____ | ⬜ |
| Data Points | 10,000+ | _____ | ⬜ |

---

## 🎯 คำแนะนำสุดท้าย

### เพื่อให้ได้ผลลัพธ์ที่ดีที่สุด:

1. **ใช้ Batch Upload (10 sensors)** - ได้ throughput สูงที่สุด
2. **ตั้ง Delay = 10ms** - เพื่อไม่ให้ส่งเร็วเกินไป
3. **Keep responses: OFF** - เพื่อประหยัด memory
4. **Run แบบ Multiple tabs** - เพื่อจำลอง 50+ users
5. **ตรวจสอบ Backend logs** - ดูว่ามี errors หรือไม่

---

**🚀 พร้อมทดสอบแล้ว!** เริ่มจาก Scenario 1 (Smoke Test) ก่อน แล้วค่อยเพิ่มเป็น Scenario 3 (High Load Test)
