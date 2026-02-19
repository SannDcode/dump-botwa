const {
    default: makeWASocket,
    useMultiFileAuthState,
    downloadMediaMessage,
    DisconnectReason,
    makeCacheableSignalKeyStore,
    Browsers,
    makeInMemoryStore
} = require('baileys')
const P = require('pino')
const axios = require('axios')
const fs = require('fs')
const puppeteer = require('puppeteer')
const sharp = require('sharp')
const ffmpeg = require('fluent-ffmpeg')
const path = require('path')
const os = require('os')
const { exec } = require('child_process')
const { promisify } = require('util')
const Jimp = require('jimp')
const execAsync = promisify(exec)

// ─── Helper: convert gambar ke WebP ──────────────────────────────────────────

async function toWebP(input) {
    return await sharp(input)
        .resize(512, 512, {
            fit: 'contain',
            background: { r: 0, g: 0, b: 0, alpha: 0 }
        })
        .webp()
        .toBuffer()
}

// ─── Helper: buat meme dengan teks Impact pakai Jimp v1 ──────────────────────

async function makeMeme(imageBuffer, topText, bottomText) {
    // Step 1: bikin burik — downscale ke 320px lalu upscale ke 500px (pixelated)
    const burikBuffer = await sharp(imageBuffer)
        .resize(320, null, { fit: 'inside' })
        .resize(500, null, { fit: 'inside', kernel: sharp.kernel.nearest })
        .jpeg({ quality: 55 })
        .toBuffer()

    // Step 2: load ke Jimp v1 (API baru pakai Jimp.fromBuffer)
    const { Jimp: JimpClass, loadFont, intToRGBA, measureText } = require('jimp')
    const { SANS_64_WHITE, SANS_64_BLACK } = require('@jimp/plugin-print')

    const img  = await JimpClass.fromBuffer(burikBuffer)
    const W    = img.bitmap.width
    const H    = img.bitmap.height

    const fontWhite = await loadFont(SANS_64_WHITE)
    const fontBlack = await loadFont(SANS_64_BLACK)

    function printMemeText(text, yPos) {
        if (!text) return
        const upper = text.toUpperCase()
        const textW = measureText(fontWhite, upper)
        const x     = Math.max(0, Math.floor((W - textW) / 2))

        // Outline hitam
        const offsets = [[-2,0],[2,0],[0,-2],[0,2],[-2,-2],[2,-2],[-2,2],[2,2]]
        for (const [ox, oy] of offsets) {
            img.print({ font: fontBlack, x: x+ox, y: yPos+oy, text: upper })
        }
        // Fill putih
        img.print({ font: fontWhite, x, y: yPos, text: upper })
    }

    const margin = 10
    if (topText)    printMemeText(topText,    margin)
    if (bottomText) printMemeText(bottomText, H - 80)

    // Step 3: export → WebP 512x512 untuk stiker
    const memeBuffer = await img.getBuffer('image/png')
    return await toWebP(memeBuffer)
}

// ─── Helper: convert audio ke OGG Opus (voice note) ──────────────────────────

async function toVoiceNote(inputPath) {
    return new Promise((resolve, reject) => {
        const tmpOut = path.join(os.tmpdir(), `vn_out_${Date.now()}.ogg`)
        ffmpeg(inputPath)
            .audioCodec('libopus')
            .audioChannels(1)
            .audioFrequency(48000)
            .format('ogg')
            .on('end', () => {
                const result = fs.readFileSync(tmpOut)
                try { fs.unlinkSync(tmpOut) } catch {}
                resolve(result)
            })
            .on('error', (err) => {
                try { fs.unlinkSync(tmpOut) } catch {}
                reject(err)
            })
            .save(tmpOut)
    })
}

// ─── Helper: download audio dari YouTube pakai yt-dlp ────────────────────────

async function downloadYouTubeAudio(url) {
    const tmpOut = path.join(os.tmpdir(), `ytdl_${Date.now()}`)
    await execAsync(
        `yt-dlp -x --audio-format mp3 --no-playlist -o "${tmpOut}.%(ext)s" "${url}"`
    )
    const files = fs.readdirSync(os.tmpdir())
        .filter(f => f.startsWith(path.basename(tmpOut)))
        .map(f => path.join(os.tmpdir(), f))
    if (files.length === 0) throw new Error("File hasil download tidak ditemukan")
    return files[0]
}

// ─── Helper: deteksi salam ────────────────────────────────────────────────────

function isSalam(text) {
    const normalized = text.toLowerCase().replace(/[\s\.,!]+/g, '')
    const patterns = [
        /as+al+amu+['']?al+[ae]ikum/,
        /ass?al+amu+['']?al+[ae]ikum/,
        /asl+mu?['']?al+[ae]ikum/,
        /aslm/,
        /assalam/,
        /^salam$/,
    ]
    return patterns.some(p => p.test(normalized))
}

// ─── Scraping Pinterest Patrick meme Indo ─────────────────────────────────────

const PATRICK_QUERIES = [
    'stiker patrick meme bahasa indonesia lucu',
    'patrick star meme indo gaul lucu',
    'patrick bintang meme indonesia',
    'meme patrick star lucu indo',
]

async function scrapePatrick() {
    const browser = await puppeteer.launch({ headless: true })
    let allLinks  = []
    for (const query of PATRICK_QUERIES) {
        try {
            const page = await browser.newPage()
            await page.goto(
                `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(query)}&rs=typed`,
                { waitUntil: 'networkidle2', timeout: 30000 }
            )
            await autoScroll(page)
            const links = await page.evaluate(() =>
                Array.from(document.querySelectorAll('img'))
                    .map(img => img.src)
                    .filter(src => src.includes('pinimg.com') && !src.includes('75x75') && !src.includes('30x30'))
            )
            const highRes = links.map(u => u.replace('/236x/', '/736x/').replace('/474x/', '/736x/'))
            allLinks = [...allLinks, ...highRes]
            await page.close()
            console.log(`  ✅ "${query}": ${highRes.length} gambar`)
        } catch (err) {
            console.log(`  ⚠️ Query gagal: ${err.message}`)
        }
    }
    await browser.close()
    const unique = [...new Set(allLinks)]
    console.log(`📦 Total unik: ${unique.length} gambar Patrick`)
    return unique
}

async function autoScroll(page) {
    await page.evaluate(async () => {
        await new Promise((resolve) => {
            let totalHeight = 0
            const distance  = 500
            const timer = setInterval(() => {
                const scrollHeight = document.body.scrollHeight
                window.scrollBy(0, distance)
                totalHeight += distance
                if (totalHeight >= scrollHeight) { clearInterval(timer); resolve() }
            }, 500)
        })
    })
}

async function loadPatrickCache(forceRefresh = false) {
    const cacheFile = './patrick.json'
    if (!forceRefresh && fs.existsSync(cacheFile)) {
        console.log("📂 Cache Patrick ditemukan")
        return JSON.parse(fs.readFileSync(cacheFile))
    }
    console.log("🔍 Scraping Pinterest Patrick meme Indo...")
    const links = await scrapePatrick()
    fs.writeFileSync(cacheFile, JSON.stringify(links, null, 2))
    console.log(`✅ Cache tersimpan (${links.length} gambar)`)
    return links
}

