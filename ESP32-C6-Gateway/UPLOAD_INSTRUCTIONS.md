# 📤 วิธี Upload Firmware ไปยัง ESP32-C6-Gateway

## ✅ เตรียมความพร้อม
- เชื่อม ESP32-C6-Gateway เข้า USB
- ปิด Serial Monitor ทั้งหมด (ถ้าเปิดอยู่)

## 🔧 วิธีที่ 1: Arduino IDE (แนะนำ - ง่ายสุด)

### 1. เปิดโปรเจค
```
File -> Open -> เลือกโฟลเดอร์ ESP32-C6-Gateway
```

### 2. ตั้งค่า Board
- **Board:** "ESP32C6 Dev Module"
- **Upload Speed:** 921600
- **CPU Frequency:** 160MHz
- **Flash Size:** 4MB (หรือตามที่บอร์ดรองรับ)
- **Port:** เลือก COM port ที่ ESP32 เชื่อม (เช่น COM3, COM4)

### 3. Upload
```
Sketch -> Upload (หรือกด Ctrl+U)
```

รอจน compile และ upload เสร็จ (~30-60 วินาที)

---

## 🔧 วิธีที่ 2: ESP-IDF Command Line

### 1. เปิด ESP-IDF Terminal
```powershell
# ใน PowerShell
cd C:\io-t-sensor-management.test\ESP32-C6-Gateway
```

### 2. Compile และ Flash
```bash
idf.py build
idf.py -p COM3 flash monitor
```
(แทน COM3 ด้วย port ที่ถูกต้อง)

---

## 🔧 วิธีที่ 3: PlatformIO

### 1. เปิด PlatformIO Terminal
```powershell
cd C:\io-t-sensor-management.test\ESP32-C6-Gateway
```

### 2. Upload
```bash
pio run -t upload
pio device monitor
```

---

## ✅ ตรวจสอบว่า Upload สำเร็จ

หลัง upload เสร็จ เปิด Serial Monitor (115200 baud) ต้องเห็น:

```
I (XXX) MESH_NETWORK: ✅ Gateway ESP-NOW Ready.
I (XXX) MESH_NETWORK: 📍Gateway MAC: XX:XX:XX:XX:XX:XX
```

และเมื่อโหนด timeout จะแสดง:
```
I (XXX) MESH_NETWORK: 🛑 Sensor Node: XX:XX timeout (soft)
I (XXX) MESH_NETWORK:    ├─ ⏰ Last Seen: ~1.0 seconds ago  👈 ต้องใกล้ 1 วินาที
```

---

## 🎯 ผลลัพธ์ที่คาดหวัง

หลัง upload firmware ใหม่:
- ✅ เปิดโหนด → เชื่อมต่อภายใน 1-2 วินาที
- ✅ ปิดโหนด → หายจาก UI ภายใน 1-2 วินาที
- ✅ ไม่มีการ timeout กะทันหัน (ถ้าโหนดส่งข้อมูล)

---

## ⚠️ หมายเหตุ

- **ต้อง Upload ก่อน** จึงจะเห็นผล (แค่แก้โค้ดไม่พอ)
- หลัง upload ควร **restart backend และ frontend** ด้วย
- ถ้า timeout ยังเร็วเกินไป สามารถเพิ่มเป็น 2-3 วินาทีได้
