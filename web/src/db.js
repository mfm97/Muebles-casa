// Capa de datos: Supabase si está configurado; si no, modo demo en este dispositivo.
import { createClient } from '@supabase/supabase-js'
import { parseProduct, toNum } from './parse'
export { toNum }

const URL_ = import.meta.env.VITE_SUPABASE_URL
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY
let VAPID_PUBLIC = import.meta.env.VITE_VAPID_PUBLIC_KEY
export const DEMO = !URL_ || !KEY
export const supabase = DEMO ? null : createClient(URL_, KEY)

const TABLES = ['households', 'members', 'rooms', 'lists', 'items', 'notification_prefs', 'notifications', 'spaces', 'coupons', 'activity', 'receipts']
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now())

// ---------- Modo demo (localStorage) ----------
const LS = 'muebles-demo-v1'
function demoLoad() {
  try { return JSON.parse(localStorage.getItem(LS)) } catch { return null }
}
function demoSave(d) {
  // Modo prueba: guarda fotos del estado para poder volver atrás (como el historial del servidor)
  try {
    const snaps = JSON.parse(localStorage.getItem(LS + '-snaps') || '[]')
    const prev = localStorage.getItem(LS)
    const last = snaps[snaps.length - 1]
    if (prev && (!last || Date.now() - new Date(last.at) > 3000)) { snaps.push({ at: new Date().toISOString(), d: prev }); localStorage.setItem(LS + '-snaps', JSON.stringify(snaps.slice(-60))) }
  } catch { /* sin espacio: no pasa nada */ }
  localStorage.setItem(LS, JSON.stringify(d))
}
function demoStateAt(at) {
  const snaps = JSON.parse(localStorage.getItem(LS + '-snaps') || '[]')
  // El estado en 'at' es el que había antes del primer cambio posterior
  const s = snaps.find(x => x.at > at)
  return s ? JSON.parse(s.d) : null
}
function demoInit() {
  let d = demoLoad()
  if (!d) {
    d = Object.fromEntries(TABLES.map(t => [t, []]))
    d.price_history = []
    demoSave(d)
  }
  return d
}
const DEMO_USER = { id: 'demo-user', email: 'demo@demo' }

export const auth = {
  async getUser() {
    if (DEMO) return demoLoad()?.signed ? DEMO_USER : null
    const { data } = await supabase.auth.getSession()
    return data.session?.user ?? null
  },
  onChange(cb) {
    if (DEMO) return () => {}
    const { data } = supabase.auth.onAuthStateChange((_e, s) => cb(s?.user ?? null))
    return () => data.subscription.unsubscribe()
  },
  async signIn(email, password) {
    if (DEMO) { const d = demoInit(); d.signed = true; demoSave(d); return DEMO_USER }
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw new Error(traducir(error.message))
    return data.user
  },
  async signUp(email, password) {
    if (DEMO) return auth.signIn(email, password)
    const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } })
    if (error) throw new Error(traducir(error.message))
    if (!data.session) throw new Error('Te hemos enviado un email para confirmar la cuenta. Ábrelo y vuelve a entrar. Si no llega, avisa a quien te pasó la app.')
    return data.user
  },
  async signOut() {
    if (DEMO) { const d = demoInit(); d.signed = false; demoSave(d); return }
    Object.keys(localStorage).filter(k => k.startsWith('cache:')).forEach(k => localStorage.removeItem(k))
    await supabase.auth.signOut()
  },
}

function traducir(m) {
  if (/Invalid login/i.test(m)) return 'Email o contraseña incorrectos'
  if (/already registered/i.test(m)) return 'Ese email ya tiene cuenta: usa "Entrar"'
  if (/at least 6/i.test(m)) return 'La contraseña debe tener al menos 6 caracteres'
  if (/Email not confirmed/i.test(m)) return 'Confirma tu email (revisa tu bandeja de entrada)'
  if (/rate limit|too many/i.test(m)) return 'Demasiados intentos seguidos. Espera unos minutos.'
  if (/row-level security|violates.*policy/i.test(m)) return 'No hay sitio para más archivos en vuestra casa. Borra tickets o fotos que no necesitéis.'
  if (/maximum allowed size|exceeded the maximum|Payload too large/i.test(m)) return 'El archivo es demasiado grande'
  return m
}

