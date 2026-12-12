import { Header, Bar, go, Empty } from '../ui'
import { eur, paid, linePrice, pendingPlan, changePct, discountPct, ago } from '../util'
import ItemRow from './ItemRow'

export default function Home({ data, household, user }) {
  const items = data.items
  const bought = items.filter(i => i.status === 'bought')
  const spent = bought.reduce((s, i) => s + paid(i), 0)
  const plan = pendingPlan(items)
  const pendingTotal = plan.reduce((s, i) => s + (linePrice(i) || 0), 0)
  const budget = household.budget
  const days = household.target_date ? Math.ceil((new Date(household.target_date) - new Date()) / 864e5) : null
  const rooms = [...data.rooms].sort((a, b) => a.position - b.position)
  const deals = items.filter(i => i.status === 'pending' && ((changePct(i) ?? 0) <= -1 || (discountPct(i) ?? 0) >= 1))
    .sort((a, b) => (changePct(a) ?? -discountPct(a)) - (changePct(b) ?? -discountPct(b))).slice(0, 5)
  const me = data.members.find(m => m.user_id === user.id)
  const unread = data.notifications.filter(n => !n.read)
  const lastCheck = items.map(i => i.last_checked).filter(Boolean).sort().pop()

  return (
    <div className="page">
      <Header title={`Hola${me?.display_name ? ', ' + me.display_name : ''} 👋`} sub={household.name}
        right={<button className="icon-btn" onClick={() => go('/avisos')} aria-label="Avisos">🔔{unread.length > 0 && <em className="dot">{unread.length}</em>}</button>} />

      {items.length === 0 ? (
        <Empty icon="🛋️" title="Aún no hay muebles">Pulsa ＋ para añadir el primero, o importa vuestra lista desde Ajustes.</Empty>
      ) : (<>
        <section className="card hero">
          <div className="hero-row">
            <div><small>Gastado</small><b className="big">{eur(spent, 0)}</b></div>
            <div><small>Falta por comprar</small><b className="big soft">{eur(pendingTotal, 0)}</b></div>
          </div>
          {budget ? (<>
            <Bar value={spent} max={budget} color="var(--accent)" />
            <div className="hero-foot">
              <span>Presupuesto {eur(budget, 0)}</span>
              <span className={spent + pendingTotal > budget ? 'up' : 'down'}>
                {spent + pendingTotal > budget ? `Te pasarías ${eur(spent + pendingTotal - budget, 0)}` : `Sobrarían ${eur(budget - spent - pendingTotal, 0)}`}
              </span>
            </div>
          </>) : <button className="link" onClick={() => go('/ajustes')}>Fijar un presupuesto total →</button>}
          {days != null && <div className="pill">{days > 0 ? `📅 Faltan ${days} días para la fecha objetivo` : days === 0 ? '📅 ¡Hoy es la fecha objetivo!' : `📅 Fecha objetivo superada hace ${-days} días`}</div>}
          <button className="btn small" onClick={() => go('/plan')}>💡 ¿Qué compro con mi presupuesto?</button>
        </section>

        {deals.length > 0 && (
          <section>
            <h3 className="sec">🔥 Bajadas y ofertas</h3>
            <div className="list">{deals.map(i => <ItemRow key={i.id} it={i} room={data.rooms.find(r => r.id === i.room_id)} showRoom />)}</div>
          </section>
        )}

        <section>
          <h3 className="sec">Por estancia</h3>
          <div className="grid">
            {rooms.map(r => {
              const ri = items.filter(i => i.room_id === r.id)
              if (!ri.length) return null
              const s = ri.filter(i => i.status === 'bought').reduce((a, i) => a + paid(i), 0)
              const p = pendingPlan(ri).reduce((a, i) => a + (linePrice(i) || 0), 0)
              const nb = ri.filter(i => i.status === 'bought').length
              return (
                <button key={r.id} className="tile" onClick={() => go('/estancia/' + r.id)}>
                  <span className="tile-i">{r.icon}</span><b>{r.name}</b>
                  <small>{nb}/{ri.filter(i => i.status !== 'discarded').length} comprados</small>
                  <Bar value={s} max={s + p} color="var(--accent)" />
                  <small>{eur(s, 0)} de {eur(s + p, 0)}</small>
                </button>
              )
            })}
          </div>
        </section>
        <p className="muted center tiny">Última revisión de precios: {ago(lastCheck)}</p>
      </>)}
    </div>
  )
}
