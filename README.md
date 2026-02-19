# 🤖 WhatsApp Bot - Multi Device

Bot WhatsApp multi-device dengan fitur lengkap untuk media processing, grup management, audio handling, dan auto-reply. Dibuat dengan Baileys (WhatsApp Web Multi-Device API).

[![Node.js](https://img.shields.io/badge/Node.js-18.x+-green.svg)](https://nodejs.org)
[![Baileys](https://img.shields.io/badge/Baileys-latest-blue.svg)](https://github.com/WhiskeySockets/Baileys)
[![License](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

---

## 📋 Table of Contents

- [Features](#-features)
- [Prerequisites](#-prerequisites)
- [Installation](#-installation)
- [Configuration](#-configuration)
- [Usage](#-usage)
- [Commands](#-commands)
- [Troubleshooting](#-troubleshooting)
- [FAQ](#-faq)

---

## ✨ Features

### 🎨 Media & Stiker
- **Stiker Multi-format** — Support gambar, gif, dan video
- **Convert Stiker** — Balik stiker jadi gambar
- **Custom Metadata** — Ganti pack name & author stiker
- **Meme Generator** — Buat meme burik dengan font Impact
- **Random Meme** — Ambil meme fresh dari 9GAG

### 👥 Grup Management (Owner Only)
- **Tag All** — Tag semua member dengan custom message
- **Hide Tag** — Tag tersembunyi (mention tidak kelihatan)

### 🎵 Audio & Voice Note
- **YouTube Downloader** — Search & download lagu jadi voice note
- **VN Manager** — Simpan, hapus, dan panggil voice note
- **Direct Call** — Panggil VN langsung tanpa prefix

### 🔧 Utilitas
- **QR Generator** — Generate QR code dari teks/link
- **Patrick Meme** — Stiker Patrick meme Indonesia
- **Runtime Tracker** — Lihat berapa lama bot berjalan
- **Custom Prompt** — Set stiker custom per-command

### 🤖 Auto Features
- **Auto Salam** — Balas salam otomatis
- **Multi Device** — Bot bisa respon dari nomor bot sendiri
- **Hot Reload** — Auto restart saat code di-edit
- **Anti Loop** — Bot tidak balas pesannya sendiri di grup

---

## 📦 Prerequisites

### System Requirements
- **Node.js**: v18.x atau lebih tinggi ([Download](https://nodejs.org))
- **yt-dlp**: Untuk download audio YouTube
- **ffmpeg**: Untuk processing video/audio

### Installing System Dependencies

**Windows:**
```bash
# yt-dlp
winget install yt-dlp

# ffmpeg
winget install ffmpeg

# Restart terminal setelah install
```

**Linux (Ubuntu/Debian):**
```bash
# yt-dlp
sudo wget https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -O /usr/local/bin/yt-dlp
sudo chmod a+rx /usr/local/bin/yt-dlp

# ffmpeg
sudo apt update
sudo apt install ffmpeg
```

**macOS:**
```bash
# Homebrew
brew install yt-dlp ffmpeg
```

---

## 🚀 Installation

### 1. Clone atau Download Project
```bash
mkdir botwa
cd botwa
```

### 2. Initialize NPM
```bash
npm init -y
```

### 3. Install Dependencies
```bash
# Core package
npm install baileys --legacy-peer-deps

# Additional packages
npm install pino axios sharp fluent-ffmpeg puppeteer jimp@1.6.0 qrcode --legacy-peer-deps
```

### 4. Setup Files
Copy 3 files ke folder project:
- `bot.js` — Main bot script
- `runner.js` — Hot reload watcher
- `README.md` — Documentation (file ini)

---

## ⚙️ Configuration

### Edit Nomor Bot & Owner

Buka `bot.js` dan edit baris 204-205:

```javascript
const NOMOR_BOT   = "6285133157152"            // Nomor WA bot (tanpa + dan spasi)
const NOMOR_OWNER = "6285122567958@s.whatsapp.net"  // Nomor owner (punya akses penuh)
```

### File Structure
```
botwa/
├── bot.js              # Main bot script
├── runner.js           # Hot reload watcher
├── package.json        # Dependencies
├── package-lock.json   # Lock file
│
├── auth/               # Session bot (auto-generated)
├── patrick.json        # Cache stiker Patrick
├── vnlist.json         # Voice note tersimpan
├── setprompt.json      # Stiker per-command
│
└── node_modules/       # Dependencies
```

**PENTING:** Tambahkan ke `.gitignore`:
```
auth/
*.json
node_modules/
```

---

## 🎯 Usage

### First Time Setup (Pairing)

1. **Hapus folder auth** (kalau ada):
   ```bash
   # Windows
   rmdir /s /q auth
   
   # Linux/Mac
   rm -rf auth
   ```

2. **Jalankan bot**:
   ```bash
   node runner.js
   ```

3. **Tunggu pairing code**:
   ```
   🔑 PAIRING CODE : XXXX-XXXX
   ```

4. **Di HP nomor bot**:
   - Buka WhatsApp
   - **Pengaturan** → **Perangkat Tertaut**
   - **Tautkan Perangkat**
   - Masukkan kode pairing

5. **Bot akan reconnect** dan siap digunakan!

### Running the Bot

**Development (with hot reload):**
```bash
node runner.js
```
Bot akan auto-restart saat `bot.js` di-edit.

**Production (manual):**
```bash
node bot.js
```

**Production 24/7 (with PM2):**
```bash
# Install PM2
npm install -g pm2

# Start bot
pm2 start bot.js --name whatsapp-bot

# View logs
pm2 logs whatsapp-bot

# Restart
pm2 restart whatsapp-bot

# Stop
pm2 stop whatsapp-bot
```

---

## 📝 Commands

### 🎨 Media & Stiker

| Command | Keterangan |
|---------|------------|
| `.sticker` | Reply/kirim gambar, gif, atau video → jadi stiker |
| `.toimg` | Reply stiker → kirim sebagai gambar |
| `.swm [pack]\|[author]` | Reply stiker → ganti nama pack & author<br>Contoh: `.swm BotKu\|@snn` |
| `.smeme teks\|teks` | Reply gambar → jadi meme burik<br>Contoh: `.smeme nih orang\|awikwok banget` |
| `.meme` | Random meme fresh dari 9GAG |

### 👥 Grup Management (Owner Only)

| Command | Keterangan |
|---------|------------|
| `.tagall [pesan]` | Tag semua member grup dengan custom message |
| `.hidetag [pesan]` | Tag semua member tapi mention tidak kelihatan |

### 🎵 Audio & Voice Note

| Command | Keterangan |
|---------|------------|
| `.playmp3 [judul]` | Search lagu di YouTube → kirim sebagai voice note<br>Contoh: `.playmp3 lathi weird genius` |
| `.addvn [nama]` | Simpan voice note dengan nama tertentu<br>Contoh: reply VN + `.addvn kocak` |
| `.delvn [nama]` | Hapus voice note dari list<br>Contoh: `.delvn kocak` |
| `.listvn` | Lihat semua voice note yang tersimpan |
| `[nama_vn]` | Panggil voice note langsung tanpa prefix<br>Contoh: ketik `kocak` langsung kirim VN |

### 🔧 Utilitas

| Command | Keterangan |
|---------|------------|
| `.qr [teks/link]` | Generate QR code<br>Contoh: `.qr https://google.com` |
| `.patrick` | Random stiker Patrick meme Indonesia |
| `.menu` | Tampilkan menu bot (bisa pakai stiker custom) |
| `runtime` atau `.runtime` | Lihat berapa lama bot sudah berjalan |

### 📱 Self-Chat (Ketik di Chat Nomor Bot)

| Command | Keterangan |
|---------|------------|
| `.listgrup` | Lihat semua grup yang diikuti bot + ID grup |
| `.tg [id@g.us] [pesan]` | Tag all ke grup tertentu dari self-chat<br>Contoh: `.tg 628xxx@g.us halo semua` |
| `.setprompt [command]` | Reply stiker → set sebagai stiker command<br>Contoh: reply stiker + `.setprompt .menu` |
| `.refreshpatrick` | Refresh cache stiker Patrick (scrape ulang) |
| `.cekid` | Debug info sender (untuk troubleshooting) |

### 📌 Auto-Reply

| Trigger | Response |
|---------|----------|
| `Assalamualaikum` (dan variasinya) | `Wa'alaikumussalam Warahmatullahi Wabarakatuh 🙏` |

---

## 🔧 Troubleshooting

### ❌ Error 405 (Connection Refused)

**Penyebab:**
- Nomor WA temporary banned karena terlalu banyak login gagal
- Rate limit dari WhatsApp

**Solusi:**
1. Tunggu **30-60 menit**
2. Buka WA di HP → **Perangkat Tertaut** → **Hapus semua perangkat**
3. Hapus folder `auth` lalu login ulang:
   ```bash
   rmdir /s /q auth
   node runner.js
   ```

---

### ❌ Error "yt-dlp not found"

**Solusi:**
```bash
# Windows
winget install yt-dlp

# Restart terminal setelah install
```

---

### ❌ Error "ffmpeg not found"

**Solusi:**
```bash
# Windows
winget install ffmpeg

# Tambahkan ffmpeg ke PATH Windows
# Restart terminal
```

---

### ❌ Bot Tidak Respon

**Cek:**
1. Lihat terminal, pastikan ada log pesan masuk
2. Pastikan `NOMOR_OWNER` di `bot.js` benar
3. Ketik `.cekid` di grup untuk debug info
4. Pastikan pesan diawali dengan `.` (titik) untuk command

**Debug:**
```javascript
// Di terminal akan muncul log seperti:
[DBG] from=628xxx@g.us | isSelfChat=false | fromMe=false | body=".menu"
```

---

### ❌ Stiker Kosong / Tidak Muncul

**Penyebab:**
- Gambar dari Pinterest link expired
- Format gambar tidak support

**Solusi:**
```bash
# Refresh cache Patrick
# Di chat ketik:
.refreshpatrick
```

---

### ❌ Error "Canvas not found"

**Solusi:**
Bot sudah tidak pakai `canvas` lagi (sudah diganti `jimp`):
```bash
npm uninstall canvas
```

---

### ⚠️ Owner Tidak Bisa `.tagall`

**Penyebab:**
Format sender di grup pakai LID (LinkedIn ID) bukan nomor biasa.

**Solusi:**
Sudah di-fix di kode terbaru dengan `lidCache`. Kalau masih error:
1. Ketik `.cekid` di grup
2. Paste output ke developer untuk debug

---

## ❓ FAQ

### Q: Apa itu Multi-Device (MD)?
**A:** Mode dimana bot bisa respon pesan dari nomor bot sendiri (self-chat) dan bisa kirim command di grup dari nomor bot langsung.

### Q: Apakah butuh WA Business?
**A:** Tidak. Bot ini jalan di WA biasa.

### Q: Apakah bot bisa offline?
**A:** Tidak. Bot harus terus berjalan di komputer/server. Pakai PM2 untuk production 24/7.

### Q: Bagaimana cara menambah owner kedua?
**A:** Edit di `bot.js`:
```javascript
const allowedUsers = [
    "6285122567958@s.whatsapp.net",
    "6281234567890@s.whatsapp.net"  // Owner kedua
]
```

### Q: Kenapa voice note tidak tersimpan?
**A:** Pastikan:
1. Reply/kirim voice note baru sambil ketik `.addvn [nama]`
2. File `vnlist.json` tidak read-only
3. Ada space disk cukup

### Q: Bagaimana cara backup data bot?
**A:** Backup 3 file ini:
- `auth/` (session)
- `vnlist.json` (voice notes)
- `setprompt.json` (stiker custom)
- `patrick.json` (cache Patrick)

### Q: Bot bisa di-deploy ke cloud?
**A:** Bisa! Support:
- VPS (Ubuntu/Debian)
- Heroku (butuh buildpack ffmpeg)
- Railway
- Render
- Replit (tapi tidak recommended, sering restart)

---

## 📊 Package Versions

| Package | Version | Purpose |
|---------|---------|---------|
| `baileys` | latest | WhatsApp Web API |
| `pino` | latest | Logger |
| `axios` | latest | HTTP client |
| `sharp` | latest | Image processing |
| `jimp` | 1.6.0 | Meme generator |
| `fluent-ffmpeg` | latest | Video/audio processing |
| `puppeteer` | latest | Web scraping |
| `qrcode` | latest | QR code generator |

---

## 🤝 Contributing

Contributions are welcome! Feel free to:
- Report bugs
- Suggest features
- Submit pull requests

---

## 📄 License

MIT License - feel free to use this bot for personal or commercial projects.

---

## 🙏 Credits

- **Baileys** — WhatsApp Web Multi-Device API
- **Claude AI (Anthropic)** — Bot development & documentation
- **You** — For using this bot!

---

## 📞 Support

Butuh bantuan? Chat lagi dengan Claude AI atau buat issue di repository!

---

**Last Updated:** 2026-02-15

**Made with ❤️ and Claude AI**
