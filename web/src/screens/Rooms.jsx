import { useState } from 'react'
import { Header, go, Empty, Sheet, Icon, Collage, Meter, ProductCard } from '../ui'
import { eur, paid, linePrice, pendingPlan, fit, dimsText } from '../util'

const roomStats = (items, id) => {
  const ri = items.filter(i => i.room_id === id && i.status !== 'discarded')
  const s = ri.filter(i => i.status === 'bought').reduce((a, i) => a + paid(i), 0)
  const p = pendingPlan(ri).reduce((a, i) => a + (linePrice(i) || 0), 0)
  return { ri, s, p }
}

export function Rooms({ data, api }) {
  const [adding, setAdding] = useState(false)
  const rooms = [...data.rooms].sort((a, b) => a.position - b.position)
  return (
    <div className="page">
      <Header title="Estancias" right={<button className="icon-btn" onClick={() => setAdding(true)} aria-label="Nueva estancia"><Icon n="plus" /></button>} />
      <div className="rgrid">
        {rooms.map(r => {
          const { ri, s, p } = roomStats(data.items, r.id)
          return (
            <button key={r.id} className="room" onClick={() => go('/estancia/' + r.id)}>
              <Collage items={ri} />
              <b>{r.name}</b>
              <small>{ri.length ? `${ri.filter(i => i.status === 'bought').length} de ${ri.length} · ${eur(s + p, 0)}` : 'Vacía'}</small>
              <Meter value={s} max={r.budget || s + p} />
            </button>
          )
        })}
      </div>
      <RoomSheet open={adding} onClose={() => setAdding(false)} onSave={async v => { await api.add('rooms', { ...v, position: rooms.length + 1 }); setAdding(false) }} />
    </div>
  )
}

export function RoomSheet({ open, onClose, onSave, room, onDelete, onDeleteAll }) {
  const [name, setName] = useState(room?.name || '')
  const [budget, setBudget] = useState(room?.budget ?? '')
  return (
    <Sheet open={open} onClose={onClose} title={room ? 'Editar estancia' : 'Nueva estancia'}>
      <div className="form">
        <label>Nombre<input value={name} onChange={e => setName(e.target.value)} placeholder="Ej. Habitación del bebé" autoFocus /></label>
        <label>Presupuesto para esta estancia (opcional)<input type="number" inputMode="decimal" value={budget} onChange={e => setBudget(e.target.value)} placeholder="€" /></label>
        <button className="btn primary big" disabled={!name.trim()} onClick={() => onSave({ name: name.trim(), budget: budget === '' ? null : Number(budget) })}>Guardar</button>
        {onDelete && <button className="btn danger" onClick={onDelete}>Eliminar estancia (los muebles se conservan)</button>}
        {onDeleteAll && <button className="btn danger" onClick={onDeleteAll}>Eliminar estancia y todos sus muebles</button>}
      </div>
    </Sheet>
  )
}

// Agrupa las alternativas ("Sofá": 4 opciones) para mostrarlas juntas
export function GroupedGrid({ items, sub, spaces = [] }) {
  const nf = i => fit(i, spaces.find(s => s.id === i.space_id))?.ok === false
  const singles = items.filter(i => !i.option_group)
  const groups = {}
  for (const i of items.filter(i => i.option_group)) (groups[i.option_group] ||= []).push(i)
  const multi = Object.entries(groups).filter(([, v]) => v.length > 1)
  for (const [, v] of Object.entries(groups).filter(([, v]) => v.length === 1)) singles.push(v[0])
  return (<>
    {multi.map(([g, v]) => (
      <section key={g}>
        <div className="sec"><h3>{g}</h3><span className="muted tiny">{v.length} opciones{v.some(i => linePrice(i) != null) ? ' · desde ' + eur(Math.min(...v.filter(i => linePrice(i) != null).map(linePrice)), 0) : ''}</span></div>
        <div className="rail">{v.sort((a, b) => (linePrice(a) ?? 1e9) - (linePrice(b) ?? 1e9)).map(i => <ProductCard key={i.id} it={i} sub={sub?.(i)} noFit={nf(i)} />)}</div>
      </section>
    ))}
    {singles.length > 0 && <>
      {multi.length > 0 && <div className="sec"><h3>Resto</h3></div>}
      <div className="pgrid">{singles.sort((a, b) => a.name.localeCompare(b.name)).map(i => <ProductCard key={i.id} it={i} sub={sub?.(i)} noFit={nf(i)} />)}</div>
    </>}
  </>)
}

