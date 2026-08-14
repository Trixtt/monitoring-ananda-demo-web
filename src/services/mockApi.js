import { getDb, persistDb, nextId, stamp } from '../data/db'
import { hitungSkorSiswa, rekomendasiUntuk, rekapKelas, mapelTerlemah } from '../data/spk'
import { susunRapor } from '../data/rapor'
import { kirimNotifikasiInApp } from '../data/notifikasi'

const ROLE_ROUTES = { admin: '/admin', wali_kelas: '/guru', kepala_sekolah: '/kepsek', orang_tua: '/orangtua' }
const KATEGORI_ARTIKEL = ['Kegiatan', 'Pengumuman', 'Prestasi', 'Tips']
const LABEL_ROLE = { admin: 'Admin', wali_kelas: 'Wali Kelas', kepala_sekolah: 'Kepala Sekolah', orang_tua: 'Orang Tua' }

function err(status, message) {
  return { response: { status, data: { message } } }
}

function publicUser(u) {
  return {
    id: u.id,
    username: u.username,
    role: u.role,
    name: u.name,
    email: u.email,
    phone: u.phone,
    photo: u.photo,
    mustChangePassword: u.mustChangePassword,
    kelasId: u.kelasId || null,
    siswaId: u.siswaId || null
  }
}

function tahunAktif(db) {
  return db.tahunAjaran.find((t) => t.isActive) || null
}

function kelasById(db, id) {
  return db.kelas.find((k) => k.id === Number(id)) || null
}

function mapelNama(db, id) {
  return db.mapel.find((m) => m.id === Number(id))?.nama || 'Tanpa mapel'
}

function ortuSiswa(db, user) {
  if (!user.siswaId) return null
  const siswa = db.siswa.find((s) => s.id === Number(user.siswaId))
  if (!siswa) return null
  return { ...siswa, kelas: kelasById(db, siswa.kelasId) }
}

function withKelas(db, siswa) {
  return { ...siswa, kelas: kelasById(db, siswa.kelasId) }
}

function withTA(db, siswa) {
  return { ...siswa, kelas: kelasById(db, siswa.kelasId), tahunAjaran: db.tahunAjaran.find((t) => t.id === siswa.tahunAjaranId) || null }
}

function includeAuthor(db, row) {
  const author = db.user.find((u) => u.id === row.authorId)
  return { ...row, author: author ? { id: author.id, name: author.name } : null }
}

function nilaiWithMapel(db, row) {
  return { ...row, mapel: { id: row.mapelId, nama: mapelNama(db, row.mapelId) } }
}

function guruKelasId(ctx) {
  if (ctx.user.role === 'admin') {
    return Number(ctx.query.kelasId || ctx.body?.kelasId || 0)
  }
  return ctx.user.kelasId || 0
}

function sortDesc(a, b) {
  return String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
}

// ---------------------------------------------------------------------------
// Router & auth
// ---------------------------------------------------------------------------

function signToken(user) {
  const payload = JSON.stringify({ id: user.id, exp: Date.now() + 12 * 3600 * 1000 })
  return 'mock.' + btoa(payload)
}

function parseToken(token) {
  if (!token || !token.startsWith('mock.')) return null
  try {
    const payload = JSON.parse(atob(token.slice(5)))
    if (!payload.id || payload.exp < Date.now()) return null
    return payload
  } catch {
    return null
  }
}

function currentUser(db) {
  let token = null
  try {
    token = localStorage.getItem('token')
  } catch {}
  const payload = parseToken(token)
  if (!payload) return null
  const user = db.user.find((u) => u.id === Number(payload.id))
  if (!user || !user.active) return null
  return user
}

function makeCtx(db, method, urlPath, query, body) {
  const user = currentUser(db)
  const ctx = { db, method, query, body, user }
  const parts = urlPath.split('/').filter(Boolean)
  ctx.segments = parts
  return ctx
}

const routes = []
function route(method, path, roles, handler) {
  const names = path.split('/').filter(Boolean)
  routes.push({ method: method.toUpperCase(), names, roles, handler })
}

function match(ctx) {
  const { method, segments } = ctx
  for (const r of routes) {
    if (r.method !== method) continue
    if (r.names.length !== segments.length) continue
    const params = {}
    let ok = true
    for (let i = 0; i < r.names.length; i++) {
      const p = r.names[i]
      if (p.startsWith(':')) params[p.slice(1)] = segments[i]
      else if (p !== segments[i]) {
        ok = false
        break
      }
    }
    if (!ok) continue
    ctx.params = params
    return r
  }
  return null
}

