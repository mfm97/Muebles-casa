// Lee de la página de una tienda: nombre, foto, precio, medidas y todas las opciones (tamaños, colores…)
// Funciona sobre el HTML como texto, sin navegador, para poder probarlo fuera de la app.

const DEC = { '&amp;': '&', '&quot;': '"', '&#39;': "'", '&lt;': '<', '&gt;': '>', '&nbsp;': ' ', '&aacute;': 'á', '&eacute;': 'é', '&iacute;': 'í', '&oacute;': 'ó', '&uacute;': 'ú', '&ntilde;': 'ñ', '&Aacute;': 'Á', '&Eacute;': 'É', '&Oacute;': 'Ó', '&times;': '×' }
const decode = s => s == null ? s : String(s).replace(/&[a-zA-Z#0-9]+;/g, m => DEC[m] ?? (m.startsWith('&#') ? String.fromCharCode(parseInt(m.slice(2).replace(/^x/, '0x'))) : m))
const clean = s => decode(s)?.replace(/\s+/g, ' ').trim()

export function toNum(v) {
  if (v == null || v === '') return null
  if (typeof v === 'number') return v
  let s = String(v).replace(/[^\d.,]/g, '')
  if (!s) return null
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  else if (s.includes(',')) s = s.replace(',', '.')
  const n = parseFloat(s)
  return isNaN(n) ? null : n
}

// Medidas: nombres que usan las tiendas → ancho / fondo / alto
const DIM_KEYS = [
  [/^(ancho|anchura|width)( total)?\b/i, 'width'],
  [/^(profundo|profundidad|fondo|depth)( total)?\b/i, 'depth'],
  [/^(largo|longitud|length)( total)?\b/i, 'length'],
  [/^(alto|altura|height)( total)?\b/i, 'height'],
  [/^(di[aá]metro|diameter)\b/i, 'diameter'],
]
const SKIP_DIM = /(asiento|patas|pata|brazo|respaldo|cabecero|paquete|embalaje|caja|tablero|grosor|colch[oó]n|interior|caj[oó]n|tolerancia|tv|pantalla|reposabrazos)/i

function dimValue(v) {
  // "180 cm - 240 cm - 300" → {min:180, max:300}; "Ø85" → 85
  // "8.4 cm" es 8,4 (decimal); "1.200 mm" es 1200 (miles)
  const t = String(v)
  let nums = t.replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1').match(/\d+(?:[.,]\d+)?/g)?.map(x => toNum(x)) || []
  if (!nums.length) return null
  const f = /\d\s*mm\b/i.test(t) ? 0.1 : /\d\s*m\b/i.test(t) && !/cm/i.test(t) ? 100 : 1
  if (f !== 1) nums = nums.map(n => Math.round(n * f * 10) / 10)
  return { min: Math.min(...nums), max: Math.max(...nums), text: clean(String(v)) }
}

function addDim(out, name, value) {
  name = clean(name || '').replace(/[:\s]+$/, '')
  if (!name || SKIP_DIM.test(name)) return
  for (const [re, key] of DIM_KEYS) {
    if (re.test(name)) {
      const v = dimValue(value)
      if (!v) return
      if (key === 'diameter') { out.width ??= v; out.depth ??= v; return }
      out[key] ??= v
      return
    }
  }
}

function finishDims(d) {
  d = { ...d }
  // "Largo" es la medida larga: si hay ancho y largo pero no fondo, el largo es el ancho y el ancho es el fondo (sofás, alfombras)
  if (d.length) {
    if (!d.depth && d.width) { d.depth = d.width; d.width = d.length }
    else if (!d.width) d.width = d.length
    else d.depth ??= d.length
  }
  const r = {}
  for (const k of ['width', 'depth', 'height']) if (d[k]) { r[k] = d[k].min; if (d[k].max !== d[k].min) r[k + 'Max'] = d[k].max }
  return Object.keys(r).length ? r : null
}

// Busca un objeto JSON empezando en `from` (debe ser '{' o '[') respetando comillas
function sliceJson(s, from) {
  const open = s[from], close = open === '{' ? '}' : ']'
  let depth = 0, inStr = false
  for (let i = from; i < s.length; i++) {
    const c = s[i]
    if (inStr) { if (c === '\\') i++; else if (c === '"') inStr = false; continue }
    if (c === '"') inStr = true
    else if (c === open) depth++
    else if (c === close) { depth--; if (depth === 0) return s.slice(from, i + 1) }
  }
  return null
}

function* jsonLd(html) {
  const re = /<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi
  let m
  while ((m = re.exec(html))) {
    let j
    try { j = JSON.parse(m[1].trim()) } catch { try { j = JSON.parse(m[1].trim().replace(/[\r\n\t]+/g, ' ')) } catch { continue } }
    const stack = [j]
    while (stack.length) {
      const d = stack.pop()
      if (Array.isArray(d)) stack.push(...d)
      else if (d && typeof d === 'object') { yield d; for (const k of ['@graph', 'mainEntity', 'hasVariant']) if (d[k]) stack.push(d[k]) }
    }
  }
}
const isType = (d, t) => d['@type'] === t || (Array.isArray(d['@type']) && d['@type'].includes(t))
const firstImg = img => { if (Array.isArray(img)) img = img[0]; if (img && typeof img === 'object') img = img.url || img.contentUrl; return img || null }
const availOk = a => a == null ? null : !/OutOfStock|SoldOut|Discontinued/i.test(String(a))

function meta(html, ...names) {
  for (const n of names) {
    const a = html.match(new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${n}["'][^>]*content=["']([^"']+)`, 'i'))
      || html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name|itemprop)=["']${n}["']`, 'i'))
    if (a) return clean(a[1])
  }
  return null
}

