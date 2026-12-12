import { useState } from 'react'
import { Header, Photo, go, Chips } from '../ui'
import { eur, paid, linePrice, pendingPlan, discountPct, changePct } from '../util'

export default function Planner({ data, household }) {
  const spent = data.items.filter(i => i.status === 'bought').reduce((s, i) => s + paid(i), 0)
  const [budget, setBudget] = useState(household.budget ? Math.max(0, Math.round(household.budget - spent)) : 2000)
  const [room, setRoom] = useState('')
  const deal = i => Math.max(discountPct(i) ?? 0, -(changePct(i) ?? 0))
  const cands = pendingPlan(data.items).filter(i => linePrice(i) != null && (!room || i.room_id === room) && i.in_stock !== false)
    .sort((a, b) => (a.priority ?? 2) - (b.priority ?? 2) || deal(b) - deal(a) || linePrice(a) - linePrice(b))
  let left = Number(budget) || 0
  const pick = [], skip = []
  for (const i of cands) { if (linePrice(i) <= left) { pick.push(i); left -= linePrice(i) } else skip.push(i) }
  const roomOf = i => data.rooms.find(r => r.id === i.room_id)
  return (
    <div className="page">
      <Header title="¿Qué compramos?" onBack />
      <section className="form">
        <label>Tenemos para gastar (€)<input type="number" inputMode="decimal" value={budget} onChange={e => setBudget(e.target.value)} style={{ font: '400 40px var(--serif)', padding: '10px 14px' }} /></label>
        <div className="lbl">En<Chips value={room} onChange={setRoom} options={[['', 'Toda la casa'], ...[...data.rooms].sort((a, b) => a.position - b.position).map(r => [r.id, r.name])]} /></div>
        <small className="muted">Elige primero lo de prioridad alta y lo que está de oferta. De cada grupo de alternativas coge la más barata.</small>
      </section>
      <div className="sec"><h3>Os da para {pick.length} muebles</h3><span className="muted tiny">sobran {eur(left, 0)}</span></div>
      <div className="list">{pick.map(i => (
        <button key={i.id} className="row" onClick={() => go('/item/' + i.id)}>
          <Photo src={i.image_url} size={48} />
          <div className="row-m"><b>{i.name}</b><small>{roomOf(i)?.name}{deal(i) >= 1 ? ` · −${Math.round(deal(i))} %` : ''}{i.priority === 1 ? ' · prioridad alta' : ''}</small></div>
          <div className="row-p"><b>{eur(linePrice(i), 0)}</b></div>
        </button>))}
      </div>
      {skip.length > 0 && <>
        <div className="sec"><h3>No entra ahora</h3><span className="muted tiny">{skip.length}</span></div>
        <p className="muted tiny">Los más baratos que se quedan fuera: {skip.sort((a, b) => linePrice(a) - linePrice(b)).slice(0, 3).map(i => `${i.name} (${eur(linePrice(i), 0)})`).join(', ')}. Pon un precio objetivo en ellos y os avisaremos si bajan.</p>
      </>}
    </div>
  )
}