// ─── Config ───────────────────────────────────────────────────────────────────

const NOMOR_BOT   = "6285133157152"
const NOMOR_OWNER = "6285122567958@s.whatsapp.net"

// Bot mode management (self/public)
function loadBotMode() {
    const modeFile = './botmode.json'
    if (fs.existsSync(modeFile)) {
        return JSON.parse(fs.readFileSync(modeFile))
    }
    return { mode: 'public' }  // default public
}

function saveBotMode(mode) {
    fs.writeFileSync('./botmode.json', JSON.stringify({ mode, updatedAt: new Date().toISOString() }, null, 2))
}

// Premium users management
function loadPremiumUsers() {
    const premFile = './premium.json'
    if (fs.existsSync(premFile)) {
        return JSON.parse(fs.readFileSync(premFile))
    }
    return { users: [] }
}

function savePremiumUsers(data) {
    fs.writeFileSync('./premium.json', JSON.stringify(data, null, 2))
}

function isPremium(sender) {
    const premData = loadPremiumUsers()
    const senderNum = extractNumber(sender)
    return premData.users.some(u => extractNumber(u) === senderNum)
}

function extractNumber(jid) {
    return jid.replace(/@.+$/, '').replace(/:.*$/, '')
}

// Cache LID → nomor WA (diisi saat groupMetadata dipanggil)
const lidCache = {}

// Sub-bot sessions storage (untuk .jadibot)
const subBots = {}  // { senderNum: { sock, qr, status, startTime } }

function cacheLidFromMetadata(metadata) {
    if (!metadata?.participants) return
    for (const p of metadata.participants) {
        // Baileys v7: p.id = LID, p.phoneNumber = nomor WA asli
        if (p.id && p.phoneNumber) {
            const lid = extractNumber(p.id)
            const num = extractNumber(p.phoneNumber)
            lidCache[lid] = num
        }
    }
}

function isAllowed(sender, allowedUsers) {
    const senderNum = extractNumber(sender)

    // Cek langsung
    if (allowedUsers.some(u => extractNumber(u) === senderNum)) return true

    // Cek via LID cache (sender mungkin pakai @lid)
    const mappedNum = lidCache[senderNum]
    if (mappedNum && allowedUsers.some(u => extractNumber(u) === mappedNum)) return true

    return false
}

// ─── Main Bot ─────────────────────────────────────────────────────────────────

