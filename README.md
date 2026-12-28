# Guild RPG Bot

Bot Discord berbasis Node.js dengan dashboard web per-server, moderasi, leveling, dan ekonomi RPG. Semua jawaban bot menggunakan Discord **Components v2** (`ContainerBuilder`/`TextDisplayBuilder`); tidak ada embed.

## Fitur

- Dashboard OAuth Discord: konfigurasi hanya tersedia untuk server yang dikelola pengguna dan sudah memasang bot.
- Command center dashboard dengan statistik komunitas, Quote Studio yang mengekspor PNG, dan Guild Companion untuk brainstorming. AI mendukung Gemini, Groq, OpenAI, OpenRouter, dan DeepSeek dengan rotasi API key serta failover; tanpa key, mode demo lokal tetap tersedia.
- Welcome dan goodbye message dengan template.
- Leveling XP dengan rentang XP acak, cooldown, dan pesan naik level.
- RPG: profil, Credits (saldo koin lama tetap dipertahankan), Activity Points, quest harian WIB, hadiah quest dan bonus penyelesaian, petualangan dengan cooldown, papan peringkat, inventaris, toko, dan pembelian.
- Moderasi: `/warn`, `/timeout`, log tindakan, serta AutoMod untuk spam, undangan Discord, dan tautan eksternal.
- Pengaturan per server disimpan di SQLite; seluruh pesan publik dan ephemeral bot ditampilkan sebagai Components v2.

## Menjalankan

1. Gunakan Node.js 22.13 atau lebih baru.
2. Buat aplikasi dan bot di [Discord Developer Portal](https://discord.com/developers/applications). Aktifkan **Server Members Intent** dan **Message Content Intent**.
3. Salin `.env.example` menjadi `.env`. Isi `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, dan buat `SESSION_SECRET` acak minimal 32 karakter.
4. Tambahkan URL redirect OAuth `http://localhost:3000/auth/callback` di konfigurasi OAuth2 aplikasi. Untuk deployment, ganti `BASE_URL` dan `DISCORD_REDIRECT_URI` dengan URL HTTPS.
5. Jalankan:

   ```sh
   npm install
   npm start
   ```

6. Undang bot dengan scope `bot` dan `applications.commands`. Untuk fitur yang dipakai, berikan izin melihat/mengirim pesan, membaca riwayat pesan, mengelola pesan, memoderasi anggota, serta melihat kanal. Aktifkan intent privileged yang diperlukan di langkah 2.
7. Buka `http://localhost:3000`, login dengan Discord, lalu pilih server.

Perintah global didaftarkan saat bot siap. Untuk mendaftarkan ulang secara manual, jalankan `npm run register-commands`. Gunakan `/quest` untuk melihat progress quest harian. Hadiah `/daily` dan quest reset pukul 00:00 WIB. Quest selesai melalui aktivitas RPG yang sudah tersedia: mendapatkan XP dari chat, klaim `/daily`, dan menyelesaikan `/adventure`. Setiap quest memberi 15.000 Credits + 2.500 Activity Points; menyelesaikan semua quest memberi bonus 100.000 Credits + 15.000 Activity Points. Hadiah dapat diubah dari bagian RPG di dashboard. Data SQLite disimpan di `data/bot.sqlite` (atau lokasi `DATABASE_PATH`).

## Variabel lingkungan

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `DISCORD_TOKEN` | Ya | Token bot |
| `DISCORD_CLIENT_ID` | Ya | ID aplikasi Discord |
| `DISCORD_CLIENT_SECRET` | Ya | Client secret OAuth2 dashboard |
| `SESSION_SECRET` | Ya | Rahasia enkripsi cookie sesi, minimal 32 karakter |
| `BASE_URL` | Tidak | URL publik dashboard, default `http://localhost:3000` |
| `DISCORD_REDIRECT_URI` | Tidak | OAuth callback, default `${BASE_URL}/auth/callback` |
| `PORT` | Tidak | Port HTTP, default `3000` |
| `DATABASE_PATH` | Tidak | Lokasi database, default `./data/bot.sqlite` |
| `OPENAI_API_KEY` | Tidak | API key OpenAI untuk mengaktifkan balasan AI di Guild Companion. Tanpa key, dashboard menggunakan mode demo lokal. |
| `GEMINI_API_KEYS`, `GROQ_API_KEYS`, `OPENAI_API_KEYS`, `OPENROUTER_API_KEYS`, `DEEPSEEK_API_KEYS` | Tidak | API key untuk provider AI. Jika punya beberapa key, pisahkan dengan koma. `OPENAI_API_KEY` tunggal lama tetap didukung. |
| `GEMINI_MODEL`, `GROQ_MODEL`, `OPENAI_MODEL`, `OPENROUTER_MODEL`, `DEEPSEEK_MODEL` | Tidak | Override model per provider; model default tersedia di `.env.example`. |

## Pengembangan

```sh
npm test
npm run dev
```

Jalankan dashboard di belakang HTTPS pada deployment publik. Cookie sesi terenkripsi dan `HttpOnly`; tetap jaga semua token dan secret di luar Git.

Atur API key AI hanya di `.env` lokal atau secret manager deployment—jangan commit atau kirim key melalui chat. Perintah `/aitest` (memerlukan izin Manage Server) memeriksa autentikasi dan daftar model tanpa membuat permintaan inferensi. Guild Companion tidak memakai cooldown internal; provider/key dicoba berurutan dan berpindah saat terjadi kegagalan. Batas kuota dan biaya provider tetap berlaku.
