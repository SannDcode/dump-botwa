/**
 * runner.js — Hot reload watcher untuk bot.js
 * Jalankan: node runner.js
 * 
 * Cara kerja:
 * - Spawn bot.js sebagai child process
 * - Kalau bot.js diedit & disave → kill process lama → spawn ulang
 * - Kalau bot crash → restart otomatis setelah 3 detik
 */

const { spawn } = require('child_process')
const fs        = require('fs')
const path      = require('path')

const BOT_FILE  = path.resolve('./bot.js')
const DEBOUNCE  = 1500  // ms, tunggu sebelum restart (hindari double-save)

let botProcess  = null
let restarting  = false
let debounceTimer = null

function startBot() {
    if (restarting) return
    restarting = true

    // Kill proses lama kalau masih jalan
    if (botProcess) {
        try {
            botProcess.kill('SIGTERM')
        } catch {}
        botProcess = null
    }

    console.log('\n' + '─'.repeat(40))
    console.log(`🚀 [runner] Menjalankan bot.js...`)
    console.log('─'.repeat(40))

    botProcess = spawn('node', [BOT_FILE], {
        stdio: 'inherit',  // output bot langsung ke terminal
        shell: false
    })

    botProcess.on('exit', (code, signal) => {
        // Kalau exit bukan karena kita kill sendiri (signal SIGTERM)
        if (signal !== 'SIGTERM') {
            console.log(`\n⚠️  [runner] Bot exit (code: ${code}), restart dalam 3 detik...`)
            restarting = false
            setTimeout(startBot, 3000)
        } else {
            restarting = false
        }
    })

    botProcess.on('error', (err) => {
        console.error('❌ [runner] Gagal spawn bot:', err.message)
        restarting = false
        setTimeout(startBot, 3000)
    })

    restarting = false
}

function scheduleRestart(filename) {
    // Debounce: kalau ada banyak event save sekaligus, tunggu dulu
    if (debounceTimer) clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
        console.log(`\n🔄 [runner] ${filename} berubah, restart bot...`)
        startBot()
    }, DEBOUNCE)
}

// Watch bot.js
fs.watch(BOT_FILE, (eventType) => {
    if (eventType === 'change') {
        scheduleRestart('bot.js')
    }
})

// Optional: watch semua .js di folder yang sama (kalau mau multi-file nanti)
// const dir = path.dirname(BOT_FILE)
// fs.watch(dir, (eventType, filename) => {
//     if (filename && filename.endsWith('.js') && filename !== 'runner.js') {
//         scheduleRestart(filename)
//     }
// })

console.log('👀 [runner] Watching bot.js untuk perubahan...')
console.log('💡 Edit & save bot.js → bot otomatis restart\n')

// Tangani Ctrl+C dengan bersih
process.on('SIGINT', () => {
    console.log('\n🛑 [runner] Menghentikan bot...')
    if (botProcess) botProcess.kill('SIGTERM')
    process.exit(0)
})

// Mulai bot pertama kali
startBot()