import { useEffect, useState } from 'react'
import * as db from '../db'
import { Header, Photo, Sheet, go, Empty, back, Icon, ProductCard, Chips } from '../ui'
import { ItemReceipts, addReceipts, PickFiles } from './Receipts'
import { eur, unitPrice, linePrice, changePct, discountPct, fmtDate, ago, fit, dimsText, linkIssue } from '../util'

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
        <path d={d + ` L${X(x1)},${H} L${X(x0)},${H} Z`} fill="var(--lime)" opacity=".35" />
        <path d={d} fill="none" stroke="var(--ink)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      </svg>
      <div className="chart-l"><span>{fmtDate(xs[0])}</span><span>mín {eur(y0)} · máx {eur(y1)}</span><span>{fmtDate(x1)}</span></div>
      <p className="tiny">Tendencia: <b className={trend > 0 ? 'up' : ''}>{trend < 0 ? '▼ bajando' : trend > 0 ? '▲ subiendo' : '= estable'}</b> ({pts.length} revisiones)</p>
    </div>
  )
}

export default function ItemDetail({ data, api, id, household }) {
  const it = data.items.find(i => i.id === id)
  const [hist, setHist] = useState([])
  const [buying, setBuying] = useState(false)
  const [target, setTarget] = useState(false)
  const [manual, setManual] = useState(false)
  useEffect(() => { db.history(id).then(setHist) }, [id, it?.last_checked])
  if (!it) return <div className="page"><Header title="Mueble" onBack /><Empty title="No encontrado">Puede que se haya eliminado.</Empty></div>
  const room = data.rooms.find(r => r.id === it.room_id)
  const list = data.lists.find(l => l.id === it.list_id)
  const ch = changePct(it), disc = discountPct(it)
  const issue = linkIssue(it)
  const space = (data.spaces || []).find(sp => sp.id === it.space_id)
  const fitRes = fit(it, space)
  const coupons = (data.coupons || []).filter(c => !c.used && it.store && c.store.toLowerCase() === it.store.toLowerCase() && (!c.expires || c.expires >= new Date().toISOString().slice(0, 10)))
  const alts = it.option_group ? data.items.filter(i => i.option_group === it.option_group && i.room_id === it.room_id && i.id !== it.id) : []
  return (
    <div className="page" style={{ paddingBottom: 110 }}>
      <Header onBack right={<button className="icon-btn" onClick={() => go('/editar/' + id)} aria-label="Editar"><Icon n="edit" /></button>} />
      <div className="detail-img"><Photo src={it.image_url} alt={it.name} size={null} w={1000} /></div>
      <p className="eyebrow" style={{ marginTop: 18 }}>{[room?.name || 'Sin estancia', list?.name, it.store].filter(Boolean).join(' · ')}</p>
      <h1 className="title" style={{ marginTop: 0 }}>{it.name}</h1>
      {it.variant && <p className="muted" style={{ margin: '0 0 4px' }}>Opción: {it.variant}</p>}

      {it.status === 'bought' ? (
        <section className="card">
          <p className="eyebrow">{it.gift ? 'Regalo' : 'Comprado'} {it.bought_at ? 'el ' + fmtDate(it.bought_at) : ''}</p>
          <div className="price-big">{it.gift ? <span className="gift-big"><Icon n="gift" />Regalo</span> : eur(it.bought_price)}</div>
          {!it.gift && linePrice(it) != null && it.bought_price != null && Math.abs(linePrice(it) - it.bought_price) > 1 && (
            <p className="tiny">Precio actual en la tienda: {eur(linePrice(it))}. {it.bought_price < linePrice(it) ? 'Lo comprasteis más barato.' : 'Ahora está más barato.'}</p>
          )}
        </section>
      ) : (
        <section className="card">
          <div className="price-row">
            <div className="price-big">{eur(unitPrice(it))}</div>
            {disc > 1 && <span className="muted"><s>{eur(it.regular_price)}</s></span>}
          </div>
          <div className="facts">
            {disc > 1 && <span className="fact lime">−{Math.round(disc)} % de descuento</span>}
            {it.noted_price != null && it.current_price != null && ch != null && Math.abs(ch) >= .5 && <span className={'fact ' + (ch < 0 ? 'lime' : 'ink')}>{ch < 0 ? '▼' : '▲'} {Math.abs(ch).toFixed(1)} % desde que lo guardasteis ({eur(it.noted_price)})</span>}
            {it.quantity > 1 && <span className="fact">× {it.quantity} = {eur(linePrice(it))}</span>}
            {it.in_stock === false && <span className="fact warn">Agotado</span>}
            {it.stock_text === 'Pocas unidades' && <span className="fact warn">Quedan pocas unidades</span>}
            {it.in_stock && it.stock_text !== 'Pocas unidades' && <span className="fact">En stock</span>}
            {it.target_price && <span className="fact">Objetivo {eur(it.target_price)}</span>}
          </div>
          {it.current_price == null && !issue && <p className="tiny muted">{it.noted_price == null ? 'Sin precio todavía' : 'Precio anotado a mano'}{it.url ? (it.last_checked ? '; no se encontró en la tienda' : '; se leerá de la tienda en unos minutos') : ''}.</p>}
          {issue && <div className={'issue ' + issue.kind}><Icon n={issue.kind === 'manual' ? 'edit' : 'bell'} /><p>{issue.text}{it.current_price != null && issue.kind === 'problem' ? ` Último precio leído: ${eur(it.current_price)}.` : ''}</p></div>}
          {(issue?.kind === 'manual' || (it.current_price == null && it.url)) && <button className="btn small lime" style={{ marginBottom: 12 }} onClick={() => setManual(true)}><Icon n="edit" />Apuntar el precio de hoy</button>}
          <Chart points={hist} />
          <div className="actions">
            <button className="btn small" onClick={() => setTarget(true)}><Icon n="target" />{it.target_price ? 'Cambiar precio objetivo' : 'Avisarme si baja de…'}</button>
            {it.url && <button className="btn small" onClick={async () => { await api.save('items', id, { fetch_requested: true }); alert('Hecho: se revisará el precio en los próximos minutos.') }}><Icon n="refresh" />Revisar ahora</button>}
          </div>
          {it.url && <p className="tiny muted" style={{ margin: 0 }}>Revisado {ago(it.last_checked)}</p>}
        </section>
      )}

      {(dimsText(it) || space) && (
        <section className="card">
          <p className="eyebrow">Medidas</p>
          <p className="serif" style={{ fontSize: 26, margin: 0 }}>{dimsText(it) || 'Sin medidas'}</p>
          {space && <p className="tiny muted" style={{ margin: '4px 0 0' }}>Hueco «{space.name}»: máx. {dimsText(space) || 'sin medidas'}</p>}
          {fitRes && <div className={'fitbox ' + (fitRes.ok ? 'ok' : 'bad')}><Icon n={fitRes.ok ? 'check' : 'x'} />{fitRes.ok ? 'Cabe' : 'No cabe: ' + fitRes.issues.join(', ')}</div>}
        </section>
      )}
      {it.status === 'pending' && coupons.length > 0 && (
        <section className="card">
          <p className="eyebrow">Códigos de {it.store}</p>
          {coupons.map(c => (
            <div key={c.id} className="coupon"><code>{c.code}</code><div>{c.description && <span>{c.description}</span>}{c.expires && <small>Hasta el {fmtDate(c.expires)}</small>}</div>
              <button className="icon-btn" aria-label="Copiar" onClick={() => navigator.clipboard?.writeText(c.code)}><Icon n="copy" /></button></div>
          ))}
        </section>
      )}
      {alts.length > 0 && (<>
        <div className="sec"><h3>Otras opciones</h3><span className="muted tiny">{it.option_group}</span></div>
        <div className="rail">{alts.map(a => <ProductCard key={a.id} it={a} sub={a.store} />)}</div>
      </>)}
      {it.status === 'bought' && <ItemReceipts it={it} data={data} api={api} household={household} />}
      {it.notes && <section className="card"><p className="eyebrow">Notas</p><p className="pre">{it.notes}</p></section>}

      <div className="actions" style={{ marginTop: 20 }}>
        {it.status !== 'pending' && <button className="btn small" onClick={() => api.save('items', id, { status: 'pending' })}><Icon n="undo" />Volver a pendiente</button>}
        {it.status === 'bought' && <button className="btn small" onClick={() => setBuying(true)}><Icon n="edit" />Datos de la compra</button>}
        {it.status === 'pending' && <button className="btn small" onClick={() => api.save('items', id, { status: 'discarded' })}><Icon n="x" />Descartar</button>}
        <button className="btn small danger" onClick={async () => { if (confirm('¿Eliminar este mueble?')) { await api.del('items', id); back() } }}><Icon n="trash" />Eliminar</button>
      </div>

      <div className="dock">
        {it.url && <a className="btn" href={it.url} target="_blank" rel="noopener noreferrer"><Icon n="link" />Ver en tienda</a>}
        {it.status === 'pending' && <button className="btn lime" onClick={() => setBuying(true)}><Icon n="check" />Comprado</button>}
      </div>

      {buying && <BuySheet it={it} data={data} alts={alts} onClose={() => setBuying(false)} onSave={async (v, discardAlts, files) => {
        await api.save('items', id, { status: 'bought', ...v })
        if (files.length) await addReceipts(files, { api, household, itemId: id }).catch(e => alert('La compra se ha guardado, pero el ticket no se pudo subir: ' + e.message))
        if (discardAlts) for (const a of alts.filter(a => a.status === 'pending')) await api.save('items', a.id, { status: 'discarded' })
        setBuying(false)
      }} />}
      {manual && <ManualPriceSheet it={it} onClose={() => setManual(false)} onSave={async v => { await api.save('items', id, { noted_price: v }); setManual(false); setTimeout(() => db.history(id).then(setHist), 800) }} />}
      {target && <TargetSheet it={it} onClose={() => setTarget(false)} onSave={async v => { await api.save('items', id, { target_price: v }); setTarget(false) }} />}
    </div>
  )
}

