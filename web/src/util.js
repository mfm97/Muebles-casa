export const eur = (n, dec) => n == null || isNaN(n) ? '—' :
  Number(n).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: dec ?? (Number(n) % 1 ? 2 : 0), minimumFractionDigits: dec ?? (Number(n) % 1 ? 2 : 0) })
export const unitPrice = it => it.current_price ?? it.noted_price ?? null
export const linePrice = it => unitPrice(it) == null ? null : unitPrice(it) * (it.quantity || 1)
export const paid = it => it.bought_price ?? linePrice(it) ?? 0
export const fmtDate = d => d ? new Date(d).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : ''
export const ago = d => {
  if (!d) return 'nunca'
  const m = Math.round((Date.now() - new Date(d)) / 60000)
  if (m < 60) return `hace ${m} min`
  const h = Math.round(m / 60); if (h < 24) return `hace ${h} h`
  return `hace ${Math.round(h / 24)} días`
}
export const storeFromUrl = url => {
  try {
    const h = new URL(url).hostname.replace('www.', '')
    const map = { 'sklum.com': 'Sklum', 'decowood.com': 'Decowood', 'homary.com': 'Homary', 'pccomponentes.com': 'PcComponentes', 'create-store.com': 'Create', 'themasie.com': 'Themasie', 'bricodepot.es': 'Brico Depôt', 'kavehome.com': 'Kave Home', 'ikea.com': 'IKEA', 'vente-unique.es': 'Vente-unique', 'amazon.es': 'Amazon', 'leroymerlin.es': 'Leroy Merlin' }
    for (const k in map) if (h.endsWith(k)) return map[k]
    return h.split('.')[0].replace(/^./, c => c.toUpperCase())
  } catch { return null }
}
export const nameFromUrl = url => {
  try {
    const last = new URL(url).pathname.split('/').filter(Boolean).pop() || ''
    const s = decodeURIComponent(last).replace(/\.html?$/, '').replace(/^\d+-/, '').replace(/-\d{6,}$/, '').replace(/-/g, ' ').trim()
    return s ? s[0].toUpperCase() + s.slice(1) : ''
  } catch { return '' }
}
// Mueble "contado" para el presupuesto: de cada grupo de alternativas, solo la más barata (o la comprada)
export function pendingPlan(items) {
  const pend = items.filter(i => i.status === 'pending')
  const boughtGroups = new Set(items.filter(i => i.status === 'bought' && i.option_group).map(i => i.room_id + '|' + i.option_group))
  const out = []; const groups = {}
  for (const i of pend) {
    if (!i.option_group) { out.push(i); continue }
    const k = i.room_id + '|' + i.option_group
    if (boughtGroups.has(k)) continue
    const cur = groups[k]
    if (!cur || (linePrice(i) ?? Infinity) < (linePrice(cur) ?? Infinity)) groups[k] = i
  }
  return out.concat(Object.values(groups))
}
export const changePct = it => {
  if (it.current_price == null || it.noted_price == null || !it.noted_price) return null
  return (it.current_price - it.noted_price) / it.noted_price * 100
}
export const discountPct = it => it.regular_price && it.current_price ? (1 - it.current_price / it.regular_price) * 100 : null

// ¿Cabe el mueble en su hueco? Compara ancho, fondo y alto (cm)
export function fit(it, space) {
  if (!space) return null
  const dims = [['width', 'max_width', 'ancho'], ['depth', 'max_depth', 'fondo'], ['height', 'max_height', 'alto']]
  const issues = [], known = []
  for (const [a, b, l] of dims) {
    if (it[a] == null || space[b] == null) continue
    known.push(l)
    if (Number(it[a]) > Number(space[b])) issues.push(`${l} ${it[a]} > ${space[b]} cm`)
  }
  if (!known.length) return null
  return { ok: issues.length === 0, issues }
}
export const dimsText = o => {
  const v = [o.width ?? o.max_width, o.depth ?? o.max_depth, o.height ?? o.max_height]
  if (v.every(x => x == null)) return null
  return v.map(x => x ?? '–').join(' × ') + ' cm'
}

