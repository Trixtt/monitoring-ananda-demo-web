function mulberry32(a) {
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const MAPELS = [
  'Matematika',
  'Bahasa Indonesia',
  'Ilmu Pengetahuan Alam',
  'Ilmu Pengetahuan Sosial',
  'Pendidikan Pancasila',
  'Pendidikan Agama dan Budi Pekerti',
  'Pendidikan Jasmani, Olahraga, dan Kesehatan',
  'Seni Budaya dan Prakarya',
  'Bahasa Inggris'
]

const NAMA_KELAS = ['Kelas 1', 'Kelas 2', 'Kelas 3', 'Kelas 4', 'Kelas 5', 'Kelas 6']

const NAMA_L = [
  'Ahmad Budi Santoso', 'Budi Santoso', 'Citra Dewi Maharani', 'Dimas Aditya',
  'Eka Putri', 'Fajar Nugroho', 'Gilang Ramadhan', 'Hendra Wijaya',
  'Indra Gunawan', 'Joko Susilo', 'Kurniawan', 'Lukman Hakim',
  'Muhammad Rizki', 'Naufal Fikri', 'Oscar Pratama', 'Putra Mahendra',
  'Raka Saputra', 'Surya Adi', 'Teguh Prasetyo', 'Yoga Pratama'
]

const NAMA_P = [
  'Siti Aminah', 'Nur Aisyah', 'Dewi Lestari', 'Rina Wulandari',
  'Maya Sari', 'Intan Permata', 'Laila Nurjanah', 'Putri Amelia',
  'Ratna Dewi', 'Sri Rahayu', 'Winda Astuti', 'Zahra Alia'
]

const WALI_NAMA = [
  'Budi Santoso, S.Pd',
  'Siti Nurhaliza, S.Pd',
  'Agus Salim, S.Pd',
  'Rina Marlina, S.Pd',
  'Dedi Kurniawan, S.Pd',
  'Anita Wijaya, S.Pd'
]

const AKTIVITAS = ['Ulangan Harian 1', 'Ulangan Harian 2', 'Tugas Proyek', 'Latihan Soal', 'Penilaian Tengah Semester']

const ARTIKEL = [
  {
    judul: 'Prestasi Gemilang Siswa SD Negeri 4 Keling di Olimpiade Sains Tingkat Kabupaten',
    kategori: 'Prestasi',
    isi: 'Kebanggaan luar biasa kembali dirasakan oleh seluruh keluarga besar SD Negeri 4 Keling. Pada ajang Olimpiade Sains tingkat kabupaten, kontingen sekolah berhasil meraih medali emas dan perak. Pihak sekolah akan terus memberikan dukungan penuh melalui program bimbingan intensif.',
    status: 'publish',
    publishedAt: '2026-02-10T08:00:00.000Z'
  },
  {
    judul: 'Penerapan Kurikulum Merdeka Berjalan Optimal di Kelas 4',
    kategori: 'Kegiatan',
    isi: 'Evaluasi paruh semester menunjukkan hasil positif dari penerapan metode pembelajaran berbasis proyek. Antusiasme belajar siswa meningkat signifikan dibanding tahun sebelumnya.',
    status: 'publish',
    publishedAt: '2026-02-05T08:00:00.000Z'
  },
  {
    judul: 'Jadwal Pengambilan Rapor Semester Genap Tahun Ajaran 2025/2026',
    kategori: 'Pengumuman',
    isi: 'Informasi penting bagi wali murid mengenai jadwal, tata tertib, dan lokasi pengambilan hasil evaluasi belajar siswa semester ini.',
    status: 'publish',
    publishedAt: '2026-01-28T08:00:00.000Z'
  },
  {
    judul: 'Draf: Rencana Kegiatan Pameran Sains Tahunan',
    kategori: 'Kegiatan',
    isi: 'Sedang disiapkan konsep pameran sains tahunan yang melibatkan seluruh kelas.',
    status: 'draft',
    publishedAt: null
  }
]

const iso = (baseMs, offsetMs) => new Date(baseMs + offsetMs).toISOString()

export function generateSeed() {
  const rand = mulberry32(20260215)
  const base = Date.parse('2026-02-15T00:00:00.000Z')

  const db = {
    seq: { tahunAjaran: 2, kelas: 6, mapel: MAPELS.length, user: 0, siswa: 0, nilai: 0, kehadiran: 0, sikap: 0, artikel: 0, notifikasi: 0, laporan: 0, settingSpk: 0 },
    tahunAjaran: [
      { id: 1, nama: '2025/2026', isActive: true },
      { id: 2, nama: '2024/2025', isActive: false }
    ],
    kelas: [],
    mapel: [],
    user: [],
    siswa: [],
    nilai: [],
    kehadiran: [],
    sikap: [],
    artikel: [],
    notifikasi: [],
    laporan: [],
    settingSpk: []
  }

  for (let i = 0; i < 6; i++) {
    db.kelas.push({ id: i + 1, nama: NAMA_KELAS[i], tingkat: i + 1, waliKelas: WALI_NAMA[i] })
  }

  for (const m of MAPELS) {
    db.mapel.push({ id: db.mapel.length + 1, nama: m })
  }

  const push = (col, row) => {
    row.id = ++db.seq[col]
    row.createdAt = row.createdAt || iso(base, db.seq[col])
    row.updatedAt = row.updatedAt || row.createdAt
    db[col].push(row)
    return row
  }

  for (let i = 0; i < 6; i++) {
    push('user', {
      username: `wali${i + 1}`,
      password: 'password123',
      role: 'wali_kelas',
      name: WALI_NAMA[i],
      phone: `0812000000${i + 1}`,
      email: null,
      photo: null,
      mustChangePassword: false,
      active: true,
      kelasId: i + 1,
      siswaId: null
    })
  }

  push('user', {
    username: 'kepsek',
    password: 'password123',
    role: 'kepala_sekolah',
    name: 'Dr. H. Ahmad Fauzi, M.Pd',
    phone: '081299999999',
    email: null,
    photo: null,
    mustChangePassword: false,
    active: true,
    kelasId: null,
    siswaId: null
  })

  push('user', {
    username: 'admin',
    password: 'admin123',
    role: 'admin',
    name: 'Admin Sekolah (Operator)',
    phone: '081288888888',
    email: null,
    photo: null,
    mustChangePassword: false,
    active: true,
    kelasId: null,
    siswaId: null
  })

  const allNames = [...NAMA_L, ...NAMA_P]
  let no = 1
  for (let k = 0; k < 6; k++) {
    const jumlah = 6 + (k % 3)
    for (let s = 0; s < jumlah; s++) {
      const nama = allNames[(no - 1) % allNames.length]
      const jenisKelamin = NAMA_L.includes(nama) ? 'L' : 'P'
      const tanggalLahir = `201${k}-0${(s % 9) + 1}-1${(no % 8) + 1}`

      const siswa = push('siswa', {
        nisn: `00${String(1000000000 + no).slice(0, 10)}`.slice(-10),
        nama,
        jenisKelamin,
        tanggalLahir,
        tahunAngkatan: 2025,
        nomorAbsen: no,
        statusABK: no % 11 === 0,
        catatanABK: no % 11 === 0 ? 'Membutuhkan pendampingan khusus pada mata pelajaran Matematika.' : null,
        kelasId: k + 1,
        tahunAjaranId: 1
      })

      push('user', {
        username: `2025${String(no).padStart(3, '0')}`,
        password: tanggalLahir.replaceAll('-', ''),
        role: 'orang_tua',
        name: `Orang Tua ${nama}`,
        phone: `0813${String(10000000 + no * 7).padStart(8, '0').slice(0, 8)}`,
        email: null,
        photo: null,
        mustChangePassword: true,
        active: true,
        kelasId: null,
        siswaId: siswa.id
      })

      no++
    }
  }

  for (const siswa of db.siswa) {
    for (let m = 0; m < 4; m++) {
      push('nilai', {
        siswaId: siswa.id,
        mapelId: m + 1,
        judul: AKTIVITAS[m % AKTIVITAS.length],
        nilai: 55 + Math.round(rand() * 45),
        filePath: null,
        tanggal: '2026-02-1' + ((m + 1) % 9),
        tahunAjaranId: 1
      })
    }
    for (let d = 0; d < 15; d++) {
      const r = rand()
      const status = r < 0.86 ? 'hadir' : r < 0.92 ? 'izin' : r < 0.97 ? 'sakit' : 'alpa'
      push('kehadiran', {
        siswaId: siswa.id,
        tanggal: `2026-0${(d % 6) + 1}-${String((d % 28) + 1).padStart(2, '0')}`,
        status,
        keterangan: null,
        tahunAjaranId: 1
      })
    }
    push('sikap', {
      siswaId: siswa.id,
      jenis: 'spiritual',
      nilai: 2 + Math.round(rand() * 2),
      catatan: null,
      tanggal: '2026-02-15',
      tahunAjaranId: 1
    })
    push('sikap', {
      siswaId: siswa.id,
      jenis: 'sosial',
      nilai: 2 + Math.round(rand() * 2),
      catatan: null,
      tanggal: '2026-02-15',
      tahunAjaranId: 1
    })
  }

  db.settingSpk.push({
    id: 1,
    bobotAkademik: 0.31,
    bobotKehadiran: 0.31,
    bobotSikap: 0.38,
    intervalBaikBawah: 0.67,
    intervalPerhatianBawah: 0.34,
    intervalBerisikoBawah: 0.0
  })

  ARTIKEL.forEach((a, i) => {
    push('artikel', {
      judul: a.judul,
      kategori: a.kategori,
      isi: a.isi,
      gambar: null,
      status: a.status,
      authorId: db.user.find((u) => u.role === 'admin').id,
      publishedAt: a.publishedAt,
      createdAt: iso(base, -(i + 1) * 86400000),
      updatedAt: iso(base, -(i + 1) * 86400000)
    })
  })

  return db
}