function BuySheet({ it, data, alts, onClose, onSave }) {
  const [price, setPrice] = useState(it.bought_price ?? linePrice(it) ?? '')
  const [date, setDate] = useState(it.bought_at || new Date().toISOString().slice(0, 10))
  const [room, setRoom] = useState(it.room_id || '')
  const [discard, setDiscard] = useState(true)
  const [gift, setGift] = useState(!!it.gift)
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const pendingAlts = alts.filter(a => a.status === 'pending')
  return (
    <Sheet open onClose={onClose} title="¡Comprado!">
      <div className="form">
        <label className="check"><input type="checkbox" checked={gift} onChange={e => setGift(e.target.checked)} /> Es un regalo (no hemos pagado nada)</label>
        {!gift && <label>¿Cuánto habéis pagado en total?<input type="number" inputMode="decimal" step="0.01" value={price} onChange={e => setPrice(e.target.value)} autoFocus /></label>}
        <label>Fecha<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
        <div className="lbl">¿Dónde va?<Chips value={room} onChange={setRoom} options={[...data.rooms].sort((a, b) => a.position - b.position).map(r => [r.id, r.name])} /></div>
        {pendingAlts.length > 0 && <label className="check"><input type="checkbox" checked={discard} onChange={e => setDiscard(e.target.checked)} /> Descartar las otras {pendingAlts.length} opciones de «{it.option_group}»</label>}
        {!gift && <div className="lbl">Ticket o factura <small style={{ fontWeight: 400 }}>Opcional. Foto o PDF; también podéis añadirlo luego.</small>
          <div className="actions" style={{ marginTop: 6 }}><PickFiles label={files.length ? 'Añadir otro' : 'Hacer foto o elegir archivo'} onPick={fs => setFiles(f => [...f, ...fs])} />
            {files.map((f, k) => <span key={k} className="tag">{f.name.length > 22 ? f.name.slice(0, 20) + '…' : f.name}</span>)}</div></div>}
        <button className="btn primary big" disabled={busy || (!gift && price === '')} onClick={async () => { setBusy(true); try { await onSave({ bought_price: gift ? 0 : Number(price), gift, bought_at: date, room_id: room || null }, discard, files) } finally { setBusy(false) } }}>{busy ? 'Guardando…' : 'Guardar compra'}</button>
      </div>
    </Sheet>
  )
}

