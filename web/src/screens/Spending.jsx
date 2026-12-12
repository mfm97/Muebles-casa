import { Header, Empty, Photo, go, Icon } from '../ui'
import { eur, paid, fmtDate } from '../util'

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
        <p className="display">{eur(total, 0)}</p>
        <div className="hero-sub">
          <div><span>Compras</span><b>{bought.length}</b></div>
          {household.budget && <div><span>Del presupuesto</span><b>{Math.round(total / household.budget * 100)} %</b></div>}
        </div>
      </section>
      {byRoom.length === 0 ? <Empty icon="euro" title="Aún no hay compras">Cuando marquéis un mueble como comprado, o apuntéis algo que ya teníais comprado con el botón "+ Compra", aquí veréis cuánto lleváis en cada estancia y en cada mueble.</Empty> :
        byRoom.map(({ r, its, sum }) => (
          <details key={r.id || 'none'} className="card spend" open={byRoom.length <= 3}>
            <summary>
              <div className="row-m"><b>{r.name}</b><div className="hbar"><i style={{ width: sum / max * 100 + '%' }} /></div></div>
              <b className="serif" style={{ fontSize: 24 }}>{eur(sum, 0)}</b>
            </summary>
            {its.map(i => (
              <button key={i.id} className="spend-row" onClick={() => go('/item/' + i.id)}>
                <Photo src={i.image_url} size={40} /><span>{i.name}<small>{fmtDate(i.bought_at)}{i.store ? ' · ' + i.store : ''}</small></span><b>{eur(paid(i))}</b>
              </button>
            ))}
            {r.budget && <p className="tiny muted">Presupuesto de la estancia: {eur(r.budget, 0)} ({Math.round(sum / r.budget * 100)} % usado)</p>}
          </details>
        ))}
    </div>
  )
}
