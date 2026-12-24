# ETMS Proctor Scheduler — Node.js Web & API Container
FROM node:22-alpine

WORKDIR /app

# ตั้งค่า Timezone ประเทศไทย (สำหรับเวลาเช็คอินและเอกสารราชการ)
ENV TZ=Asia/Bangkok
ENV NODE_ENV=production
ENV PORT=8080

# ติดตั้งเฉพาะ Production Dependencies (ใช้ Layer Cache เพื่อ Build รอบถัดไปได้เร็ว)
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev 2>/dev/null || npm install --omit=dev

# คัดลอกไฟล์ระบบทั้งหมด (ไฟล์ .env และ node_modules ถูกกันออกผ่าน .dockerignore)
COPY server.js index.html bundle.js favicon.png ./
COPY public ./public
COPY src ./src
COPY scripts ./scripts
COPY data ./data

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8080/api/db-status').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
