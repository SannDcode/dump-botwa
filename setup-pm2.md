# 🔄 Setup PM2 Auto-Restart Bot

Guide untuk setup PM2 di Armbian STB HG680P agar bot auto-restart kalau crash/stop.

---

## 📦 Install PM2

```bash
# Install PM2 globally
npm install -g pm2

# Cek versi (pastikan terinstall)
pm2 --version
```

---

## 🚀 Jalankan Bot dengan PM2

### Start Bot
```bash
# Masuk ke folder project
cd /path/to/botwa

# Start bot dengan PM2
pm2 start runner.js --name whatsapp-bot

# Output:
# ┌─────┬──────────────────┬─────────┬─────────┬──────────┐
# │ id  │ name             │ status  │ restart │ uptime   │
# ├─────┼──────────────────┼─────────┼─────────┼──────────┤
# │ 0   │ whatsapp-bot     │ online  │ 0       │ 0s       │
# └─────┴──────────────────┴─────────┴─────────┴──────────┘
```

**PM2 akan otomatis restart bot kalau:**
- Bot crash (error fatal)
- Bot stop (process mati)
- Memory leak detection

---

## 📊 Monitoring Bot

### Lihat Status
```bash
pm2 status

# atau
pm2 list
```

### Lihat Logs Real-time
```bash
# Semua logs
pm2 logs whatsapp-bot

# Hanya error
pm2 logs whatsapp-bot --err

# 200 baris terakhir
pm2 logs whatsapp-bot --lines 200
```

### Dashboard Monitoring
```bash
pm2 monit
```
Tampilkan CPU, Memory, Logs real-time dalam 1 dashboard.

### Lihat Info Detail
```bash
pm2 show whatsapp-bot
```

---

## 🔧 Manage Bot

### Restart Bot
```bash
# Restart gracefully
pm2 restart whatsapp-bot

# Force restart
pm2 restart whatsapp-bot --force
```

### Stop Bot
```bash
pm2 stop whatsapp-bot
```

### Delete dari PM2
```bash
# Stop + hapus dari list PM2
pm2 delete whatsapp-bot
```

### Restart Semua Process
```bash
pm2 restart all
```

---

## 🛠️ Configuration (Optional)

### Buat PM2 Ecosystem File

Buat file `ecosystem.config.js`:

```javascript
module.exports = {
  apps: [{
    name: 'whatsapp-bot',
    script: './runner.js',
    
    // Auto-restart settings
    watch: false,              // Jangan pakai watch, runner.js sudah handle
    max_memory_restart: '500M', // Restart kalau memory > 500MB
    
    // Error handling
    autorestart: true,         // Auto-restart kalau crash
    max_restarts: 10,          // Max 10x restart dalam 1 menit
    min_uptime: '10s',         // Min uptime sebelum dianggap stable
    
    // Logs
    error_file: './logs/error.log',
    out_file: './logs/output.log',
    log_date_format: 'YYYY-MM-DD HH:mm:ss',
    
    // Environment
    env: {
      NODE_ENV: 'production'
    }
  }]
}
```

**Start dengan ecosystem:**
```bash
pm2 start ecosystem.config.js
```

---

## 📈 Auto-Restart Rules

PM2 auto-restart bot dalam kondisi:

| Kondisi | PM2 Action |
|---------|------------|
| Bot crash (exit code != 0) | ✅ Restart dalam 1 detik |
| Bot stop sendiri (exit code 0) | ✅ Restart dalam 1 detik |
| Memory > `max_memory_restart` | ✅ Restart otomatis |
| Crash berkali-kali (> 10x/menit) | ⚠️ Stop auto-restart |
| Code di-edit (runner.js handle) | ✅ Hot reload via runner.js |

---

## 🔍 Troubleshooting

### Bot Tidak Auto-Restart

**Cek status:**
```bash
pm2 status
```

Kalau status `stopped` atau `errored`:
```bash
# Lihat error
pm2 logs whatsapp-bot --err

# Restart manual
pm2 restart whatsapp-bot
```

### Restart Berkali-kali (Loop)

**Penyebab:**
- Error di kode yang bikin bot langsung crash
- Koneksi WA gagal terus (405, banned)

**Solusi:**
```bash
# Stop dulu
pm2 stop whatsapp-bot

# Cek logs
pm2 logs whatsapp-bot --lines 50

# Fix error, lalu start lagi
pm2 start whatsapp-bot
```

### Memory Leak

**Cek memory usage:**
```bash
pm2 monit
# atau
pm2 status
```

Kalau memory naik terus, set `max_memory_restart`:
```bash
pm2 restart whatsapp-bot --max-memory-restart 500M
```

### Bot Tidak Respon

**Restart paksa:**
```bash
pm2 reload whatsapp-bot
```

---

## 📁 File Structure dengan PM2

```
botwa/
├── bot.js
├── runner.js
├── ecosystem.config.js    # PM2 config (optional)
├── logs/                  # PM2 logs (auto-generated)
│   ├── error.log
│   └── output.log
├── auth/
└── ...
```

---

## 🎯 Quick Commands Cheat Sheet

```bash
# Start
pm2 start runner.js --name whatsapp-bot

# Stop
pm2 stop whatsapp-bot

# Restart
pm2 restart whatsapp-bot

# Logs
pm2 logs whatsapp-bot

# Monitor
pm2 monit

# Status
pm2 status

# Delete
pm2 delete whatsapp-bot
```

---

## ⚠️ Catatan Penting

1. **Tidak auto-start saat boot** — Bot tidak jalan otomatis saat server restart. Harus start manual dengan `pm2 start`.

2. **Runner.js + PM2** — Kombinasi ini kasih 2 layer protection:
   - `runner.js` → hot reload saat edit code
   - `pm2` → auto-restart saat crash/stop

3. **Memory limit** — STB HG680P biasanya RAM terbatas (1-2GB), set `max_memory_restart` untuk prevent memory leak.

4. **Kalau mau auto-start saat boot** — Nanti tinggal bilang, saya buatkan guide-nya!

---

## 🚀 Start Bot (Final Steps)

```bash
# 1. Masuk folder project
cd /home/your-user/botwa

# 2. Start dengan PM2
pm2 start runner.js --name whatsapp-bot

# 3. Cek status
pm2 status

# 4. Lihat logs
pm2 logs whatsapp-bot
```

**Done!** Bot sekarang auto-restart kalau crash. ✅

---

**Last Updated:** 2026-02-15
