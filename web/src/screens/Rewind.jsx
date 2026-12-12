import { useEffect, useState } from 'react'
import * as db from '../db'
import { Header, Chips, Icon } from '../ui'

const OPTS = [['1', 'Hace 1 h'], ['6', '6 h'], ['10', '10 h'], ['24', '24 h'], ['48', '2 días'], ['168', '1 semana'], ['otra', 'Otra hora']]
const WHAT = { remove: 'Se quita', recover: 'Se recupera', revert: 'Se deshacen cambios en' }
const TBL = { items: '', rooms: 'estancia ', spaces: 'hueco ', coupons: 'código ', lists: 'lista ', households: '' }
const fmt = d => new Date(d).toLocaleString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const localInput = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16) }
const UNDO = 'ultimaVueltaAtras'

export default function Rewind({ household, api }) {
  const [opt, setOpt] = useState('1')
  const [custom, setCustom] = useState(() => localInput(Date.now() - 3600e3))
  const [prev, setPrev] = useState(null)
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const [undo, setUndo] = useState(() => { try { return JSON.parse(localStorage.getItem(UNDO)) } catch { return null } })
  const at = opt === 'otra' ? new Date(custom).toISOString() : new Date(Date.now() - Number(opt) * 3600e3).toISOString()

  useEffect(() => {
    let live = true
    setPrev(null); setErr(null)
    db.rewindPreview(household.id, at).then(p => live && setPrev(p)).catch(e => live && setErr(e.message))
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opt, custom, household.id])

  const total = prev ? prev.remove + prev.recover + prev.revert : 0
  const tooOld = prev?.oldest && at < prev.oldest

  async function go(target, label) {
    if (!confirm(`¿Volver a como estaba la casa ${label}? Cambia para los dos. Si te equivocas, podrás deshacerlo.`)) return
    setBusy(true)
    try {
      const r = await db.rewindTo(household.id, target)
      const u = { at: r.undo_at, label: fmt(Date.now()) }
      localStorage.setItem(UNDO, JSON.stringify(u)); setUndo(u)
      await api.reload()
      setPrev(await db.rewindPreview(household.id, at))
      alert('Hecho. La casa está como estaba ' + label + '.')
    } catch (e) { alert('No se pudo: ' + e.message) } finally { setBusy(false) }
  }

  return (
    <div className="page">
      <Header title="Volver atrás" onBack />
      <p className="muted" style={{ marginTop: 0 }}>Si algo se ha liado, deja la casa como estaba a una hora concreta: muebles, estancias, huecos, códigos y presupuesto. Los precios de las tiendas no se tocan.</p>

      {undo && (
        <section className="card">
          <p className="eyebrow">Última vuelta atrás · {undo.label}</p>
          <button className="btn big" disabled={busy} onClick={() => go(undo.at, 'justo antes de volver atrás')}><Icon n="undo" />Deshacer la vuelta atrás</button>
        </section>
      )}

      <section className="card form">
        <h2>¿A cuándo?</h2>
        <Chips value={opt} onChange={setOpt} options={OPTS} />
        {opt === 'otra' && <label>Fecha y hora<input type="datetime-local" value={custom} max={localInput(Date.now())} onChange={e => e.target.value && setCustom(e.target.value)} /></label>}
        <p className="tiny muted" style={{ margin: 0 }}>Como estaba el {fmt(at)}</p>

        {err ? <p className="warn-t tiny">{err}</p> : !prev ? <span className="loading" /> : total === 0 ? (
          <p className="muted">No ha habido cambios desde entonces: no hay nada que deshacer.</p>
        ) : (
          <div className="rw-sum">
            <div className="rw-nums">
              {prev.recover > 0 && <div><b>{prev.recover}</b><span>se recuperan</span></div>}
              {prev.remove > 0 && <div><b>{prev.remove}</b><span>se quitan</span></div>}
              {prev.revert > 0 && <div><b>{prev.revert}</b><span>vuelven a como estaban</span></div>}
            </div>
            <ul className="rw-list">
              {prev.examples.map((x, k) => <li key={k}>{WHAT[x.what]} {x.tbl === 'households' ? 'los datos de la casa' : <>{TBL[x.tbl]}<b>«{x.title}»</b></>}</li>)}
              {total > prev.examples.length && <li className="muted">y {total - prev.examples.length} más</li>}
            </ul>
          </div>
        )}
        {tooOld && <p className="tiny warn-t">El historial empieza el {fmt(prev.oldest)}: lo anterior no se puede recuperar.</p>}
        <button className="btn primary big" disabled={busy || !total} onClick={() => go(at, 'el ' + fmt(at))}>{busy ? 'Volviendo…' : 'Volver a ese momento'}</button>
      </section>
      <p className="muted center tiny">Se guardan los últimos 15 días de cambios.</p>
    </div>
  )
}
