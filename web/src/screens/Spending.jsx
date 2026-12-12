import { Header, Bar, Empty, Photo, go } from '../ui'
import { eur, paid, fmtDate } from '../util'

export default function Spending({ data, household }) {
  const bought = data.items.filter(i => i.status === 'bought')
  const total = bought.reduce((s, i) => s + paid(i), 0)
  const rooms = [...data.rooms].sort((a, b) => a.position - b.position)
  const byRoom = [...rooms, { id: null, name: 'Sin estancia', icon: '❔' }].map(r => {
    const its = bought.filter(i => (i.room_id || null) === r.id).sort((a, b) => paid(b) - paid(a))
    return { r, its, sum: its.reduce((s, i) => s + paid(i), 0) }
  }).filter(x => x.its.length).sort((a, b) => b.sum - a.sum)
  const max = Math.max(1, ...byRoom.map(x => x.sum))
  return (
    <div className="page">
      <Header title="Gastos" sub={household.budget ? `${eur(total, 0)} de ${eur(household.budget, 0)}` : `${bought.length} compras`} />
      <section className="card hero">
        <small>Total gastado en la casa</small><b className="big">{eur(total)}</b>
        {household.budget && <Bar value={total} max={household.budget} color="var(--accent)" />}
      </section>
      {byRoom.length === 0 ? <Empty icon="💶" title="Aún no hay compras">Cuando marquéis un mueble como comprado, aquí veréis cuánto lleváis gastado en cada estancia.</Empty> :
        byRoom.map(({ r, its, sum }) => (
          <details key={r.id || 'none'} className="card spend" open={byRoom.length <= 3}>
            <summary>
              <span className="row-i">{r.icon}</span>
              <div className="row-m"><b>{r.name}</b><Bar value={sum} max={max} color="var(--accent)" /></div>
              <b>{eur(sum, 0)}</b>
            </summary>
            {its.map(i => (
              <button key={i.id} className="spend-row" onClick={() => go('/item/' + i.id)}>
                <Photo src={i.image_url} size={36} icon={r.icon} /><span>{i.name}<small>{fmtDate(i.bought_at)}{i.store ? ' · ' + i.store : ''}</small></span><b>{eur(paid(i))}</b>
              </button>
            ))}
            {r.budget && <p className="tiny muted">Presupuesto de la estancia: {eur(r.budget, 0)} ({Math.round(sum / r.budget * 100)} % usado)</p>}
          </details>
        ))}
    </div>
  )
}
