# สรุป Backend สำหรับทำทฤษฎี

เอกสารนี้สรุปว่า Backend ของโปรเจกต์ใช้เทคโนโลยีอะไรบ้าง และบทบาทของแต่ละส่วนในระบบ

## 1) Runtime และ Framework
- Node.js
- Express.js
- TypeScript

บทบาท:
- ใช้สร้าง REST API สำหรับเชื่อม Frontend, อุปกรณ์ IoT, และบริการภายนอก

## 2) Core Libraries ที่ใช้จริงใน Backend
- express: สร้าง API server
- cors: จัดการ Cross-Origin Resource Sharing
- cookie-parser: อ่าน cookie จาก request
- dotenv: โหลด environment variables
- jsonwebtoken: ออกและตรวจสอบ JWT token
- bcryptjs: hash และ verify รหัสผ่าน
- socket.io: สื่อสารแบบ real-time ไปยัง frontend
- mqtt: publish/subscribe ข้อความ MQTT
- nodemailer: ส่งอีเมลแจ้งเตือน

## 3) Cloud และ IoT Integration
- AWS DynamoDB
  - ใช้เป็นฐานข้อมูลหลักของ flow ปัจจุบัน
  - เก็บข้อมูลผู้ใช้ อุปกรณ์ เซ็นเซอร์ และ notification logs

- AWS IoT Core
  - ใช้ publish คำสั่งไปยัง topic ของอุปกรณ์
  - ใช้งาน Thing Shadow สำหรับอ่าน/อัปเดตสถานะอุปกรณ์

- AWS SDK v3
  - @aws-sdk/client-dynamodb
  - @aws-sdk/lib-dynamodb
  - @aws-sdk/client-iot
  - @aws-sdk/client-iot-data-plane

## 4) Data Layer และ Schema
- DynamoDB (NoSQL): ใช้งานจริงใน API หลัก
- Prisma Schema + PostgreSQL provider: มีโครงสร้างรองรับไว้

หมายเหตุเชิงทฤษฎี:
- ระบบนี้มีแนวทางแบบ Hybrid Data Architecture คือมีทั้ง NoSQL (DynamoDB) และ relational schema (Prisma/PostgreSQL) อยู่ในโค้ดเบส
- แต่ operational path หลักตอนนี้เอนเอียงไปทาง DynamoDB

## 5) Security และ Authentication
- JWT-based authentication
  - Access Token อายุสั้น
  - Refresh Token อายุยาวกว่า
- Password hashing ด้วย bcrypt
- การส่ง token ผ่าน Authorization header หรือ cookie
- CORS allowlist สำหรับควบคุมโดเมนที่เรียก API ได้

## 6) Realtime และ Event Flow
- MQTT ใช้สื่อสารกับโลกอุปกรณ์
- Socket.IO ใช้ push ข้อมูล/feedback แบบ real-time ไปหน้าเว็บ

ภาพรวมเชิงทฤษฎี:
- Device -> MQTT/AWS IoT -> Backend ประมวลผล -> Socket.IO -> Frontend

## 7) Notification และ Email
- Nodemailer สำหรับ
  - welcome email
  - password reset email
  - alert email
- มีการบันทึก log การแจ้งเตือนลง DynamoDB

## 8) Deployment และ Environment
- Dockerized backend (มี Dockerfile)
- ใช้ docker-compose สำหรับรันระบบร่วมกับ frontend
- การตั้งค่าผ่าน .env เช่น
  - AWS credentials/region
  - JWT secrets
  - CORS origin
  - SMTP credentials

## 9) สรุปสั้นแบบพร้อมใช้ในรายงาน
Backend โปรเจกต์นี้เป็นระบบ API แบบ TypeScript + Express ที่ออกแบบมาเพื่อ IoT โดยเชื่อม AWS IoT Core และ DynamoDB เป็นแกนหลัก รองรับการสื่อสารแบบ real-time ผ่าน MQTT และ Socket.IO พร้อมระบบยืนยันตัวตนด้วย JWT และการแจ้งเตือนอีเมลผ่าน Nodemailer ซึ่งเหมาะกับงานที่ต้องการควบคุมอุปกรณ์และติดตามข้อมูลเซ็นเซอร์แบบ near real-time
