import { useEffect, useState } from 'react'
import * as db from '../db'
import { Header, Photo, Sheet, Badge, go, Empty, back } from '../ui'
import { eur, unitPrice, linePrice, changePct, discountPct, fmtDate, ago } from '../util'

function Chart({ points }) {
  const pts = points.filter(p => p.price != null)
  if (pts.length < 2) return <p className="muted tiny">El gráfico aparecerá cuando haya al menos dos revisiones de precio.</p>
  const W = 320, H = 110, pad = 6
  const xs = pts.map(p => new Date(p.checked_at).getTime()), ys = pts.map(p => Number(p.price))
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  const X = t => pad + (x1 === x0 ? 0 : (t - x0) / (x1 - x0)) * (W - 2 * pad)
  const Y = v => y1 === y0 ? H / 2 : H - pad - (v - y0) / (y1 - y0) * (H - 2 * pad)
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(xs[i]).toFixed(1)},${Y(ys[i]).toFixed(1)}`).join(' ')
  const trend = ys[ys.length - 1] - ys[0]
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Evolución del precio">
        <path d={d + ` L${X(x1)},${H} L${X(x0)},${H} Z`} fill="var(--accent-soft)" />
        <path d={d} fill="none" stroke="var(--accent)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      </svg>
      <div className="chart-l"><span>{fmtDate(xs[0])}</span><span>mín {eur(y0)} · máx {eur(y1)}</span><span>{fmtDate(x1)}</span></div>
      <p className="tiny">Tendencia: <b className={trend < 0 ? 'down' : trend > 0 ? 'up' : ''}>{trend < 0 ? '▼ bajando' : trend > 0 ? '▲ subiendo' : '= estable'}</b> ({pts.length} revisiones)</p>
    </div>
  )
}

export default function ItemDetail({ data, api, id }) {
  const it = data.items.find(i => i.id === id)
  const [hist, setHist] = useState([])
  const [buying, setBuying] = useState(false)
  const [target, setTarget] = useState(false)
  useEffect(() => { db.history(id).then(setHist) }, [id, it?.last_checked])
  if (!it) return <div className="page"><Header title="Mueble" onBack /><Empty icon="🤷" title="No encontrado">Puede que se haya eliminado.</Empty></div>
  const room = data.rooms.find(r => r.id === it.room_id)
  const list = data.lists.find(l => l.id === it.list_id)
  const ch = changePct(it), disc = discountPct(it)
  const alts = it.option_group ? data.items.filter(i => i.option_group === it.option_group && i.room_id === it.room_id && i.id !== it.id) : []
  return (
    <div className="page">
      <Header title="" onBack right={<button className="icon-btn" onClick={() => go('/editar/' + id)} aria-label="Editar">✏️</button>} />
      <div className="detail-img"><Photo src={it.image_url} alt={it.name} size={260} icon={room?.icon} /></div>
      <h1 className="title">{it.name}</h1>
      <p className="muted">{room ? room.icon + ' ' + room.name : 'Sin estancia'}{list ? ' · ' + list.icon + ' ' + list.name : ''}{it.store ? ' · ' + it.store : ''}</p>

      {it.status === 'bought' ? (
        <section className="card">
          <Badge kind="ok">✓ Comprado {it.bought_at ? 'el ' + fmtDate(it.bought_at) : ''}</Badge>
          <div className="price-big">{eur(it.bought_price)}</div>
          {linePrice(it) != null && it.bought_price != null && Math.abs(linePrice(it) - it.bought_price) > 1 && (
            <p className="tiny">Precio actual en la tienda: {eur(linePrice(it))} ({it.bought_price < linePrice(it) ? 'compraste más barato 🎉' : 'ahora está más barato'})</p>
          )}
        </section>
      ) : (
        <section className="card">
          <div className="price-row">
            <div className="price-big">{eur(unitPrice(it))}</div>
            {disc > 1 && <Badge kind="deal">−{Math.round(disc)} % (antes {eur(it.regular_price)})</Badge>}
          </div>
          {it.quantity > 1 && <p className="tiny">× {it.quantity} uds. = <b>{eur(linePrice(it))}</b></p>}
          {it.noted_price != null && it.current_price != null && <p className="tiny">Anotado: {eur(it.noted_price)} {ch != null && Math.abs(ch) >= .5 && <b className={ch < 0 ? 'down' : 'up'}>({ch > 0 ? '+' : ''}{ch.toFixed(1)} %)</b>}</p>}
          {it.current_price == null && <p className="tiny muted">{it.noted_price == null ? 'Sin precio todavía' : 'Precio anotado a mano'}{it.url ? (it.last_checked ? '; no se pudo leer de la tienda' : '; se leerá de la tienda en unos minutos') : ''}.</p>}
          <p className="tiny">
            {it.in_stock === false && <Badge kind="warn">Agotado</Badge>}
            {it.stock_text === 'Pocas unidades' && <Badge kind="warn">Quedan pocas unidades</Badge>}
            {it.in_stock && it.stock_text !== 'Pocas unidades' && <Badge kind="ok">En stock</Badge>}
            {' '}{it.url && <span className="muted">Revisado {ago(it.last_checked)}</span>}
          </p>
          {it.last_error && <p className="tiny warn-t">⚠️ {it.last_error}. Puedes poner el precio a mano en ✏️.</p>}
          <button className="link" onClick={() => setTarget(true)}>🎯 {it.target_price ? `Avisarme si baja de ${eur(it.target_price)}` : 'Fijar un precio objetivo'}</button>
          <Chart points={hist} />
        </section>
      )}

      <div className="actions">
        {it.url && <a className="btn" href={it.url} target="_blank" rel="noopener noreferrer">🛒 Ver en la tienda</a>}
        {it.status === 'pending' && <button className="btn primary" onClick={() => setBuying(true)}>✓ Ya lo hemos comprado</button>}
        {it.status === 'bought' && <button className="btn" onClick={() => setBuying(true)}>✏️ Cambiar datos de la compra</button>}
        {it.status !== 'pending' && <button className="btn" onClick={() => api.save('items', id, { status: 'pending' })}>↩︎ Volver a pendiente</button>}
        {it.status === 'pending' && it.url && <button className="btn" onClick={async () => { await api.save('items', id, { fetch_requested: true }); alert('Hecho: se revisará el precio en los próximos minutos.') }}>🔄 Revisar precio ahora</button>}
        {it.status === 'pending' && <button className="btn" onClick={() => api.save('items', id, { status: 'discarded' })}>✕ Descartar</button>}
      </div>

      {alts.length > 0 && (
        <section>
          <h3 className="sec">Otras opciones de «{it.option_group}»</h3>
          <div className="alts">{alts.map(a => (
            <button key={a.id} className="alt" onClick={() => go('/item/' + a.id)}>
              <Photo src={a.image_url} size={90} icon={room?.icon} /><small>{a.name}</small><b>{eur(linePrice(a))}</b>
            </button>))}
          </div>
        </section>
      )}
      {it.notes && <section className="card"><h3>Notas</h3><p className="pre">{it.notes}</p></section>}

      {buying && <BuySheet it={it} data={data} alts={alts} onClose={() => setBuying(false)} onSave={async (v, discardAlts) => {
        await api.save('items', id, { status: 'bought', ...v })
        if (discardAlts) for (const a of alts.filter(a => a.status === 'pending')) await api.save('items', a.id, { status: 'discarded' })
        setBuying(false)
      }} />}
      {target && <TargetSheet it={it} onClose={() => setTarget(false)} onSave={async v => { await api.save('items', id, { target_price: v }); setTarget(false) }} />}
      <button className="link danger-t" onClick={async () => { if (confirm('¿Eliminar este mueble?')) { await api.del('items', id); back() } }}>Eliminar mueble</button>
    </div>
  )
}

function BuySheet({ it, data, alts, onClose, onSave }) {
  const [price, setPrice] = useState(it.bought_price ?? linePrice(it) ?? '')
  const [date, setDate] = useState(it.bought_at || new Date().toISOString().slice(0, 10))
  const [room, setRoom] = useState(it.room_id || '')
  const [discard, setDiscard] = useState(true)
  const pendingAlts = alts.filter(a => a.status === 'pending')
  return (
    <Sheet open onClose={onClose} title="¡Comprado! 🎉">
      <div className="form">
        <label>¿Cuánto habéis pagado en total?<input type="number" inputMode="decimal" step="0.01" value={price} onChange={e => setPrice(e.target.value)} autoFocus /></label>
        <label>Fecha<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
        <label>¿Dónde va?<select value={room} onChange={e => setRoom(e.target.value)}>
          <option value="">Sin estancia</option>
          {[...data.rooms].sort((a, b) => a.position - b.position).map(r => <option key={r.id} value={r.id}>{r.icon} {r.name}</option>)}
        </select></label>
        {pendingAlts.length > 0 && <label className="check"><input type="checkbox" checked={discard} onChange={e => setDiscard(e.target.checked)} /> Descartar las otras {pendingAlts.length} opciones de «{it.option_group}»</label>}
        <button className="btn primary" disabled={price === ''} onClick={() => onSave({ bought_price: Number(price), bought_at: date, room_id: room || null }, discard)}>Guardar compra</button>
      </div>
    </Sheet>
  )
}

function TargetSheet({ it, onClose, onSave }) {
  const [v, setV] = useState(it.target_price ?? (unitPrice(it) ? Math.round(unitPrice(it) * 0.85) : ''))
  return (
    <Sheet open onClose={onClose} title="🎯 Precio objetivo">
      <div className="form">
        <p className="muted">Te avisaremos cuando el precio (por unidad) baje de esta cantidad.</p>
        <label>Precio objetivo (€)<input type="number" inputMode="decimal" value={v} onChange={e => setV(e.target.value)} autoFocus /></label>
        <button className="btn primary" onClick={() => onSave(v === '' ? null : Number(v))}>Guardar</button>
        {it.target_price && <button className="btn" onClick={() => onSave(null)}>Quitar objetivo</button>}
      </div>
    </Sheet>
  )
}