// Duplicados: mismo enlace (sin parámetros de seguimiento) o, sin enlace, mismo nombre en la misma estancia.
const normUrl = u => { try { const x = new URL(u); const id = x.searchParams.get('id_c'); return x.hostname.replace('www.', '') + x.pathname.replace(/\/$/, '') + (id ? '?id_c=' + id : '') } catch { return u } }
export const itemKey = i => i.url ? 'u:' + normUrl(i.url) : 'n:' + (i.room_id || '') + ':' + (i.name || '').trim().toLowerCase()
const score = i => (i.status === 'bought' ? 1000 : 0) + (i.status === 'pending' ? 10 : 0) + ['image_url', 'current_price', 'width', 'notes', 'target_price', 'list_id', 'space_id'].filter(k => i[k] != null && i[k] !== '').length
export function findDuplicates(items) {
  const groups = {}
  for (const i of items) (groups[itemKey(i)] ||= []).push(i)
  const out = []
  for (const g of Object.values(groups)) {
    if (g.length < 2) continue
    g.sort((a, b) => score(b) - score(a) || (a.created_at || '').localeCompare(b.created_at || ''))
    const keep = g[0], remove = g.slice(1)
    // Lo que tenga el duplicado y le falte al que se queda (medidas, foto, notas…) se conserva
    const patch = {}
    for (const k of ['image_url', 'current_price', 'regular_price', 'width', 'depth', 'height', 'variant', 'notes', 'target_price', 'list_id', 'space_id', 'option_group', 'noted_price'])
      if ((keep[k] == null || keep[k] === '') && remove.some(r => r[k] != null && r[k] !== '')) patch[k] = remove.find(r => r[k] != null && r[k] !== '')[k]
    out.push({ keep, remove, patch })
  }
  return out
}

// Convierte lo leído de la tienda en cambios para un mueble. Con onlyMissing no pisa lo que ya tiene.
export function previewPatch(it, r, onlyMissing = false) {
  const p = {}
  const set = (k, v) => { if (v == null || v === '') return; if (onlyMissing && it[k] != null && it[k] !== '') return; p[k] = v }
  set('image_url', r.image)
  if (r.price != null) { if (!onlyMissing) p.current_price = r.price; else set('current_price', r.price) }
  if (r.price != null && it.noted_price == null) p.noted_price = r.price
  if (r.dims) for (const k of ['width', 'depth', 'height']) set(k, r.dims[k])
  set('variant', r.variant?.label)
  return p
}

// Ejecuta tareas de pocas en pocas para no saturar
export async function pool(list, n, fn) {
  let i = 0
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; await fn(list[k], k) } }))
}

// Garantía: la que pongáis o, si no, 3 años desde la compra (lo que marca la ley en España)
export function warrantyEnd(it) {
  if (it.warranty_until) return it.warranty_until
  if (!it.bought_at) return null
  const d = new Date(it.bought_at); d.setFullYear(d.getFullYear() + 3); return d.toISOString().slice(0, 10)
}
export const paidText = (it, eur) => it.gift ? 'Regalo' : eur(paid(it))

// ¿Pasa algo con el enlace de este mueble? (para avisar en la app)
export function linkIssue(it) {
  if (it.status !== 'pending' || !it.url) return null
  if (it.link_status === 'gone') return { kind: 'problem', text: 'Enlace roto: la página ya no existe en la tienda. Puede que lo hayan retirado o cambiado de enlace.' }
  if (it.link_status === 'no_price' && it.fail_count >= 2) return { kind: 'problem', text: 'Ya no encontramos el precio en la página. Puede que el producto ya no esté a la venta o que el enlace haya cambiado.' }
  if (it.link_status === 'error' && it.fail_count >= 3) return { kind: 'problem', text: 'Hace días que no conseguimos abrir la página de la tienda.' }
  if (it.in_stock === false) return { kind: 'problem', text: 'La tienda lo marca como agotado o no disponible.' }
  if (it.link_status === 'blocked') return { kind: 'manual', text: 'Esta tienda no deja que ninguna app lea sus precios. Apuntad el precio a mano de vez en cuando: cada precio que apuntéis cuenta para el gráfico y la tendencia.' }
  return null
}
