# คู่มือติดตั้งระบบจัดตารางคุมสอบ ETMS บนเซิร์ฟเวอร์มหาวิทยาลัยราชภัฏบุรีรัมย์
**(โหมด Docker + Nginx Reverse Proxy เชื่อมฐานข้อมูล PostgreSQL กลางที่รันอยู่แล้ว)**

---

## 1. ภาพรวมสถาปัตยกรรมและข้อมูลระบบ

- **GitHub Repository (Public):** `https://github.com/noppawongza13-lgtm/exam-proctor-scheduler-2`
- **ฐานข้อมูล PostgreSQL กลาง (นำเข้าครบ 13 ตารางเรียบร้อยแล้ว):**
  - Host: `192.168.14.76` | Port: `5432` | Database: `etms` | User: `etms`
  - ข้อมูลปัจจุบัน: 13 ตาราง (บุคลากรคุมสอบ 55 คน, ทะเบียนกลาง 801 คน, ห้องสอบ 10 ห้อง, รอบสอบ 6 รอบ, ตำแหน่งจัดเวร 126 ตำแหน่ง, ผู้เข้าสอบ 520 คน)
- **ชุดไฟล์ Deploy ในโปรเจกต์ (พร้อมใช้งานหลัง `git clone`):**
  1. `Dockerfile` — Build Image เว็บหลัก Node.js 22 + REST API + Telegram Bot (`etms-scheduler-web:latest`)
  2. `services/python_analytics/Dockerfile` — Build Image ระบบวิเคราะห์ภาระงาน Python 3.11 (`etms-scheduler-analytics:latest`)
  3. `.dockerignore` — กรองไฟล์ไม่จำเป็นและป้องกันไฟล์ `.env` ติดเข้า Image
  4. `docker-compose.external-db.yml` — สั่งรัน 3 กล่อง: `etms-nginx` (Reverse Proxy) -> `etms-web` (ซ่อนพอร์ต 8080 ภายใน) -> `etms-analytics` (ซ่อนพอร์ต 8001 ภายใน) โดยไม่สร้างกล่อง DB ซ้ำ
  5. `deploy/nginx.docker.conf` — คอนฟิก Nginx Reverse Proxy (Gzip, Security Headers, Max Upload 25MB, `/nginx-health`)
  6. `.env.server.example` — เทมเพลตไฟล์ตั้งค่าตัวแปรแวดล้อมสำหรับเซิร์ฟเวอร์

```text
[ผู้ใช้ / Nginx HTTPS มหาลัย]
            │
            ▼ (พอร์ต PORT ใน .env เช่น 80 หรือ 8080)
     ┌─────────────┐
     │ etms-nginx  │  Reverse Proxy (nginx:1.27-alpine)
     └──────┬──────┘
            ▼ (เครือข่ายภายใน etms_net)
     ┌─────────────┐       ┌────────────────┐
     │  etms-web   │ ────▶ │ etms-analytics │ (Python 3.11 :8001)
     │ (Node :8080)│       └────────────────┘
     └──────┬──────┘
            ▼
  [PostgreSQL มหาลัย 192.168.14.76:5432 / DB: etms]
```

---

## 2. ขั้นตอนติดตั้งบนเซิร์ฟเวอร์ Linux (Terminal / SSH)

*(หมายเหตุ: หากคำสั่ง `docker` ติดสิทธิ์ Permission ให้เติม `sudo ` นำหน้าคำสั่ง `docker` ทุกบรรทัด)*

### ขั้นที่ 1: โคลนโปรเจกต์จาก GitHub
```bash
git clone https://github.com/noppawongza13-lgtm/exam-proctor-scheduler-2.git
cd exam-proctor-scheduler-2
```

### ขั้นที่ 2: สร้างและตั้งค่าไฟล์ `.env` บนเซิร์ฟเวอร์
```bash
cp .env.server.example .env
nano .env
```

กรอกค่าในไฟล์ `.env` ให้ครบตามรายการด้านล่าง (ค่า `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` ตั้งค่าเริ่มต้นไว้ให้แล้ว):