export function handleRequest(method, urlPath, query, body) {
  const db = getDb()
  const ctx = makeCtx(db, method, urlPath, query, body)
  const r = match(ctx)

  if (!r) throw err(404, 'Endpoint tidak ditemukan.')

  if (r.roles) {
    if (!ctx.user) throw err(401, 'Tidak ada sesi. Silakan login kembali.')
    if (!r.roles.includes(ctx.user.role)) throw err(403, 'Anda tidak memiliki akses ke fitur ini.')
  }

  const result = r.handler(ctx)
  persistDb()
  return result
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

route('POST', '/auth/login', null, (ctx) => {
  const { username, password } = ctx.body || {}
  if (!username || !password) throw err(400, 'Username dan password wajib diisi.')
  const user = ctx.db.user.find((u) => u.username === String(username).trim())
  if (!user || !user.active || user.password !== password) throw err(401, 'Username atau password salah.')

  let detail = null
  if (user.role === 'orang_tua' && user.siswaId) {
    detail = ortuSiswa(ctx.db, user)
  }

  return {
    token: signToken(user),
    user: publicUser(user),
    redirect: ROLE_ROUTES[user.role],
    detail
  }
})

route('GET', '/auth/me', null, (ctx) => {
  if (!ctx.user) throw err(401, 'Tidak ada sesi. Silakan login kembali.')
  const user = ctx.db.user.find((u) => u.id === ctx.user.id)
  const kelas = user.kelasId ? kelasById(ctx.db, user.kelasId) : null
  const siswa = user.siswaId ? ortuSiswa(ctx.db, user) : null
  return { user: publicUser(user), kelas, siswa }
})

route('POST', '/auth/change-password', null, (ctx) => {
  const { passwordLama, passwordBaru, konfirmasi } = ctx.body || {}
  const user = ctx.user
  if (!passwordBaru || !konfirmasi) throw err(400, 'Password baru dan konfirmasi wajib diisi.')
  if (passwordBaru !== konfirmasi) throw err(400, 'Konfirmasi password tidak cocok.')
  if (String(passwordBaru).length < 6) throw err(400, 'Password baru minimal 6 karakter.')
  if (passwordLama && user.password !== passwordLama) throw err(400, 'Password lama salah.')
  if (user.password === passwordBaru) throw err(400, 'Password baru tidak boleh sama dengan password sebelumnya.')
  user.password = passwordBaru
  user.mustChangePassword = false
  return { message: 'Password berhasil diperbarui.' }
})

route('PUT', '/auth/profile', null, (ctx) => {
  if (!ctx.user) throw err(401, 'Tidak ada sesi. Silakan login kembali.')
  const { name, email, phone } = ctx.body || {}
  if (name) ctx.user.name = name
  if (email !== undefined) ctx.user.email = email
  if (phone !== undefined) ctx.user.phone = phone
  return { message: 'Profil diperbarui.', user: publicUser(ctx.user) }
})

route('GET', '/auth/notifikasi', null, (ctx) => {
  if (!ctx.user) throw err(401, 'Tidak ada sesi. Silakan login kembali.')
  const list = ctx.db.notifikasi.filter((n) => n.userId === ctx.user.id)
  return { count: list.filter((n) => !n.isRead).length }
})

route('GET', '/auth/notifikasi/list', null, (ctx) => {
  if (!ctx.user) throw err(401, 'Tidak ada sesi. Silakan login kembali.')
  const list = ctx.db.notifikasi
    .filter((n) => n.userId === ctx.user.id)
    .slice()
    .sort(sortDesc)
    .slice(0, 50)
  return { list }
})

route('PATCH', '/auth/notifikasi/:id/baca', null, (ctx) => {
  if (!ctx.user) throw err(401, 'Tidak ada sesi. Silakan login kembali.')
  const notif = ctx.db.notifikasi.find((n) => n.id === Number(ctx.params.id) && n.userId === ctx.user.id)
  if (!notif) throw err(404, 'Notifikasi tidak ditemukan.')
  notif.isRead = true
  return { message: 'OK' }
})

route('PATCH', '/auth/notifikasi/baca-semua', null, (ctx) => {
  if (!ctx.user) throw err(401, 'Tidak ada sesi. Silakan login kembali.')
  ctx.db.notifikasi.forEach((n) => {
    if (n.userId === ctx.user.id) n.isRead = true
  })
  return { message: 'OK' }
})

// ---------------------------------------------------------------------------
// Artikel
// ---------------------------------------------------------------------------

route('GET', '/artikel', null, (ctx) => {
  const { status, kategori, page = 1, q } = ctx.query
  const limit = Number(ctx.query.limit || 9)
  let rows = ctx.db.artikel.slice()
  if (status) rows = rows.filter((a) => a.status === status)
  if (kategori) rows = rows.filter((a) => a.kategori === kategori)
  if (q) rows = rows.filter((a) => (a.judul || '').toLowerCase().includes(String(q).toLowerCase()))

  rows.sort((a, b) => String(b.publishedAt || b.createdAt || '').localeCompare(String(a.publishedAt || a.createdAt || '')))

  const total = rows.length
  const offset = (Number(page) - 1) * limit
  const list = rows.slice(offset, offset + limit).map((a) => includeAuthor(ctx.db, a))
  return { list, total, page: Number(page), pages: Math.ceil(total / limit) }
})

route('GET', '/artikel/kategori', null, () => ({ list: KATEGORI_ARTIKEL }))

route('GET', '/artikel/:id', null, (ctx) => {
  const item = ctx.db.artikel.find((a) => a.id === Number(ctx.params.id))
  if (!item) throw err(404, 'Artikel tidak ditemukan.')
  if (item.status !== 'publish' && ctx.user?.role !== 'admin') throw err(404, 'Artikel tidak ditemukan.')
  return { artikel: includeAuthor(ctx.db, item) }
})

route('POST', '/artikel', ['admin'], (ctx) => {
  const { judul, kategori, isi, status } = ctx.body || {}
  if (!judul || !isi) throw err(400, 'Judul dan isi artikel wajib diisi.')
  const item = stamp(ctx.db, {
    id: nextId(ctx.db, 'artikel'),
    judul,
    kategori: kategori || 'Kegiatan',
    isi,
    status: status === 'publish' ? 'publish' : 'draft',
    authorId: ctx.user.id,
    gambar: ctx.body?.file || null,
    publishedAt: status === 'publish' ? new Date().toISOString() : null
  })
  ctx.db.artikel.push(item)
  return { message: 'Artikel berhasil disimpan.', item }
})

route('PUT', '/artikel/:id', ['admin'], (ctx) => {
  const item = ctx.db.artikel.find((a) => a.id === Number(ctx.params.id))
  if (!item) throw err(404, 'Artikel tidak ditemukan.')
  const { judul, kategori, isi, status } = ctx.body || {}
  if (judul !== undefined) item.judul = judul
  if (kategori !== undefined) item.kategori = kategori
  if (isi !== undefined) item.isi = isi
  if (ctx.body?.file) item.gambar = ctx.body.file
  if (status !== undefined) {
    item.status = status
    if (status === 'publish' && !item.publishedAt) item.publishedAt = new Date().toISOString()
  }
  item.updatedAt = new Date().toISOString()
  return { message: 'Artikel diperbarui.', item }
})

route('DELETE', '/artikel/:id', ['admin'], (ctx) => {
  const idx = ctx.db.artikel.findIndex((a) => a.id === Number(ctx.params.id))
  if (idx === -1) throw err(404, 'Artikel tidak ditemukan.')
  ctx.db.artikel.splice(idx, 1)
  return { message: 'Artikel dihapus.' }
})

// ---------------------------------------------------------------------------
// Guru
// ---------------------------------------------------------------------------

route('GET', '/guru/dashboard', ['wali_kelas', 'admin'], (ctx) => {
  const kelasId = guruKelasId(ctx)
  if (!kelasId) throw err(400, 'Kelas belum ditentukan.')
  const ta = tahunAktif(ctx.db)
  const { hasilList, ringkas } = rekapKelas(ctx.db, kelasId, ta?.id)
  const list = hasilList.map(({ siswa, hasil }) => {
    const lemah = mapelTerlemah(ctx.db, siswa.id, ta?.id)
    const rekomendasi = rekomendasiUntuk(hasil, lemah?.nama)
    return { siswa, hasil, mapelTerlemah: lemah?.nama || null, rekomendasi }
  })
  return { ringkas, list, kelasId, tahunAjaran: ta?.nama }
})

route('GET', '/guru/siswa', ['wali_kelas', 'admin'], (ctx) => {
  const kelasId = guruKelasId(ctx)
  if (!kelasId) throw err(400, 'Kelas belum ditentukan.')
  const ta = tahunAktif(ctx.db)
  const list = ctx.db.siswa
    .filter((s) => s.kelasId === kelasId)
    .sort((a, b) => a.nomorAbsen - b.nomorAbsen)
    .map((siswa) => ({ siswa, skor: hitungSkorSiswa(ctx.db, siswa.id, ta?.id) }))
  return { list }
})

route('GET', '/guru/siswa/:id', ['wali_kelas', 'admin'], (ctx) => {
  const kelasId = guruKelasId(ctx)
  const ta = tahunAktif(ctx.db)
  const siswa = ctx.db.siswa.find((s) => s.id === Number(ctx.params.id))
  if (!siswa) throw err(404, 'Siswa tidak ditemukan.')
  if (kelasId && siswa.kelasId !== kelasId) throw err(403, 'Siswa di luar kelas Anda.')

  const skor = hitungSkorSiswa(ctx.db, siswa.id, ta?.id)
  const lemah = mapelTerlemah(ctx.db, siswa.id, ta?.id)
  const rekomendasi = rekomendasiUntuk(skor, lemah?.nama)
  const nilai = ctx.db.nilai
    .filter((n) => n.siswaId === siswa.id && n.tahunAjaranId === ta?.id)
    .map(nilaiWithMapel.bind(null, ctx.db))
    .sort(sortDesc)
  const kehadiran = ctx.db.kehadiran.filter((k) => k.siswaId === siswa.id && k.tahunAjaranId === ta?.id)
  const sikap = ctx.db.sikap.filter((s) => s.siswaId === siswa.id && s.tahunAjaranId === ta?.id)

  return { siswa: withKelas(ctx.db, siswa), skor, rekomendasi, nilai, kehadiran, sikap }
})

route('PATCH', '/guru/siswa/:id/abk', ['wali_kelas', 'admin'], (ctx) => {
  const siswa = ctx.db.siswa.find((s) => s.id === Number(ctx.params.id))
  if (!siswa) throw err(404, 'Siswa tidak ditemukan.')
  siswa.statusABK = Boolean(ctx.body?.statusABK)
  siswa.catatanABK = ctx.body?.catatanABK ?? siswa.catatanABK
  return { message: 'Status ABK diperbarui.', siswa }
})

route('POST', '/guru/nilai', ['wali_kelas', 'admin'], (ctx) => {
  const { siswaId, mapelId, judul, nilai, tanggal } = ctx.body || {}
  if (!siswaId || !mapelId || !judul || nilai === undefined || nilai === '') {
    throw err(400, 'Siswa, mata pelajaran, judul, dan nilai wajib diisi.')
  }
  const n = Number(nilai)
  if (n < 0 || n > 100) throw err(400, 'Nilai harus antara 0 sampai 100.')

  const ta = tahunAktif(ctx.db)
  const item = stamp(ctx.db, {
    id: nextId(ctx.db, 'nilai'),
    siswaId: Number(siswaId),
    mapelId: Number(mapelId),
    judul: String(judul).trim(),
    nilai: n,
    filePath: null,
    tanggal: tanggal || new Date().toISOString().slice(0, 10),
    tahunAjaranId: ta?.id || null
  })
  ctx.db.nilai.push(item)

  const siswa = ctx.db.siswa.find((s) => s.id === Number(siswaId))
  const ortu = siswa ? ctx.db.user.find((u) => u.role === 'orang_tua' && u.siswaId === siswa.id) : null
  if (ortu) {
    kirimNotifikasiInApp(ctx.db, ortu.id, {
      judul: 'Nilai baru',
      pesan: `Nilai ${item.judul} pada ${mapelNama(ctx.db, item.mapelId)} sudah keluar.`,
      tipe: 'nilai',
      link: `${window.location.origin}/orangtua`
    })
  }

  return { message: 'Nilai berhasil disimpan dan notifikasi dikirim ke orang tua.', item }
})

route('GET', '/guru/nilai/mapel', ['wali_kelas', 'admin'], (ctx) => {
  const kelasId = Number(ctx.query.kelasId || guruKelasId(ctx))
  const ta = tahunAktif(ctx.db)
  const list = ctx.db.siswa
    .filter((s) => s.kelasId === kelasId)
    .sort((a, b) => a.nomorAbsen - b.nomorAbsen)
    .map((siswa) => ({
      siswa,
      nilai: ctx.db.nilai
        .filter((n) => n.siswaId === siswa.id && n.mapelId === Number(ctx.query.mapelId) && n.tahunAjaranId === ta?.id)
        .map(nilaiWithMapel.bind(null, ctx.db))
        .sort(sortDesc)
    }))
  return { list }
})

route('GET', '/guru/nilai', ['wali_kelas', 'admin'], (ctx) => {
  const kelasId = guruKelasId(ctx)
  const ta = tahunAktif(ctx.db)
  const list = ctx.db.siswa
    .filter((s) => s.kelasId === kelasId)
    .map((siswa) => ({
      siswa,
      nilai: ctx.db.nilai
        .filter((n) => n.siswaId === siswa.id && n.tahunAjaranId === ta?.id)
        .map(nilaiWithMapel.bind(null, ctx.db))
        .sort(sortDesc)
    }))
  return { list }
})

route('POST', '/guru/kehadiran', ['wali_kelas', 'admin'], (ctx) => {
  const { tanggal, daftar } = ctx.body || {}
  if (!tanggal || !Array.isArray(daftar)) throw err(400, 'Tanggal dan daftar kehadiran wajib diisi.')
  const ta = tahunAktif(ctx.db)
  const valid = ['hadir', 'izin', 'sakit', 'alpa']
  let tersimpan = 0
  for (const item of daftar) {
    if (!item.siswaId || !valid.includes(item.status)) continue
    let row = ctx.db.kehadiran.find((k) => k.siswaId === Number(item.siswaId) && k.tanggal === tanggal)
    if (!row) {
      row = stamp(ctx.db, {
        id: nextId(ctx.db, 'kehadiran'),
        siswaId: Number(item.siswaId),
        tanggal,
        status: item.status,
        keterangan: item.keterangan || null,
        tahunAjaranId: ta?.id || null
      })
      ctx.db.kehadiran.push(row)
    } else {
      row.status = item.status
      row.keterangan = item.keterangan || null
    }
    tersimpan++
  }
  return { message: `${tersimpan} catatan kehadiran disimpan.` }
})

route('GET', '/guru/kehadiran', ['wali_kelas', 'admin'], (ctx) => {
  const kelasId = Number(ctx.query.kelasId || guruKelasId(ctx))
  const list = ctx.db.siswa
    .filter((s) => s.kelasId === kelasId)
    .sort((a, b) => a.nomorAbsen - b.nomorAbsen)
    .map((siswa) => {
      const k = ctx.query.tanggal
        ? ctx.db.kehadiran.find((x) => x.siswaId === siswa.id && x.tanggal === ctx.query.tanggal)
        : null
      return { siswa, kehadiran: k || null }
    })
  return { list }
})

route('POST', '/guru/sikap', ['wali_kelas', 'admin'], (ctx) => {
  const { daftar } = ctx.body || {}
  if (!Array.isArray(daftar)) throw err(400, 'Data sikap wajib diisi.')
  const ta = tahunAktif(ctx.db)
  const valid = [1, 2, 3, 4]
  let tersimpan = 0
  for (const item of daftar) {
    if (!item.siswaId || !valid.includes(Number(item.nilai))) continue
    ctx.db.sikap.push(
      stamp(ctx.db, {
        id: nextId(ctx.db, 'sikap'),
        siswaId: Number(item.siswaId),
        jenis: item.jenis === 'sosial' ? 'sosial' : 'spiritual',
        nilai: Number(item.nilai),
        catatan: item.catatan || null,
        tanggal: item.tanggal || new Date().toISOString().slice(0, 10),
        tahunAjaranId: ta?.id || null
      })
    )
    tersimpan++
  }
  return { message: `${tersimpan} penilaian sikap disimpan.` }
})

route('GET', '/guru/sikap/:siswaId', ['wali_kelas', 'admin'], (ctx) => {
  const ta = tahunAktif(ctx.db)
  const list = ctx.db.sikap
    .filter((s) => s.siswaId === Number(ctx.params.siswaId) && s.tahunAjaranId === ta?.id)
    .sort(sortDesc)
  return { list }
})

route('GET', '/guru/mapel', ['wali_kelas', 'admin'], (ctx) => {
  const list = ctx.db.mapel.slice().sort((a, b) => a.nama.localeCompare(b.nama))
  return { list }
})

route('GET', '/guru/kelas', ['wali_kelas', 'admin'], (ctx) => {
  return listKelasHandler(ctx)
})

route('GET', '/guru/suggest-username', ['wali_kelas', 'admin'], (ctx) => {
  const { tahun, absen } = ctx.query
  if (!tahun || !absen) return { username: null }
  return { username: `${tahun}${String(absen).padStart(3, '0')}` }
})

route('GET', '/guru/monitoring', ['wali_kelas', 'admin'], (ctx) => {
  const kelasId = guruKelasId(ctx)
  if (!kelasId) throw err(400, 'Kelas belum ditentukan.')
  const ta = tahunAktif(ctx.db)
  const list = ctx.db.siswa
    .filter((s) => s.kelasId === kelasId)
    .sort((a, b) => a.nomorAbsen - b.nomorAbsen)
    .map((siswa) => {
      const skor = hitungSkorSiswa(ctx.db, siswa.id, ta?.id)
      const hadirRows = ctx.db.kehadiran.filter((k) => k.siswaId === siswa.id && k.tahunAjaranId === ta?.id)
      const ringkasKehadiran = { hadir: 0, izin: 0, sakit: 0, alpa: 0 }
      hadirRows.forEach((k) => {
        if (k.status in ringkasKehadiran) ringkasKehadiran[k.status]++
      })
      const jumlahNilai = ctx.db.nilai.filter((n) => n.siswaId === siswa.id && n.tahunAjaranId === ta?.id).length
      const lemah = mapelTerlemah(ctx.db, siswa.id, ta?.id)
      const rekomendasi = rekomendasiUntuk(skor, lemah?.nama)
      return {
        siswa,
        skor,
        kehadiran: { ...ringkasKehadiran, total: hadirRows.length },
        jumlahNilai,
        mapelTerlemah: lemah?.nama || null,
        rekomendasi
      }
    })
  return { list, tahunAjaran: ta?.nama || null, kelasId }
})

// ---------------------------------------------------------------------------
// Kepala Sekolah
// ---------------------------------------------------------------------------

route('GET', '/kepsek/ringkasan', ['kepala_sekolah', 'admin'], (ctx) => {
  const ta = tahunAktif(ctx.db)
  const kelasList = ctx.db.kelas.slice().sort((a, b) => a.tingkat - b.tingkat || a.nama.localeCompare(b.nama))
  const perKelas = []
  const total = { aman: 0, perhatian: 0, berisiko: 0, abk: 0, siswa: 0 }
  for (const kelas of kelasList) {
    const { ringkas } = rekapKelas(ctx.db, kelas.id, ta?.id)
    perKelas.push({ kelas: { id: kelas.id, nama: kelas.nama, tingkat: kelas.tingkat, waliKelas: kelas.waliKelas }, ...ringkas })
    total.aman += ringkas.aman
    total.perhatian += ringkas.perhatian
    total.berisiko += ringkas.berisiko
    total.abk += ringkas.abk
    total.siswa += ringkas.total
  }
  return { perKelas, total, tahunAjaran: ta?.nama || null }
})

route('GET', '/kepsek/siswa/:id', ['kepala_sekolah', 'admin'], (ctx) => {
  const siswa = ctx.db.siswa.find((s) => s.id === Number(ctx.params.id))
  if (!siswa) throw err(404, 'Siswa tidak ditemukan.')
  const ta = tahunAktif(ctx.db)
  const skor = hitungSkorSiswa(ctx.db, siswa.id, ta?.id)
  const lemah = mapelTerlemah(ctx.db, siswa.id, ta?.id)
  const rekomendasi = rekomendasiUntuk(skor, lemah?.nama)
  return { siswa: withKelas(ctx.db, siswa), skor, mapelTerlemah: lemah?.nama || null, rekomendasi }
})

route('GET', '/kepsek/rapor/:siswaId', ['kepala_sekolah', 'admin'], (ctx) => {
  const rapor = susunRapor(ctx.db, { siswaId: Number(ctx.params.siswaId) })
  if (!rapor) throw err(404, 'Siswa tidak ditemukan.')
  return { rapor }
})

route('GET', '/kepsek/siswa-risiko', ['kepala_sekolah', 'admin'], (ctx) => {
  const ta = tahunAktif(ctx.db)
  const { kategori = 'berisiko', kelasId } = ctx.query
  const kelasList = kelasId
    ? ctx.db.kelas.filter((k) => k.id === Number(kelasId))
    : ctx.db.kelas.slice().sort((a, b) => a.tingkat - b.tingkat)
  const hasil = []
  for (const kelas of kelasList) {
    const { hasilList } = rekapKelas(ctx.db, kelas.id, ta?.id)
    for (const { siswa, hasil: skor } of hasilList) {
      if (skor.kategori.kode === kategori) {
        const lemah = mapelTerlemah(ctx.db, siswa.id, ta?.id)
        hasil.push({ siswa, skor, mapelTerlemah: lemah?.nama || null })
      }
    }
  }
  return { list: hasil, kategori }
})

route('GET', '/kepsek/kelas/:kelasId', ['kepala_sekolah', 'admin'], (ctx) => {
  const kelas = ctx.db.kelas.find((k) => k.id === Number(ctx.params.kelasId))
  if (!kelas) throw err(404, 'Kelas tidak ditemukan.')
  const ta = tahunAktif(ctx.db)
  const { hasilList, ringkas } = rekapKelas(ctx.db, kelas.id, ta?.id)
  const list = hasilList.map(({ siswa, hasil: skor }) => {
    const lemah = mapelTerlemah(ctx.db, siswa.id, ta?.id)
    const rekomendasi = rekomendasiUntuk(skor, lemah?.nama)
    return { siswa, skor, mapelTerlemah: lemah?.nama || null, rekomendasi }
  })
  return { kelas, ringkas, list, tahunAjaran: ta?.nama || null }
})

function siswaSnapshot(db, siswa, skor, mapelTerlemah) {
  return {
    siswa: {
      id: siswa.id,
      nisn: siswa.nisn,
      nama: siswa.nama,
      nomorAbsen: siswa.nomorAbsen,
      statusABK: siswa.statusABK,
      kelas: siswa.kelas ? { id: siswa.kelas.id, nama: siswa.kelas.nama } : null
    },
    skor,
    mapelTerlemah
  }
}

route('POST', '/kepsek/laporan', ['kepala_sekolah', 'admin'], (ctx) => {
  const { judul, kelasId, kategori, tanggalMulai, tanggalAkhir } = ctx.body || {}
  const ta = tahunAktif(ctx.db)
  const rentang = tanggalMulai || tanggalAkhir ? { mulai: tanggalMulai || null, akhir: tanggalAkhir || null } : null

  const kelasList = kelasId
    ? ctx.db.kelas.filter((k) => k.id === Number(kelasId))
    : ctx.db.kelas.slice().sort((a, b) => a.tingkat - b.tingkat || a.nama.localeCompare(b.nama))
  if (!kelasList.length) throw err(400, 'Kelas tidak ditemukan.')

  const snapshot = []
  for (const kelas of kelasList) {
    const siswaList = ctx.db.siswa.filter((s) => s.kelasId === kelas.id).sort((a, b) => a.nomorAbsen - b.nomorAbsen)
    for (const siswa of siswaList) {
      const skor = hitungSkorSiswa(ctx.db, siswa.id, ta?.id, null, rentang)
      if (kategori && skor.kategori.kode !== kategori) continue
      const lemah = mapelTerlemah(ctx.db, siswa.id, ta?.id, rentang)
      snapshot.push(siswaSnapshot(ctx.db, { ...siswa, kelas }, skor, lemah?.nama || null))
    }
  }

  const labelKelas = kelasList.length === 1 ? kelasList[0].nama : `${kelasList.length} kelas`
  const labelKategori = kategori
    ? { aman: 'Baik/Aman', perhatian: 'Perlu Perhatian', berisiko: 'Berisiko', abk: 'ABK' }[kategori] || kategori
    : 'Semua Kondisi'
  const labelPeriode = rentang ? `${tanggalMulai || '…'} s/d ${tanggalAkhir || '…'}` : 'Seluruh Periode'
  const judulLaporan = judul?.trim() || `Laporan Siswa ${labelKategori} - ${labelKelas} (${labelPeriode})`

  const laporan = stamp(ctx.db, {
    id: nextId(ctx.db, 'laporan'),
    judul: judulLaporan,
    kelasId: kelasId ? Number(kelasId) : null,
    kelasNama: labelKelas,
    kategori: kategori || null,
    tanggalMulai: tanggalMulai || null,
    tanggalAkhir: tanggalAkhir || null,
    jumlah: snapshot.length,
    isi: JSON.stringify(snapshot),
    userId: ctx.user.id
  })
  ctx.db.laporan.unshift(laporan)

  return { laporan, list: snapshot }
})

route('GET', '/kepsek/laporan', ['kepala_sekolah', 'admin'], (ctx) => {
  const list = ctx.db.laporan
    .slice()
    .sort(sortDesc)
    .map((l) => {
      const pembuat = ctx.db.user.find((u) => u.id === l.userId)
      return { ...l, dibuatOleh: pembuat ? { id: pembuat.id, name: pembuat.name } : null }
    })
  return { list }
})

route('GET', '/kepsek/laporan/:id', ['kepala_sekolah', 'admin'], (ctx) => {
  const laporan = ctx.db.laporan.find((l) => l.id === Number(ctx.params.id))
  if (!laporan) throw err(404, 'Laporan tidak ditemukan.')
  let isi = []
  try {
    isi = JSON.parse(laporan.isi)
  } catch {}
  return { laporan, list: isi }
})

route('DELETE', '/kepsek/laporan/:id', ['kepala_sekolah', 'admin'], (ctx) => {
  const idx = ctx.db.laporan.findIndex((l) => l.id === Number(ctx.params.id))
  if (idx === -1) throw err(404, 'Laporan tidak ditemukan.')
  ctx.db.laporan.splice(idx, 1)
  return { message: 'Laporan berhasil dihapus.' }
})

// ---------------------------------------------------------------------------
// Orang Tua
// ---------------------------------------------------------------------------

route('GET', '/ortu/profil', ['orang_tua'], (ctx) => {
  const siswa = ortuSiswa(ctx.db, ctx.user)
  const ta = tahunAktif(ctx.db)
  return { siswa, tahunAjaran: ta?.nama || null }
})

route('GET', '/ortu/dashboard', ['orang_tua'], (ctx) => {
  const siswa = ortuSiswa(ctx.db, ctx.user)
  if (!siswa) throw err(404, 'Data siswa belum tertaut ke akun ini. Hubungi admin.')
  const ta = tahunAktif(ctx.db)
  const skor = hitungSkorSiswa(ctx.db, siswa.id, ta?.id)
  const lemah = mapelTerlemah(ctx.db, siswa.id, ta?.id)
  const rekomendasi = rekomendasiUntuk(skor, lemah?.nama)

  const nilai = ctx.db.nilai
    .filter((n) => n.siswaId === siswa.id && n.tahunAjaranId === ta?.id)
    .map(nilaiWithMapel.bind(null, ctx.db))
    .sort(sortDesc)
    .slice(0, 30)
  const kehadiran = ctx.db.kehadiran.filter((k) => k.siswaId === siswa.id && k.tahunAjaranId === ta?.id)
  const ringkas = { hadir: 0, izin: 0, sakit: 0, alpa: 0 }
  kehadiran.forEach((k) => {
    if (ringkas[k.status] !== undefined) ringkas[k.status]++
  })
  const sikap = ctx.db.sikap
    .filter((s) => s.siswaId === siswa.id && s.tahunAjaranId === ta?.id)
    .sort(sortDesc)

  return {
    siswa,
    tahunAjaran: ta?.nama || null,
    skor,
    mapelTerlemah: lemah?.nama || null,
    rekomendasi,
    nilai,
    kehadiran,
    ringkasKehadiran: ringkas,
    sikap
  }
})

route('GET', '/ortu/rekap-nilai', ['orang_tua'], (ctx) => {
  const siswaId = ctx.user.siswaId
  if (!siswaId) throw err(400, 'Akun belum tertaut siswa.')
  const ta = tahunAktif(ctx.db)
  const mapel = ctx.db.mapel.slice().sort((a, b) => a.nama.localeCompare(b.nama))
  const rekap = []
  for (const m of mapel) {
    const nilai = ctx.db.nilai
      .filter((n) => n.siswaId === Number(siswaId) && n.mapelId === m.id && n.tahunAjaranId === ta?.id)
      .map(nilaiWithMapel.bind(null, ctx.db))
      .sort(sortDesc)
    if (!nilai.length) continue
    const rata = nilai.reduce((a, b) => a + Number(b.nilai), 0) / nilai.length
    rekap.push({ mapel: m.nama, daftar: nilai, rata: Math.round(rata * 10) / 10 })
  }
  return { rekap }
})

route('GET', '/ortu/kehadiran', ['orang_tua'], (ctx) => {
  const siswaId = ctx.user.siswaId
  if (!siswaId) throw err(400, 'Akun belum tertaut siswa.')
  const ta = tahunAktif(ctx.db)
  const list = ctx.db.kehadiran
    .filter((k) => k.siswaId === Number(siswaId) && k.tahunAjaranId === ta?.id)
    .slice()
    .sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal)))
  const ringkas = { hadir: 0, izin: 0, sakit: 0, alpa: 0 }
  list.forEach((k) => {
    if (ringkas[k.status] !== undefined) ringkas[k.status]++
  })
  return { ringkas, list }
})