function TargetSheet({ it, onClose, onSave }) {
  const [v, setV] = useState(it.target_price ?? (unitPrice(it) ? Math.round(unitPrice(it) * 0.85) : ''))
  return (
    <Sheet open onClose={onClose} title="Precio objetivo">
      <div className="form">
        <p className="muted">Te avisaremos cuando el precio (por unidad) baje de esta cantidad.</p>
        <label>Precio objetivo (€)<input type="number" inputMode="decimal" value={v} onChange={e => setV(e.target.value)} autoFocus /></label>
        <button className="btn primary big" onClick={() => onSave(v === '' ? null : Number(v))}>Guardar</button>
        {it.target_price && <button className="btn" onClick={() => onSave(null)}>Quitar objetivo</button>}
      </div>
    </Sheet>
  )
}

function ManualPriceSheet({ it, onClose, onSave }) {
  const [v, setV] = useState('')
  return (
    <Sheet open onClose={onClose} title="Precio de hoy">
      <div className="form">
        <p className="muted tiny" style={{ margin: 0 }}>Mira el precio en la tienda y apúntalo. Se guarda con la fecha de hoy y cuenta para el gráfico y la tendencia.</p>
        {it.url && <a className="btn small" href={it.url} target="_blank" rel="noopener noreferrer"><Icon n="link" />Abrir la tienda</a>}
        <label>Precio (€)<input type="number" inputMode="decimal" step="0.01" value={v} onChange={e => setV(e.target.value)} placeholder={it.noted_price != null ? String(it.noted_price) : ''} autoFocus /></label>
        <button className="btn primary big" disabled={v === ''} onClick={() => onSave(Number(v))}>Guardar</button>
      </div>
    </Sheet>
  )
}
