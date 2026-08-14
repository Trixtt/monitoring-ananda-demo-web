# Monitoring Siswa SD Negeri 4 Keling (Portofolio)

Versi statis/portofolio dari aplikasi monitoring perkembangan siswa SD Negeri 4 Keling. Seluruh data disimpan di `localStorage` peramban, tidak memerlukan server backend, dan siap dideploy sebagai situs statis (Vercel, Netlify, dsb.).

## Fitur

- 4 peran: **Admin**, **Wali Kelas**, **Kepala Sekolah**, **Orang Tua**
- CRUD penuh: siswa, kelas, mata pelajaran, tahun ajaran, akun, artikel & berita
- Input nilai, kehadiran, dan sikap oleh wali kelas
- Perhitungan SPK (metode weighted product) untuk rekomendasi perhatian per siswa
- Dashboard dan rekap untuk kepala sekolah + unduhan rapor per siswa
- Portal orang tua: nilai, kehadiran, sikap, rekap, dan rapor anak
- Notifikasi in-app (mis. wali kelas mengisi nilai → orang tua menerima notifikasi)
- Tema terang/gelap (default: **terang**)
- Tombol **Reset Data Demo** untuk mengembalikan data contoh ke kondisi awal

## Akun Demo

| Peran | Username | Kata Sandi |
| --- | --- | --- |
| Admin | `admin` | `admin123` |
| Kepala Sekolah | `kepsek` | `password123` |
| Wali Kelas | `wali1` – `wali6` | `password123` |
| Orang Tua | `2025001` – `2025042` | tanggal lahir anak, format `YYYYMMDD` (contoh siswa pertama: `20100112`) |

Orang tua diharuskan membuat kata sandi baru saat pertama kali masuk (alur `ganti-password`).

## Menjalankan Lokal

```bash
npm install
npm run dev
```

Buka `http://localhost:5173`.

## Membangun & Pratinjau Produksi

```bash
npm run build
npm run preview
```

Buka `http://localhost:4173`.

## Deploy ke Vercel

1. Push repositori ke GitHub, lalu impor di Vercel.
2. Framework preset: **Vite**.
3. Build command: `npm run build` (output `dist`).
4. `vercel.json` sudah disertakan untuk rewrite SPA (semua rute ke `/index.html`).

Setelah deploy, masing-masing pengguna memiliki datanya sendiri di `localStorage` peramban masing-masing (data tidak dibagikan antar perangkat).

## Reset Data Demo

Gunakan tombol **Reset Data Demo** di menu profil (saat masuk) atau di halaman login. Tindakan ini menghapus seluruh perubahan dan memuat ulang data contoh awal.