route('GET', '/ortu/sikap', ['orang_tua'], (ctx) => {
  const siswaId = ctx.user.siswaId
  if (!siswaId) throw err(400, 'Akun belum tertaut siswa.')
  const ta = tahunAktif(ctx.db)
  const list = ctx.db.sikap
    .filter((s) => s.siswaId === Number(siswaId) && s.tahunAjaranId === ta?.id)
    .slice()
    .sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal)) || sortDesc(a, b))
  const ringkas = { spiritual: { jumlah: 0, total: 0 }, sosial: { jumlah: 0, total: 0 } }
  list.forEach((s) => {
    if (ringkas[s.jenis]) {
      ringkas[s.jenis].jumlah++
      ringkas[s.jenis].total += Number(s.nilai)
    }
  })
  return { ringkas, list }
})

route('GET', '/ortu/rapor', ['orang_tua'], (ctx) => {
  const siswaId = ctx.user.siswaId
  if (!siswaId) throw err(400, 'Akun belum tertaut siswa.')
  const rapor = susunRapor(ctx.db, { siswaId })
  if (!rapor) throw err(404, 'Data siswa tidak ditemukan.')
  return { rapor }
})

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

function listKelasHandler(ctx) {
  const list = ctx.db.kelas
    .slice()
    .sort((a, b) => a.tingkat - b.tingkat || a.nama.localeCompare(b.nama))
    .map((k) => ({ ...k, siswaCount: ctx.db.siswa.filter((s) => s.kelasId === k.id).length }))
  return { list }
}

