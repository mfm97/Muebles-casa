import { useEffect } from 'react'
import { eur } from './util'

export function go(path) { location.hash = '#' + path }
export function back() { history.length > 1 ? history.back() : go('/') }

export function Header({ title, onBack, right, sub }) {
  return (
    <header className="hdr">
      {onBack && <button className="icon-btn" onClick={onBack === true ? back : onBack} aria-label="Atrás">‹</button>}
      <div className="hdr-t"><h1>{title}</h1>{sub && <small>{sub}</small>}</div>
      {right}
    </header>
  )
}

export function Photo({ src, alt, size = 64, icon = '🪑' }) {
  if (!src) return <div className="ph ph-empty" style={{ width: size, height: size, fontSize: size * .45 }}>{icon}</div>
  return <img className="ph" src={src} alt={alt || ''} loading="lazy" referrerPolicy="no-referrer" style={{ width: size, height: size }}
    onError={e => { e.currentTarget.replaceWith(Object.assign(document.createElement('div'), { className: 'ph ph-empty', textContent: icon, style: `width:${size}px;height:${size}px;font-size:${size * .45}px` })) }} />
}

export function Money({ v, dec }) { return <span className="money">{eur(v, dec)}</span> }

export function Sheet({ open, onClose, title, children }) {
  useEffect(() => {
    if (!open) return
    const k = e => e.key === 'Escape' && onClose()
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" onClick={e => e.stopPropagation()}>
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

export function Bar({ value, max, color }) {
  const p = max ? Math.min(100, value / max * 100) : 0
  return <div className="bar"><div style={{ width: p + '%', background: color }} /></div>
}

export function Empty({ icon, title, children }) {
  return <div className="empty"><div className="empty-i">{icon}</div><b>{title}</b><p>{children}</p></div>
}

export function Badge({ kind, children }) { return <span className={'badge b-' + kind}>{children}</span> }
