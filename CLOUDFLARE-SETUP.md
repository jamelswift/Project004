# ☁️ Cloudflare Tunnel Setup Guide

## 🎯 Configuration Details

**Domain:** `manoftheworld.xyz`  
**Tunnel ID:** `df21a4a8-afc9-43a9-a483-ece11e0a6fb4`

### Services:
- 🌐 **Frontend:** https://iot.manoftheworld.xyz → `localhost:3000`
- 🔧 **Backend:** https://api-iot.manoftheworld.xyz → `localhost:3001`

---

## 📋 Step 1: Configure DNS (Required!)

ไปที่ Cloudflare Dashboard → `manoftheworld.xyz` → DNS

### เพิ่ม DNS Records:

#### 1. Frontend (ทำแล้ว?)
```
Type: CNAME
Name: iot
Target: df21a4a8-afc9-43a9-a483-ece11e0a6fb4.cfargotunnel.com
Proxy: ✅ Proxied (Orange cloud)
```

#### 2. Backend (ต้องเพิ่ม!)
```
Type: CNAME
Name: api-iot
Target: df21a4a8-afc9-43a9-a483-ece11e0a6fb4.cfargotunnel.com
Proxy: ✅ Proxied (Orange cloud)
```

**ทำทั้งสองอันใน Cloudflare Dashboard ก่อนครับ!**

---

## 🚀 Step 2: Start Services

### Windows:
```powershell
.\start-cloudflare-tunnel.ps1
```

### Linux/Mac:
```bash
chmod +x start-cloudflare-tunnel.sh
./start-cloudflare-tunnel.sh
```

### Manual (ทีละขั้น):

#### Terminal 1: Backend
```powershell
cd backend
npm run dev
```

#### Terminal 2: Frontend
```powershell
cd frontend
$env:NODE_ENV="production"
npm run dev
```

#### Terminal 3: Cloudflare Tunnel
```powershell
docker run --rm -v "${PWD}:/etc/cloudflared" `
  cloudflare/cloudflared:latest tunnel `
  --config /etc/cloudflared/cloudflared-config.yml run
```

---

## ✅ Step 3: Verify Setup

### 1. Check Services Running:
```powershell
# Backend should be on port 3001
curl http://localhost:3001/api/health

# Frontend should be on port 3000
curl http://localhost:3000
```

### 2. Check Tunnel Status:
```powershell
docker logs cloudflare-tunnel
```

### 3. Access Public URLs:
- 🌐 **Frontend:** https://iot.manoftheworld.xyz
- 🔧 **Backend API:** https://api-iot.manoftheworld.xyz/api/health

---

## 🔍 Troubleshooting

### Problem: "502 Bad Gateway"
**Solution:**
- ✅ ตรวจสอบ Backend/Frontend กำลังรันอยู่
- ✅ ตรวจสอบ port 3000, 3001 ว่างอยู่
- ✅ ดู logs: `docker logs cloudflare-tunnel`

### Problem: "DNS Not Found"
**Solution:**
- ✅ เพิ่ม DNS records ใน Cloudflare Dashboard
- ✅ รอ DNS propagate (1-5 นาที)

### Problem: "CORS Error"
**Solution:**
- ✅ ตรวจสอบ `backend/.env` → `FRONTEND_ORIGIN` ระบุ `https://iot.manoftheworld.xyz`
- ✅ Restart backend

### Problem: "API Not Found"
**Solution:**
- ✅ ตรวจสอบ `frontend/.env.production` → `NEXT_PUBLIC_API_URL` ระบุ `https://api-iot.manoftheworld.xyz`
- ✅ Rebuild frontend: `npm run build`

---

## 📊 Check Configuration

### Backend `.env`:
```env
NODE_ENV=production
FRONTEND_ORIGIN=https://iot.manoftheworld.xyz,http://localhost:3000
FRONTEND_URL=https://iot.manoftheworld.xyz
```

### Frontend `.env.production`:
```env
NEXT_PUBLIC_API_URL=https://api-iot.manoftheworld.xyz
```

### Tunnel Config `cloudflared-config.yml`:
```yaml
tunnel: df21a4a8-afc9-43a9-a483-ece11e0a6fb4
ingress:
  - hostname: iot.manoftheworld.xyz
    service: http://localhost:3000
  - hostname: api-iot.manoftheworld.xyz
    service: http://localhost:3001
  - service: http_status:404
```

---

## 🎯 Testing Checklist

- [ ] DNS records created in Cloudflare
- [ ] Backend running on port 3001
- [ ] Frontend running on port 3000
- [ ] Tunnel container running
- [ ] https://iot.manoftheworld.xyz accessible
- [ ] https://api-iot.manoftheworld.xyz/api/health returns OK
- [ ] Login/Logout works
- [ ] Dashboard shows sensor data

---

## 🔄 Rollback

If anything goes wrong:

```powershell
# Stop everything
docker stop cloudflare-tunnel
Get-Job | Stop-Job
Get-Job | Remove-Job

# Rollback code
git checkout main
git branch -D feature/cloudflare-tunnel-setup

# Restore original config
Copy-Item "backup-20260221-122843\*.backup" -Destination . -Force
```

---

## 📞 Need Help?

**Current Branch:** `feature/cloudflare-tunnel-setup`  
**Backup:** `backup-20260221-122843/`  
**Checkpoint:** `checkpoint-before-cloudflare-20260221-122827`

**Always safe to rollback!** ✅