route('GET', '/admin/ringkasan', ['admin'], (ctx) => ({
  siswa: ctx.db.siswa.length,
  kelas: ctx.db.kelas.length,
  akun: ctx.db.user.length,
  mapel: ctx.db.mapel.length,
  artikel: ctx.db.artikel.length
}))

// --- Kelas ---
route('GET', '/admin/kelas', ['admin'], listKelasHandler)

route('POST', '/admin/kelas', ['admin'], (ctx) => {
  const { nama, tingkat, waliKelas } = ctx.body || {}
  const item = stamp(ctx.db, { id: nextId(ctx.db, 'kelas'), nama, tingkat, waliKelas })
  ctx.db.kelas.push(item)
  return { message: 'Kelas ditambahkan.', item }
})

route('PUT', '/admin/kelas/:id', ['admin'], (ctx) => {
  const item = ctx.db.kelas.find((k) => k.id === Number(ctx.params.id))
  if (!item) throw err(404, 'Kelas tidak ditemukan.')
  const { nama, tingkat, waliKelas } = ctx.body || {}
  Object.assign(item, { nama, tingkat, waliKelas })
  item.updatedAt = new Date().toISOString()
  return { message: 'Kelas diperbarui.', item }
})

route('DELETE', '/admin/kelas/:id', ['admin'], (ctx) => {
  const idx = ctx.db.kelas.findIndex((k) => k.id === Number(ctx.params.id))
  if (idx === -1) throw err(404, 'Kelas tidak ditemukan.')
  ctx.db.kelas.splice(idx, 1)
  return { message: 'Kelas dihapus.' }
})