// ---------- Datos ----------
export async function loadAll(user) {
  if (DEMO) {
    const d = demoInit()
    const out = {}
    for (const t of TABLES) out[t] = d[t] || []
    out.notifications = out.notifications.filter(n => n.user_id === user.id)
    return out
  }
  const out = {}
  await Promise.all(TABLES.map(async t => {
    let q = supabase.from(t).select('*')
    if (t === 'notifications') q = q.order('created_at', { ascending: false }).limit(100)
    if (t === 'activity') q = q.order('updated_at', { ascending: false }).limit(150)
    const { data, error } = await q
    if (error && ['receipts', 'activity', 'spaces', 'coupons'].includes(t)) { out[t] = []; return }  // extras: que no impidan abrir la app
    if (error) throw error
    out[t] = data
  }))
  return out
}

export async function insert(table, row) {
  if (DEMO) {
    const d = demoInit()
    const r = { id: uid(), created_at: new Date().toISOString(), ...row }
    if (table === 'items') Object.assign(r, { status: 'pending', quantity: 1, priority: 2, ...r })
    ;(d[table] ||= []).push(r); demoSave(d); return r
  }
  const { data, error } = await supabase.from(table).insert(row).select().single()
  if (error) throw error
  return data
}

export async function update(table, id, patch, key = 'id') {
  if (DEMO) {
    const d = demoInit()
    const r = (d[table] ||= []).find(x => x[key] === id)
    if (r) Object.assign(r, patch); else d[table].push({ [key]: id, ...patch })
    demoSave(d); return r
  }
  const { data, error } = await supabase.from(table).update(patch).eq(key, id).select().single()
  if (error) throw error
  return data
}

export async function upsert(table, row) {
  if (DEMO) {
    const d = demoInit()
    const key = table === 'notification_prefs' ? 'user_id' : 'id'
    const r = d[table].find(x => x[key] === row[key])
    if (r) Object.assign(r, row); else d[table].push(row)
    demoSave(d); return row
  }
  const { data, error } = await supabase.from(table).upsert(row).select().single()
  if (error) throw error
  return data
}

export async function remove(table, id) {
  if (DEMO) { const d = demoInit(); d[table] = (d[table] || []).filter(x => x.id !== id); demoSave(d); return }
  const { error } = await supabase.from(table).delete().eq('id', id)
  if (error) throw error
}

export async function history(itemId) {
  if (DEMO) return (demoInit().price_history || []).filter(h => h.item_id === itemId)
  const { data } = await supabase.from('price_history').select('*').eq('item_id', itemId).order('checked_at').limit(400)
  return data || []
}

const DEFAULT_ROOMS = [['Salón', '🛋️'], ['Comedor', '🍽️'], ['Cocina', '🍳'], ['Dormitorio', '🛏️'],
  ['Baño', '🛁'], ['Recibidor', '🚪'], ['Terraza', '🌿'], ['Otros', '📦']]

export async function createHousehold(name, displayName, user) {
  if (DEMO) {
    const d = demoInit()
    const h = { id: uid(), name: name || 'Mi casa', invite_code: 'DEMO42', budget: null, target_date: null }
    d.households = [h]
    d.members = [{ household_id: h.id, user_id: user.id, display_name: displayName }]
    d.rooms = DEFAULT_ROOMS.map(([n, i], k) => ({ id: uid(), household_id: h.id, name: n, icon: i, position: k + 1 }))
    d.notification_prefs = [{ user_id: user.id, price_down: true, price_up: false, low_stock: true, back_in_stock: true, target_reached: true, discount: true, min_change_pct: 0 }]
    demoSave(d); return h.id
  }
  const { data, error } = await supabase.rpc('create_household', { p_name: name, p_display_name: displayName })
  if (error) throw error
  return data
}

export async function joinHousehold(code, displayName) {
  if (DEMO) throw new Error('En el modo de prueba no se puede unir a otra casa')
  const { data, error } = await supabase.rpc('join_household', { p_code: code, p_display_name: displayName })
  if (error) throw new Error(error.message)
  if (!data) throw new Error('Código no válido')
  return data
}

// ---------- Cuenta, uso y administración ----------
async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw new Error(traducir(error.message))
  return data
}
export async function myUsage(householdId) {
  if (DEMO) return null
  return rpc('my_usage', { p_household: householdId })
}
export const newInviteCode = householdId => rpc('new_invite_code', { p_household: householdId })
export const adminStats = () => rpc('admin_stats')
export const adminSetLimit = (key, value) => rpc('admin_set_limit', { p_key: key, p_value: value })
export const adminSetUnlimited = (householdId, on) => rpc('admin_set_unlimited', { p_household: householdId, p_on: on })
export const adminSetPassword = (email, password) => rpc('admin_set_password', { p_email: email, p_password: password })

