import { useState } from 'react'
import { Header, go, Empty, Sheet, Icon, Collage, Meter, ProductCard } from '../ui'
import { eur, paid, linePrice, pendingPlan } from '../util'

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

export function RoomSheet({ open, onClose, onSave, room, onDelete }) {
  const [name, setName] = useState(room?.name || '')
  const [budget, setBudget] = useState(room?.budget ?? '')
  return (
    <Sheet open={open} onClose={onClose} title={room ? 'Editar estancia' : 'Nueva estancia'}>
      <div className="form">
        <label>Nombre<input value={name} onChange={e => setName(e.target.value)} placeholder="Ej. Habitación del bebé" autoFocus /></label>
        <label>Presupuesto para esta estancia (opcional)<input type="number" inputMode="decimal" value={budget} onChange={e => setBudget(e.target.value)} placeholder="€" /></label>
        <button className="btn primary big" disabled={!name.trim()} onClick={() => onSave({ name: name.trim(), budget: budget === '' ? null : Number(budget) })}>Guardar</button>
        {onDelete && <button className="btn danger" onClick={onDelete}>Eliminar estancia</button>}
      </div>
    </Sheet>
  )
}

// Agrupa las alternativas ("Sofá": 4 opciones) para mostrarlas juntas
export function GroupedGrid({ items, sub }) {
  const singles = items.filter(i => !i.option_group)
  const groups = {}
  for (const i of items.filter(i => i.option_group)) (groups[i.option_group] ||= []).push(i)
  const multi = Object.entries(groups).filter(([, v]) => v.length > 1)
  for (const [, v] of Object.entries(groups).filter(([, v]) => v.length === 1)) singles.push(v[0])
  return (<>
    {multi.map(([g, v]) => (
      <section key={g}>
        <div className="sec"><h3>{g}</h3><span className="muted tiny">{v.length} opciones{v.some(i => linePrice(i) != null) ? ' · desde ' + eur(Math.min(...v.filter(i => linePrice(i) != null).map(linePrice)), 0) : ''}</span></div>
        <div className="rail">{v.sort((a, b) => (linePrice(a) ?? 1e9) - (linePrice(b) ?? 1e9)).map(i => <ProductCard key={i.id} it={i} sub={sub?.(i)} />)}</div>
      </section>
    ))}
    {singles.length > 0 && <>
      {multi.length > 0 && <div className="sec"><h3>Resto</h3></div>}
      <div className="pgrid">{singles.sort((a, b) => a.name.localeCompare(b.name)).map(i => <ProductCard key={i.id} it={i} sub={sub?.(i)} />)}</div>
    </>}
  </>)
}

export function RoomDetail({ data, api, id }) {
  const room = data.rooms.find(r => r.id === id)
  const [edit, setEdit] = useState(false)
  const [show, setShow] = useState('pending')
  if (!room) return <div className="page"><Header title="Estancia" onBack /><Empty title="No encontrada" /></div>
  const all = data.items.filter(i => i.room_id === id)
  const { ri, s, p } = roomStats(data.items, id)
  const shown = all.filter(i => i.status === show)
  return (
    <div className="page">
      <Header title={room.name} onBack right={<button className="icon-btn" onClick={() => setEdit(true)} aria-label="Editar"><Icon n="edit" /></button>} />
      {ri.length > 0 && <div className="cover"><Collage items={ri} /></div>}
      <div className="stats">
        <div><span>Gastado</span><b>{eur(s, 0)}</b></div>
        <div><span>Falta</span><b>{eur(p, 0)}</b></div>
        {room.budget && <div><span>Presupuesto</span><b>{eur(room.budget, 0)}</b></div>}
      </div>
      <div className="seg">
        {[['pending', 'Pendientes'], ['bought', 'Comprados'], ['discarded', 'Descartados']].map(([k, l]) => (
          <button key={k} className={show === k ? 'on' : ''} onClick={() => setShow(k)}>{l} · {all.filter(i => i.status === k).length}</button>
        ))}
      </div>
      {shown.length ? <GroupedGrid items={shown} sub={i => i.store} />
        : <Empty title="Nada por aquí">Pulsa + para añadir un mueble a esta estancia.</Empty>}
      {edit && <RoomSheet open room={room} onClose={() => setEdit(false)}
        onSave={async v => { await api.save('rooms', id, v); setEdit(false) }}
        onDelete={async () => { if (confirm('¿Eliminar la estancia? Los muebles se quedan sin estancia.')) { await api.del('rooms', id); go('/estancias') } }} />}
    </div>
  )
}