// --- Tahun Ajaran ---
route('GET', '/admin/tahun-ajaran', ['admin'], (ctx) => ({
  list: ctx.db.tahunAjaran.slice().sort((a, b) => b.id - a.id)
}))

route('POST', '/admin/tahun-ajaran', ['admin'], (ctx) => {
  const { nama } = ctx.body || {}
  const item = stamp(ctx.db, { id: nextId(ctx.db, 'tahunAjaran'), nama, isActive: false })
  ctx.db.tahunAjaran.push(item)
  return { message: 'Tahun ajaran ditambahkan.', item }
})

route('PATCH', '/admin/tahun-ajaran/:id/aktif', ['admin'], (ctx) => {
  ctx.db.tahunAjaran.forEach((t) => (t.isActive = false))
  const item = ctx.db.tahunAjaran.find((t) => t.id === Number(ctx.params.id))
  if (!item) throw err(404, 'Tahun ajaran tidak ditemukan.')
  item.isActive = true
  return { message: 'Tahun ajaran aktif diperbarui.', item }
})

route('DELETE', '/admin/tahun-ajaran/:id', ['admin'], (ctx) => {
  const idx = ctx.db.tahunAjaran.findIndex((t) => t.id === Number(ctx.params.id))
  if (idx === -1) throw err(404, 'Tahun ajaran tidak ditemukan.')
  ctx.db.tahunAjaran.splice(idx, 1)
  return { message: 'Tahun ajaran dihapus.' }
})

