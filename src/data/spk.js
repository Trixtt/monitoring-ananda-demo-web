export function normalizeSikap(nilaiSkala4) {
  return nilaiSkala4 / 4
}

export function kategoriDariSkor(skor, setting) {
  if (skor >= setting.intervalBaikBawah) return { kode: 'aman', label: 'Baik / Aman' }
  if (skor >= setting.intervalPerhatianBawah) return { kode: 'perhatian', label: 'Perlu Perhatian' }
  return { kode: 'berisiko', label: 'Berisiko / Butuh Tindak Lanjut' }
}

function dalamRentang(tanggal, rentang) {
  if (!rentang) return true
  if (rentang.mulai && tanggal < rentang.mulai) return false
  if (rentang.akhir && tanggal > rentang.akhir) return false
  return true
}

export function hitungSkorSiswa(db, siswaId, tahunAjaranId, setting = null, rentang = null) {
  const s = setting || db.settingSpk[0]
  if (!s) throw new Error('Konfigurasi SPK belum diatur.')

  const siswa = db.siswa.find((x) => x.id === Number(siswaId))
  if (!siswa) throw new Error('Siswa tidak ditemukan.')

  if (siswa.statusABK) {
    return {
      siswaId: Number(siswaId),
      abk: true,
      skor: null,
      skorAkademik: null,
      skorKehadiran: null,
      skorSikap: null,
      kategori: { kode: 'abk', label: 'Anak Berkebutuhan Khusus' }
    }
  }

  const nilaiAngka = db.nilai
    .filter((n) => n.siswaId === Number(siswaId) && n.tahunAjaranId === tahunAjaranId && dalamRentang(n.tanggal, rentang))
    .map((n) => Number(n.nilai))
  const rataNilai = nilaiAngka.length ? nilaiAngka.reduce((a, b) => a + b, 0) / nilaiAngka.length : 0
  const skorAkademik = nilaiAngka.length ? rataNilai / 100 : 0

  const hadirRows = db.kehadiran.filter(
    (k) => k.siswaId === Number(siswaId) && k.tahunAjaranId === tahunAjaranId && dalamRentang(k.tanggal, rentang)
  )
  const total = hadirRows.length
  const jumlahHadir = hadirRows.filter((k) => k.status === 'hadir').length
  const skorKehadiran = total ? jumlahHadir / total : 0

  const sikapAngka = db.sikap
    .filter((x) => x.siswaId === Number(siswaId) && x.tahunAjaranId === tahunAjaranId && dalamRentang(x.tanggal, rentang))
    .map((x) => Number(x.nilai))
  const rataSikap = sikapAngka.length ? sikapAngka.reduce((a, b) => a + b, 0) / sikapAngka.length : 0
  const skorSikap = sikapAngka.length ? rataSikap / 4 : 0

  const skor = skorAkademik * s.bobotAkademik + skorKehadiran * s.bobotKehadiran + skorSikap * s.bobotSikap

  return {
    siswaId: Number(siswaId),
    abk: false,
    skor: Number(skor.toFixed(4)),
    skorAkademik: Number(skorAkademik.toFixed(4)),
    skorKehadiran: Number(skorKehadiran.toFixed(4)),
    skorSikap: Number(skorSikap.toFixed(4)),
    kategori: kategoriDariSkor(skor, s),
    detail: {
      rataNilai: Number(rataNilai.toFixed(2)),
      totalHari: total,
      jumlahHadir,
      rataSikap: Number(rataSikap.toFixed(2))
    }
  }
}

export function rekomendasiUntuk(hasil, mapelTerlemah = null) {
  if (hasil.abk) {
    return {
      tipe: 'abk',
      pesan: 'Dikecualikan dari skoring otomatis SPK. Gunakan pendekatan pembelajaran khusus sesuai catatan ABK siswa.',
      daftar: ['Dikecualikan dari klasifikasi otomatis', 'Terapkan pendekatan pembelajaran sesuai kebutuhan khusus']
    }
  }

  const { skorAkademik, skorKehadiran, skorSikap } = hasil
  const akademikRendah = skorAkademik < 0.65
  const sikapRendah = skorSikap < 0.65
  const kehadiranRendah = skorKehadiran < 0.8

  const daftar = []
  let tipe = 'baik'

  if (kehadiranRendah && !akademikRendah && !sikapRendah) {
    tipe = 'kehadiran'
    daftar.push('Investigasi penyebab ketidakhadiran siswa')
    daftar.push('Lakukan coaching / komunikasi dengan orang tua')
  }

  if (akademikRendah) {
    tipe = 'akademik'
    daftar.push('Berikan les atau bimbingan tambahan')
    if (mapelTerlemah) daftar.push(`Fokus pada mata pelajaran terlemah: ${mapelTerlemah}`)
  }

  if (sikapRendah) {
    tipe = 'sikap'
    daftar.push('Lakukan pendekatan personal / coaching kepada siswa dan orang tua')
    daftar.push('Bina karakter melalui kegiatan kelas dan pembiasaan positif')
  }

  if (!daftar.length) {
    daftar.push('Perkembangan siswa dalam kondisi baik, pertahankan')
  }

  return { tipe, pesan: daftar[0], daftar }
}

export function rekapKelas(db, kelasId, tahunAjaranId) {
  const setting = db.settingSpk[0]
  const siswaList = db.siswa.filter((x) => x.kelasId === Number(kelasId))

  const hasilList = siswaList.map((siswa) => {
    const hasil = hitungSkorSiswa(db, siswa.id, tahunAjaranId, setting)
    return { siswa, hasil }
  })

  const ringkas = { aman: 0, perhatian: 0, berisiko: 0, abk: 0, total: hasilList.length }
  for (const { hasil } of hasilList) {
    if (hasil.kategori.kode in ringkas) ringkas[hasil.kategori.kode]++
  }

  return { hasilList, ringkas }
}

export function mapelTerlemah(db, siswaId, tahunAjaranId, rentang = null) {
  const rows = db.nilai.filter(
    (n) =>
      n.siswaId === Number(siswaId) &&
      n.tahunAjaranId === tahunAjaranId &&
      dalamRentang(n.tanggal, rentang)
  )
  if (!rows.length) return null
  const perMapel = {}
  for (const r of rows) {
    const m = db.mapel.find((x) => x.id === r.mapelId)
    const nama = m?.nama || 'Tanpa mapel'
    perMapel[nama] = perMapel[nama] || []
    perMapel[nama].push(Number(r.nilai))
  }
  const avgs = Object.entries(perMapel).map(([nama, vals]) => ({
    nama,
    rata: vals.reduce((a, b) => a + b, 0) / vals.length
  }))
  avgs.sort((a, b) => a.rata - b.rata)
  return avgs[0]
}
