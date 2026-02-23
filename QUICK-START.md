# 🚀 Quick Start Guide - เริ่มใช้งานด่วน

## ✅ เริ่มระบบ 1 คำสั่ง

### Windows (PowerShell):
```powershell
.\start-system.ps1
```

### Linux/Mac:
```bash
chmod +x start-system.sh
./start-system.sh
```

### Docker Compose (ทุก OS):
```bash
docker-compose up -d
```

---

## 🔍 เช็คสถานะ

### Windows:
```powershell
.\check-status.ps1
```

### Linux/Mac:
```bash
./check-status.sh
```

### Docker:
```bash
docker-compose ps
docker-compose logs -f
```

---

## 🛑 หยุดระบบ

### Windows:
```powershell
.\stop-system.ps1
# หรือ
Get-Job | Stop-Job; Get-Job | Remove-Job
```

### Linux/Mac:
```bash
./stop-system.sh
```

### Docker:
```bash
docker-compose down
```

---

## 📊 URLs สำคัญ

| Service | URL | คำอธิบาย |
|---------|-----|---------|
| **Frontend (Local)** | http://localhost:3000 | หน้าเว็บหลัก |
| **Backend (Local)** | http://localhost:3001 | API endpoint |
| **Frontend (Public)** | https://iot.manoftheworld.xyz | ผ่าน Cloudflare |
| **Backend (Public)** | https://api-iot.manoftheworld.xyz | API ผ่าน Cloudflare |
| **Health Check** | http://localhost:3001/api/health | ตรวจสอบ Backend |

---

## 🚨 แก้ปัญหาด่วน

### Port ถูกใช้อยู่แล้ว:
```powershell
# Windows
Get-NetTCPConnection -LocalPort 3000,3001 | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }

# Linux/Mac
lsof -ti:3000 | xargs kill -9
lsof -ti:3001 | xargs kill -9
```

### Services ไม่เริ่ม:
```powershell
# Windows - ดู logs
Receive-Job -Name Backend -Keep | Select-Object -Last 30
Receive-Job -Name Frontend -Keep | Select-Object -Last 30

# Linux/Mac  
tail -f logs/backend.log
tail -f logs/frontend.log
```

### Restart ทั้งระบบ:
```powershell
# Windows
Get-Job | Stop-Job; Get-Job | Remove-Job; .\start-system.ps1

# Linux/Mac
./stop-system.sh && ./start-system.sh

# Docker
docker-compose restart
```

---

## 📚 เอกสารเพิ่มเติม

- [START-SYSTEM.md](./START-SYSTEM.md) - คู่มือละเอียด
- [CLOUDFLARE-SETUP.md](./CLOUDFLARE-SETUP.md) - Setup Cloudflare
- [ROLLBACK-GUIDE.md](./ROLLBACK-GUIDE.md) - วิธี Rollback

---

## 💡 Tips

✅ **ใช้ Scripts:** สะดวกและลด error  
✅ **เช็คสถานะบ่อยๆ:** `check-status.ps1`  
✅ **ดู Logs:** เมื่อมีปัญหา  
✅ **Backup ก่อนแก้:** ใช้ git checkpoint

---

**ถ้าใช้งานได้แล้ว เห็น:**
```
✅ Backend responding (HTTP 200)
✅ Frontend responding (HTTP 200)
✅ Tunnel connected (4 connections)
```

**🎉 พร้อมใช้งานแล้ว!**
