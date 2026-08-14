import { generateSeed } from './seed'

const DB_KEY = 'sd4-db'
const DB_VERSION = 1

let db = null

function canStorage() {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem
  } catch {
    return false
  }
}

function save() {
  if (!canStorage()) return
  try {
    localStorage.setItem(DB_KEY, JSON.stringify({ v: DB_VERSION, db }))
  } catch {
    // localStorage penuh (mis. gambar artikel base64 terlalu besar) — abaikan
  }
}

export function getDb() {
  if (!db) {
    if (canStorage()) {
      try {
        const raw = localStorage.getItem(DB_KEY)
        if (raw) {
          const parsed = JSON.parse(raw)
          if (parsed && parsed.v === DB_VERSION && parsed.db) {
            db = parsed.db
            return db
          }
        }
      } catch {
        // data korup — reseed
      }
    }
    db = generateSeed()
    save()
  }
  return db
}

export function resetDb() {
  db = null
  if (canStorage()) {
    try {
      localStorage.removeItem(DB_KEY)
    } catch {}
  }
  getDb()
}

export function persistDb() {
  save()
}

export function nextId(db, col) {
  db.seq[col] = (db.seq[col] || 0) + 1
  return db.seq[col]
}

export function stamp(db, row) {
  const now = new Date().toISOString()
  if (!row.createdAt) row.createdAt = now
  row.updatedAt = now
  return row
}