export function RoomDetail({ data, api, id }) {
  const room = data.rooms.find(r => r.id === id)
  const [edit, setEdit] = useState(false)
  const [show, setShow] = useState('pending')
  const [space, setSpace] = useState(null)
  if (!room) return <div className="page"><Header title="Estancia" onBack /><Empty title="No encontrada" /></div>
  const all = data.items.filter(i => i.room_id === id)
  const { ri, s, p } = roomStats(data.items, id)
  const shown = all.filter(i => i.status === show)
  const spaces = (data.spaces || []).filter(s => s.room_id === id)
  return (
    <div className="page">
      <Header title={room.name} onBack right={<button className="icon-btn" onClick={() => setEdit(true)} aria-label="Editar"><Icon n="edit" /></button>} />
      {ri.length > 0 && <div className="cover"><Collage items={ri} /></div>}
      <div className="stats">
        <div><span>Gastado</span><b>{eur(s, 0)}</b></div>
        <div><span>Falta</span><b>{eur(p, 0)}</b></div>
        {room.budget && <div><span>Presupuesto</span><b>{eur(room.budget, 0)}</b></div>}
      </div>
      <div className="sec"><h3>Medidas</h3><button onClick={() => setSpace({})}>+ Añadir hueco</button></div>
      {spaces.length === 0 ? <p className="muted tiny" style={{ marginTop: -4 }}>Apunta el espacio máximo de cada sitio (por ejemplo, el del mueble de la tele) y os avisaremos si un mueble no cabe.</p> : (
        <div className="spaces">{spaces.map(sp => {
          const its = data.items.filter(i => i.space_id === sp.id && i.status !== 'discarded')
          const bad = its.filter(i => fit(i, sp)?.ok === false).length
          return (
            <button key={sp.id} className="space" onClick={() => setSpace(sp)}>
              <Icon n="ruler" /><span><b>{sp.name}</b><small>máx. {dimsText(sp) || 'sin medidas'}</small>{its.length > 0 && <small>{its.length} {its.length === 1 ? 'mueble' : 'muebles'}{bad ? ` · ${bad} no ${bad === 1 ? 'cabe' : 'caben'}` : ''}</small>}</span>
            </button>
          )
        })}</div>
      )}
      <div className="seg">
        {[['pending', 'Pendientes'], ['bought', 'Comprados'], ['discarded', 'Descartados']].map(([k, l]) => (
          <button key={k} className={show === k ? 'on' : ''} onClick={() => setShow(k)}>{l} · {all.filter(i => i.status === k).length}</button>
        ))}
      </div>
      {shown.length ? <GroupedGrid items={shown} sub={i => i.store} spaces={spaces} />
        : <Empty title="Nada por aquí">Pulsa + para añadir un mueble a esta estancia.</Empty>}
      {edit && <RoomSheet open room={room} onClose={() => setEdit(false)}
        onSave={async v => { await api.save('rooms', id, v); setEdit(false) }}
        onDelete={async () => { if (confirm('¿Eliminar la estancia? Los muebles se quedan sin estancia.')) { await api.del('rooms', id); go('/estancias') } }}
        onDeleteAll={all.length > 0 && (async () => {
          if (!confirm(`¿Eliminar la estancia «${room.name}» y sus ${all.length} muebles? No se puede deshacer.`)) return
          await api.delMany('items', all.map(i => i.id)); await api.del('rooms', id); go('/estancias')
        })} />}
      {space && <SpaceSheet space={space} onClose={() => setSpace(null)}
        onSave={async v => { space.id ? await api.save('spaces', space.id, v) : await api.add('spaces', { ...v, room_id: id }); setSpace(null) }}
        onDelete={space.id && (async () => { if (confirm('¿Eliminar este hueco?')) { await api.del('spaces', space.id); setSpace(null) } })} />}
    </div>
  )
}

export function SpaceSheet({ space, onClose, onSave, onDelete }) {
  const [v, setV] = useState({ name: space.name || '', max_width: space.max_width ?? '', max_depth: space.max_depth ?? '', max_height: space.max_height ?? '', notes: space.notes || '' })
  const set = (k, x) => setV(p => ({ ...p, [k]: x }))
  const num = x => x === '' || x == null ? null : Number(String(x).replace(',', '.'))
  return (
    <Sheet open onClose={onClose} title={space.id ? 'Editar hueco' : 'Nuevo hueco'}>
      <div className="form">
        <label>¿Para qué es?<input value={v.name} onChange={e => set('name', e.target.value)} placeholder="Ej. Mueble de la tele" autoFocus={!space.id} /></label>
        <div className="lbl">Medidas máximas (cm)
          <div className="three">
            <label>Ancho<input type="number" inputMode="decimal" value={v.max_width} onChange={e => set('max_width', e.target.value)} /></label>
            <label>Fondo<input type="number" inputMode="decimal" value={v.max_depth} onChange={e => set('max_depth', e.target.value)} /></label>
            <label>Alto<input type="number" inputMode="decimal" value={v.max_height} onChange={e => set('max_height', e.target.value)} /></label>
          </div>
        </div>
        <label>Notas<textarea rows={2} value={v.notes} onChange={e => set('notes', e.target.value)} placeholder="Ej. dejar 10 cm a cada lado para el enchufe" /></label>
        <button className="btn primary big" disabled={!v.name.trim()} onClick={() => onSave({ name: v.name.trim(), max_width: num(v.max_width), max_depth: num(v.max_depth), max_height: num(v.max_height), notes: v.notes.trim() || null })}>Guardar</button>
        {onDelete && <button className="btn danger" onClick={onDelete}>Eliminar hueco</button>}
      </div>
    </Sheet>
  )
}
