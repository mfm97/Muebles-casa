import { useMemo, useState } from 'react'
import * as db from '../db'
import { Header, Chips, Icon, Photo, go } from '../ui'
import { storeFromUrl, nameFromUrl, eur } from '../util'

const URL_RE = /https?:\/\/[^\s"'<>)]+/
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()

// Entiende listas pegadas tal cual: enlaces sueltos, "Sofá: 1.339€ https://…", y títulos de estancia ("Cocina:")
export function parseText(text, rooms) {
  const out = []
  let room = null
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:[-*•]\s*)?(?:\[[ xX]?\]\s*)?/, '').trim()
    if (!line) continue
    const url = line.match(URL_RE)?.[0]?.replace(/[.,;]+$/, '') || null
    const rest = line.replace(URL_RE, ' ').replace(/\s+/g, ' ').trim()
    const pm = rest.match(/(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:-\s*(\d+(?:[.,]\d{1,2})?)\s*)?€/)
    const price = pm ? (pm[2] ? (db.toNum(pm[1]) + db.toNum(pm[2])) / 2 : db.toNum(pm[1])) : null
    let name = rest.replace(/\(?\d[\d.,]*\s*(?:-\s*\d[\d.,]*\s*)?€[^:]*\)?/g, ' ').replace(/[:\s]+$/, '').replace(/\s+/g, ' ').trim()
    if (!url && price == null) {
      // ¿Título de estancia?
      if (line.length < 50 && (/:\s*$/.test(line) || line === line.toUpperCase())) {
        const n = line.replace(/:\s*$/, '').trim()
        const found = rooms.find(r => norm(r.name) === norm(n) || norm(r.name).includes(norm(n)) || norm(n).includes(norm(r.name)))
        room = found ? { id: found.id, name: found.name } : { id: null, name: n[0] + n.slice(1).toLowerCase() }
        continue
      }
      if (!name) continue
    }
    if (!name && url) name = ''
    out.push({ name, url, price, room })
  }
  return out
}

export default function BulkAdd({ data, api }) {
  const rooms = [...data.rooms].sort((a, b) => a.position - b.position)
  const [text, setText] = useState('')
  const [roomId, setRoomId] = useState(sessionStorage.getItem('ultimaEstancia') || '')
  const [step, setStep] = useState('paste')
  const [rows, setRows] = useState([])
  const parsed = useMemo(() => parseText(text, rooms), [text, rooms])
  const hasHeaders = parsed.some(p => p.room)

  async function paste() {
    try { const c = await navigator.clipboard.readText(); setText(t => (t ? t + '\n' : '') + c) } catch { /* el usuario pegará a mano */ }
  }

  async function run() {
    setStep('working')
    const roomIds = Object.fromEntries(rooms.map(r => [norm(r.name), r.id]))
    const created = []
    for (const p of parsed) {
      let rid = p.room ? (p.room.id || roomIds[norm(p.room.name)]) : roomId || null
      if (p.room && !rid) { const r = await api.add('rooms', { name: p.room.name, icon: '🏠', position: Object.keys(roomIds).length + 1 }); rid = roomIds[norm(p.room.name)] = r.id }
      const it = await api.add('items', {
        name: p.name || (p.url ? nameFromUrl(p.url) : 'Mueble'), url: p.url, store: p.url ? storeFromUrl(p.url) : null,
        noted_price: p.price, room_id: rid, fetch_requested: !!p.url, quantity: 1, priority: 2, status: 'pending',
      })
      created.push({ ...it, state: p.url ? 'wait' : 'ok' })
      setRows([...created])
    }
    // Leer cada enlace (foto, nombre y precio)
    for (let k = 0; k < created.length; k++) {
      const it = created[k]
      if (!it.url) continue
      created[k] = { ...it, state: 'reading' }; setRows([...created])
      const r = await db.previewUrl(it.url)
      const patch = {}
      if (r.image) patch.image_url = r.image
      if (r.price != null) patch.current_price = r.price
      if (r.price != null && it.noted_price == null) patch.noted_price = r.price
      if (r.name && (!it.name || it.name === nameFromUrl(it.url))) patch.name = r.name
      if (r.dims) for (const k of ['width', 'depth', 'height']) if (r.dims[k] != null) patch[k] = r.dims[k]
      if (r.variant?.label) patch.variant = r.variant.label
      if (Object.keys(patch).length) await api.save('items', it.id, patch).catch(() => {})
      created[k] = { ...it, ...patch, state: r.error || r.price == null ? 'partial' : 'ok' }; setRows([...created])
    }
    setStep('done')
  }

  return (
    <div className="page">
      <Header title="Añadir varios" onBack />
      {step === 'paste' ? (
        <div className="form">
          <p className="muted" style={{ margin: 0 }}>Pega todos los enlaces que quieras, uno por línea. También vale una lista con nombres, precios y títulos de estancia (por ejemplo "Cocina:"). Leemos solos la foto, el nombre y el precio.</p>
          <textarea rows={9} value={text} onChange={e => setText(e.target.value)} placeholder={'https://www.sklum.com/…\nhttps://decowood.com/…\n\nCocina:\nTaburetes 89€ https://…'} />
          <button type="button" className="btn small" style={{ alignSelf: 'flex-start' }} onClick={paste}><Icon n="clip" />Pegar lo copiado</button>
          {!hasHeaders && <div className="lbl">¿En qué estancia?<Chips value={roomId} onChange={setRoomId} options={[['', 'Sin estancia'], ...rooms.map(r => [r.id, r.name])]} /></div>}
          {parsed.length > 0 && (
            <div className="card" style={{ margin: 0 }}>
              <p className="eyebrow">Vamos a añadir {parsed.length} muebles</p>
              {parsed.slice(0, 50).map((p, k) => (
                <div key={k} className="bulk-row"><span>{p.name || (p.url ? nameFromUrl(p.url) : '')}{p.room ? <small className="muted"> · {p.room.name}</small> : null}</span><b>{p.price != null ? eur(p.price, 0) : p.url ? storeFromUrl(p.url) : ''}</b></div>
              ))}
            </div>
          )}
          <button className="btn primary big" disabled={!parsed.length} onClick={run}>Añadir {parsed.length || ''} muebles</button>
        </div>
      ) : (
        <div className="form">
          <p className="muted" style={{ margin: 0 }}>{step === 'done' ? '¡Listo! Los que no se han podido leer del todo se volverán a intentar en la revisión diaria.' : 'Añadiendo y leyendo las tiendas… puedes dejar esta pantalla abierta.'}</p>
          <div className="list">
            {rows.map(r => (
              <button key={r.id} className="row" onClick={() => go('/item/' + r.id)}>
                <Photo src={r.image_url} size={46} />
                <div className="row-m"><b>{r.name}</b><small>{r.store || ''}</small></div>
                <div className="row-p">{r.state === 'reading' || r.state === 'wait' ? <span className="loading" /> : <b>{eur(r.current_price ?? r.noted_price, 0)}</b>}
                  {r.state === 'partial' && <small>sin precio</small>}</div>
              </button>
            ))}
          </div>
          {step === 'done' && <button className="btn primary big" onClick={() => go('/')}>Ir al inicio</button>}
        </div>
      )}
    </div>
  )
}
