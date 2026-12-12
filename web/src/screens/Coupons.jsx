import { useState } from 'react'
import { Header, Empty, Sheet, Icon } from '../ui'
import { fmtDate } from '../util'

export default function Coupons({ data, api }) {
  const [edit, setEdit] = useState(null)
  const [copied, setCopied] = useState(null)
  const today = new Date().toISOString().slice(0, 10)
  const list = [...(data.coupons || [])].sort((a, b) => a.store.localeCompare(b.store) || (a.used - b.used))
  const stores = [...new Set([...list.map(c => c.store), ...data.items.map(i => i.store).filter(Boolean)])].sort()
  const byStore = {}
  for (const c of list) (byStore[c.store] ||= []).push(c)
  const count = s => data.items.filter(i => i.status === 'pending' && i.store?.toLowerCase() === s.toLowerCase()).length
  return (
    <div className="page">
      <Header title="Códigos de descuento" onBack right={<button className="icon-btn" onClick={() => setEdit({})} aria-label="Nuevo código"><Icon n="plus" /></button>} />
      {list.length === 0 ? <Empty icon="tag" title="Ningún código todavía">Guardad aquí los códigos y cupones de cada tienda. Aparecerán también en la ficha de cada mueble de esa tienda.</Empty> :
        Object.entries(byStore).map(([store, cs]) => (
          <section key={store} className="card">
            <h2>{store}</h2>
            {count(store) > 0 && <p className="tiny muted" style={{ margin: 0 }}>{count(store)} muebles pendientes en esta tienda</p>}
            {cs.map(c => {
              const expired = c.expires && c.expires < today
              return (
                <div key={c.id} className={'coupon' + (c.used || expired ? ' used' : '')}>
                  <code>{c.code}</code>
                  <div>
                    {c.description && <span>{c.description}</span>}
                    <small>{c.used ? 'Usado' : expired ? 'Caducado el ' + fmtDate(c.expires) : c.expires ? 'Hasta el ' + fmtDate(c.expires) : 'Sin fecha de caducidad'}</small>
                  </div>
                  <button className="icon-btn" aria-label="Copiar" onClick={() => navigator.clipboard?.writeText(c.code).then(() => { setCopied(c.id); setTimeout(() => setCopied(null), 1500) })}><Icon n={copied === c.id ? 'check' : 'copy'} /></button>
                  <button className="icon-btn" aria-label="Editar" onClick={() => setEdit(c)}><Icon n="edit" /></button>
                </div>
              )
            })}
          </section>
        ))}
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
