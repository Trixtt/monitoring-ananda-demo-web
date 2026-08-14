import { hitungSkorSiswa, mapelTerlemah, rekomendasiUntuk } from './spk'

export function susunRapor(db, { siswaId, tahunAjaranId }) {
  const siswa = db.siswa.find((x) => x.id === Number(siswaId))
  if (!siswa) return null

  const ta = tahunAjaranId
    ? db.tahunAjaran.find((t) => t.id === Number(tahunAjaranId))
    : db.tahunAjaran.find((t) => t.isActive) || null

  const kelas = db.kelas.find((k) => k.id === siswa.kelasId) || null

  const nilaiRows = db.nilai
    .filter((n) => n.siswaId === Number(siswaId) && n.tahunAjaranId === ta?.id)
    .slice()
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
  const kehadiranRows = db.kehadiran.filter((k) => k.siswaId === Number(siswaId) && k.tahunAjaranId === ta?.id)
  const sikapRows = db.sikap.filter((s) => s.siswaId === Number(siswaId) && s.tahunAjaranId === ta?.id)

  const perMapel = {}
  for (const n of nilaiRows) {
    const m = db.mapel.find((x) => x.id === n.mapelId)
    const nama = m?.nama || 'Tanpa Mapel'
    perMapel[nama] = perMapel[nama] || []
    perMapel[nama].push(Number(n.nilai))
  }
  const rekapNilai = Object.entries(perMapel)
    .map(([mapel, vals]) => ({
      mapel,
      jumlah: vals.length,
      rata: Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10
    }))
    .sort((a, b) => a.mapel.localeCompare(b.mapel))

  const ringkasKehadiran = { hadir: 0, izin: 0, sakit: 0, alpa: 0 }
  kehadiranRows.forEach((k) => {
    if (k.status in ringkasKehadiran) ringkasKehadiran[k.status]++
  })
  const totalHari = kehadiranRows.length
  const persenHadir = totalHari ? Math.round((ringkasKehadiran.hadir / totalHari) * 1000) / 10 : null

  const agregatSikap = { spiritual: { jumlah: 0, total: 0 }, sosial: { jumlah: 0, total: 0 } }
  sikapRows.forEach((s) => {
    if (agregatSikap[s.jenis]) {
      agregatSikap[s.jenis].jumlah++
      agregatSikap[s.jenis].total += Number(s.nilai)
    }
  })
  const ringkasSikap = Object.entries(agregatSikap).map(([jenis, v]) => ({
    jenis,
    jumlah: v.jumlah,
    rata: v.jumlah ? Math.round((v.total / v.jumlah) * 10) / 10 : null
  }))

  const skor = hitungSkorSiswa(db, siswa.id, ta?.id)
  const lemah = mapelTerlemah(db, siswa.id, ta?.id)
  const rekomendasi = rekomendasiUntuk(skor, lemah?.nama)

  return {
    siswa: { ...siswa, kelas },
    tahunAjaran: ta?.nama || null,
    tanggalRapor: new Date().toISOString().slice(0, 10),
    rekapNilai,
    ringkasKehadiran,
    totalHari,
    persenHadir,
    ringkasSikap,
    skor,
    mapelTerlemah: lemah?.nama || null,
    rekomendasi
  }
}