// Tiendas tipo PrestaShop de Sklum/Themasie: {"g":{grupos de atributos}, "c":{combinaciones con precio y medidas}}
function prestaCombos(html, baseUrl) {
  const gi = html.indexOf('"g":{"')
  if (gi < 0) return null
  const g = sliceJson(html, gi + 4)
  const ci = html.indexOf('"c":{"', gi)
  if (!g || ci < 0) return null
  const c = sliceJson(html, ci + 4)
  let groups, combos
  try { groups = JSON.parse(g); combos = JSON.parse(c) } catch { return null }
  const attName = {}, attGroup = {}, groupNames = {}
  for (const [gid, gr] of Object.entries(groups)) {
    groupNames[gid] = clean(gr.n)
    for (const [aid, an] of Object.entries(gr.att || {})) { attName[aid] = clean(an); attGroup[aid] = gid }
  }
  const base = baseUrl.split('?')[0]
  const variants = []
  for (const [id, cb] of Object.entries(combos)) {
    if (!cb || typeof cb !== 'object' || cb.p == null) continue
    const attrs = {}
    for (const a of cb.att || []) if (attName[a]) attrs[groupNames[attGroup[a]]] = attName[a]
    const d = {}
    for (const f of cb.features || []) addDim(d, f.name, f.value)
    variants.push({
      id, label: Object.values(attrs).join(' · ') || clean(cb.n) || id, attrs, price: toNum(cb.p),
      url: `${base}?id_c=${id}`, in_stock: cb.stock ? cb.stock.type !== 'danger' && !/agotado/i.test(cb.stock.msg || '') : null,
      stock_text: cb.stock?.msg ? clean(cb.stock.msg) : null, dims: finishDims(d), name: clean(cb.n),
    })
  }
  return variants.length ? variants : null
}

