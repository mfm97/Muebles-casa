import { useState } from 'react'
import { Header, Bar, go, Empty, Sheet } from '../ui'
import { eur, paid, linePrice, pendingPlan } from '../util'
import ItemRow from './ItemRow'

export function Rooms({ data, api }) {
  const [adding, setAdding] = useState(false)
  const rooms = [...data.rooms].sort((a, b) => a.position - b.position)
  return (
    <div className="page">
      <Header title="Estancias" right={<button className="icon-btn" onClick={() => setAdding(true)} aria-label="Nueva estancia">＋</button>} />
      <div className="list">
        {rooms.map(r => {
          const ri = data.items.filter(i => i.room_id === r.id)
          const s = ri.filter(i => i.status === 'bought').reduce((a, i) => a + paid(i), 0)
          const p = pendingPlan(ri).reduce((a, i) => a + (linePrice(i) || 0), 0)
          return (
            <button key={r.id} className="row" onClick={() => go('/estancia/' + r.id)}>
              <span className="row-i">{r.icon}</span>
              <div className="row-m"><b>{r.name}</b><small>{ri.filter(i => i.status !== 'discarded').length} muebles · gastado {eur(s, 0)}</small><Bar value={s} max={r.budget || s + p} color="var(--accent)" /></div>
              <div className="row-p"><b>{eur(s + p, 0)}</b><small>{r.budget ? 'de ' + eur(r.budget, 0) : 'previsto'}</small></div>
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
  const [icon, setIcon] = useState(room?.icon || '🏠')
  const [budget, setBudget] = useState(room?.budget ?? '')
  const icons = ['🛋️', '🍽️', '🚪', '🛏️', '👶', '👗', '💻', '🛁', '🍳', '🌿', '🧺', '🚗', '📦', '🏠']
  return (
    <Sheet open={open} onClose={onClose} title={room ? 'Editar estancia' : 'Nueva estancia'}>
      <div className="form">
        <label>Nombre<input value={name} onChange={e => setName(e.target.value)} placeholder="Ej. Habitación bebé" autoFocus /></label>
        <div className="icons">{icons.map(i => <button key={i} className={i === icon ? 'on' : ''} onClick={() => setIcon(i)}>{i}</button>)}</div>
        <label>Presupuesto para esta estancia (opcional)<input type="number" inputMode="decimal" value={budget} onChange={e => setBudget(e.target.value)} placeholder="€" /></label>
        <button className="btn primary" disabled={!name.trim()} onClick={() => onSave({ name: name.trim(), icon, budget: budget === '' ? null : Number(budget) })}>Guardar</button>
        {onDelete && <button className="btn danger" onClick={onDelete}>Eliminar estancia</button>}
      </div>
    </Sheet>
  )
}

export function RoomDetail({ data, api, id }) {
  const room = data.rooms.find(r => r.id === id)
  const [edit, setEdit] = useState(false)
  const [show, setShow] = useState('pending')
  if (!room) return <div className="page"><Header title="Estancia" onBack /><Empty icon="🤷" title="No encontrada" /></div>
  const ri = data.items.filter(i => i.room_id === id)
  const bought = ri.filter(i => i.status === 'bought')
  const s = bought.reduce((a, i) => a + paid(i), 0)
  const p = pendingPlan(ri).reduce((a, i) => a + (linePrice(i) || 0), 0)
  const shown = ri.filter(i => i.status === show).sort((a, b) => (a.option_group || '~').localeCompare(b.option_group || '~') || a.name.localeCompare(b.name))
  return (
    <div className="page">
      <Header title={room.icon + ' ' + room.name} onBack right={<button className="icon-btn" onClick={() => setEdit(true)} aria-label="Editar">✏️</button>} />
      <section className="card hero">
        <div className="hero-row">
          <div><small>Gastado</small><b className="big">{eur(s, 0)}</b></div>
          <div><small>Falta (estimado)</small><b className="big soft">{eur(p, 0)}</b></div>
        </div>
        {room.budget && <><Bar value={s} max={room.budget} color="var(--accent)" /><div className="hero-foot"><span>Presupuesto {eur(room.budget, 0)}</span><span className={s + p > room.budget ? 'up' : 'down'}>{s + p > room.budget ? 'Te pasarías ' + eur(s + p - room.budget, 0) : 'Sobrarían ' + eur(room.budget - s - p, 0)}</span></div></>}
        <small className="muted">Si hay varias opciones para un mismo mueble, el estimado cuenta solo la más barata.</small>
      </section>
      <div className="seg">
        {[['pending', 'Pendientes'], ['bought', 'Comprados'], ['discarded', 'Descartados']].map(([k, l]) => (
          <button key={k} className={show === k ? 'on' : ''} onClick={() => setShow(k)}>{l} ({ri.filter(i => i.status === k).length})</button>
        ))}
      </div>
      {shown.length ? <div className="list">{shown.map(i => <ItemRow key={i.id} it={i} room={room} />)}</div>
        : <Empty icon={room.icon} title="Nada por aquí">Pulsa ＋ para añadir un mueble a esta estancia.</Empty>}
      {edit && <RoomSheet open room={room} onClose={() => setEdit(false)}
        onSave={async v => { await api.save('rooms', id, v); setEdit(false) }}
        onDelete={async () => { if (confirm('¿Eliminar la estancia? Los muebles se quedan sin estancia.')) { await api.del('rooms', id); go('/estancias') } }} />}
    </div>
  )
}
