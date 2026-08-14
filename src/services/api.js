import { handleRequest } from './mockApi'

const DELAY_MIN = 120
const DELAY_MAX = 380

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function toPath(url) {
  let u = String(url || '')
  if (u.startsWith('/api')) u = u.slice(4)
  if (!u.startsWith('/')) u = '/' + u
  return u
}

function splitQuery(url) {
  const idx = url.indexOf('?')
  if (idx === -1) return [url, {}]
  const query = {}
  new URLSearchParams(url.slice(idx + 1)).forEach((v, k) => {
    query[k] = v
  })
  return [url.slice(0, idx), query]
}

function fileToDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

async function normalizeBody(data) {
  if (!(data instanceof FormData)) return data
  const obj = {}
  for (const [key, value] of data.entries()) {
    if (value instanceof File) {
      obj[key] = value.size ? await fileToDataURL(value) : null
    } else {
      obj[key] = value
    }
  }
  return obj
}

function redirectOn401() {
  localStorage.removeItem('token')
  localStorage.removeItem('user')
  if (!window.location.pathname.startsWith('/login')) {
    window.location.href = '/login'
  }
}

async function request(method, url, body, config = {}) {
  const [cleanUrl, urlQuery] = splitQuery(toPath(url))
  const query = { ...urlQuery, ...(config.params || {}) }
  const payload = await normalizeBody(body)

  await sleep(DELAY_MIN + Math.random() * (DELAY_MAX - DELAY_MIN))

  try {
    const data = handleRequest(method, cleanUrl, query, payload)
    return { data }
  } catch (e) {
    if (e && e.response && e.response.status === 401) {
      redirectOn401()
    }
    throw e
  }
}

const api = {
  get: (url, config) => request('GET', url, undefined, config),
  post: (url, body, config) => request('POST', url, body, config),
  put: (url, body, config) => request('PUT', url, body, config),
  patch: (url, body, config) => request('PATCH', url, body, config),
  delete: (url, config) => request('DELETE', url, undefined, config)
}

export default api
