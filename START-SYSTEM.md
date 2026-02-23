# 🚀 ขั้นตอนการเริ่มระบบ IoT Sensor Management

## 📋 สิ่งที่ต้องมีก่อนเริ่มใช้งาน (Prerequisites)

### ✅ Software Requirements
- [x] **Node.js 20+** - สำหรับรัน Backend และ Frontend
- [x] **Cloudflared CLI** - สำหรับ Cloudflare Tunnel
- [ ] **Git** - สำหรับ version control
- [ ] **PowerShell 5.1+** - สำหรับรัน scripts (Windows)

### ✅ Environment Files
- [x] `backend/.env` - Backend configuration
- [x] `frontend/.env.production` - Frontend configuration
- [x] `cloudflared-config.yml` - Tunnel configuration
- [x] `cloudflared-credentials.json` - Tunnel credentials

### ✅ AWS Services
- [ ] **AWS IoT Core** - Thing, Certificate, Policy configured
- [ ] **DynamoDB Tables** - Users, SensorData, DeviceStatus, NotificationLogs
- [ ] **IAM Credentials** - AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY

### ✅ Cloudflare
- [ ] **DNS Records** - iot.manoftheworld.xyz, api-iot.manoftheworld.xyz
- [ ] **Tunnel** - Active tunnel (cb8d947e-2286-4bcc-9c61-c62f29f2082b)

---

## 🎯 วิธีเริ่มระบบ (3 วิธี)

### 🟢 วิธีที่ 1: ใช้ Script (แนะนำ - ง่ายที่สุด)

**Windows PowerShell:**
```powershell
.\start-system.ps1
```

**Linux/Mac:**
```bash
./start-system.sh
```

---

### 🟡 วิธีที่ 2: Manual แบบทีละขั้นตอน

#### **Step 1: เช็คว่า Services อื่นไม่ได้รันอยู่**
```powershell
Get-Job | Stop-Job
Get-Job | Remove-Job
```

#### **Step 2: เริ่ม Backend**
```powershell
Start-Job -Name Backend -ScriptBlock {
    Set-Location "C:\io-t-sensor-management.test\backend"
    npm run dev
    # หรือ production: node dist/server.js
}
```

รอ 5-10 วินาที จนเห็น:
- ✅ `Backend API running on port 3001`
- ✅ `Connected to AWS IoT Core`

#### **Step 3: เริ่ม Frontend**
```powershell
Start-Job -Name Frontend -ScriptBlock {
    Set-Location "C:\io-t-sensor-management.test\frontend"
    npm run dev
    # หรือ production: npm run build && npm start
}
```

รอ 10-15 วินาที จนเห็น:
- ✅ `Ready in ...ms`

#### **Step 4: เริ่ม Cloudflare Tunnel**
```powershell
Start-Job -Name CloudflareTunnel -ScriptBlock {
    Set-Location "C:\io-t-sensor-management.test"
    & "C:\Program Files (x86)\cloudflared\cloudflared.exe" tunnel --config cloudflared-config.yml run
}
```

รอ 5-8 วินาที จนเห็น:
- ✅ `Registered tunnel connection connIndex=0`
- ✅ `Registered tunnel connection connIndex=1`
- ✅ `Registered tunnel connection connIndex=2`
- ✅ `Registered tunnel connection connIndex=3`

#### **Step 5: ตรวจสอบสถานะ**
```powershell
Get-Job | Format-Table Name, State, HasMoreData -AutoSize
```

ต้องเห็น 3 jobs ที่ **State = Running**

#### **Step 6: ทดสอบการเชื่อมต่อ**
```powershell
# ทดสอบ localhost
curl http://localhost:3001/api/health
curl http://localhost:3000

# ทดสอบผ่านโดเมน
Invoke-WebRequest -Uri "https://iot.manoftheworld.xyz" -UseBasicParsing
Invoke-WebRequest -Uri "https://api-iot.manoftheworld.xyz/api/health" -UseBasicParsing
```

---

### 🔵 วิธีที่ 3: ใช้ Docker Compose (สำหรับ Production)

> ⚠️ **ยังไม่พร้อมใช้งาน** - ต้องสร้าง docker-compose.yml ก่อน

```bash
docker-compose up -d
docker-compose logs -f
```

---

## 📊 เช็คสถานะระบบ

### ดู Logs แบบ Real-time
```powershell
# ดู Backend logs
Receive-Job -Name Backend -Keep | Select-Object -Last 20

# ดู Frontend logs  
Receive-Job -Name Frontend -Keep | Select-Object -Last 20

# ดู Tunnel logs
Receive-Job -Name CloudflareTunnel -Keep | Select-Object -Last 20
```

### ดูสถานะทั้งหมด
```powershell
.\check-status.ps1
```

---

## 🛑 หยุดระบบ

### หยุดทุก Service
```powershell
Get-Job | Stop-Job
Get-Job | Remove-Job
Write-Host "All services stopped" -ForegroundColor Green
```

### หยุดเฉพาะ Service
```powershell
Stop-Job -Name Backend
Stop-Job -Name Frontend
Stop-Job -Name CloudflareTunnel

Remove-Job -Name Backend
Remove-Job -Name Frontend
Remove-Job -Name CloudflareTunnel
```