// --- Mapel ---
route('GET', '/admin/mapel', ['admin'], (ctx) => ({
  list: ctx.db.mapel.slice().sort((a, b) => a.nama.localeCompare(b.nama))
}))

route('POST', '/admin/mapel', ['admin'], (ctx) => {
  const { nama } = ctx.body || {}
  if (ctx.db.mapel.some((m) => m.nama === nama)) throw err(400, 'Data sudah ada (tidak boleh duplikat).')
  const item = stamp(ctx.db, { id: nextId(ctx.db, 'mapel'), nama })
  ctx.db.mapel.push(item)
  return { message: 'Mata pelajaran ditambahkan.', item }
})

route('PUT', '/admin/mapel/:id', ['admin'], (ctx) => {
  const item = ctx.db.mapel.find((m) => m.id === Number(ctx.params.id))
  if (!item) throw err(404, 'Mata pelajaran tidak ditemukan.')
  const { nama } = ctx.body || {}
  Object.assign(item, { nama })
  item.updatedAt = new Date().toISOString()
  return { message: 'Mata pelajaran diperbarui.', item }
})

route('DELETE', '/admin/mapel/:id', ['admin'], (ctx) => {
  const idx = ctx.db.mapel.findIndex((m) => m.id === Number(ctx.params.id))
  if (idx === -1) throw err(404, 'Mata pelajaran tidak ditemukan.')
  ctx.db.mapel.splice(idx, 1)
  return { message: 'Mata pelajaran dihapus.' }
})

