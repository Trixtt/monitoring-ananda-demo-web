import { nextId, stamp } from './db'

export function kirimNotifikasiInApp(db, userId, payload) {
  const notif = stamp(db, {
    id: nextId(db, 'notifikasi'),
    userId,
    judul: payload.judul,
    pesan: payload.pesan,
    tipe: payload.tipe || 'sistem',
    link: payload.link || null,
    isRead: false
  })
  db.notifikasi.unshift(notif)
  return notif
}