---

## 🔄 Restart Service

### Restart ทั้งหมด
```powershell
Get-Job | Stop-Job; Get-Job | Remove-Job
.\start-system.ps1
```

### Restart เฉพาะ Backend
```powershell
Stop-Job -Name Backend; Remove-Job -Name Backend
Start-Job -Name Backend -ScriptBlock {
    Set-Location "C:\io-t-sensor-management.test\backend"
    npm run dev
}
```

---

## 🚨 แก้ปัญหาเบื้องต้น

### ปัญหา: Port ถูกใช้งานอยู่แล้ว
```powershell
# เช็คว่า port 3000, 3001 ถูกใช้โดยโปรแกรมไหน
Get-NetTCPConnection -LocalPort 3000,3001 -ErrorAction SilentlyContinue

# Kill process (ระวัง: ใช้เฉพาะเมื่อแน่ใจ)
# Stop-Process -Id <PID> -Force
```

### ปัญหา: Backend ไม่เชื่อมต่อ AWS
1. เช็ค `backend/.env` มี AWS credentials ครบไหม
2. เช็ค `certificates/` มี AWS IoT certificates ไหม
3. เช็ค AWS IoT Thing สถานะเป็น Active

### ปัญหา: Cloudflare Tunnel ไม่ทำงาน
1. เช็ค `cloudflared-config.yml` tunnel ID ตรงกับ `cloudflared-credentials.json` ไหม
2. เช็ค DNS records ถูกต้องไหม (iot.manoftheworld.xyz → tunnel)
3. ลอง restart tunnel: `Stop-Job -Name CloudflareTunnel; Remove-Job -Name CloudflareTunnel` แล้วรันใหม่

### ปัญหา: Frontend แสดงข้อมูลไม่ได้
1. เช็ค Browser Console มี CORS error ไหม
2. เช็ค `backend/.env` FRONTEND_ORIGIN ถูกต้องไหม
3. เช็ค `frontend/.env.production` NEXT_PUBLIC_API_URL ถูกต้องไหม

---

## 🌐 URLs สำคัญ

| Service | Local URL | Public URL | Status Endpoint |
|---------|-----------|------------|-----------------|
| **Backend** | http://localhost:3001 | https://api-iot.manoftheworld.xyz | `/api/health` |
| **Frontend** | http://localhost:3000 | https://iot.manoftheworld.xyz | `/` |
| **Tunnel Metrics** | http://127.0.0.1:20241/metrics | - | `/metrics` |

---

## 📚 คำสั่งที่ใช้บ่อย

```powershell
# เริ่มระบบ
.\start-system.ps1

# เช็คสถานะ
.\check-status.ps1

# ดู logs
Receive-Job -Name Backend -Keep | Select-Object -Last 20
Receive-Job -Name Frontend -Keep | Select-Object -Last 20
Receive-Job -Name CloudflareTunnel -Keep | Select-Object -Last 20

# หยุดระบบ
Get-Job | Stop-Job; Get-Job | Remove-Job

# ทดสอบ API
curl http://localhost:3001/api/health
Invoke-WebRequest -Uri "https://api-iot.manoftheworld.xyz/api/health"

# เช็ค port
Get-NetTCPConnection -LocalPort 3000,3001 -ErrorAction SilentlyContinue

# Git status (สำหรับ rollback)
git status
git log --oneline -5
```

---

## 🔐 Security Checklist

- [ ] ไฟล์ `.env` ไม่ถูก commit ใน Git
- [ ] AWS credentials มีสิทธิ์แค่ที่จำเป็น (Principle of Least Privilege)
- [ ] Cloudflare tunnel credentials ปลอดภัย
- [ ] JWT secrets เป็น strong random strings
- [ ] AWS IoT certificates เก็บไว้ปลอดภัย (ไม่ share)

---

## 📖 เอกสารเพิ่มเติม

- [CLOUDFLARE-SETUP.md](./CLOUDFLARE-SETUP.md) - การติดตั้ง Cloudflare Tunnel
- [ROLLBACK-GUIDE.md](./ROLLBACK-GUIDE.md) - วิธี rollback เมื่อเกิดปัญหา
- [AWS_IOT_DYNAMODB_SETUP.md](./AWS_IOT_DYNAMODB_SETUP.md) - การติดตั้ง AWS services
- [backend/README.md](./backend/README.md) - Backend API documentation
- [frontend/README.md](./frontend/README.md) - Frontend documentation

---

## 💡 Tips & Best Practices

1. **ใช้ Scripts แทนการรัน Manual** - ลด human error
2. **ดู Logs เป็นระยะ** - ตรวจจับปัญหาได้เร็ว
3. **Backup .env files** - ก่อนแก้ไขทุกครั้ง
4. **ใช้ Git Tags** - สำหรับ checkpoint สำคัญ
5. **Test ทั้ง localhost และ domain** - หลังจาก deploy
6. **Monitor AWS Costs** - เช็ค billing dashboard เป็นประจำ
7. **Keep Dependencies Updated** - แต่ test ก่อน update production

---

**Last Updated:** February 21, 2026  
**Tested On:** Windows 11, PowerShell 5.1, Node.js 20.18.1
