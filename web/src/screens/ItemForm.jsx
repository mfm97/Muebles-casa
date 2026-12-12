import { useState } from 'react'
import * as db from '../db'
import { Header, Photo, back, go } from '../ui'
import { storeFromUrl, nameFromUrl } from '../util'

export default function ItemForm({ data, api, household, id, params }) {
  const it = id ? data.items.find(i => i.id === id) : null
  const [f, setF] = useState(() => it ? { ...it } : {
    name: '', url: '', room_id: params.get('room') || '', list_id: params.get('list') || '', noted_price: '', quantity: 1,
    priority: 2, option_group: '', target_price: '', notes: '', image_url: '',
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  const groups = [...new Set(data.items.filter(i => i.option_group && (!f.room_id || i.room_id === f.room_id)).map(i => i.option_group))]

  function onUrl(v) {
    const m = v.match(/https?:\/\/\S+/)
    const url = m ? m[0] : v
    setF(p => {
      const auto = !p.name || p.name === nameFromUrl(p.url || '')
      return { ...p, url, name: auto && m ? nameFromUrl(url) : p.name, store: m ? storeFromUrl(url) : p.store }
    })
  }
  async function photo(e) {
    const file = e.target.files?.[0]; if (!file) return
    setBusy(true); setErr(null)
    try { set('image_url', await db.uploadPhoto(file, household.id)) } catch (er) { setErr('No se pudo subir la foto: ' + er.message) } finally { setBusy(false) }
  }
  async function save(e) {
    e.preventDefault(); setBusy(true); setErr(null)
    const num = v => v === '' || v == null ? null : Number(v)
    const url = f.url?.trim() || null
    const row = {
      name: f.name.trim() || nameFromUrl(url) || 'Mueble', url, store: url ? (f.store || storeFromUrl(url)) : f.store || null,
      room_id: f.room_id || null, list_id: f.list_id || null, noted_price: num(f.noted_price), quantity: Number(f.quantity) || 1,
      priority: Number(f.priority), option_group: f.option_group?.trim() || null, target_price: num(f.target_price),
      notes: f.notes?.trim() || null, image_url: f.image_url || null,
    }
    if (url && (!it || it.url !== url)) Object.assign(row, { fetch_requested: true, current_price: null, regular_price: null, last_error: null, ...(it && it.url && it.image_url === f.image_url ? { image_url: null } : {}) })
    if (!url) Object.assign(row, { current_price: null, regular_price: null, fetch_requested: false })
    try {
      if (it) { await api.save('items', id, row); back() }
      else { const r = await api.add('items', { ...row, created_by: db.DEMO ? undefined : api.user.id }); go('/item/' + r.id) }
    } catch (er) { setErr(er.message); setBusy(false) }
  }
  return (
    <div className="page">
      <Header title={it ? 'Editar mueble' : 'Añadir mueble'} onBack />
      <form className="form" onSubmit={save}>
        <label>Enlace de la tienda <small className="muted">(pégalo y leemos el precio y la foto solos)</small>
          <input type="url" inputMode="url" value={f.url || ''} onChange={e => onUrl(e.target.value)} placeholder="https://www.sklum.com/…" /></label>
        <label>Nombre para identificarlo<input value={f.name} onChange={e => set('name', e.target.value)} placeholder="Ej. Sofá gris del salón" required={!f.url} /></label>
        <div className="two">
          <label>Estancia<select value={f.room_id || ''} onChange={e => set('room_id', e.target.value)}>
            <option value="">—</option>
            {[...data.rooms].sort((a, b) => a.position - b.position).map(r => <option key={r.id} value={r.id}>{r.icon} {r.name}</option>)}
          </select></label>
          <label>Lista<select value={f.list_id || ''} onChange={e => set('list_id', e.target.value)}>
            <option value="">—</option>
            {data.lists.map(l => <option key={l.id} value={l.id}>{l.icon} {l.name}</option>)}
          </select></label>
        </div>
        <div className="two">
          <label>Precio (€) <small className="muted">{f.url ? 'si no se lee solo' : ''}</small><input type="number" inputMode="decimal" step="0.01" value={f.noted_price ?? ''} onChange={e => set('noted_price', e.target.value)} /></label>
          <label>Cantidad<input type="number" inputMode="numeric" min="1" value={f.quantity} onChange={e => set('quantity', e.target.value)} /></label>
        </div>
        <label>Prioridad<div className="seg">
          {[[1, '🔴 Alta'], [2, '🟡 Media'], [3, '⚪ Baja']].map(([v, l]) => <button type="button" key={v} className={Number(f.priority) === v ? 'on' : ''} onClick={() => set('priority', v)}>{l}</button>)}
        </div></label>
        <label>¿Es una opción entre varias? <small className="muted">Ponle el mismo nombre de grupo (ej. "Sofá") a las alternativas</small>
          <input list="groups" value={f.option_group || ''} onChange={e => set('option_group', e.target.value)} placeholder="Ej. Sofá" />
          <datalist id="groups">{groups.map(g => <option key={g} value={g} />)}</datalist></label>
        <label>Avisarme si baja de (€)<input type="number" inputMode="decimal" value={f.target_price ?? ''} onChange={e => set('target_price', e.target.value)} placeholder="Opcional" /></label>
        <label>Foto <small className="muted">{f.url ? '(se coge la de la web; o haz una tú)' : ''}</small></label>
        <div className="photo-pick">
          <Photo src={f.image_url} size={72} />
          <label className="btn small">📷 Hacer / elegir foto<input type="file" accept="image/*" hidden onChange={photo} /></label>
          {f.image_url && <button type="button" className="link" onClick={() => set('image_url', '')}>Quitar</button>}
        </div>
        <label>Notas<textarea rows={3} value={f.notes || ''} onChange={e => set('notes', e.target.value)} placeholder="Medidas, color, código de descuento…" /></label>
        {err && <p className="error">{err}</p>}
        <button className="btn primary big" disabled={busy}>{busy ? '…' : 'Guardar'}</button>
      </form>
    </div>
  )
}