async function startBot() {
    const startTime = Date.now()  // Track waktu bot mulai jalan
    
    const { state, saveCreds } = await useMultiFileAuthState('./auth')

    const sock = makeWASocket({
        auth: {
            creds: state.creds,
            keys: makeCacheableSignalKeyStore(state.keys, P({ level: 'silent' }))
        },
        printQRInTerminal: false,
        logger: P({ level: 'silent' }),
        getMessage: async (key) => {
            return { conversation: '' }
        },
    })

    sock.ev.on('creds.update', saveCreds)

    // FIX MD: emit ulang pesan dari self sebagai upsert
    sock.ev.on('messaging-history.set', ({ messages: histMsgs }) => {
        // tidak perlu diproses, tapi listener ini kadang unlock self-message di beberapa versi
    })

    const allowedUsers = [NOMOR_OWNER]
    let pairingDone    = false

    // FIX MD: botId langsung dari NOMOR_BOT — tidak perlu nunggu connection open
    // Ini yang bikin self-message bisa dibaca sejak awal, bahkan setelah reconnect
    let botId = NOMOR_BOT + '@s.whatsapp.net'

    // Kalau sudah pernah login, ambil dari creds (lebih akurat)
    if (state.creds?.me?.id) {
        botId = state.creds.me.id.split(':')[0] + '@s.whatsapp.net'
    }

    // Tambahkan botId ke whitelist dari awal
    if (!allowedUsers.some(u => extractNumber(u) === extractNumber(botId))) {
        allowedUsers.push(botId)
    }

    console.log("🤖 Bot ID (awal):", botId)

    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update

        // v6: minta pairing code saat QR pertama muncul (WS sudah siap)
        if (qr && !state.creds.registered && !pairingDone) {
            pairingDone = true
            try {
                // v6: nomor harus tanpa + dan tanpa spasi
                const code = await sock.requestPairingCode(NOMOR_BOT.replace(/[^0-9]/g, ''))
                console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━")
                console.log("🔑 PAIRING CODE :", code)
                console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━")
                console.log("Buka WA → Perangkat Tertaut → Tautkan Perangkat → Masukkan kode\n")
            } catch (err) {
                console.log("❌ Gagal minta pairing code:", err.message)
                pairingDone = false
            }
        }

        if (connection === 'open') {
            // Update botId dengan data aktual dari server
            const freshId = sock.user.id.split(':')[0] + '@s.whatsapp.net'
            if (freshId !== botId) {
                const idx = allowedUsers.findIndex(u => extractNumber(u) === extractNumber(botId))
                if (idx !== -1) allowedUsers.splice(idx, 1)
                botId = freshId
                allowedUsers.push(botId)
            }

            // Isi lidCache untuk bot sendiri pakai sock.user.lid
            if (sock.user?.lid) {
                const botLid = extractNumber(sock.user.lid)  // strip :91@lid → angka LID saja
                const botNo  = extractNumber(botId)
                lidCache[botLid] = botNo
                console.log(`🔗 LID bot: ${botLid} → ${botNo}`)
            }

            const currentMode = loadBotMode()
            console.log("✅ Bot terhubung! Nomor:", botId)
            console.log("✅ Allowed users:", allowedUsers.map(extractNumber))
            console.log(`⚙️  Bot Mode: ${currentMode.mode.toUpperCase()}`)
        }

        if (connection === 'close') {
            const statusCode  = lastDisconnect?.error?.output?.statusCode
            const isLoggedOut = statusCode === DisconnectReason.loggedOut
            if (isLoggedOut) {
                console.log("🚪 Bot di-logout. Hapus folder ./auth lalu jalankan ulang.")
                return
            }
            console.log(`🔄 Koneksi putus (${statusCode}), reconnect dalam 5 detik...`)
            setTimeout(startBot, 5000)
        }
    })

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        const msg = messages[0]
        if (!msg.message || !msg.key.remoteJid) return

        const from   = msg.key.remoteJid
        const sender = msg.key.participant || msg.key.remoteJid

        // Definisi body dulu sebelum dipakai di log
        const body =
            msg.message.conversation ||
            msg.message.extendedTextMessage?.text ||
            msg.message.imageMessage?.caption ||
            msg.message.videoMessage?.caption ||
            ""

        const fromNumRaw = extractNumber(from)
        const fromNum    = lidCache[fromNumRaw] || fromNumRaw
        const botNum     = extractNumber(botId)
        const botLidNum  = sock.user?.lid ? extractNumber(sock.user.lid) : null

        const isSelfChat = fromNum === botNum ||
                           fromNumRaw === botNum ||
                           (botLidNum && fromNumRaw === botLidNum)

        // MD mode: proses semua pesan termasuk dari bot sendiri di grup
        // TAPI skip kalau pesan dari bot DAN tidak ada command (hindari loop)
        if (msg.key.fromMe && !body.startsWith('.')) return


        // ── Auto balas salam ──────────────────────────────────────────────────
        if (isSalam(body)) {
            await sock.sendMessage(from, {
                text: "Wa'alaikumussalam Warahmatullahi Wabarakatuh 🙏"
            }, { quoted: msg })
        }

        // ── Panggil VN by nama langsung (tanpa prefix .) ──────────────────────
        if (!body.startsWith('.')) {
            const vnFile   = './vnlist.json'
            const vnData   = fs.existsSync(vnFile) ? JSON.parse(fs.readFileSync(vnFile)) : {}
            const vnName   = body.trim().toLowerCase()
            const matchKey = Object.keys(vnData).find(k => k.toLowerCase() === vnName)
            if (matchKey) {
                try {
                    const buffer = Buffer.from(vnData[matchKey].audio, 'base64')
                    await sock.sendMessage(from, {
                        audio: buffer,
                        mimetype: 'audio/ogg; codecs=opus',
                        ptt: true
                    })
                } catch (err) {
                    await sock.sendMessage(from, { text: "❌ Gagal kirim VN: " + err.message })
                }
            }
        }

                if (!body.startsWith('.')) return

        const args    = body.slice(1).trim().split(' ')
        const command = args[0].toLowerCase()

        // ── MODE CHECK: self mode hanya owner, public mode semua orang ────────
        const botMode = loadBotMode()
        if (botMode.mode === 'self') {
            const isGroup = from.endsWith('@g.us') // cek grup atau pribadi
            // Self mode: hanya owner/premium yang bisa pakai command
            if (isGroup && !isAllowed(sender, allowedUsers) && !isPremium(sender)) {
                // Silent ignore atau bisa kasih notif
                return
            }
        }
        // Public mode: semua orang bisa pakai (default behavior)

        // ── .cekid (debug) ────────────────────────────────────────────────────
        if (command === 'cekid') {
            let debugText = `📋 *Debug Info:*
• sender raw  : ${sender}
• sender num  : ${extractNumber(sender)}
• isAllowed   : ${isAllowed(sender, allowedUsers)}
• allowedNums : ${allowedUsers.map(extractNumber).join(', ')}\n`

            if (from.endsWith('@g.us')) {
                try {
                    const meta = await sock.groupMetadata(from)
                    // Dump struktur participant pertama untuk debug
                    const me = meta.participants.find(p =>
                        p.id?.includes(extractNumber(sender)) ||
                        p.lid?.includes(extractNumber(sender)) ||
                        JSON.stringify(p).includes(extractNumber(sender))
                    )
                    // Dump semua participant supaya kita lihat field apa yang ada
                    const sample = meta.participants.slice(0, 3).map(p => JSON.stringify(p))
                    debugText += `\n*Sample participants (3):*\n${sample.join('\n')}`
                    if (me) debugText += `\n\n*Participant kamu:*\n${JSON.stringify(me, null, 2)}`
                } catch (err) {
                    debugText += `\nGagal fetch metadata: ${err.message}`
                }
            }
            await sock.sendMessage(from, { text: debugText })
        }

        // ── .tagall ───────────────────────────────────────────────────────────
        if (command === 'tagall' && from.endsWith('@g.us')) {
            // Fetch metadata dulu supaya LID cache terisi sebelum cek isAllowed
            const metadata = await sock.groupMetadata(from)
            cacheLidFromMetadata(metadata)

            if (!isAllowed(sender, allowedUsers)) {
                await sock.sendMessage(from, { text: "❌ lu ga bole pake fitur ini -> .tagall" })
                return
            }
            const customText = args.slice(1).join(' ') || "apasi tag2!!"
            const mentions   = metadata.participants.map(p => p.id)
            await sock.sendMessage(from, { text: customText, mentions })
        }

        // ── .tg (tagall dari self-chat) ───────────────────────────────────────
        if (command === 'tg' && isSelfChat) {
            const groupId    = args[1]
            const customText = args.slice(2).join(' ') || "apasi tag2!!"
            if (!groupId || !groupId.endsWith('@g.us')) {
                await sock.sendMessage(from, { text: "⚠️ Format: .tg [id_grup@g.us] [pesan]" })
                return
            }
            try {
                const metadata = await sock.groupMetadata(groupId)
                const mentions = metadata.participants.map(p => p.id)
                await sock.sendMessage(groupId, { text: customText, mentions })
                await sock.sendMessage(from, { text: `✅ Tagall terkirim ke ${metadata.subject}` })
            } catch {
                await sock.sendMessage(from, { text: "❌ Gagal, pastikan bot ada di grup tersebut." })
            }
        }

        // ── .listgrup ─────────────────────────────────────────────────────────
        if (command === 'listgrup' && isSelfChat) {
            try {
                const groups = await sock.groupFetchAllParticipating()
                const list   = Object.values(groups)
                    .map(g => `• ${g.subject}\n  ID: ${g.id}`)
                    .join('\n\n')
                await sock.sendMessage(from, {
                    text: list.length
                        ? `📋 *Grup yang diikuti bot:*\n\n${list}`
                        : "Bot belum masuk grup manapun."
                })
            } catch (err) {
                await sock.sendMessage(from, { text: "❌ Gagal ambil list grup: " + err.message })
            }
        }

        // ── .smeme ────────────────────────────────────────────────────────────
        // Format: reply gambar + .smeme teks atas | teks bawah
        // Contoh: .smeme nih orang | awikwok banget
        if (command === 'smeme') {
            const quotedImage = msg.message.extendedTextMessage
                ?.contextInfo?.quotedMessage?.imageMessage
            const directImage = msg.message.imageMessage

            if (!quotedImage && !directImage) {
                await sock.sendMessage(from, {
                    text: "⚠️ *Cara pakai .smeme:*\nReply gambar + ketik:\n*.smeme teks atas | teks bawah*\n\nContoh:\n.smeme nih orang | awikwok banget\n\nKalau mau teks bawah aja:\n.smeme | santai jamet"
                })
                return
            }

            try {
                // pastikan args ada
                const argsArray = Array.isArray(args) ? args : []

                // Ambil teks dari argumen setelah command
                const fullText = argsArray.slice(1).join(' ')
                const parts = fullText.split('|')
                const topText = (parts[0] || '').trim()
                const bottomText = (parts[1] || '').trim()

                if (!topText && !bottomText) {
                    await sock.sendMessage(from, {
                        text: "⚠️ Tulis teksnya dong!\nContoh: .smeme nih orang | awikwok banget"
                    })
                    return
                }

                // Download gambar
                const targetMsg = quotedImage
                    ? { key: msg.key, message: { imageMessage: quotedImage } }
                    : msg
                const rawBuffer = await downloadMediaMessage(
                    targetMsg, 'buffer', {}, { logger: P({ level: 'silent' }) }
                )

                // Buat meme burik
                const memeBuffer = await makeMeme(rawBuffer, topText, bottomText)
                await sock.sendMessage(from, { sticker: memeBuffer })

            } catch (err) {
                console.error("smeme error:", err.message)
                await sock.sendMessage(from, { text: "❌ Gagal buat meme: " + err.message })
            }
        }


        // ── .patrick ──────────────────────────────────────────────────────────
        if (command === 'patrick') {
            try {
                const tryFetch = async (links, retried = false) => {
                    const url = links[Math.floor(Math.random() * links.length)]
                    try {
                        const response   = await axios.get(url, {
                            responseType: 'arraybuffer',
                            timeout: 10000,
                            headers: { 'User-Agent': 'Mozilla/5.0' }
                        })
                        const rawBuffer  = Buffer.from(response.data, "binary")
                        const webpBuffer = await toWebP(rawBuffer)
                        await sock.sendMessage(from, { sticker: webpBuffer })
                    } catch {
                        if (!retried) {
                            const freshLinks = await loadPatrickCache(true)
                            await tryFetch(freshLinks, true)
                        } else {
                            await sock.sendMessage(from, { text: "😅 Gagal ambil stiker Patrick." })
                        }
                    }
                }
                const patrickLinks = await loadPatrickCache()
                await tryFetch(patrickLinks)
            } catch (err) {
                await sock.sendMessage(from, { text: "😅 Gagal ambil stiker Patrick." })
            }
        }

        // ── .refreshpatrick ───────────────────────────────────────────────────
        if (command === 'refreshpatrick' && isAllowed(sender, allowedUsers)) {
            await sock.sendMessage(from, { text: "🔍 Scraping ulang Patrick Indo..." })
            try {
                const links = await loadPatrickCache(true)
                await sock.sendMessage(from, { text: `✅ Cache diperbarui! (${links.length} gambar)` })
            } catch (err) {
                await sock.sendMessage(from, { text: "❌ Gagal scrape: " + err.message })
            }
        }

        // ── .playmp3 [judul lagu] → search YouTube → download → voice note ────
        if (command === 'playmp3') {
            const query = args.slice(1).join(' ').trim()

            if (!query) {
                await sock.sendMessage(from, {
                    text: "⚠️ Format: .playmp3 [judul lagu]\nContoh: .playmp3 lathi weird genius"
                })
                return
            }

            let tmpFile = null
            try {
                await sock.sendMessage(from, { text: `🔍 Mencari: *${query}*...` })

                // Cari video YouTube berdasarkan judul pakai yt-dlp
                // --get-title --get-id buat preview judul dulu
                const searchCmd = `yt-dlp "ytsearch1:${query}" --get-title --get-id --no-playlist`
                const { stdout } = await execAsync(searchCmd)
                const lines      = stdout.trim().split('\n').filter(Boolean)
                const title      = lines[0] || query
                const videoId    = lines[1]

                if (!videoId) throw new Error("Lagu tidak ditemukan")

                const ytUrl = `https://www.youtube.com/watch?v=${videoId}`
                await sock.sendMessage(from, { text: `🎵 Ditemukan: *${title}*\n⏳ Mendownload...` })

                // Download audio
                const tmpOut = `${os.tmpdir()}/ytdl_${Date.now()}`
                await execAsync(
                    `yt-dlp -x --audio-format mp3 --audio-quality 5 --no-playlist -o "${tmpOut}.%(ext)s" "${ytUrl}"`
                )

                // Cari file hasil download
                const files = fs.readdirSync(os.tmpdir())
                    .filter(f => f.startsWith(path.basename(tmpOut)))
                    .map(f => path.join(os.tmpdir(), f))

                if (files.length === 0) throw new Error("File hasil download tidak ditemukan")
                tmpFile = files[0]

                await sock.sendMessage(from, { text: "🎙️ Mengkonversi ke voice note..." })

                const oggBuffer = await toVoiceNote(tmpFile)
                await sock.sendMessage(from, {
                    audio: oggBuffer,
                    mimetype: 'audio/ogg; codecs=opus',
                    ptt: true
                })

            } catch (err) {
                console.error("playmp3 error:", err.message)
                if (err.message.includes('yt-dlp') || err.message.includes('ENOENT')) {
                    await sock.sendMessage(from, {
                        text: "❌ yt-dlp belum terinstall!\n\nInstall dulu:\n*winget install yt-dlp*\n\nAtau download di:\nhttps://github.com/yt-dlp/yt-dlp/releases"
                    })
                } else if (err.message.includes('tidak ditemukan')) {
                    await sock.sendMessage(from, { text: `❌ Lagu "*${args.slice(1).join(' ')}*" tidak ditemukan di YouTube.` })
                } else {
                    await sock.sendMessage(from, { text: "❌ Gagal: " + err.message })
                }
            } finally {
                if (tmpFile && fs.existsSync(tmpFile)) {
                    try { fs.unlinkSync(tmpFile) } catch {}
                }
            }
        }


        // ── .sticker (update: support gif & video) ───────────────────────────
        if (command === 'sticker') {
            const directImage  = msg.message.imageMessage
            const directVideo  = msg.message.videoMessage
            const quotedImage  = msg.message.extendedTextMessage?.contextInfo?.quotedMessage?.imageMessage
            const quotedVideo  = msg.message.extendedTextMessage?.contextInfo?.quotedMessage?.videoMessage

            const hasMedia = directImage || directVideo || quotedImage || quotedVideo

            if (!hasMedia) {
                await sock.sendMessage(from, { text: "⚠️ Kirim/reply gambar, gif, atau video + .sticker" })
                return
            }

            try {
                // Tentukan pesan target untuk download
                let targetMsg
                if (quotedImage)      targetMsg = { key: msg.key, message: { imageMessage: quotedImage } }
                else if (quotedVideo) targetMsg = { key: msg.key, message: { videoMessage: quotedVideo } }
                else                  targetMsg = msg

                const isVideo = !!(directVideo || quotedVideo)
                const rawBuffer = await downloadMediaMessage(targetMsg, 'buffer', {}, { logger: P({ level: 'silent' }) })

                if (isVideo) {
                    // Video/gif → stiker animated pakai ffmpeg → webp animated
                    const tmpIn  = path.join(os.tmpdir(), `stk_in_${Date.now()}.mp4`)
                    const tmpOut = path.join(os.tmpdir(), `stk_out_${Date.now()}.webp`)
                    fs.writeFileSync(tmpIn, rawBuffer)

                    await new Promise((resolve, reject) => {
                        ffmpeg(tmpIn)
                            .outputOptions([
                                '-vcodec', 'libwebp',
                                '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,fps=15,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=white@0.0',
                                '-loop', '0',
                                '-preset', 'default',
                                '-an',
                                '-vsync', '0',
                                '-t', '00:00:07'
                            ])
                            .toFormat('webp')
                            .on('end', resolve)
                            .on('error', reject)
                            .save(tmpOut)
                    })

                    const webpBuffer = fs.readFileSync(tmpOut)
                    await sock.sendMessage(from, { sticker: webpBuffer })
                    try { fs.unlinkSync(tmpIn); fs.unlinkSync(tmpOut) } catch {}
                } else {
                    // Gambar biasa
                    const webpBuffer = await toWebP(rawBuffer)
                    await sock.sendMessage(from, { sticker: webpBuffer })
                }
            } catch (err) {
                console.error("sticker error:", err.message)
                await sock.sendMessage(from, { text: "❌ Gagal buat stiker: " + err.message })
            }
        }

        // ── .toimg (stiker → gambar) ──────────────────────────────────────────
        if (command === 'toimg') {
            const quotedSticker = msg.message.extendedTextMessage?.contextInfo?.quotedMessage?.stickerMessage
            const directSticker = msg.message.stickerMessage

            if (!quotedSticker && !directSticker) {
                await sock.sendMessage(from, { text: "⚠️ Reply stiker dengan .toimg" })
                return
            }

            try {
                const targetMsg = quotedSticker
                    ? { key: msg.key, message: { stickerMessage: quotedSticker } }
                    : msg

                const rawBuffer = await downloadMediaMessage(targetMsg, 'buffer', {}, { logger: P({ level: 'silent' }) })

                // Convert webp → png pakai sharp
                const pngBuffer = await sharp(rawBuffer).png().toBuffer()

                await sock.sendMessage(from, {
                    image: pngBuffer,
                    caption: "✅ Stiker → Gambar"
                }, { quoted: msg })
            } catch (err) {
                await sock.sendMessage(from, { text: "❌ Gagal convert stiker: " + err.message })
            }
        }

        // ── .swm [pack] | [author] (ganti nama stiker) ───────────────────────
        // Contoh: .swm BotKu | @snn
        if (command === 'swm') {
            const quotedSticker = msg.message.extendedTextMessage?.contextInfo?.quotedMessage?.stickerMessage
            const directSticker = msg.message.stickerMessage

            if (!quotedSticker && !directSticker) {
                await sock.sendMessage(from, { text: "⚠️ Format: reply stiker + .swm [nama pack] | [author]\nContoh: .swm BotKu | @snn" })
                return
            }

            try {
                const parts  = args.slice(1).join(' ').split('|')
                const pack   = (parts[0] || 'BotKu').trim()
                const author = (parts[1] || 'Bot').trim()

                const targetMsg = quotedSticker
                    ? { key: msg.key, message: { stickerMessage: quotedSticker } }
                    : msg

                const rawBuffer = await downloadMediaMessage(targetMsg, 'buffer', {}, { logger: P({ level: 'silent' }) })

                // Inject metadata ke WebP pakai buffer manipulation
                // WebP EXIF metadata untuk WA sticker pack name & author
                const { ExifTool } = require('node-exiftool') // fallback ke sharp metadata
                // Cara sederhana: pakai sharp untuk re-encode dengan metadata
                const webpBuffer = await sharp(rawBuffer)
                    .webp()
                    .toBuffer()

                // Inject sticker metadata manual ke buffer
                // WA baca metadata dari field "exif" dalam stickerMessage
                const stickerMeta = {
                    "sticker-pack-id": `botku_${Date.now()}`,
                    "sticker-pack-name": pack,
                    "sticker-pack-publisher": author,
                    "emojis": ["😂"]
                }

                await sock.sendMessage(from, {
                    sticker: webpBuffer,
                    ...stickerMeta
                })

                await sock.sendMessage(from, { text: `✅ Stiker dikirim\nPack: *${pack}*\nAuthor: *${author}*` })
            } catch (err) {
                await sock.sendMessage(from, { text: "❌ Gagal: " + err.message })
            }
        }

        // ── .hidetag [pesan] (tag semua tapi tidak keliatan) ─────────────────
        if (command === 'hidetag' && from.endsWith('@g.us')) {
            if (!isAllowed(sender, allowedUsers)) {
                await sock.sendMessage(from, { text: "❌ Fitur ini owner only" })
                return
            }
            try {
                const customText = args.slice(1).join(' ') || "​" // zero-width space kalau kosong
                const metadata   = await sock.groupMetadata(from)
                cacheLidFromMetadata(metadata)
                const mentions   = metadata.participants.map(p => p.id)

                // Kirim dengan mentions tapi teks tidak menampilkan @nomor
                await sock.sendMessage(from, {
                    text: customText,
                    mentions
                })
            } catch (err) {
                await sock.sendMessage(from, { text: "❌ Gagal hidetag: " + err.message })
            }
        }

        // ── .qr [teks] (generate QR code) ────────────────────────────────────
        if (command === 'qr') {
            const text = args.slice(1).join(' ').trim()
            if (!text) {
                await sock.sendMessage(from, { text: "⚠️ Format: .qr [teks/link]\nContoh: .qr https://google.com" })
                return
            }
            try {
                const QRCode = require('qrcode')
                const qrBuffer = await QRCode.toBuffer(text, {
                    errorCorrectionLevel: 'H',
                    type: 'png',
                    width: 512,
                    margin: 2,
                    color: { dark: '#000000', light: '#ffffff' }
                })
                await sock.sendMessage(from, {
                    image: qrBuffer,
                    caption: `✅ QR Code untuk:\n${text}`
                }, { quoted: msg })
            } catch (err) {
                await sock.sendMessage(from, { text: "❌ Gagal buat QR: " + err.message })
            }
        }

        // ── .meme (scraping 9gag) ─────────────────────────────────────────────
        if (command === 'meme') {
            try {
                await sock.sendMessage(from, { text: "⏳ Ambil meme dari 9GAG..." })

                const browser  = await puppeteer.launch({ headless: true })
                const page     = await browser.newPage()
                await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36')

                // Ambil dari section fresh/trending 9gag
                const sections = ['fresh', 'trending', 'hot']
                const section  = sections[Math.floor(Math.random() * sections.length)]
                await page.goto(`https://9gag.com/${section}`, { waitUntil: 'networkidle2', timeout: 30000 })

                // Ambil semua URL gambar post
                const memeUrls = await page.evaluate(() => {
                    const posts = Array.from(document.querySelectorAll('article[data-entry-id]'))
                    return posts
                        .map(p => {
                            const img = p.querySelector('img[src*="9img.net"], img[src*="9gag"]')
                            return img?.src || null
                        })
                        .filter(Boolean)
                        .filter(url => url.includes('_460s') || url.includes('photo'))
                })

                await browser.close()

                if (memeUrls.length === 0) throw new Error("Tidak ada meme ditemukan")

                // Pilih random
                const url      = memeUrls[Math.floor(Math.random() * memeUrls.length)]
                const response = await axios.get(url, {
                    responseType: 'arraybuffer',
                    timeout: 10000,
                    headers: { 'User-Agent': 'Mozilla/5.0' }
                })
                const buffer = Buffer.from(response.data)

                await sock.sendMessage(from, {
                    image: buffer,
                    caption: "😂 *Meme dari 9GAG*"
                })
            } catch (err) {
                console.error("meme error:", err.message)
                await sock.sendMessage(from, { text: "❌ Gagal ambil meme: " + err.message })
            }
        }

        // ── .addvn [nama] — simpan VN ─────────────────────────────────────────
        if (command === 'addvn') {
            const directAudio = msg.message.audioMessage
            const quotedAudio = msg.message.extendedTextMessage?.contextInfo?.quotedMessage?.audioMessage

            if (!directAudio && !quotedAudio) {
                await sock.sendMessage(from, { text: "⚠️ Kirim/reply voice note + .addvn [nama]\nContoh: .addvn kocak" })
                return
            }

            const vnName = args.slice(1).join(' ').trim()
            if (!vnName) {
                await sock.sendMessage(from, { text: "⚠️ Kasih nama buat VN-nya!\nContoh: .addvn kocak" })
                return
            }

            const vnFile = './vnlist.json'
            const vnData = fs.existsSync(vnFile) ? JSON.parse(fs.readFileSync(vnFile)) : {}

            if (vnData[vnName]) {
                await sock.sendMessage(from, { text: `⚠️ Nama *${vnName}* sudah ada!\nHapus dulu: .delvn ${vnName}` })
                return
            }

            try {
                const targetMsg = quotedAudio
                    ? { key: msg.key, message: { audioMessage: quotedAudio } }
                    : msg
                const rawBuffer = await downloadMediaMessage(targetMsg, 'buffer', {}, { logger: P({ level: 'silent' }) })
                vnData[vnName] = { audio: rawBuffer.toString('base64'), savedAt: new Date().toISOString() }
                fs.writeFileSync(vnFile, JSON.stringify(vnData, null, 2))
                await sock.sendMessage(from, { text: `✅ VN disimpan! Panggil dengan ketik: *${vnName}*` })
            } catch (err) {
                await sock.sendMessage(from, { text: "❌ Gagal simpan VN: " + err.message })
            }
        }

        // ── .delvn [nama] — hapus VN ──────────────────────────────────────────
        if (command === 'delvn') {
            const vnName = args.slice(1).join(' ').trim()
            if (!vnName) {
                await sock.sendMessage(from, { text: "⚠️ Format: .delvn [nama]\nContoh: .delvn kocak" })
                return
            }
            const vnFile = './vnlist.json'
            const vnData = fs.existsSync(vnFile) ? JSON.parse(fs.readFileSync(vnFile)) : {}
            if (!vnData[vnName]) {
                await sock.sendMessage(from, { text: `❌ VN *${vnName}* tidak ditemukan` })
                return
            }
            delete vnData[vnName]
            fs.writeFileSync(vnFile, JSON.stringify(vnData, null, 2))
            await sock.sendMessage(from, { text: `🗑️ VN *${vnName}* berhasil dihapus` })
        }

        // ── .listvn — lihat semua VN tersimpan ───────────────────────────────
        if (command === 'listvn') {
            const vnFile = './vnlist.json'
            const vnData = fs.existsSync(vnFile) ? JSON.parse(fs.readFileSync(vnFile)) : {}
            const list   = Object.keys(vnData)
            if (list.length === 0) {
                await sock.sendMessage(from, { text: "📭 Belum ada VN tersimpan\nSimpan dulu: .addvn [nama]" })
            } else {
                await sock.sendMessage(from, {
                    text: `📋 *List VN Tersimpan (${list.length}):*\n\n${list.map((n,i) => `${i+1}. ${n}`).join('\n')}\n\n_Ketik nama VN langsung untuk memanggilnya_`
                })
            }
        }



        // ── .jadibot — spawn sub-bot (owner/premium only) ─────────────────────
        if (command === 'jadibot') {
            // Cek akses
            if (!isAllowed(sender, allowedUsers) && !isPremium(sender)) {
                await sock.sendMessage(from, { text: "❌ Fitur ini khusus owner/premium\nHubungi owner untuk upgrade premium" })
                return
            }

            const senderNum = extractNumber(sender)

            // Cek apakah sudah ada session aktif
            if (subBots[senderNum] && subBots[senderNum].status === 'connected') {
                await sock.sendMessage(from, { text: "⚠️ Kamu sudah punya bot aktif!\nKetik *.stopjadibot* untuk stop bot lama." })
                return
            }

            try {
                await sock.sendMessage(from, { text: "⏳ Membuat session baru...\nTunggu QR code..." })

                // Buat folder session terpisah untuk sub-bot
                const sessionPath = `./auth_${senderNum}`
                if (!fs.existsSync(sessionPath)) {
                    fs.mkdirSync(sessionPath, { recursive: true })
                }

                const { state: subState, saveCreds: subSaveCreds } = await useMultiFileAuthState(sessionPath)

                const subSock = makeWASocket({
                    auth: {
                        creds: subState.creds,
                        keys: makeCacheableSignalKeyStore(subState.keys, P({ level: 'silent' }))
                    },
                    printQRInTerminal: false,
                    logger: P({ level: 'silent' }),
                    getMessage: async (key) => ({ conversation: '' })
                })

                subSock.ev.on('creds.update', subSaveCreds)

                // Simpan reference
                subBots[senderNum] = {
                    sock: subSock,
                    qr: null,
                    status: 'connecting',
                    startTime: Date.now(),
                    sessionPath
                }

                subSock.ev.on('connection.update', async (update) => {
                    const { connection, lastDisconnect, qr } = update

                    if (qr && subBots[senderNum]) {
                        // Generate QR code image
                        const QRCode = require('qrcode')
                        const qrBuffer = await QRCode.toBuffer(qr, {
                            errorCorrectionLevel: 'H',
                            type: 'png',
                            width: 512,
                            margin: 2
                        })

                        await sock.sendMessage(from, {
                            image: qrBuffer,
                            caption: `📱 *Scan QR ini dengan WhatsApp kamu*\n\n⏱️ QR valid selama 60 detik\n⚠️ Jangan share QR ke siapapun!\n\n_Setelah scan, bot akan aktif dari nomor kamu_`
                        })

                        subBots[senderNum].qr = qr
                    }

                    if (connection === 'open') {
                        subBots[senderNum].status = 'connected'
                        const botNum = subSock.user.id.split(':')[0]
                        await sock.sendMessage(from, {
                            text: `✅ *Bot berhasil terhubung!*\n\n📱 Nomor: ${botNum}\n⏱️ Waktu: ${new Date().toLocaleString('id-ID')}\n\nBot sekarang aktif dari nomor kamu.\nKetik *.stopjadibot* untuk stop.`
                        })
                        console.log(`[JADIBOT] ${senderNum} connected as ${botNum}`)
                    }

                    if (connection === 'close') {
                        const statusCode = lastDisconnect?.error?.output?.statusCode
                        const reason = lastDisconnect?.error?.message || 'Unknown'
                        
                        console.log(`[JADIBOT] ${senderNum} disconnected: ${statusCode} - ${reason}`)
                        
                        if (subBots[senderNum]) {
                            delete subBots[senderNum]
                            await sock.sendMessage(from, {
                                text: `⚠️ *Bot terputus*\n\nAlasan: ${reason}\nStatus: ${statusCode}\n\nKetik *.jadibot* lagi untuk spawn ulang.`
                            })
                        }
                    }
                })

                // Setup message handler untuk sub-bot (sama kayak bot utama)
                subSock.ev.on('messages.upsert', async ({ messages }) => {
                    const msg = messages[0]
                    if (!msg.message || !msg.key.remoteJid) return
                    
                    const subFrom = msg.key.remoteJid
                    const subBody = msg.message.conversation || 
                                    msg.message.extendedTextMessage?.text || ''
                    
                    // Simple echo untuk demo - bisa dikembangkan lebih lanjut
                    if (subBody === '.ping') {
                        await subSock.sendMessage(subFrom, { 
                            text: `🤖 *Sub-Bot Online*\nOwner: ${senderNum}\nUptime: ${Math.floor((Date.now() - subBots[senderNum].startTime) / 1000)}s` 
                        })
                    }
                })

            } catch (err) {
                console.error('[JADIBOT] Error:', err.message)
                await sock.sendMessage(from, { text: `❌ Gagal spawn bot: ${err.message}` })
                const senderNum = extractNumber(sender)
                if (subBots[senderNum]) delete subBots[senderNum]
            }
        }

        // ── .stopjadibot — stop sub-bot ───────────────────────────────────────
        if (command === 'stopjadibot') {
            const senderNum = extractNumber(sender)
            
            if (!subBots[senderNum]) {
                await sock.sendMessage(from, { text: "⚠️ Kamu tidak punya bot aktif" })
                return
            }

            try {
                // Close connection
                if (subBots[senderNum].sock) {
                    subBots[senderNum].sock.end()
                }

                // Hapus session folder
                const sessionPath = subBots[senderNum].sessionPath
                if (fs.existsSync(sessionPath)) {
                    fs.rmSync(sessionPath, { recursive: true, force: true })
                }

                delete subBots[senderNum]
                
                await sock.sendMessage(from, { text: "✅ Bot berhasil dihentikan\nSession dihapus." })
                console.log(`[JADIBOT] ${senderNum} stopped`)
            } catch (err) {
                await sock.sendMessage(from, { text: `❌ Gagal stop bot: ${err.message}` })
            }
        }

        // ── .listjadibot — lihat semua sub-bot aktif (owner only) ─────────────
        if (command === 'listjadibot') {
            if (!isAllowed(sender, allowedUsers)) {
                await sock.sendMessage(from, { text: "❌ Owner only" })
                return
            }

            const activeBots = Object.keys(subBots).filter(k => subBots[k].status === 'connected')
            
            if (activeBots.length === 0) {
                await sock.sendMessage(from, { text: "📭 Tidak ada sub-bot aktif" })
                return
            }

            let list = `🤖 *Sub-Bot Aktif (${activeBots.length}):*\n\n`
            for (const num of activeBots) {
                const uptime = Math.floor((Date.now() - subBots[num].startTime) / 1000)
                const botNum = subBots[num].sock.user?.id.split(':')[0] || 'Unknown'
                list += `📱 Owner: ${num}\n   Bot: ${botNum}\n   Uptime: ${uptime}s\n\n`
            }
            
            await sock.sendMessage(from, { text: list })
        }

        // ── .self — set bot jadi self mode (owner only) ───────────────────────
        if (command === 'self') {
            if (!isAllowed(sender, allowedUsers)) {
                await sock.sendMessage(from, { text: "❌ Owner only" })
                return
            }
            const currentMode = loadBotMode()
            if (currentMode.mode === 'self') {
                await sock.sendMessage(from, { text: "⚠️ Bot sudah dalam mode *SELF*" })
                return
            }
            saveBotMode('self')
            await sock.sendMessage(from, { 
                text: "🔒 *Mode SELF Aktif*\n\nBot sekarang hanya respon:\n• Owner\n• Premium users\n\nUser biasa tidak bisa pakai command." 
            })
            console.log(`[MODE] Switched to SELF by ${extractNumber(sender)}`)
        }

        // ── .public — set bot jadi public mode (owner only) ───────────────────
        if (command === 'public') {
            if (!isAllowed(sender, allowedUsers)) {
                await sock.sendMessage(from, { text: "❌ Owner only" })
                return
            }
            const currentMode = loadBotMode()
            if (currentMode.mode === 'public') {
                await sock.sendMessage(from, { text: "⚠️ Bot sudah dalam mode *PUBLIC*" })
                return
            }
            saveBotMode('public')
            await sock.sendMessage(from, { 
                text: "🌐 *Mode PUBLIC Aktif*\n\nBot sekarang respon semua orang.\nSiapapun bisa pakai command yang tersedia." 
            })
            console.log(`[MODE] Switched to PUBLIC by ${extractNumber(sender)}`)
        }

        // ── .mode — cek mode bot saat ini ─────────────────────────────────────
        if (command === 'mode') {
            const currentMode = loadBotMode()
            const icon = currentMode.mode === 'self' ? '🔒' : '🌐'
            const modeText = currentMode.mode === 'self' ? 'SELF' : 'PUBLIC'
            const desc = currentMode.mode === 'self' 
                ? 'Hanya owner & premium yang bisa pakai bot'
                : 'Semua orang bisa pakai bot'
            
            await sock.sendMessage(from, { 
                text: `${icon} *Bot Mode: ${modeText}*\n\n${desc}\n\nGanti mode: .self atau .public (owner only)` 
            })
        }

        // ── .addpremium [nomor] — tambah user premium (owner only) ────────────
        if (command === 'addpremium') {
            if (!isAllowed(sender, allowedUsers)) {
                await sock.sendMessage(from, { text: "❌ Owner only" })
                return
            }
            const nomor = args[1]
            if (!nomor || !/^[0-9]+$/.test(nomor)) {
                await sock.sendMessage(from, { text: "⚠️ Format: .addpremium [nomor]\nContoh: .addpremium 6281234567890" })
                return
            }
            const fullNum = nomor + '@s.whatsapp.net'
            const premData = loadPremiumUsers()
            if (premData.users.some(u => extractNumber(u) === nomor)) {
                await sock.sendMessage(from, { text: `⚠️ *${nomor}* sudah premium` })
                return
            }
            premData.users.push(fullNum)
            savePremiumUsers(premData)
            await sock.sendMessage(from, { text: `✅ *${nomor}* ditambahkan ke premium\nSekarang bisa pakai .jadibot` })
        }

        // ── .delpremium [nomor] — hapus user premium (owner only) ─────────────
        if (command === 'delpremium') {
            if (!isAllowed(sender, allowedUsers)) {
                await sock.sendMessage(from, { text: "❌ Owner only" })
                return
            }
            const nomor = args[1]
            if (!nomor) {
                await sock.sendMessage(from, { text: "⚠️ Format: .delpremium [nomor]\nContoh: .delpremium 6281234567890" })
                return
            }
            const premData = loadPremiumUsers()
            const before = premData.users.length
            premData.users = premData.users.filter(u => extractNumber(u) !== nomor)
            if (premData.users.length === before) {
                await sock.sendMessage(from, { text: `❌ *${nomor}* tidak ada di list premium` })
                return
            }
            savePremiumUsers(premData)
            await sock.sendMessage(from, { text: `🗑️ *${nomor}* dihapus dari premium` })
        }

        // ── .listpremium — lihat semua user premium (owner only) ──────────────
        if (command === 'listpremium') {
            if (!isAllowed(sender, allowedUsers)) {
                await sock.sendMessage(from, { text: "❌ Owner only" })
                return
            }
            const premData = loadPremiumUsers()
            if (premData.users.length === 0) {
                await sock.sendMessage(from, { text: "📭 Belum ada user premium" })
                return
            }
            const list = premData.users.map((u, i) => `${i+1}. ${extractNumber(u)}`).join('\n')
            await sock.sendMessage(from, { text: `👑 *Premium Users (${premData.users.length}):*\n\n${list}` })
        }

        // ── runtime (tanpa dot) & .runtime ────────────────────────────────────
        if (body.toLowerCase() === 'runtime' || command === 'runtime') {
            const uptime = Date.now() - startTime
            const seconds = Math.floor((uptime / 1000) % 60)
            const minutes = Math.floor((uptime / (1000 * 60)) % 60)
            const hours   = Math.floor((uptime / (1000 * 60 * 60)) % 24)
            const days    = Math.floor(uptime / (1000 * 60 * 60 * 24))

            let runtimeText = "⏱️ *Bot Runtime:*\n\n"
            if (days > 0)    runtimeText += `📅 ${days} hari, `
            if (hours > 0)   runtimeText += `${hours} jam, `
            if (minutes > 0) runtimeText += `${minutes} menit, `
            runtimeText += `${seconds} detik`

            await sock.sendMessage(from, { text: runtimeText })
        }

        // ── .menu ─────────────────────────────────────────────────────────────
        if (command === 'menu') {
            const menuText = `┌─────────────────────────┐
│     🤖 *BOT MENU*        │
├─────────────────────────┤
│                         │
│ 🎨 *MEDIA & STIKER*      │
│ ├ .sticker              │
│ │  └ gambar/gif/video →  │
│ │    stiker              │
│ ├ .toimg                │
│ │  └ stiker → gambar     │
│ ├ .swm [pack|author]    │
│ │  └ ganti metadata      │
│ ├ .smeme teks|teks      │
│ │  └ buat meme burik     │
│ └ .meme                 │
│    └ random meme 9GAG    │
│                         │
│ 👥 *GRUP* (owner only)   │
│ ├ .tagall [pesan]       │
│ │  └ tag semua member    │
│ └ .hidetag [pesan]      │
│    └ tag tersembunyi     │
│                         │
│ 🎵 *AUDIO & VN*          │
│ ├ .playmp3 [judul]      │
│ │  └ lagu YouTube → VN   │
│ ├ .addvn [nama]         │
│ ├ .delvn [nama]         │
│ ├ .listvn               │
│ └ ketik nama VN langsung│
│                         │
│ 🔧 *UTILITAS*            │
│ ├ .qr [teks/link]       │
│ ├ .patrick              │
│ ├ .menu                 │
│ └ runtime               │
│                         │
│ ⚙️ *MODE* (owner only)   │
│ ├ .self                 │
│ │  └ hanya owner/premium │
│ ├ .public               │
│ │  └ semua orang         │
│ └ .mode                 │
│    └ cek mode saat ini   │
│                         │
│ 👑 *PREMIUM*             │
│ ├ .addpremium [nomor]   │
│ ├ .delpremium [nomor]   │
│ ├ .listpremium          │
│ ├ .jadibot (owner/prem) │
│ ├ .stopjadibot          │
│ └ .listjadibot (owner)  │
│                         │
│ 📱 *SELF-CHAT*           │
│ ├ .listgrup             │
│ ├ .tg [id] [pesan]      │
│ ├ .setprompt [cmd]      │
│ └ .refreshpatrick       │
│                         │
│ 📌 *AUTO-REPLY*          │
│ └ Assalamualaikum       │
│                         │
└─────────────────────────┘`

            // Kirim stiker kalau sudah di-set via .setprompt .menu
            const promptFile = './setprompt.json'
            if (fs.existsSync(promptFile)) {
                try {
                    const promptData = JSON.parse(fs.readFileSync(promptFile))
                    if (promptData['.menu']) {
                        const stikerBuf = Buffer.from(promptData['.menu'].stiker, 'base64')
                        await sock.sendMessage(from, { sticker: stikerBuf })
                    }
                } catch {}
            }
            await sock.sendMessage(from, { text: menuText })
        }

        // ── .setprompt [nama_command] — set stiker untuk command tertentu ────
        // Contoh: reply stiker + .setprompt .menu
        if (command === 'setprompt') {
            if (!isAllowed(sender, allowedUsers)) {
                await sock.sendMessage(from, { text: "❌ Fitur ini owner only" })
                return
            }

            const commandName = args[1]?.toLowerCase() // misal: .menu, .tagall, dll
            if (!commandName) {
                await sock.sendMessage(from, { text: "⚠️ Format: reply stiker + *.setprompt [nama_command]*\nContoh: .setprompt .menu" })
                return
            }

            const quotedSticker = msg.message.extendedTextMessage?.contextInfo?.quotedMessage?.stickerMessage
            const directSticker = msg.message.stickerMessage

            if (!quotedSticker && !directSticker) {
                await sock.sendMessage(from, { text: "⚠️ Reply stiker dulu baru ketik .setprompt [command]" })
                return
            }

            try {
                const targetMsg = quotedSticker
                    ? { key: msg.key, message: { stickerMessage: quotedSticker } }
                    : msg
                const rawBuffer = await downloadMediaMessage(targetMsg, 'buffer', {}, { logger: P({ level: 'silent' }) })

                // Simpan stiker per-command di setprompt.json
                const promptFile = './setprompt.json'
                const promptData = fs.existsSync(promptFile) ? JSON.parse(fs.readFileSync(promptFile)) : {}
                promptData[commandName] = { stiker: rawBuffer.toString('base64'), setAt: new Date().toISOString() }
                fs.writeFileSync(promptFile, JSON.stringify(promptData, null, 2))

                await sock.sendMessage(from, { text: `✅ Stiker berhasil di-set untuk *${commandName}*\nSekarang tiap ${commandName} dipanggil, stiker ini muncul duluan!` })
            } catch (err) {
                await sock.sendMessage(from, { text: "❌ Gagal simpan stiker: " + err.message })
            }
        }
    })
}

startBot()