export async function checkInvite(code) {
  if (DEMO) throw new Error('En el modo de prueba no se puede unir a otra casa')
  return rpc('check_invite_code', { p_code: code })
}

// Borra los archivos (fotos y tickets) de una casa. Se usa cuando la casa va a desaparecer.
export async function purgeHouseFiles(householdId) {
  if (DEMO) return
  for (const bucket of ['tickets', 'fotos']) {
    for (;;) {
      const { data } = await supabase.storage.from(bucket).list(householdId, { limit: 100 })
      const names = (data || []).filter(f => f.id).map(f => `${householdId}/${f.name}`)
      if (!names.length) break
      const { error } = await supabase.storage.from(bucket).remove(names)
      if (error) break
    }
  }
}

// Borra la cuenta. Si nadie más usa la casa, se borra entera (con sus archivos).
export async function deleteAccount(household, members) {
  if (DEMO) { localStorage.clear(); return }
  if (members.length <= 1 && !household.unlimited) await purgeHouseFiles(household.id)
  await rpc('delete_my_account')
  await auth.signOut()
}

export async function uploadPhoto(file, householdId) {
  const small = await shrink(file)
  if (DEMO) return await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(small) })
  const path = `${householdId}/${uid()}.jpg`
  const { error } = await supabase.storage.from('fotos').upload(path, small, { contentType: 'image/jpeg' })
  if (error) throw new Error(traducir(error.message))
  return supabase.storage.from('fotos').getPublicUrl(path).data.publicUrl
}

async function shrink(file, max = 1000, q = 0.8) {
  const img = await createImageBitmap(file)
  const s = Math.min(1, max / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * s); c.height = Math.round(img.height * s)
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  return await new Promise(res => c.toBlob(res, 'image/jpeg', q))
}

// ---------- Notificaciones push ----------
function b64ToBytes(b64) {
  const p = '='.repeat((4 - b64.length % 4) % 4)
  const raw = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, c => c.charCodeAt(0))
}

export function pushSupport() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    const ios = /iPhone|iPad/.test(navigator.userAgent)
    return ios ? 'En iPhone, primero añade la app a la pantalla de inicio (Compartir → Añadir a pantalla de inicio) y ábrela desde ahí.' : 'Este navegador no admite notificaciones.'
  }
  if (DEMO) return 'Las notificaciones se activarán cuando la app esté conectada a vuestra base de datos.'
  return null
}

export async function pushStatus() {
  if (pushSupport()) return false
  const reg = await navigator.serviceWorker.ready
  return !!(await reg.pushManager.getSubscription()) && Notification.permission === 'granted'
}

export async function enablePush(user) {
  const why = pushSupport(); if (why) throw new Error(why)
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error('Has denegado los permisos. Actívalos en los ajustes del navegador.')
  if (!VAPID_PUBLIC) {
    const { data } = await supabase.rpc('vapid_public_key')
    VAPID_PUBLIC = data
    if (!VAPID_PUBLIC) throw new Error('Los avisos aún se están configurando. Prueba en unos minutos.')
  }
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC) })
  const j = sub.toJSON()
  const { error } = await supabase.from('push_subscriptions').upsert(
    { user_id: user.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, user_agent: navigator.userAgent.slice(0, 200) },
    { onConflict: 'endpoint' })
  if (error) throw error
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription()
  if (sub) {
    await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
    await sub.unsubscribe()
  }
}

// Lee nombre, foto, precio, medidas y opciones de un enlace al momento (la página la descarga el servidor)
export async function previewUrl(url) {
  if (DEMO) {
    // Modo prueba: solo páginas locales (para probar la lectura sin servidor)
    if (!/^http:\/\/127\.0\.0\.1/.test(url)) return { variants: [] }
    try { const html = await (await fetch(url)).text(); return parseProduct(html, url) } catch { return { variants: [] } }
  }
  const { data, error } = await supabase.rpc('preview_url', { p_url: url })
  if (error) return { error: error.message, variants: [] }
  const r = data || {}
  if (r.html) {
    const p = parseProduct(r.html, url)
    return { ...p, name: p.name ? cleanName(p.name) : null, error: p.price == null && r.error ? r.error : null }
  }
  return {
    name: r.name ? cleanName(r.name) : null,
    image: r.image ? (r.image.startsWith('//') ? 'https:' + r.image : r.image) : null,
    price: toNum(r.price), in_stock: r.availability ? !/outofstock|soldout|discontinued/.test(r.availability) : null,
    error: r.error, variants: [], dims: null,
  }
}
function cleanName(n) {
  return n.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s*[|\-–]\s*(SKLUM|Sklum|Decowood|Homary|PcComponentes|Kave Home|IKEA|Themasie|Create)[^|]*$/i, '').trim()
}