// --- Siswa ---
route('GET', '/admin/siswa', ['admin'], (ctx) => {
  const { kelasId, q, tahunAjaranId, page = 1, limit = 25 } = ctx.query
  let rows = ctx.db.siswa.slice()
  if (kelasId) rows = rows.filter((s) => s.kelasId === Number(kelasId))
  if (tahunAjaranId) rows = rows.filter((s) => s.tahunAjaranId === Number(tahunAjaranId))
  if (q) rows = rows.filter((s) => (s.nama || '').toLowerCase().includes(String(q).toLowerCase()))
  rows.sort((a, b) => a.nama.localeCompare(b.nama))

  const total = rows.length
  const l = Number(limit)
  const offset = (Number(page) - 1) * l
  const list = rows.slice(offset, offset + l).map((s) => withTA(ctx.db, s))
  return { list, total, page: Number(page), pages: Math.ceil(total / l) }
})

route('POST', '/admin/siswa', ['admin'], (ctx) => {
  const body = ctx.body || {}
  if (ctx.db.siswa.some((s) => s.nisn === body.nisn)) throw err(400, 'Data sudah ada (tidak boleh duplikat).')
  const item = stamp(ctx.db, {
    id: nextId(ctx.db, 'siswa'),
    nisn: body.nisn,
    nama: body.nama,
    jenisKelamin: body.jenisKelamin || 'L',
    tanggalLahir: body.tanggalLahir || null,
    tahunAngkatan: body.tahunAngkatan || null,
    nomorAbsen: body.nomorAbsen != null && body.nomorAbsen !== '' ? Number(body.nomorAbsen) : null,
    statusABK: Boolean(body.statusABK),
    catatanABK: body.catatanABK || null,
    kelasId: body.kelasId ? Number(body.kelasId) : null,
    tahunAjaranId: body.tahunAjaranId ? Number(body.tahunAjaranId) : null
  })
  ctx.db.siswa.push(item)
  return { message: 'Siswa ditambahkan.', item }
})

route('GET', '/admin/siswa/:id', ['admin'], (ctx) => {
  const siswa = ctx.db.siswa.find((s) => s.id === Number(ctx.params.id))
  if (!siswa) throw err(404, 'Siswa tidak ditemukan.')
  return { siswa: withTA(ctx.db, siswa) }
})

route('PUT', '/admin/siswa/:id', ['admin'], (ctx) => {
  const item = ctx.db.siswa.find((s) => s.id === Number(ctx.params.id))
  if (!item) throw err(404, 'Siswa tidak ditemukan.')
  const body = ctx.body || {}
  if (body.nisn && ctx.db.siswa.some((s) => s.nisn === body.nisn && s.id !== item.id)) {
    throw err(400, 'Data sudah ada (tidak boleh duplikat).')
  }
  Object.keys(body).forEach((k) => {
    if (k !== 'id' && k !== 'open' && k !== 'createdAt') item[k] = body[k]
  })
  item.updatedAt = new Date().toISOString()
  return { message: 'Siswa diperbarui.', item }
})

route('DELETE', '/admin/siswa/:id', ['admin'], (ctx) => {
  const idx = ctx.db.siswa.findIndex((s) => s.id === Number(ctx.params.id))
  if (idx === -1) throw err(404, 'Siswa tidak ditemukan.')
  const id = ctx.db.siswa[idx].id
  ctx.db.siswa.splice(idx, 1)
  ctx.db.nilai = ctx.db.nilai.filter((n) => n.siswaId !== id)
  ctx.db.kehadiran = ctx.db.kehadiran.filter((k) => k.siswaId !== id)
  ctx.db.sikap = ctx.db.sikap.filter((s) => s.siswaId !== id)
  return { message: 'Siswa dihapus.' }
})

