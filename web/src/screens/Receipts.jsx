import { useEffect, useState } from 'react'
import * as db from '../db'
import { Header, Icon, Photo, Empty, Chips, go } from '../ui'
import { fmtDate, warrantyEnd, paidText, eur } from '../util'

export const KINDS = [['ticket', 'Ticket'], ['factura', 'Factura'], ['garantia', 'Garantía'], ['otro', 'Otro']]
const kindName = k => (KINDS.find(x => x[0] === k) || KINDS[3])[1]

// Abre el archivo. La ventana se abre antes de pedir el enlace para que el iPhone no la bloquee.
export async function openReceipt(r) {
  const w = window.open('', '_blank')
  try { const url = await db.receiptUrl(r.path); if (w) w.location.href = url; else location.href = url }
  catch (e) { w?.close(); alert('No se pudo abrir: ' + e.message) }
}

// Sube varios archivos y los apunta en el mueble
export async function addReceipts(files, { api, household, itemId, kind = 'ticket' }) {
  for (const f of files) {
    const up = await db.uploadReceipt(f, household.id)
    await api.add('receipts', { item_id: itemId, kind: f.type.startsWith('image/') || kind !== 'ticket' ? kind : 'factura', ...up })
  }
}

export function PickFiles({ onPick, label = 'Añadir ticket o factura', busy }) {
  return (
    <label className={'btn small' + (busy ? ' disabled' : '')} style={{ color: 'var(--ink)' }}>
      <Icon n="receipt" />{busy ? 'Subiendo…' : label}
      <input type="file" accept="image/*,application/pdf" multiple hidden disabled={busy} onChange={e => { const fs = [...e.target.files]; e.target.value = ''; fs.length && onPick(fs) }} />
    </label>
  )
}

function useThumbs(list) {
  const [urls, setUrls] = useState({})
  const key = list.filter(r => r.mime?.startsWith('image/')).map(r => r.path).join('|')
  useEffect(() => {
    if (!key) return
    db.receiptUrls(key.split('|')).then(setUrls).catch(() => {})
  }, [key])
  return urls
}

export function ReceiptRow({ r, thumb, onDelete, sub }) {
  return (
    <div className="row rcpt">
      <button className="rcpt-open" onClick={() => openReceipt(r)}>
        {thumb ? <img className="ph" src={thumb} alt="" style={{ width: 46, height: 46 }} /> : <span className="row-i"><Icon n="receipt" /></span>}
        <div className="row-m"><b>{kindName(r.kind)}{r.mime === 'application/pdf' ? ' (PDF)' : ''}</b><small>{sub || ('Guardado el ' + fmtDate(r.created_at))}</small></div>
      </button>
      {onDelete && <button className="icon-btn sm" aria-label="Quitar" onClick={onDelete}><Icon n="x" /></button>}
    </div>
  )
}

// Bloque para la ficha de un mueble comprado
export function ItemReceipts({ it, data, api, household }) {
  const list = (data.receipts || []).filter(r => r.item_id === it.id).sort((a, b) => a.created_at.localeCompare(b.created_at))
  const thumbs = useThumbs(list)
  const [busy, setBusy] = useState(false)
  const [kind, setKind] = useState('ticket')
  const w = warrantyEnd(it)
  const today = new Date().toISOString().slice(0, 10)
  async function pick(files) {
    setBusy(true)
    try { await addReceipts(files, { api, household, itemId: it.id, kind }) } catch (e) { alert('No se pudo subir: ' + e.message) } finally { setBusy(false) }
  }
  return (
    <section className="card">
      <p className="eyebrow">Tickets y garantía</p>
      {w && <p className="tiny" style={{ marginTop: 0 }}><Icon n="shield" style={{ width: 14, verticalAlign: -2 }} /> {w >= today ? `En garantía hasta el ${fmtDate(w)}` : `Garantía terminada el ${fmtDate(w)}`}{!it.warranty_until && ' (3 años desde la compra)'}</p>}
      {list.length === 0 && <p className="muted tiny">Aún no hay ticket. Hazle una foto o sube el PDF de la factura y lo tendréis siempre a mano para devoluciones y garantías.</p>}
      <div className="list">{list.map(r => <ReceiptRow key={r.id} r={r} thumb={thumbs[r.path]} onDelete={() => confirm('¿Quitar este archivo?') && api.del('receipts', r.id)} />)}</div>
      <Chips value={kind} onChange={setKind} options={KINDS} />
      <PickFiles busy={busy} onPick={pick} />
    </section>
  )
}