export async function removeMany(table, ids) {
  if (!ids.length) return
  if (DEMO) { const d = demoInit(); d[table] = (d[table] || []).filter(x => !ids.includes(x.id)); demoSave(d); return }
  for (let i = 0; i < ids.length; i += 100) {
    const { error } = await supabase.from(table).delete().in('id', ids.slice(i, i + 100))
    if (error) throw error
  }
}

// ---------- Volver atrás ----------
function summarize(then, now) {
  const out = { remove: 0, recover: 0, revert: 0, examples: [] }
  for (const tbl of ['rooms', 'spaces', 'items', 'coupons', 'lists']) {
    const a = new Map((then[tbl] || []).map(x => [x.id, x])), b = new Map((now[tbl] || []).map(x => [x.id, x]))
    for (const [id, x] of b) if (!a.has(id)) { out.remove++; out.examples.push({ what: 'remove', tbl, title: x.name || x.code }) }
    for (const [id, x] of a) if (!b.has(id)) { out.recover++; out.examples.push({ what: 'recover', tbl, title: x.name || x.code }) }
      else if (JSON.stringify(x) !== JSON.stringify(b.get(id))) { out.revert++; out.examples.push({ what: 'revert', tbl, title: x.name || x.code }) }
  }
  out.examples = out.examples.sort((x, y) => (y.tbl === 'items') - (x.tbl === 'items')).slice(0, 8)
  return out
}
export async function rewindPreview(householdId, at) {
  if (DEMO) {
    const then = demoStateAt(at), snaps = JSON.parse(localStorage.getItem(LS + '-snaps') || '[]')
    return { ...(then ? summarize(then, demoLoad()) : { remove: 0, recover: 0, revert: 0, examples: [] }), oldest: snaps[0]?.at || null, before_last: snaps.length ? new Date(new Date(snaps[snaps.length - 1].at) - 1).toISOString() : null }
  }
  const { data, error } = await supabase.rpc('rewind_preview', { p_household: householdId, p_at: at })
  if (error) throw error
  return data
}
export async function rewindTo(householdId, at) {
  if (DEMO) {
    const then = demoStateAt(at), undo_at = new Date(Date.now() - 1).toISOString()
    if (!then) return { changed: 0, undo_at }
    const cur = demoLoad(); then.signed = cur.signed
    then.activity = [...(cur.activity || []), { id: uid(), household_id: cur.households[0]?.id, actor: DEMO_USER.id, kind: 'rewind', title: 'el ' + new Date(at).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ' a las'), created_at: new Date().toISOString(), updated_at: new Date().toISOString() }]
    await new Promise(r => setTimeout(r, 5)); demoSave(then)
    return { changed: 1, undo_at }
  }
  const { data, error } = await supabase.rpc('rewind_to', { p_household: householdId, p_at: at })
  if (error) throw error
  return data
}

// ---------- Tickets y facturas (almacén privado) ----------
export async function uploadReceipt(file, householdId) {
  const isImg = file.type.startsWith('image/')
  // Fotos de tickets: 1600 px y calidad media se leen perfectamente y pesan ~250 KB (en vez de 3-5 MB)
  const blob = isImg ? await shrink(file, 1600, 0.72).catch(() => file) : file
  const ext = isImg ? 'jpg' : (file.name.split('.').pop() || 'pdf').toLowerCase().slice(0, 5)
  const mime = isImg ? 'image/jpeg' : file.type || 'application/pdf'
  if (blob.size > 8 * 1024 * 1024) throw new Error('El archivo es demasiado grande (máx. 8 MB). Si es un PDF escaneado, prueba a hacerle una foto.')
  if (DEMO) return { path: await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob) }), mime, file_name: file.name }
  const path = `${householdId}/${uid()}.${ext}`
  const { error } = await supabase.storage.from('tickets').upload(path, blob, { contentType: mime })
  if (error) throw new Error(traducir(error.message))
  return { path, mime, file_name: file.name }
}
export async function receiptUrl(path) {
  if (DEMO) return path
  const { data, error } = await supabase.storage.from('tickets').createSignedUrl(path, 3600)
  if (error) throw error
  return data.signedUrl
}
export async function receiptUrls(paths) {
  if (DEMO || !paths.length) return Object.fromEntries(paths.map(p => [p, p]))
  const { data } = await supabase.storage.from('tickets').createSignedUrls(paths, 3600)
  return Object.fromEntries((data || []).filter(x => x.signedUrl).map(x => [x.path, x.signedUrl]))
}
