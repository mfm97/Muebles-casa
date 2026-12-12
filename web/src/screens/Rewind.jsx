import { useEffect, useState } from 'react'
import * as db from '../db'
import { Header, Chips, Icon } from '../ui'

const OPTS = [['ultimo', 'Último cambio'], ['1', 'Hace 1 h'], ['8', '8 h'], ['24', '24 h']]
const WHAT = { remove: 'Se quita', recover: 'Se recupera', revert: 'Se deshacen cambios en' }
const TBL = { items: '', rooms: 'estancia ', spaces: 'hueco ', coupons: 'código ', lists: 'lista ', households: '' }
const fmt = d => new Date(d).toLocaleString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const UNDO = 'ultimaVueltaAtras'

export default function Rewind({ household, api }) {
  const [opt, setOpt] = useState('ultimo')
  const [at, setAt] = useState(null)
  const [prev, setPrev] = useState(null)
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const [undo, setUndo] = useState(() => { try { return JSON.parse(localStorage.getItem(UNDO)) } catch { return null } })
  async function load(o) {
    let t
    if (o !== 'ultimo') t = new Date(Date.now() - Number(o) * 3600e3).toISOString()
    else {
      t = (await db.rewindPreview(household.id, new Date().toISOString())).before_last
      if (!t) return { at: null, p: { remove: 0, recover: 0, revert: 0, examples: [] } }
    }
    return { at: t, p: await db.rewindPreview(household.id, t) }
  }
  useEffect(() => {
    let live = true
    setPrev(null); setErr(null)
    load(opt).then(r => { if (live) { setAt(r.at); setPrev(r.p) } }).catch(e => live && setErr(e.message))
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opt, household.id])

  const total = prev ? prev.remove + prev.recover + prev.revert : 0
  const tooOld = opt !== 'ultimo' && prev?.oldest && at < prev.oldest

  async function go(target, label) {
    if (!confirm(`¿Volver a como estaba la casa ${label}? Cambia para los dos. Si te equivocas, podrás deshacerlo.`)) return
    setBusy(true)
    try {
      const r = await db.rewindTo(household.id, target)
      const u = { at: r.undo_at, label: fmt(Date.now()) }
      localStorage.setItem(UNDO, JSON.stringify(u)); setUndo(u)
      await api.reload()
      const r2 = await load(opt); setAt(r2.at); setPrev(r2.p)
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
        {at && <p className="tiny muted" style={{ margin: 0 }}>{opt === 'ultimo' ? 'Lo último se cambió el ' + fmt(at) : 'Como estaba el ' + fmt(at)}</p>}

        {err ? <p className="warn-t tiny">{err}</p> : !prev ? <span className="loading" /> : total === 0 ? (
          <p className="muted">{opt === 'ultimo' ? 'Todavía no hay cambios que deshacer.' : 'No ha habido cambios desde entonces: no hay nada que deshacer.'}</p>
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
        <button className="btn primary big" disabled={busy || !total} onClick={() => go(at, opt === 'ultimo' ? 'antes del último cambio' : 'el ' + fmt(at))}>{busy ? 'Volviendo…' : opt === 'ultimo' ? 'Deshacer el último cambio' : 'Volver a ese momento'}</button>
      </section>
      <p className="muted center tiny">Se guardan los últimos 15 días de cambios.</p>
    </div>
  )
}
