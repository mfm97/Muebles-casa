import { useEffect, useRef, useState } from 'react'
import * as db from '../db'
import { Header, Photo, back, go, Icon, Chips } from '../ui'
import { addReceipts, PickFiles } from './Receipts'
import { storeFromUrl, nameFromUrl, eur, fit, dimsText } from '../util'

const firstUrl = v => (v || '').match(/https?:\/\/[^\s"'<>]+/)?.[0] || null

export default function ItemForm({ data, api, household, id, params }) {
  const it = id ? data.items.find(i => i.id === id) : null
  const blank = () => ({
    name: '', url: '', room_id: params.get('room') || sessionStorage.getItem('ultimaEstancia') || '', list_id: params.get('list') || '',
    noted_price: '', quantity: 1, priority: 2, option_group: '', target_price: '', notes: '', image_url: '', store: null,
    width: '', depth: '', height: '', space_id: params.get('space') || '',
    bought: params.get('comprado') === '1', gift: false, files: [], bought_price: '', bought_at: new Date().toISOString().slice(0, 10),
  })
  const [f, setF] = useState(() => it ? { ...it, noted_price: it.noted_price ?? it.current_price ?? '' } : blank())
  const [busy, setBusy] = useState(false)
  const [reading, setReading] = useState(false)
  const [readMsg, setReadMsg] = useState(null)
  const [more, setMore] = useState(!!it)
  const [err, setErr] = useState(null)
  const [saved, setSaved] = useState(0)
  const [variants, setVariants] = useState([])
  const [showAllV, setShowAllV] = useState(false)
  const nameTouched = useRef(!!it)
  const lastRead = useRef(it?.url || null)
  const timer = useRef(null)
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  const rooms = [...data.rooms].sort((a, b) => a.position - b.position)
  const spaces = (data.spaces || []).filter(sp => sp.room_id === f.room_id)
  const space = spaces.find(sp => sp.id === f.space_id)
  const fitRes = fit({ width: f.width === '' ? null : f.width, depth: f.depth === '' ? null : f.depth, height: f.height === '' ? null : f.height }, space)
  const groups = [...new Set(data.items.filter(i => i.option_group && (!f.room_id || i.room_id === f.room_id)).map(i => i.option_group))]

  async function read(url) {
    if (!url || url === lastRead.current) return
    lastRead.current = url
    setReading(true); setReadMsg(null)
    const r = await db.previewUrl(url)
    setReading(false)
    if (lastRead.current !== url) return
    setVariants(r.variants || [])
    setShowAllV(false)
    setF(p => ({
      ...p,
      name: !nameTouched.current && r.name ? r.name : p.name,
      image_url: r.image || p.image_url,
      noted_price: r.price != null ? r.price : p.noted_price,
      current_price_preview: r.price,
      variant: r.variant?.label || null,
      ...dimsPatch(p, r.dims),
    }))
    if (r.dims) setMore(true)
    if (r.error) setReadMsg(r.error + '. Pon el precio a mano; lo seguiremos intentando cada día.')
    else if (r.price == null && !r.image) setReadMsg('No hemos encontrado los datos en esa página. Complétalos a mano.')
    else if (r.price == null) setReadMsg('Foto y nombre listos; el precio no aparece en la página.')
  }

  // Rellena las medidas leídas si no las has escrito tú
  const dimsPatch = (p, d) => {
    if (!d) return {}
    const out = {}
    for (const k of ['width', 'depth', 'height']) if (d[k] != null && (p[k] === '' || p[k] == null || p.dimsAuto)) out[k] = d[k]
    return Object.keys(out).length ? { ...out, dimsAuto: true, dimsNote: d.widthMax ? `Extensible hasta ${d.widthMax} cm de ancho` : null } : {}
  }
  function pickVariant(v) {
    setF(p => ({ ...p, variant: v.label, url: v.url || p.url, noted_price: v.price ?? p.noted_price, current_price_preview: v.price, ...dimsPatch({ ...p, dimsAuto: true }, v.dims) }))
    if (v.url) lastRead.current = v.url
  }

  function onUrl(v, now) {
    const url = firstUrl(v) || v
    setF(p => ({ ...p, url, store: firstUrl(v) ? storeFromUrl(url) : p.store, name: !nameTouched.current && firstUrl(v) ? (p.name || nameFromUrl(url)) : p.name }))
    clearTimeout(timer.current)
    if (firstUrl(v)) { if (now) read(url); else timer.current = setTimeout(() => read(url), 700) }
  }
  useEffect(() => { const u = params.get('url'); if (u && !it) onUrl(u, true) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function pasteClipboard() {
    try { const t = await navigator.clipboard.readText(); if (firstUrl(t)) onUrl(t, true); else setReadMsg('No hay ningún enlace copiado.') }
    catch { setReadMsg('Mantén pulsado el campo y elige "Pegar".') }
  }
  async function photo(e) {
    const file = e.target.files?.[0]; if (!file) return
    setBusy(true); setErr(null)
    try { set('image_url', await db.uploadPhoto(file, household.id)) } catch (er) { setErr('No se pudo subir la foto: ' + er.message) } finally { setBusy(false) }
  }

  async function save(another) {
    setBusy(true); setErr(null)
    const num = v => v === '' || v == null ? null : Number(v)
    const url = f.url?.trim() || null
    const row = {
      name: f.name.trim() || nameFromUrl(url) || 'Mueble', url, store: url ? (f.store || storeFromUrl(url)) : f.store || null,
      room_id: f.room_id || null, list_id: f.list_id || null, noted_price: num(f.noted_price), quantity: Number(f.quantity) || 1,
      priority: Number(f.priority), option_group: f.option_group?.trim() || null, target_price: num(f.target_price),
      notes: f.notes?.trim() || null, image_url: f.image_url || null,
      width: num(f.width), depth: num(f.depth), height: num(f.height), space_id: f.space_id || null,
      variant: f.variant || null,
    }
    if (!it && f.bought) Object.assign(row, { status: 'bought', gift: !!f.gift, bought_price: f.gift ? 0 : num(f.bought_price) ?? num(f.noted_price), bought_at: f.bought_at || null })
    if (url && (!it || it.url !== url)) Object.assign(row, { fetch_requested: true, last_error: null, current_price: f.current_price_preview ?? null, regular_price: null })
    if (!url) Object.assign(row, { current_price: null, regular_price: null, fetch_requested: false })
    if (f.room_id) sessionStorage.setItem('ultimaEstancia', f.room_id)
    try {
      if (it) { await api.save('items', id, row); back(); return }
      const r = await api.add('items', { ...row, created_by: db.DEMO ? undefined : api.user.id })
      if (f.bought && f.files?.length) await addReceipts(f.files, { api, household, itemId: r.id }).catch(e => alert('Se ha guardado, pero el ticket no se pudo subir: ' + e.message))
      if (another) {
        setSaved(n => n + 1); nameTouched.current = false; lastRead.current = null
        setF(p => ({ ...blank(), room_id: p.room_id, list_id: p.list_id, option_group: p.option_group, bought: p.bought })); setReadMsg(null); setBusy(false)
        window.scrollTo(0, 0)
      } else go('/item/' + r.id)
    } catch (er) { setErr(er.message); setBusy(false) }
  }

  return (
    <div className="page">
      <Header title={it ? 'Editar' : 'Nuevo mueble'} onBack sub={saved ? `${saved} guardado${saved > 1 ? 's' : ''} ✓` : null}
        right={!it && <button className="icon-btn" onClick={() => go('/varios')} aria-label="Añadir varios"><Icon n="layers" /></button>} />
      <form className="form" onSubmit={e => { e.preventDefault(); save(false) }}>
        <div className="lbl">Enlace de la tienda
          <div className="paste">
            <input type="url" inputMode="url" value={f.url || ''} onChange={e => onUrl(e.target.value)} onPaste={e => { const t = e.clipboardData.getData('text'); if (firstUrl(t)) { e.preventDefault(); onUrl(t, true) } }} placeholder="Pega aquí el enlace" />
            {!f.url && <button type="button" className="btn" onClick={pasteClipboard}><Icon n="clip" />Pegar</button>}
          </div>
        </div>

        {(f.url || f.name || f.image_url) && (
          <div className="preview">
            <Photo src={f.image_url} size={84} />
            <div className="preview-m">
              <b>{f.name || 'Sin nombre'}</b>
              {reading ? <small className="muted"><span className="loading" /> Leyendo la tienda…</small>
                : <span>{f.noted_price !== '' && f.noted_price != null ? eur(Number(f.noted_price)) : '—'}</span>}
              {f.store && <small className="muted">{f.store}</small>}
            </div>
          </div>
        )}
        {readMsg && <p className="tiny muted" style={{ margin: 0 }}>{readMsg}</p>}
        {variants.length > 1 && (
          <div className="card" style={{ margin: 0, padding: 14 }}>
            <p className="eyebrow">Esta web tiene {variants.length} opciones: elige la vuestra</p>
            <div className="variants">
              {(showAllV ? variants : variants.slice(0, 6)).map(v => (
                <button type="button" key={v.id} className={'variant' + (f.variant === v.label ? ' on' : '')} onClick={() => pickVariant(v)}>
                  <span><b>{v.label}</b>{v.dims && <small>{dimsText(v.dims)}{v.dims.widthMax ? ` (hasta ${v.dims.widthMax})` : ''}</small>}{v.in_stock === false && <small className="up">Agotado</small>}</span>
                  <em>{eur(v.price)}</em>
                </button>
              ))}
            </div>
            {variants.length > 6 && !showAllV && <button type="button" className="link" onClick={() => setShowAllV(true)}>Ver las {variants.length} opciones</button>}
          </div>
        )}

        {!it && (
          <div className="seg" style={{ margin: 0 }}>
            <button type="button" className={!f.bought ? 'on' : ''} onClick={() => set('bought', false)}>Lo queremos</button>
            <button type="button" className={f.bought ? 'on' : ''} onClick={() => set('bought', true)}>Ya lo hemos comprado</button>
          </div>
        )}
        <label>Nombre para identificarlo<input value={f.name} onChange={e => { nameTouched.current = true; set('name', e.target.value) }} placeholder="Ej. Sofá gris del salón" required={!f.url} /></label>
        <div className="lbl">Estancia<Chips value={f.room_id || ''} onChange={v => setF(p => ({ ...p, room_id: v, space_id: '' }))} options={[['', 'Sin estancia'], ...rooms.map(r => [r.id, r.name])]} /></div>
        {f.bought && !it && (
          <>
          <label className="check"><input type="checkbox" checked={!!f.gift} onChange={e => set('gift', e.target.checked)} /> Es un regalo (no hemos pagado nada)</label>
          <div className="two">
            {!f.gift && <label>Pagado en total (€)<input type="number" inputMode="decimal" step="0.01" value={f.bought_price} onChange={e => set('bought_price', e.target.value)} placeholder={f.noted_price !== '' ? String(f.noted_price) : ''} required={f.noted_price === ''} /></label>}
            <label>Fecha {f.gift ? 'del regalo' : 'de compra'}<input type="date" value={f.bought_at} onChange={e => set('bought_at', e.target.value)} /></label>
          </div>
          {!f.gift && <div className="actions"><PickFiles label={f.files.length ? 'Añadir otro ticket' : 'Adjuntar ticket o factura'} onPick={fs => set('files', [...f.files, ...fs])} />
            {f.files.map((x, k) => <span key={k} className="tag">{x.name.length > 22 ? x.name.slice(0, 20) + '…' : x.name}</span>)}</div>}
          </>
        )}
        {spaces.length > 0 && <div className="lbl">¿Para qué hueco?<Chips value={f.space_id || ''} onChange={v => set('space_id', v)} options={[['', 'Ninguno'], ...spaces.map(sp => [sp.id, sp.name + (dimsText(sp) ? ' · ' + dimsText(sp) : '')])]} /></div>}
        {(spaces.length > 0 || more) && (
          <div className="lbl">Medidas del mueble (cm){f.dimsAuto && <small style={{ fontWeight: 400 }}>Leídas de la web{f.variant ? ` para «${f.variant}»` : ''}. Revísalas por si acaso.{f.dimsNote ? ' ' + f.dimsNote + '.' : ''}</small>}
            <div className="three">
              <label>Ancho<input type="number" inputMode="decimal" value={f.width ?? ''} onChange={e => setF(p => ({ ...p, width: e.target.value, dimsAuto: false }))} /></label>
              <label>Fondo<input type="number" inputMode="decimal" value={f.depth ?? ''} onChange={e => setF(p => ({ ...p, depth: e.target.value, dimsAuto: false }))} /></label>
              <label>Alto<input type="number" inputMode="decimal" value={f.height ?? ''} onChange={e => setF(p => ({ ...p, height: e.target.value, dimsAuto: false }))} /></label>
            </div>
          </div>
        )}
        {fitRes && <div className={'fitbox ' + (fitRes.ok ? 'ok' : 'bad')}><Icon n={fitRes.ok ? 'check' : 'x'} />{fitRes.ok ? `Cabe en «${space.name}»` : `No cabe en «${space.name}»: ${fitRes.issues.join(', ')}`}</div>}
        <div className="two">
          <label>{f.bought && !it ? 'Precio en la tienda (€)' : 'Precio (€)'}<input type="number" inputMode="decimal" step="0.01" value={f.noted_price ?? ''} onChange={e => set('noted_price', e.target.value)} /></label>
          <label>Cantidad<input type="number" inputMode="numeric" min="1" value={f.quantity} onChange={e => set('quantity', e.target.value)} /></label>
        </div>

        {!more ? <button type="button" className="link" onClick={() => setMore(true)}>Más opciones: medidas, lista, alternativas, prioridad, foto, notas</button> : (<>
          {data.lists.length > 0 && <div className="lbl">Lista<Chips value={f.list_id || ''} onChange={v => set('list_id', v)} options={[['', 'Ninguna'], ...data.lists.map(l => [l.id, l.name])]} /></div>}
          <label>¿Es una opción entre varias? Mismo nombre de grupo para las alternativas
            <input list="groups" value={f.option_group || ''} onChange={e => set('option_group', e.target.value)} placeholder="Ej. Sofá" />
            <datalist id="groups">{groups.map(g => <option key={g} value={g} />)}</datalist></label>
          <div className="lbl">Prioridad<div className="seg" style={{ margin: 0 }}>
            {[[1, 'Alta'], [2, 'Media'], [3, 'Baja']].map(([v, l]) => <button type="button" key={v} className={Number(f.priority) === v ? 'on' : ''} onClick={() => set('priority', v)}>{l}</button>)}
          </div></div>
          <label>Avisarme si baja de (€)<input type="number" inputMode="decimal" value={f.target_price ?? ''} onChange={e => set('target_price', e.target.value)} placeholder="Opcional" /></label>
          <div className="lbl">Foto
            <div className="photo-pick">
              <label className="btn small" style={{ color: 'var(--ink)' }}><Icon n="camera" />Hacer o elegir foto<input type="file" accept="image/*" hidden onChange={photo} /></label>
              {f.image_url && <button type="button" className="link" onClick={() => set('image_url', '')}>Quitar foto</button>}
            </div>
          </div>
          <label>Notas<textarea rows={3} value={f.notes || ''} onChange={e => set('notes', e.target.value)} placeholder="Medidas, color, código de descuento…" /></label>
        </>)}
        {err && <p className="error">{err}</p>}
        <button className="btn primary big" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
        {!it && <button type="button" className="btn big" disabled={busy} onClick={() => save(true)}>Guardar y añadir otro</button>}
      </form>
    </div>
  )
}
