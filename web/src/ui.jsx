import { useEffect, useState } from 'react'
import { eur, linePrice, changePct, discountPct } from './util'

export function go(path) { location.hash = '#' + path }
export function back() { history.length > 1 ? history.back() : go('/') }

const P = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  rooms: 'M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h2a2 2 0 0 1 2 2v10M2 21h20M12 12h.01',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  euro: 'M18 7a7 7 0 1 0 0 10M4 10h10M4 14h10',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  plus: 'M12 5v14M5 12h14',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  back: 'M15 18l-6-6 6-6',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
  bag: 'M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0',
  check: 'M20 6 9 17l-5-5',
  link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  clip: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 2h6v4H9z',
  camera: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8',
  layers: 'M12 2 2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
  refresh: 'M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15',
  x: 'M18 6 6 18M6 6l12 12',
  undo: 'M3 7v6h6M3 13a9 9 0 1 0 3-7.7L3 8',
  target: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  sofa: 'M4 11V8a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v3M2 13a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v5H2zM5 18v2M19 18v2',
  share: 'M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13',
  out: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  ruler: 'M21.3 15.3 8.7 2.7a1 1 0 0 0-1.4 0L2.7 7.3a1 1 0 0 0 0 1.4l12.6 12.6a1 1 0 0 0 1.4 0l4.6-4.6a1 1 0 0 0 0-1.4zM7.5 10.5l2-2M10.5 13.5l2-2M13.5 16.5l2-2',
  tag: 'M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8zM7 7h.01',
  copy: 'M20 9h-9a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2zM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  receipt: 'M5 2v20l2.5-1.5L10 22l2-1.5 2 1.5 2.5-1.5L19 22V2l-2.5 1.5L14 2l-2 1.5L10 2 7.5 3.5zM9 8h6M9 12h6M9 16h3',
  gift: 'M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
}
export function Icon({ n, ...p }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}><path d={P[n]} /></svg>
}

export function Header({ title, onBack, right, sub }) {
  return (
    <header className="hdr">
      {onBack && <button className="icon-btn" onClick={onBack === true ? back : onBack} aria-label="Atrás"><Icon n="back" /></button>}
      <div className="hdr-t">{title && <h1>{title}</h1>}{sub && <small>{sub}</small>}</div>
      {right}
    </header>
  )
}

// Las fotos de las tiendas pesan mucho (a veces 2000 px): se piden reducidas a un servicio de imágenes y se guardan en el móvil
export const thumb = (src, w) => /^https?:\/\//.test(src || '') ? `https://wsrv.nl/?url=${encodeURIComponent(src)}&w=${w}&fit=inside&we&output=webp&q=78` : src
export function Photo({ src, alt, size = 64, w }) {
  const [fail, setFail] = useState(0)
  useEffect(() => setFail(0), [src])
  const st = typeof size === 'number' ? { width: size, height: size } : undefined
  if (!src || fail > 1) return <div className="ph ph-empty" style={st}><Icon n="sofa" /></div>
  const url = fail ? src : thumb(src, w || (typeof size === 'number' ? Math.min(size * 3, 400) : 480))
  return <img className="ph" src={url} alt={alt || ''} loading="lazy" decoding="async" referrerPolicy="no-referrer" style={st} onError={() => setFail(f => f + 1)} />
}

export function Collage({ items }) {
  const imgs = items.filter(i => i.image_url).slice(0, 3)
  if (imgs.length === 0) return <div className="collage one"><Photo size={null} /></div>
  if (imgs.length < 3) return <div className="collage one"><Photo src={imgs[0].image_url} size={null} /></div>
  return <div className="collage">{imgs.map(i => <Photo key={i.id} src={i.image_url} size={null} />)}</div>
}

export function ProductCard({ it, sub, noFit }) {
  const ch = changePct(it), disc = discountPct(it)
  const price = it.status === 'bought' ? it.bought_price : linePrice(it)
  return (
    <button className={'pcard' + (it.status !== 'pending' ? ' done' : '')} onClick={() => go('/item/' + it.id)}>
      <Photo src={it.image_url} alt={it.name} size={null} />
      <div className="tags">
        {it.status === 'bought' && <span className="tag ink">{it.gift ? 'Regalo' : 'Comprado'}</span>}
        {it.status === 'discarded' && <span className="tag">Descartado</span>}
        {it.status === 'pending' && disc > 1 && <span className="tag lime">−{Math.round(disc)} %</span>}
        {it.status === 'pending' && !(disc > 1) && ch != null && ch <= -1 && <span className="tag lime">▼ {Math.abs(ch).toFixed(0)} %</span>}
        {it.status === 'pending' && ch != null && ch >= 1 && <span className="tag ink">▲ {ch.toFixed(0)} %</span>}
        {it.status === 'pending' && it.in_stock === false && <span className="tag warn">Agotado</span>}
        {it.status === 'pending' && it.stock_text === 'Pocas unidades' && <span className="tag warn">Últimas uds.</span>}
        {it.status === 'pending' && noFit && <span className="tag warn">No cabe</span>}
      </div>
      <b>{it.name}</b>
      <div className="pr">
        <span>{it.status === 'bought' && it.gift ? 'Regalo' : eur(price)}</span>
        {it.status === 'pending' && disc > 1 && <s>{eur(it.regular_price * (it.quantity || 1))}</s>}
        {it.quantity > 1 && <small>{it.quantity} uds.</small>}
      </div>
      {sub && <small>{sub}</small>}
    </button>
  )
}

export function Sheet({ open, onClose, title, children }) {
  useEffect(() => {
    if (!open) return
    const k = e => e.key === 'Escape' && onClose()
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" onClick={e => e.stopPropagation()} role="dialog">
        <div className="sheet-grip" />
        {title && <h2>{title}</h2>}
        {children}
      </div>
    </div>
  )
}

export function Toggle({ checked, onChange, label, hint, disabled }) {
  return (
    <label className={'toggle' + (disabled ? ' dis' : '')}>
      <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
      <input type="checkbox" checked={!!checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
      <i />
    </label>
  )
}

export function Meter({ value, max }) {
  return <div className="meter"><i style={{ width: (max ? Math.min(100, value / max * 100) : 0) + '%' }} /></div>
}

export function Empty({ icon = 'sofa', title, children }) {
  return <div className="empty"><div className="empty-i"><Icon n={icon} /></div><b>{title}</b><p>{children}</p></div>
}

export function Chips({ options, value, onChange }) {
  return (
    <div className="chips">
      {options.map(([v, l]) => <button type="button" key={v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  )
}
