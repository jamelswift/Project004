# Render Environment Variables Setup Guide

## 🚨 สำคัญ: Next.js Static Export ใช้ Build-time Environment Variables

Next.js `output: 'export'` จะอ่านค่า environment variables **ตอนทำ build เท่านั้น** ไม่ใช่ runtime!

---

## 📋 Render Frontend Service (Project004-frontend)

### Environment Variables ที่ต้องตั้งใน Render Dashboard:

```
NEXT_PUBLIC_API_URL=https://project004-backend2.onrender.com
NEXT_PUBLIC_AWS_REGION=ap-southeast-1
NEXT_PUBLIC_AWS_IOT_ENDPOINT=a2zdea8xl0m71-ats.iot.ap-southeast-1.amazonaws.com
```

### Build Command (ตรวจสอบว่าเป็นแบบนี้):

```bash
npm i -g pnpm@10.26.2 && pnpm install --no-frozen-lockfile && pnpm run build
```

### Publish Directory (ตรวจสอบ):

```
out
```

---

## 🔧 Render Backend Service (Project004-backend2)

### Environment Variables ที่ต้องตั้งใน Render Dashboard:

```
# Node Environment
NODE_ENV=production
PORT=3001

# CORS - Frontend URLs
FRONTEND_ORIGIN=https://project004-frontend.onrender.com
FRONTEND_URL=https://project004-frontend.onrender.com

# AWS Credentials
AWS_ACCESS_KEY_ID=AKIA6LFZ2DZ3HNBZANQ4
AWS_SECRET_ACCESS_KEY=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
AWS_REGION=ap-southeast-1

# AWS IoT Core
AWS_IOT_ENDPOINT=a2zdea8txl0m71-ats.iot.ap-southeast-1.amazonaws.com
AWS_IOT_REGION=ap-southeast-1
AWS_IOT_THING_NAME=esp32-relay-01
AWS_IOT_CERT_PATH=./certificates/esp32-relay-01-certificate.pem.crt
AWS_IOT_KEY_PATH=./certificates/esp32-relay-01-private.pem.key
AWS_IOT_CA_PATH=./certificates/AmazonRootCA1.pem

# DynamoDB Tables
DYNAMODB_SENSOR_DATA_TABLE=SensorData
DYNAMODB_DEVICE_STATUS_TABLE=DeviceStatus
DYNAMODB_NOTIFICATION_LOGS_TABLE=NotificationLogs
DYNAMODB_USERS_TABLE=Users
DYNAMODB_THRESHOLDS_TABLE=SensorThresholds
DYNAMODB_NOTIFICATIONS_TABLE=SensorNotifications
DYNAMODB_DEVICE_ACCESS_TABLE=DeviceAccess

# JWT Authentication (ใช้ค่าจาก backend/.env หรือสร้างใหม่ที่ปลอดภัยกว่า)
JWT_SECRET=your_super_secret_jwt_key_must_be_at_least_32_characters_long_for_security_purposes_abc123xyz789
JWT_REFRESH_SECRET=your_refresh_token_secret_key_must_also_be_at_least_32_characters_long_def456uvw012

# Database (Prisma - dummy value for schema)
DATABASE_URL=file:./dev.db

# Email (Optional)
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_USER=wipatsasicha0702@gmail.com
EMAIL_PASS=yewaxmjzgxukqmny
EMAIL_FROM=WSN IoT Platform <wipatsasicha0702@gmail.com>
ADMIN_EMAIL=wipatsasicha0702@gmail.com

# S3 (Optional)
S3_BUCKET_NAME=iot-sensor-data-bucket

# Weather API (Optional)
WEATHER_API_KEY=demo
```

### Build Command (ตั้งใน Render):

```bash
cd backend && npm install --legacy-peer-deps --include=dev && npx prisma generate && npm run build
```

### Start Command:

```bash
cd backend && npm run start
```

---

## 📝 ขั้นตอนการตั้งค่า

### Frontend Service:

1. ไป [Render Dashboard](https://dashboard.render.com/)
2. เลือก service **Project004-frontend**
3. คลิก **Environment** ทางซ้าย
4. เพิ่ม environment variables 3 ตัวด้านบน
5. คลิก **Save Changes**
6. คลิก **Manual Deploy** → **Deploy latest commit**

### Backend Service:

1. เลือก service **Project004-backend2**
2. คลิก **Environment** ทางซ้าย
3. เพิ่ม environment variables ทั้งหมดด้านบน
4. คลิก **Save Changes**
5. ตรวจสอบ **Build Command** ใน Settings
6. คลิก **Manual Deploy** → **Deploy latest commit**

---

## ✅ การตรวจสอบหลัง Deploy

### Frontend:
```bash
# เปิด https://project004-frontend.onrender.com
# กด F12 → Console → พิมพ์:
console.log(process.env.NEXT_PUBLIC_API_URL)
# ควรได้: undefined (เพราะเป็น static export)

# แต่ในโค้ดควรจะใช้งานได้เพราะถูก build มาแล้ว
```

### Backend:
```bash
# เปิด https://project004-backend2.onrender.com/api/health
# ควรได้ JSON response
```

### Test Connection:
```bash
# Login ที่ frontend แล้วดูว่าเชื่อม backend ได้หรือไม่
```

---

## 🔍 Troubleshooting

### ถ้า Frontend ยังเชื่อม Backend ไม่ได้:

1. **ตรวจสอบ Render Logs** (Frontend Service → Logs)
   - ดูว่า build ใช้ค่า API URL ถูกต้องไหม

2. **ตรวจสอบ CORS** (Backend Service → Logs)
   - ดูว่า backend อนุญาต frontend origin หรือไม่

3. **ตรวจสอบ Network Tab** (F12 → Network)
   - ดูว่า frontend เรียก API ไปที่ URL ไหน
   - ดู response status code

### ถ้า Backend ไม่ทำงาน:

1. **ตรวจสอบ Environment Variables** ครบหรือไม่
2. **ตรวจสอบ AWS Credentials** ถูกต้องไหม
3. **ตรวจสอบ Prisma** generate สำเร็จหรือไม่

---

## ⚠️ หมายเหตุสำคัญ

- **ไม่ควร commit AWS credentials** ลงใน Git (ใช้ Render Environment Variables แทน)
- **JWT Secrets** ควรสร้างใหม่สำหรับ production ที่แข็งแรงกว่า
- **Email Password** ควรใช้ App Password ของ Gmail
- **Free tier** จะ sleep หลัง 15 นาที ไม่มี traffic

