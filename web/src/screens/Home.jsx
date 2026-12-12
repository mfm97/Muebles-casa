import { Header, go, Empty, Icon, ProductCard, Collage, Meter } from '../ui'
import { eur, paid, linePrice, pendingPlan, changePct, discountPct, ago, findDuplicates, linkIssue } from '../util'
import { describe } from './Alerts'

const SHADES = ['var(--lime)', '#9fbf3a', '#6e8a24', '#c9c4b8', '#a39d90', '#7d776b', '#5a554b', '#e8e2d0', '#d0c8b0']

export default function Home({ data, household, user }) {
  const items = data.items
  const bought = items.filter(i => i.status === 'bought')
  const spent = bought.reduce((s, i) => s + paid(i), 0)
  const plan = pendingPlan(items)
  const pendingTotal = plan.reduce((s, i) => s + (linePrice(i) || 0), 0)
  const budget = household.budget
  const days = household.target_date ? Math.ceil((new Date(household.target_date) - new Date()) / 864e5) : null
  const rooms = [...data.rooms].sort((a, b) => a.position - b.position)
  const deal = i => Math.max(discountPct(i) ?? 0, -(changePct(i) ?? 0))
  const deals = items.filter(i => i.status === 'pending' && deal(i) >= 1).sort((a, b) => deal(b) - deal(a)).slice(0, 10)
  const recent = [...items].filter(i => i.status === 'pending').sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')).slice(0, 8)
  const me = data.members.find(m => m.user_id === user.id)
  const seen = localStorage.getItem('novedadesVistas') || ''
  const news = (data.activity || []).filter(a => a.actor !== user.id && a.updated_at > seen)
  const unread = data.notifications.filter(n => !n.read).length + news.length
  const lastCheck = items.map(i => i.last_checked).filter(Boolean).sort().pop()
  const total = spent + pendingTotal
  const roomSpent = rooms.map((r, k) => ({ r, k, v: bought.filter(i => i.room_id === r.id).reduce((s, i) => s + paid(i), 0) })).filter(x => x.v > 0)

  return (
    <div className="page">
      <Header title={household.name} sub={me?.display_name ? `Hola, ${me.display_name}` : null}
        right={<>
          <button className="icon-btn" onClick={() => go('/avisos')} aria-label="Avisos"><Icon n="bell" />{unread > 0 && <span className="dot" />}</button>
          <button className="avatar" onClick={() => go('/ajustes')} aria-label="Ajustes">{(me?.display_name || 'A')[0].toUpperCase()}</button>
        </>} />

      {items.length === 0 ? (<>
        <Empty title="Empezad a amueblar">Pega el enlace de un mueble con el botón + y se rellenan solos el nombre, la foto y el precio.</Empty>
        <div className="quick">
          <button onClick={() => go('/varios')}><Icon n="layers" />Añadir varios enlaces</button>
          <button onClick={() => go('/ajustes')}><Icon n="download" />Importar nuestra lista</button>
          <button onClick={() => go('/nuevo?comprado=1')}><Icon n="check" />Apuntar algo ya comprado</button>
          <button onClick={() => go('/cupones')}><Icon n="tag" />Códigos de descuento</button>
        </div>
      </>) : (<>
        <section className="hero">
          <p className="eyebrow">Falta por comprar</p>
          <p className="display">{eur(pendingTotal)}</p>
          <div className="hero-sub">
            <div><span>Gastado</span><b>{eur(spent)}</b></div>
            {budget ? <div><span>Presupuesto</span><b>{eur(budget)}</b></div> : null}
            {budget ? <div><span>{total > budget ? 'Te pasas' : 'Sobra'}</span><b style={{ color: total > budget ? '#ff8a8d' : 'var(--lime)' }}>{eur(Math.abs(budget - total))}</b></div> : null}
          </div>
          <div className="stack" title="Gastado por estancia">
            {roomSpent.map(x => <i key={x.r.id} style={{ width: (x.v / Math.max(total, budget || 0) * 100) + '%', background: SHADES[x.k % SHADES.length] }} />)}
          </div>
          {days != null ? <span className="chip-lime">{days > 0 ? `Faltan ${days} días para la fecha objetivo` : days === 0 ? 'Hoy es la fecha objetivo' : `Fecha objetivo superada hace ${-days} días`}</span>
            : !budget && <button className="chip-lime" style={{ border: 0 }} onClick={() => go('/ajustes')}>Fijar presupuesto y fecha →</button>}
        </section>
        <div className="quick">
          <button onClick={() => go('/plan')}><Icon n="spark" />¿Qué compramos con lo que tenemos?</button>
          <button onClick={() => go('/varios')}><Icon n="layers" />Añadir varios enlaces de golpe</button>
          <button onClick={() => go('/nuevo?comprado=1')}><Icon n="check" />Apuntar algo ya comprado</button>
          <button onClick={() => go('/cupones')}><Icon n="tag" />Códigos de descuento{(data.coupons || []).filter(c => !c.used).length ? ` · ${(data.coupons || []).filter(c => !c.used).length}` : ''}</button>
        </div>

        {deals.length > 0 && (<>
          <div className="sec"><h3>Han bajado</h3><a href="#/lista/ofertas">Ver todo</a></div>
          <div className="rail">{deals.map(i => <ProductCard key={i.id} it={i} sub={i.store} />)}</div>
        </>)}

        {news.length > 0 && (
          <button className="newsbar" onClick={() => go('/avisos?tab=novedades')}>
            <span className="avatar sm">{(data.members.find(m => m.user_id === news[0].actor)?.display_name || '?')[0].toUpperCase()}</span>
            <span><b>{news.length} {news.length === 1 ? 'novedad' : 'novedades'}</b><small>{describe(news[0], data.members.find(m => m.user_id === news[0].actor)?.display_name || 'Tu pareja')}</small></span>
            <Icon n="back" style={{ transform: 'rotate(180deg)', width: 18 }} />
          </button>
        )}

        {(() => { const n = findDuplicates(data.items).reduce((k, g) => k + g.remove.length, 0); return n > 0 && (
          <button className="newsbar" onClick={() => go('/ajustes')}>
            <span className="avatar sm"><Icon n="copy" style={{ width: 16 }} /></span>
            <span><b>{n} {n === 1 ? 'mueble repetido' : 'muebles repetidos'}</b><small>Tócalo para quitarlos sin perder datos</small></span>
            <Icon n="back" style={{ transform: 'rotate(180deg)', width: 18 }} />
          </button>) })()}

        {(() => { const iss = data.items.map(linkIssue), prob = iss.filter(x => x?.kind === 'problem').length, man = iss.filter(x => x?.kind === 'manual').length; return (prob > 0 || man > 0) && (
          <button className="newsbar" onClick={() => go(prob ? '/lista/revisar' : '/lista/amano')}>
            <span className="avatar sm"><Icon n="bell" style={{ width: 16 }} /></span>
            <span><b>{prob ? `${prob} ${prob === 1 ? 'mueble para revisar' : 'muebles para revisar'}` : `${man} ${man === 1 ? 'precio' : 'precios'} a mano`}</b><small>{prob ? 'Enlaces rotos, sin precio o agotados' : 'Tiendas que no dejan leer el precio: apúntalo tú'}{prob && man ? ` · ${man} con precio a mano` : ''}</small></span>
            <Icon n="back" style={{ transform: 'rotate(180deg)', width: 18 }} />
          </button>) })()}

        <div className="sec"><h3>Estancias</h3><a href="#/estancias">Ver todas</a></div>
        <div className="rgrid">
          {rooms.map(r => {
            const ri = items.filter(i => i.room_id === r.id && i.status !== 'discarded')
            if (!ri.length) return null
            const s = ri.filter(i => i.status === 'bought').reduce((a, i) => a + paid(i), 0)
            const p = pendingPlan(ri).reduce((a, i) => a + (linePrice(i) || 0), 0)
            return (
              <button key={r.id} className="room" onClick={() => go('/estancia/' + r.id)}>
                <Collage items={ri} />
                <b>{r.name}</b>
                <small>{ri.filter(i => i.status === 'bought').length} de {ri.length} · {eur(s + p)}</small>
                <Meter value={s} max={s + p} />
              </button>
            )
          })}
        </div>

        {deals.length === 0 && recent.length > 0 && (<>
          <div className="sec"><h3>Últimos añadidos</h3></div>
          <div className="rail">{recent.map(i => <ProductCard key={i.id} it={i} sub={i.store} />)}</div>
        </>)}
        <p className="muted center tiny" style={{ marginTop: 24 }}>Precios revisados {ago(lastCheck)}</p>
      </>)}
    </div>
  )
}