function textDims(html) {
  // "Ancho: 170 cm", "Ancho Total 240 cm", <label>Ancho:</label><span>220 cm</span>
  const text = decode(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ')
  const d = {}
  const re = /\b(Ancho(?: total)?|Anchura|Profundidad(?: total)?|Profundo|Fondo|Largo|Longitud|Alto(?: total)?|Altura(?: total)?|Di[aá]metro)\s*:?\s*((?:\d+(?:[.,]\d+)?\s*(?:cm)?\s*(?:-|a|–)?\s*)+)\s*cm/gi
  let m
  while ((m = re.exec(text))) {
    const before = text.slice(Math.max(0, m.index - 40), m.index)
    if (/paquete|embalaje|caja|asiento|patas|cabecero/i.test(before.slice(-25))) continue
    addDim(d, m[1], m[2])
  }
  return finishDims(d)
}

function nameDims(name) {
  // "Aparador 160x50 cm", "Mesa 180 - 240 - 300 x 100 cm", "Alfombra 200 x 290 cm", "Ø85 cm"
  const m = name?.match(/(\d+(?:[.,]\d+)?)((?:\s*-\s*\d+)*)\s*[x×]\s*(\d+(?:[.,]\d+)?)(?:\s*[x×]\s*(\d+(?:[.,]\d+)?))?\s*cm/i)
  if (m) {
    const r = { width: toNum(m[1]), depth: toNum(m[3]) }
    const more = m[2].match(/\d+/g)
    if (more) r.widthMax = Math.max(...more.map(Number))
    if (m[4]) r.height = toNum(m[4])
    return r
  }
  const d = name?.match(/[Ø⌀]\s*(\d+(?:[.,]\d+)?)\s*cm/)
  return d ? { width: toNum(d[1]), depth: toNum(d[1]) } : null
}

export function parseProduct(html, url) {
  const out = { name: null, image: null, price: null, regular: null, in_stock: null, dims: null, variants: [] }
  const ldDims = {}
  const offers = []
  for (const d of jsonLd(html)) {
    if (!(isType(d, 'Product') || isType(d, 'ProductGroup'))) continue
    out.name ??= clean(d.name)
    out.image ??= firstImg(d.image)
    for (const p of [].concat(d.additionalProperty || [])) addDim(ldDims, p.name, p.value)
    for (const k of ['width', 'depth', 'height']) if (d[k]) addDim(ldDims, k, d[k].value ?? d[k])
    let o = d.offers
    if (o && !Array.isArray(o) && o.offers) o = o.offers
    for (const of of [].concat(o || [])) {
      if (!of || typeof of !== 'object') continue
      const price = toNum(of.price ?? of.lowPrice ?? [].concat(of.priceSpecification || [])[0]?.price)
      offers.push({ label: clean(of.name || d.name), price, url: of.url, in_stock: availOk(of.availability), sku: of.sku, image: firstImg(d.image) })
    }
  }
  out.name ??= meta(html, 'og:title', 'twitter:title') ?? clean(html.match(/<title[^>]*>([^<]+)/i)?.[1])
  out.name = out.name?.replace(/\s*[|\-–]\s*(SKLUM|Sklum|Decowood|Homary|PcComponentes|Kave Home|IKEA|Themasie|Create)[^|]*$/i, '').trim()
  out.image ??= meta(html, 'og:image', 'twitter:image')
  if (out.image?.startsWith('//')) out.image = 'https:' + out.image

  // Opciones: primero las combinaciones detalladas (con medidas por opción), si no, las ofertas de schema.org
  const combos = prestaCombos(html, url)
  if (combos) out.variants = combos
  else {
    const seen = new Set()
    for (const o of offers) {
      const key = (o.url || '') + '|' + o.label + '|' + o.price
      if (seen.has(key)) continue
      seen.add(key)
      out.variants.push({ id: o.sku || o.url || o.label, label: shortLabel(o.label, out.name), price: o.price, url: o.url, in_stock: o.in_stock, dims: nameDims(o.label) })
    }
  }
  // Opciones sin medidas propias: las sacamos de su nombre o, si no, las del producto
  const prodDims = finishDims(ldDims)
  for (const v of out.variants) {
    if (!v.dims) {
      const nd = nameDims(v.label) || nameDims(v.name)
      v.dims = nd && prodDims ? { ...prodDims, ...nd } : nd || prodDims
    }
  }
  // La opción que corresponde al enlace pegado (o la primera)
  const cur = out.variants.find(v => v.url && sameUrl(v.url, url)) || out.variants[0]
  out.price = cur?.price ?? toNum(meta(html, 'product:price:amount', 'og:price:amount', 'price'))
  out.in_stock = cur?.in_stock ?? null
  out.variant = out.variants.length > 1 ? cur : null
  out.dims = cur?.dims || prodDims || textDims(html) || nameDims(out.name)
  // Precio tachado
  const old = html.match(/class="[^"]*(?:regular-price|old-price|price--old|c-price__old)[^"]*"[^>]*>\s*([^<]+)/i)
  const rp = old ? toNum(old[1]) : null
  if (rp && out.price && rp > out.price) out.regular = rp
  if (out.variants.length < 2) out.variants = []
  // Quita "Nombre del producto, " del principio de las etiquetas
  return out
}

function shortLabel(label, name) {
  if (!label) return ''
  if (name && label.toLowerCase().startsWith(name.toLowerCase())) label = label.slice(name.length)
  return label.replace(/^[\s,·\-–]+/, '').trim() || label
}

function sameUrl(a, b) {
  try {
    const A = new URL(a), B = new URL(b)
    return A.pathname === B.pathname && (A.searchParams.get('id_c') || '') === (B.searchParams.get('id_c') || '') && (A.searchParams.get('variant') || '') === (B.searchParams.get('variant') || '')
  } catch { return a === b }
}
