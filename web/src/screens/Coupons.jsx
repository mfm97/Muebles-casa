import { useState } from 'react'
import { Header, Empty, Sheet, Icon } from '../ui'
import { fmtDate } from '../util'

const SRC = { web: 'Visto en la web de la tienda', chollometro: 'De Chollometro', manual: 'Guardado por vosotros' }
const ORDER = { manual: 0, web: 1, chollometro: 2 }
export const activeCoupons = (list, today = new Date().toISOString().slice(0, 10)) =>
  list.filter(c => c.code && !(c.source !== 'manual' && c.used) && !(c.source !== 'manual' && c.expires && c.expires < today))
    .sort((a, b) => (a.kind === 'deal') - (b.kind === 'deal') || ORDER[a.source || 'manual'] - ORDER[b.source || 'manual'])

// Una fila de código u oferta
export function CouponRow({ c, onEdit, onHide }) {
  const [copied, setCopied] = useState(false)
  const today = new Date().toISOString().slice(0, 10)
  const expired = c.expires && c.expires < today
  const pct = (c.description || '').match(/-?\d{1,2}\s?%/)?.[0]
  const desc = (c.description || '').replace(/\s*·?\s*(c[oó]digo|cup[oó]n)\s*:?\s*[A-Z0-9_-]{4,20}\s*$/i, '').trim()
  return (
    <div className={'coupon c2' + (c.used || expired ? ' used' : '') + (c.kind === 'deal' ? ' deal' : '')}>
      {c.code ? <code>{c.code}</code> : <code className="deal-tag">{pct ? pct.replace(/^-?/, '−').replace(/\s/, '') : 'Oferta'}</code>}
      <div className="c-act">
        {c.code && <button className="icon-btn" aria-label="Copiar" onClick={() => navigator.clipboard?.writeText(c.code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) })}><Icon n={copied ? 'check' : 'copy'} /></button>}
        {c.url && c.source !== 'manual' && <a className="icon-btn" aria-label="Ver" href={c.url} target="_blank" rel="noopener noreferrer"><Icon n="link" /></a>}
        {onEdit && (c.source || 'manual') === 'manual' && <button className="icon-btn" aria-label="Editar" onClick={onEdit}><Icon n="edit" /></button>}
        {onHide && c.source && c.source !== 'manual' && <button className="icon-btn" aria-label="Ocultar" onClick={onHide}><Icon n="x" /></button>}
      </div>
      <div className="c-txt">
        {desc && <span>{desc}</span>}
        <small>{c.used ? 'Usado' : expired ? 'Caducado el ' + fmtDate(c.expires) : c.expires ? 'Hasta el ' + fmtDate(c.expires) : 'Sin fecha de caducidad'}{c.source && c.source !== 'manual' ? ' · ' + SRC[c.source] : ''}</small>
      </div>
    </div>
  )
}

export default function Coupons({ data, api }) {
  const [edit, setEdit] = useState(null)
  const today = new Date().toISOString().slice(0, 10)
  const list = [...(data.coupons || [])].sort((a, b) => a.store.localeCompare(b.store) || (a.used - b.used))
  const stores = [...new Set([...list.map(c => c.store), ...data.items.map(i => i.store).filter(Boolean)])].sort()
  const byStore = {}
  for (const c of list) (byStore[c.store] ||= []).push(c)
  const count = s => data.items.filter(i => i.status === 'pending' && i.store?.toLowerCase() === s.toLowerCase()).length
  return (
    <div className="page">
      <Header title="Códigos de descuento" onBack right={<button className="icon-btn" onClick={() => setEdit({})} aria-label="Nuevo código"><Icon n="plus" /></button>} />
      {list.length === 0 ? <Empty icon="tag" title="Ningún código todavía">Guardad aquí los códigos y cupones de cada tienda. Además, cada mañana buscamos solos los descuentos de las tiendas de vuestros muebles. Aparecerán también en la ficha de cada mueble.</Empty> :
        Object.entries(byStore).map(([store, cs]) => (
          <section key={store} className="card">
            <h2>{store}</h2>
            {count(store) > 0 && <p className="tiny muted" style={{ margin: 0 }}>{count(store)} muebles pendientes en esta tienda</p>}
            {activeCoupons(cs).length === 0 && <p className="tiny muted">Ningún descuento activo ahora mismo.</p>}
            {activeCoupons(cs).map(c => <CouponRow key={c.id} c={c} onEdit={() => setEdit(c)} onHide={() => api.save('coupons', c.id, { used: true })} />)}
          </section>
        ))}
      <p className="muted tiny center">Cada mañana se buscan solos los descuentos de vuestras tiendas: los avisos de la propia web y los cupones publicados en Chollometro. Revisad siempre las condiciones antes de comprar.</p>
      <button className="btn primary big" style={{ marginTop: 12 }} onClick={() => setEdit({})}><Icon n="plus" />Añadir código</button>
      {edit && <CouponSheet c={edit} stores={stores} onClose={() => setEdit(null)}
        onSave={async v => { edit.id ? await api.save('coupons', edit.id, v) : await api.add('coupons', v); setEdit(null) }}
        onDelete={edit.id && (async () => { await api.del('coupons', edit.id); setEdit(null) })} />}
    </div>
  )
}

function CouponSheet({ c, stores, onClose, onSave, onDelete }) {
  const [v, setV] = useState({ store: c.store || '', code: c.code || '', description: c.description || '', expires: c.expires || '', used: !!c.used })
  const set = (k, x) => setV(p => ({ ...p, [k]: x }))
  return (
    <Sheet open onClose={onClose} title={c.id ? 'Editar código' : 'Nuevo código'}>
      <div className="form">
        <label>Tienda<input list="tiendas" value={v.store} onChange={e => set('store', e.target.value)} placeholder="Ej. Sklum" />
          <datalist id="tiendas">{stores.map(s => <option key={s} value={s} />)}</datalist></label>
        <label>Código<input value={v.code} onChange={e => set('code', e.target.value.toUpperCase())} placeholder="Ej. HOLA10" autoCapitalize="characters" /></label>
        <label>¿Qué descuento da?<input value={v.description} onChange={e => set('description', e.target.value)} placeholder="Ej. 10 % en sofás, mínimo 300 €" /></label>
        <label>Caduca (opcional)<input type="date" value={v.expires} onChange={e => set('expires', e.target.value)} /></label>
        {c.id && <label className="check"><input type="checkbox" checked={v.used} onChange={e => set('used', e.target.checked)} /> Ya lo hemos usado</label>}
        <button className="btn primary big" disabled={!v.store.trim() || !v.code.trim()} onClick={() => onSave({ store: v.store.trim(), code: v.code.trim(), description: v.description.trim() || null, expires: v.expires || null, used: v.used })}>Guardar</button>
        {onDelete && <button className="btn danger" onClick={onDelete}>Eliminar</button>}
      </div>
    </Sheet>
  )
}
