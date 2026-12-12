import { Header, Empty, Photo, go, Icon } from '../ui'
import { eur, paid, fmtDate, paidText } from '../util'

export default function Spending({ data, household }) {
  const bought = data.items.filter(i => i.status === 'bought')
  const total = bought.reduce((s, i) => s + paid(i), 0)
  const rooms = [...data.rooms].sort((a, b) => a.position - b.position)
  const byRoom = [...rooms, { id: null, name: 'Sin estancia' }].map(r => {
    const its = bought.filter(i => (i.room_id || null) === r.id).sort((a, b) => paid(b) - paid(a))
    return { r, its, sum: its.reduce((s, i) => s + paid(i), 0) }
  }).filter(x => x.its.length).sort((a, b) => b.sum - a.sum)
  const max = Math.max(1, ...byRoom.map(x => x.sum))
  return (
    <div className="page">
      <Header title="Gastos" right={<button className="btn small primary" onClick={() => go('/nuevo?comprado=1')}><Icon n="plus" />Compra</button>} />
      <section className="hero">
        <p className="eyebrow">Total gastado en la casa</p>
        <p className="display">{eur(total)}</p>
        <div className="hero-sub">
          <div><span>Compras</span><b>{bought.filter(i => !i.gift).length}</b></div>
          {bought.some(i => i.gift) && <div><span>Regalos</span><b>{bought.filter(i => i.gift).length}</b></div>}
          {household.budget && <div><span>Del presupuesto</span><b>{Math.round(total / household.budget * 100)} %</b></div>}
        </div>
      </section>
      {bought.length > 0 && (() => { const n = bought.filter(i => !i.gift && !(data.receipts || []).some(r => r.item_id === i.id)).length; return (
        <button className="newsbar" onClick={() => go('/tickets')}>
          <span className="avatar sm"><Icon n="receipt" style={{ width: 16 }} /></span>
          <span><b>Tickets y garantías</b><small>{n ? `${n} ${n === 1 ? 'compra' : 'compras'} sin ticket guardado` : 'Todas las compras tienen su ticket'}</small></span>
          <Icon n="back" style={{ transform: 'rotate(180deg)', width: 18 }} />
        </button>) })()}
      {byRoom.length === 0 ? <Empty icon="euro" title="Aún no hay compras">Cuando marquéis un mueble como comprado, o apuntéis algo que ya teníais comprado con el botón "+ Compra", aquí veréis cuánto lleváis en cada estancia y en cada mueble.</Empty> :
        byRoom.map(({ r, its, sum }) => (
          <details key={r.id || 'none'} className="card spend" open={byRoom.length <= 3}>
            <summary>
              <div className="row-m"><b>{r.name}</b><div className="hbar"><i style={{ width: sum / max * 100 + '%' }} /></div></div>
              <b className="serif" style={{ fontSize: 24 }}>{eur(sum)}</b>
            </summary>
            {its.map(i => (
              <button key={i.id} className="spend-row" onClick={() => go('/item/' + i.id)}>
                <Photo src={i.image_url} size={40} /><span>{i.name}<small>{fmtDate(i.bought_at)}{i.store ? ' · ' + i.store : ''}</small></span><b>{paidText(i, eur)}</b>
              </button>
            ))}
            {r.budget && <p className="tiny muted">Presupuesto de la estancia: {eur(r.budget)} ({Math.round(sum / r.budget * 100)} % usado)</p>}
          </details>
        ))}
    </div>
  )
}
