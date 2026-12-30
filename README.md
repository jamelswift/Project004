# 🚀 IoT Sensor Management System

**A complete monorepo with decoupled Frontend + Backend for IoT device management and sensor monitoring.**

[![Status](https://img.shields.io/badge/Status-Production%20Ready-brightgreen)](https://github.com)

## 🎯 Overview

This is a full-stack IoT sensor management system with:
- **Frontend**: Next.js 16 static export (AWS Amplify/S3)
- **Backend**: Express.js API (deployable anywhere)
- **Architecture**: Monorepo with decoupled services

## 📁 Folder Structure

```
iot-sensor-management/
├── 📂 backend/                 # Express.js API (port 3001)
│   ├── server.js
│   ├── package.json
│   └── README.md
│
├── 📂 frontend/                # Next.js Frontend (port 3000)
│   ├── app/
│   ├── components/
│   ├── lib/
│   ├── package.json
│   └── README.md
│
├── start-dev.bat               # Run both services (Windows)
├── start-dev.sh                # Run both services (Unix)
├── docker-compose.yml          # Docker dev environment
├── amplify.yml                 # AWS Amplify config
│
└── 📖 Documentation
    ├── README.md               (this file)
    ├── QUICKSTART.md
    ├── SETUP.md
    ├── STATUS.md
    └── API_TESTING.md
```

## Run the web app and API together

Use Node.js 24 and run `npm run dev` from the repository root.
This installs both dependency trees, builds the static site and API, and starts
one Express server at http://127.0.0.1:3001. Restart after code changes.
The local launcher disables admin seeding and generates temporary JWT secrets
when missing. Sessions using those secrets expire on restart. Configure AWS
and IoT credentials in `backend/.env` for connected features.

## Deploy together on Render

Use a Node Web Service with the repository root as its working directory.
Leave Root Directory blank. Set Build Command to `npm run build`,
Start Command to `npm start`, and Health Check Path to `/health`.
Set NODE_VERSION to 24 and NODE_ENV to production. Set JWT_SECRET and
JWT_REFRESH_SECRET to separate random values of at least 32 characters each.
Keep AWS and IoT credentials on the server. For a custom domain, set
FRONTEND_ORIGIN to its full HTTPS origin.

The combined build uses the browser origin for API and Socket.IO requests.
The standalone frontend build still supports NEXT_PUBLIC_API_URL.

## 🧪 Quick API Test

```bash
# Health Check
curl http://localhost:3001/health

# Get Devices
curl http://localhost:3001/api/devices

# Get Sensors
curl http://localhost:3001/api/sensors
```

## 📚 Documentation

| File | Purpose |
|------|---------|
| `QUICKSTART.md` | Fast setup guide |
| `SETUP.md` | Detailed installation & deployment |
| `API_TESTING.md` | All API endpoints with examples |
| `STATUS.md` | Current system status |
| `frontend/README.md` | Frontend details |
| `backend/README.md` | Backend details |

## 🚀 Deployment

### GitHub Pages dashboard

In Settings → Pages → Build and deployment, set Source to GitHub Actions.
Push to `main` or run “Deploy dashboard to GitHub Pages” in Actions.
The workflow publishes only `frontend/out` under the repository name.
The demo works without a backend. For live data, configure the repository
variable `NEXT_PUBLIC_API_URL` with the HTTPS API origin and set
`FRONTEND_ORIGIN` on the API service to `https://jamelswift.github.io`.
Keep credentials off Pages. The combined build uses the root path as before.

### Frontend (AWS Amplify)
1. `cd frontend && npm run build` → creates `frontend/out/`
2. Push to GitHub
3. Connect AWS Amplify
4. Uses `amplify.yml` automatically

### Frontend only on Render

Use `frontend` as the root, `npm ci && npm run build` as the build
command, and `out` as the publish directory. Set NEXT_PUBLIC_API_URL to
the separately deployed API origin.

### Backend
Choose one:
- AWS Lambda
- AWS EC2
- Heroku
- DigitalOcean
- Azure App Service

## 🐳 Docker

```bash
docker-compose up --build
```

## ✨ Features

✅ Device Management - Control IoT devices
✅ Sensor Monitoring - Real-time data
✅ Weather Widget - Weather display
✅ Admin Dashboard - Full control
✅ Responsive UI - Mobile & desktop
✅ Production Ready - Static export

## 💡 Key Points

- Frontend and Backend are **decoupled**
- Can be **deployed independently**
- **Static export** - no SSR needed
- **CORS enabled** for frontend requests
- **Dockerized** for easy deployment

## 🐛 Troubleshooting

**API not connecting?**
- Check backend is running: `curl http://localhost:3001/health`
- Check `.env.local` in frontend folder
- Check DevTools Console for errors

**Port already in use?**
```bash
# Kill process on port
# Windows: Get-NetTCPConnection -LocalPort 5000 | Stop-Process
# macOS/Linux: lsof -i :5000 | awk '{print $2}' | xargs kill
```

See `SETUP.md` for more troubleshooting.

## 📊 Technologies

- Next.js 16
- React 19
- Express.js
- Node.js 20+
- Tailwind CSS
- Docker
- AWS (Amplify, Lambda/EC2)

## 📞 Support

- See documentation files above
- Check `API_TESTING.md` for API details
- Check individual README files in `backend/` and `frontend/`

---

**Status**: ✅ Production Ready
**Last Updated**: December 4, 2025