```env
# พอร์ตหน้าบ้านของกล่อง Nginx Reverse Proxy (เช่น 80, 8080, หรือพอร์ตว่างที่กำหนด)
PORT=8080
# URL จริงที่ผู้ใช้งานเข้าเว็บ (ห้ามมีเครื่องหมาย / ปิดท้าย — ใช้สร้างลิงก์ใน Telegram และเอกสาร)
PUBLIC_BASE_URL=https://etms.bru.ac.th
# คีย์สุ่มสำหรับเซ็น Session Token
AUTH_SECRET=bru-etms-2569-secret-change-me

# External University PostgreSQL (ฐานข้อมูลที่รันอยู่แล้ว)
DB_HOST=192.168.14.76
DB_PORT=5432
DB_NAME=etms
DB_USER=etms
DB_PASSWORD=<กรอกรหัสผ่านของ user etms>

# BRU SSO API (สำหรับอาจารย์/บุคลากรล็อกอินด้วยบัญชีจริงของมหาวิทยาลัย)
BRU_SSO_API_URL=https://sso.bru.ac.th
BRU_SSO_API_KEY=<กรอก BRU_SSO_API_KEY จากผู้พัฒนา>
BRU_SSO_USER=<กรอก BRU_SSO_USER จากผู้พัฒนา>
BRU_SSO_PASS=<กรอก BRU_SSO_PASS จากผู้พัฒนา>

# Telegram Bot (สำหรับแจ้งเตือนตาราง คำขอสลับตัว และเช็คอินวันสอบจริง)
TELEGRAM_BOT_TOKEN=<กรอก TELEGRAM_BOT_TOKEN จากผู้พัฒนา>
TELEGRAM_BOT_USERNAME=bru_etms_test_bot
# ระบบใช้งานจริงตั้งเป็น false (บังคับ 1 บัญชี Telegram ต่อ 1 บุคลากร)
ALLOW_SHARED_TEST_TELEGRAM=false
```

> **วิธีบันทึกใน `nano`:** กด `Ctrl + O` -> กด `Enter` -> กด `Ctrl + X` เพื่อออก

### ขั้นที่ 3: บิ้ว Image และเปิดระบบทั้งหมด
```bash
docker compose -f docker-compose.external-db.yml up -d --build
```
*(ใช้เวลาประมาณ 1–2 นาทีในครั้งแรก ระบบจะบิ้ว Image ทั้ง 2 ตัว ดึง `nginx:1.27-alpine` และเชื่อมต่อกับ PostgreSQL `192.168.14.76:5432` อัตโนมัติ)*

### ขั้นที่ 4: ตรวจสอบการทำงานหลังเปิดระบบ (ต้องผ่านครบทั้ง 4 คำสั่ง)
```bash
# 1. ตรวจสอบสถานะกล่อง — ต้องขึ้น Up (healthy) ครบทั้ง 3 กล่อง (etms-nginx, etms-web, etms-analytics)
docker compose -f docker-compose.external-db.yml ps

# 2. ตรวจสอบ Log ตัวเว็บ — ต้องเห็น "PostgreSQL Connected" และ "Telegram Long Polling started"
docker compose -f docker-compose.external-db.yml logs --tail 25 web

# 3. ตรวจสอบ Nginx Reverse Proxy — ต้องตอบกลับ "OK"
curl http://127.0.0.1:8080/nginx-health

# 4. ตรวจสอบการเชื่อมต่อฐานข้อมูลมหาลัยผ่าน Nginx — ต้องได้ "connected":true และ assignments: 126
curl http://127.0.0.1:8080/api/db-status
```
*(เปลี่ยนเลข `8080` ในคำสั่ง `curl` ให้ตรงกับค่า `PORT` ที่ตั้งใน `.env`)*

---

## 3. กรณีมี Nginx / HTTPS กลางของมหาวิทยาลัยอยู่ด้านหน้าอีกชั้น

หากเซิร์ฟเวอร์มหาวิทยาลัยมี Nginx หลักจัดการ SSL (`https://...`) อยู่แล้ว สามารถชี้ Reverse Proxy มายัง `http://127.0.0.1:<PORT>` ได้ทันที หรือดูตัวอย่างคอนฟิกเต็มในไฟล์ `deploy/nginx.conf.example`

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 25m;
}
```

---

## 4. ข้อกำหนดด้านเครือข่าย (Firewall)

- **ขาเข้า (Inbound):** เปิดเฉพาะพอร์ตหน้าบ้านของ Nginx (`PORT` หรือ `80`/`443` ผ่าน Nginx กลาง)
- **ขาออก (Outbound) จาก Container `etms-web`:**
  - `192.168.14.76:5432` — เชื่อมฐานข้อมูล PostgreSQL กลาง
  - `https://sso.bru.ac.th` — ตรวจสอบการเข้าสู่ระบบ BRU SSO จริงของอาจารย์และบุคลากร
  - `https://api.telegram.org` — ส่งข้อความแจ้งเตือนและรับปุ่มกดเช็คอิน/อนุมัติสลับตัวผ่าน Telegram

---

## 5. คำสั่งดูแลระบบและอัปเดตโค้ดในอนาคต

```bash
# อัปเดตโค้ดเวอร์ชันใหม่จาก GitHub (ข้อมูลใน PostgreSQL ไม่หาย)
cd exam-proctor-scheduler-2
git pull
docker compose -f docker-compose.external-db.yml up -d --build

# รีสตาร์ตระบบหลังแก้ไขไฟล์ .env (เช่น เปลี่ยน PORT หรือ PUBLIC_BASE_URL)
docker compose -f docker-compose.external-db.yml up -d

# ดู Log การทำงานแบบเรียลไทม์ (กด Ctrl+C เพื่อออก)
docker compose -f docker-compose.external-db.yml logs -f web

# หยุดระบบทั้งหมด
docker compose -f docker-compose.external-db.yml down
```
