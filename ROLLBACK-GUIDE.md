# 🔄 Rollback Guide - Cloudflare Tunnel Setup

**Checkpoint Created:** 2026-02-21 12:28:27  
**Git Tag:** `checkpoint-before-cloudflare-20260221-122827`  
**Working Branch:** `feature/cloudflare-tunnel-setup`  
**Backup Folder:** `backup-20260221-122843`

---

## 📋 Quick Rollback Options

### Option 1: ยกเลิกการเปลี่ยนแปลงทั้งหมด (Discard All Changes)

```powershell
# กลับไป main branch และทิ้งทุกอย่าง
git checkout main
git branch -D feature/cloudflare-tunnel-setup
```

### Option 2: Restore ไฟล์จาก Backup

```powershell
# Restore backend/.env
Copy-Item "backup-20260221-122843\backend.env.backup" "backend\.env" -Force

# Restore frontend/.env.production
Copy-Item "backup-20260221-122843\frontend.env.production.backup" "frontend\.env.production" -Force
```

### Option 3: Rollback ไปยัง Checkpoint Tag

```powershell
# Hard reset ไปยัง checkpoint
git reset --hard checkpoint-before-cloudflare-20260221-122827

# หรือ checkout tag (read-only)
git checkout checkpoint-before-cloudflare-20260221-122827
```

### Option 4: Revert เฉพาะ Commit ที่ทำ

```powershell
# ดู commit ที่ทำ
git log --oneline

# Revert commit ล่าสุด
git revert HEAD

# หรือ revert commit เฉพาะ
git revert <commit-hash>
```

---

## 📂 Files Backed Up

- ✅ `backend/.env` → `backup-20260221-122843/backend.env.backup`
- ✅ `frontend/.env.production` → `backup-20260221-122843/frontend.env.production.backup`

---

## 🔍 Verify Current State

```powershell
# ตรวจสอบ branch ปัจจุบัน
git branch

# ตรวจสอบการเปลี่ยนแปลง
git status

# ดูความแตกต่างจาก main
git diff main

# ดู commit ล่าสุด
git log --oneline -5
```

---

## ⚠️ Emergency Rollback (1 Command)

```powershell
# กลับสู่สถานะเดิม 100%
git checkout main; git branch -D feature/cloudflare-tunnel-setup -ErrorAction SilentlyContinue; Copy-Item "backup-20260221-122843\backend.env.backup" "backend\.env" -Force -ErrorAction SilentlyContinue; Copy-Item "backup-20260221-122843\frontend.env.production.backup" "frontend\.env.production" -Force -ErrorAction SilentlyContinue
```

---

## 📌 Checkpoint Information

```
Git Tag: checkpoint-before-cloudflare-20260221-122827
Message: Checkpoint: Before Cloudflare Tunnel Setup - 2026-02-21 12:28:27

View checkpoint:
git show checkpoint-before-cloudflare-20260221-122827

List all checkpoints:
git tag -l "checkpoint-*"
```

---

## 🎯 After Successful Testing

### Merge กลับไป main:

```powershell
# Test ให้แน่ใจว่าใช้งานได้
# แล้วค่อย merge

git checkout main
git merge feature/cloudflare-tunnel-setup
git push origin main
```

### เก็บ Backup:

```powershell
# ย้าย backup folder ไปที่ปลอดภัย
Move-Item "backup-20260221-122843" "backups\cloudflare-tunnel-$(Get-Date -Format 'yyyyMMdd')"
```

---

## 📞 Need Help?

**Branch:** `feature/cloudflare-tunnel-setup`  
**Base:** `main`  
**Changes:** Configuration files only (no code changes)

**Safe to rollback anytime!** ✅