// Pantalla con todas las compras y sus tickets
export default function Tickets({ data, api, household }) {
  const [tab, setTab] = useState('todo')
  const bought = data.items.filter(i => i.status === 'bought').sort((a, b) => (b.bought_at || '').localeCompare(a.bought_at || ''))
  const rc = data.receipts || []
  const byItem = id => rc.filter(r => r.item_id === id)
  const missing = bought.filter(i => !i.gift && byItem(i.id).length === 0)
  const orphans = rc.filter(r => !r.item_id || !data.items.some(i => i.id === r.item_id))
  const today = new Date().toISOString().slice(0, 10)
  const soon = new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10)
  const shown = tab === 'faltan' ? missing : bought
  const [busyId, setBusyId] = useState(null)
  return (
    <div className="page">
      <Header title="Tickets y garantías" onBack />
      <div className="seg">
        <button className={tab === 'todo' ? 'on' : ''} onClick={() => setTab('todo')}>Todas las compras · {bought.length}</button>
        <button className={tab === 'faltan' ? 'on' : ''} onClick={() => setTab('faltan')}>Sin ticket · {missing.length}</button>
      </div>
      {shown.length === 0 ? <Empty icon="receipt" title={tab === 'faltan' ? '¡Todo con ticket!' : 'Aún no hay compras'}>{tab === 'faltan' ? 'Todas las compras tienen su ticket o factura guardado.' : 'Cuando marquéis algo como comprado, aquí podréis guardar su ticket o factura.'}</Empty> : (
        <div className="list">
          {shown.map(i => {
            const n = byItem(i.id).length, w = warrantyEnd(i)
            return (
              <div key={i.id} className="row tk">
                <button className="rcpt-open" onClick={() => go('/item/' + i.id)}>
                  <Photo src={i.image_url} size={46} />
                  <div className="row-m"><b>{i.name}</b>
                    <small>{fmtDate(i.bought_at)} · {paidText(i, eur)}{w && !i.gift ? (w < today ? ' · garantía terminada' : w < soon ? ' · la garantía acaba pronto' : '') : ''}</small>
                    {(n > 0 || !i.gift) && <small className={n ? '' : 'warn-t'}>{n ? `${n} ${n === 1 ? 'archivo' : 'archivos'}` : 'Sin ticket'}</small>}</div>
                </button>
                {!n && !i.gift && <label className="icon-btn sm" aria-label="Añadir ticket"><Icon n={busyId === i.id ? 'refresh' : 'plus'} />
                  <input type="file" accept="image/*,application/pdf" multiple hidden onChange={async e => { const fs = [...e.target.files]; e.target.value = ''; if (!fs.length) return; setBusyId(i.id); try { await addReceipts(fs, { api, household, itemId: i.id }) } catch (er) { alert('No se pudo subir: ' + er.message) } finally { setBusyId(null) } }} /></label>}
              </div>
            )
          })}
        </div>
      )}
      {orphans.length > 0 && (
        <section className="card">
          <p className="eyebrow">De muebles que ya no están en la app</p>
          <div className="list">{orphans.map(r => <ReceiptRow key={r.id} r={r} sub={'Guardado el ' + fmtDate(r.created_at)} />)}</div>
        </section>
      )}
      <p className="muted center tiny">Los tickets se guardan en privado: solo los podéis ver vosotros.</p>
    </div>
  )
}