// --- Akun ---
route('GET', '/admin/akun/opsi-siswa', ['admin'], (ctx) => {
  const list = ctx.db.siswa
    .slice()
    .sort((a, b) => a.nama.localeCompare(b.nama))
    .map((s) => ({ ...s, kelas: kelasById(ctx.db, s.kelasId) }))
  return { list }
})

route('GET', '/admin/akun', ['admin'], (ctx) => {
  const { role, q, page = 1, limit = 25 } = ctx.query
  let rows = ctx.db.user.slice()
  if (role) rows = rows.filter((u) => u.role === role)
  if (q) {
    const s = String(q).toLowerCase()
    rows = rows.filter((u) => (u.name || '').toLowerCase().includes(s) || (u.username || '').toLowerCase().includes(s))
  }
  rows.sort(sortDesc)
  const total = rows.length
  const l = Number(limit)
  const offset = (Number(page) - 1) * l
  const list = rows.slice(offset, offset + l).map((u) => ({
    id: u.id,
    username: u.username,
    role: u.role,
    roleLabel: LABEL_ROLE[u.role],
    name: u.name,
    phone: u.phone,
    email: u.email,
    active: u.active,
    mustChangePassword: u.mustChangePassword,
    kelasId: u.kelasId || null,
    siswaId: u.siswaId || null,
    kelas: u.kelasId ? kelasById(ctx.db, u.kelasId)?.nama || null : null,
    siswa: u.siswaId ? ctx.db.siswa.find((s) => s.id === u.siswaId)?.nama || null : null,
    createdAt: u.createdAt
  }))
  return { list, total, page: Number(page), pages: Math.ceil(total / l) }
})

route('POST', '/admin/akun', ['admin'], (ctx) => {
  const { username, password, name, role, phone, email, kelasId, siswaId } = ctx.body || {}
  if (!username || !name || !role) throw err(400, 'Username, nama, dan role wajib diisi.')
  if (ctx.db.user.some((u) => u.username === username)) throw err(400, 'Username sudah digunakan.')

  let passwordAwal = 'password123'
  if (role === 'orang_tua' && siswaId) {
    const siswa = ctx.db.siswa.find((s) => s.id === Number(siswaId))
    if (siswa?.tanggalLahir) passwordAwal = siswa.tanggalLahir.replaceAll('-', '')
  }

  const user = stamp(ctx.db, {
    id: nextId(ctx.db, 'user'),
    username,
    password: password || passwordAwal,
    name,
    role,
    phone: phone || null,
    email: email || null,
    photo: null,
    kelasId: kelasId ? Number(kelasId) : null,
    siswaId: siswaId ? Number(siswaId) : null,
    active: true,
    mustChangePassword: role === 'orang_tua'
  })
  ctx.db.user.push(user)

  return {
    message: 'Akun dibuat.',
    user: { id: user.id, username: user.username, role: user.role, mustChangePassword: user.mustChangePassword },
    passwordAwal: role === 'orang_tua' ? passwordAwal : password || passwordAwal
  }
})

route('PUT', '/admin/akun/:id', ['admin'], (ctx) => {
  const user = ctx.db.user.find((u) => u.id === Number(ctx.params.id))
  if (!user) throw err(404, 'Akun tidak ditemukan.')
  const { name, phone, email, role, kelasId, siswaId, active } = ctx.body || {}
  if (name !== undefined) user.name = name
  if (phone !== undefined) user.phone = phone
  if (email !== undefined) user.email = email
  if (role !== undefined) user.role = role
  if (kelasId !== undefined) user.kelasId = kelasId ? Number(kelasId) : null
  if (siswaId !== undefined) user.siswaId = siswaId ? Number(siswaId) : null
  if (active !== undefined) user.active = Boolean(active)
  user.updatedAt = new Date().toISOString()
  return { message: 'Akun diperbarui.', user }
})

route('POST', '/admin/akun/:id/reset-password', ['admin'], (ctx) => {
  const user = ctx.db.user.find((u) => u.id === Number(ctx.params.id))
  if (!user) throw err(404, 'Akun tidak ditemukan.')
  let passwordBaru = 'password123'
  if (user.role === 'orang_tua' && user.siswaId) {
    const siswa = ctx.db.siswa.find((s) => s.id === user.siswaId)
    if (siswa?.tanggalLahir) passwordBaru = siswa.tanggalLahir.replaceAll('-', '')
  }
  user.password = passwordBaru
  user.mustChangePassword = true
  return { message: 'Password direset ke password awal.', passwordBaru }
})

// --- SPK ---
route('GET', '/admin/spk', ['admin'], (ctx) => ({
  setting: ctx.db.settingSpk[0] || ctx.db.settingSpk[0]
}))

route('PUT', '/admin/spk', ['admin'], (ctx) => {
  const setting = ctx.db.settingSpk[0]
  const bobot = {
    bobotAkademik: ctx.body?.bobotAkademik,
    bobotKehadiran: ctx.body?.bobotKehadiran,
    bobotSikap: ctx.body?.bobotSikap
  }
  for (const [k, v] of Object.entries(bobot)) {
    if (v !== undefined) {
      const n = Number(v)
      if (n < 0 || n > 1) throw err(400, `Bobot ${k} harus antara 0 dan 1.`)
      setting[k] = n
    }
  }
  const totalBobot = Number(setting.bobotAkademik) + Number(setting.bobotKehadiran) + Number(setting.bobotSikap)
  if (Math.abs(totalBobot - 1) > 0.001) {
    throw err(400, `Jumlah bobot harus 1. Saat ini ${totalBobot.toFixed(2)}.`)
  }
  const interval = {
    intervalBaikBawah: ctx.body?.intervalBaikBawah,
    intervalPerhatianBawah: ctx.body?.intervalPerhatianBawah,
    intervalBerisikoBawah: ctx.body?.intervalBerisikoBawah
  }
  for (const [k, v] of Object.entries(interval)) {
    if (v !== undefined) setting[k] = Number(v)
  }
  setting.updatedAt = new Date().toISOString()
  return { message: 'Pengaturan SPK disimpan.', setting }
})
