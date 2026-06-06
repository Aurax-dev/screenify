# PM2 alternative to Docker — use this if you prefer running directly on the host
# Usage:
#   cd cv-screener
#   pm2 start ecosystem.config.cjs
#   pm2 save
#   pm2 startup   (to auto-start on reboot)

module.exports = {
  apps: [
    {
      name: "cv-screener-backend",
      cwd: "./backend",
      interpreter: "python3",
      script: "-m",
      args: "uvicorn api.main:app --host 0.0.0.0 --port 8000",
      watch: false,
      autorestart: true,
      max_restarts: 5,
      env: {
        PYTHONPATH: ".",
      },
    },
    {
      name: "cv-screener-frontend",
      cwd: "./frontend",
      script: "npx",
      args: "vite preview --host 0.0.0.0 --port 4173",
      watch: false,
      autorestart: true,
    },
  ],
}
