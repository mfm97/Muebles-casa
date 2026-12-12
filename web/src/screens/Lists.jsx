import { useState } from 'react'
import { Header, go, Empty, Sheet } from '../ui'
import { eur, linePrice, paid, changePct, discountPct } from '../util'
import ItemRow from './ItemRow'

const SMART = [
  ['pendientes', '🛒', 'Todo lo pendiente', i => i.status === 'pending'],
  ['ofertas', '🔥', 'En oferta o más baratos', i => i.status === 'pending' && ((changePct(i) ?? 0) <= -1 || (discountPct(i) ?? 0) >= 1)],
  ['sinprecio', '❓', 'Sin precio', i => i.status === 'pending' && linePrice(i) == null],
  ['comprados', '✅', 'Comprados', i => i.status === 'bought'],
]

export function Lists({ data, api }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('📋')
  return (
    <div className="page">
      <Header title="Listas" right={<button className="icon-btn" onClick={() => setOpen(true)} aria-label="Nueva lista">＋</button>} />
      <h3 className="sec">Vuestras listas</h3>
      {data.lists.length === 0 && <p className="muted">Crea listas para agrupar muebles como quieras: "Imprescindibles para mudarnos", "Ideas", "Rebajas de enero"...</p>}
      <div className="list">
        {data.lists.map(l => {
          const li = data.items.filter(i => i.list_id === l.id)
          return (
            <button key={l.id} className="row" onClick={() => go('/lista/' + l.id)}>
              <span className="row-i">{l.icon}</span>
              <div className="row-m"><b>{l.name}</b><small>{li.length} muebles · {li.filter(i => i.status === 'bought').length} comprados</small></div>
              <div className="row-p"><b>{eur(li.filter(i => i.status === 'pending').reduce((s, i) => s + (linePrice(i) || 0), 0), 0)}</b><small>pendiente</small></div>
            </button>
          )
        })}
      </div>
      <h3 className="sec">Listas automáticas</h3>
      <div className="list">
        {SMART.map(([k, ic, n, f]) => (
          <button key={k} className="row" onClick={() => go('/lista/' + k)}>
            <span className="row-i">{ic}</span><div className="row-m"><b>{n}</b></div><div className="row-p"><b>{data.items.filter(f).length}</b></div>
          </button>
        ))}
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title="Nueva lista">
        <div className="form">
          <label>Nombre<input value={name} onChange={e => setName(e.target.value)} placeholder="Ej. Imprescindibles para mudarnos" autoFocus /></label>
          <div className="icons">{['📋', '⭐', '🚚', '💡', '🎁', '🏷️', '❤️', '🧰'].map(i => <button key={i} className={i === icon ? 'on' : ''} onClick={() => setIcon(i)}>{i}</button>)}</div>
          <button className="btn primary" disabled={!name.trim()} onClick={async () => { const l = await api.add('lists', { name: name.trim(), icon }); setOpen(false); setName(''); go('/lista/' + l.id) }}>Crear lista</button>
        </div>
      </Sheet>
    </div>
  )
}

export function ListDetail({ data, api, id }) {
  const smart = SMART.find(s => s[0] === id)
  const list = data.lists.find(l => l.id === id)
  const [picking, setPicking] = useState(false)
  if (!smart && !list) return <div className="page"><Header title="Lista" onBack /><Empty icon="🤷" title="No encontrada" /></div>
  const items = data.items.filter(smart ? smart[3] : i => i.list_id === id)
  const total = items.reduce((s, i) => s + (i.status === 'bought' ? paid(i) : (linePrice(i) || 0)), 0)
  const room = i => data.rooms.find(r => r.id === i.room_id)
  return (
    <div className="page">
      <Header title={(smart ? smart[1] + ' ' + smart[2] : list.icon + ' ' + list.name)} sub={`${items.length} muebles · ${eur(total, 0)}`} onBack
        right={list && <button className="icon-btn" aria-label="Eliminar lista" onClick={async () => { if (confirm('¿Eliminar la lista? Los muebles no se borran.')) { await api.del('lists', id); go('/listas') } }}>🗑️</button>} />
      {list && <button className="btn small" onClick={() => setPicking(true)}>＋ Añadir muebles que ya tengo guardados</button>}
      {items.length ? <div className="list">{items.map(i => <ItemRow key={i.id} it={i} room={room(i)} showRoom />)}</div>
        : <Empty icon="📋" title="Lista vacía">Añade muebles con ＋ o desde la ficha de cada mueble.</Empty>}
      <Sheet open={picking} onClose={() => setPicking(false)} title="Añadir a la lista">
        <div className="pick">
          {data.items.filter(i => i.status !== 'discarded').map(i => (
            <label key={i.id} className="pick-row">
              <input type="checkbox" checked={i.list_id === id} onChange={e => api.save('items', i.id, { list_id: e.target.checked ? id : null })} />
              <span>{room(i)?.icon} {i.name}</span>
            </label>
          ))}
        </div>
        <button className="btn primary" onClick={() => setPicking(false)}>Listo</button>
      </Sheet>
    </div>
  )
}
