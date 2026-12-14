import { useEffect, useState } from 'react'
import * as db from '../db'
import { Header, Toggle, Icon, Meter } from '../ui'
import { ago } from '../util'

// Solo para la casa sin límites (Marc): quién usa la app, cuánto ocupa y los límites de cada casa
const LIMITS = [
  ['max_links', 'Muebles con enlace en seguimiento, por casa'],
  ['max_items', 'Muebles en total, por casa'],
  ['max_files_mb', 'MB de tickets y fotos, por casa'],
  ['max_members', 'Personas por casa'],
  ['max_households', 'Casas como mucho (sin contar la tuya)'],
  ['max_total_files_mb', 'MB de archivos entre todos (el plan gratis da 1024)'],
  ['max_previews_hour', 'Enlaces leídos al momento por persona y hora'],
]
const num = n => String(n ?? 0).replace('.', ',')

export default function Admin({ household }) {
  const [s, setS] = useState(null)
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const [lim, setLim] = useState({})
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const load = () => db.adminStats().then(r => { setS(r); setLim(r.limits || {}) }).catch(e => setErr(e.message))
  useEffect(() => { load() }, [])

  if (!household.unlimited) return <div className="page"><Header title="Administrar" onBack /><p className="muted">Solo para el administrador.</p></div>

  async function run(fn, ok) {
    setBusy(true)
    try { await fn(); if (ok) alert(ok); await load() } catch (e) { alert(e.message) } finally { setBusy(false) }
  }
  const saveLimits = () => run(async () => {
    for (const [k] of LIMITS) if (lim[k] !== s.limits?.[k] && lim[k] !== '') await db.adminSetLimit(k, Number(lim[k]))
  }, 'Límites guardados')
  const setPassword = e => {
    e.preventDefault()
    run(() => db.adminSetPassword(email, pw), `Listo. Pásale a ${email} su nueva contraseña: ${pw}`).then(() => { setPw('') })
  }
  const shareApp = () => {
    const text = `Te paso AMUEBLAPP, la app que usamos para amueblar la casa: guardas los muebles que te gustan, te avisa si bajan de precio y guarda los tickets. Es gratis. Ábrela en el móvil, crea tu cuenta y añádela a la pantalla de inicio: ${location.origin + location.pathname}`
    navigator.share ? navigator.share({ text }).catch(() => {}) : navigator.clipboard.writeText(text).then(() => alert('Copiado'))
  }

  const others = (s?.houses || []).filter(h => !h.unlimited)
  return (
    <div className="page">
      <Header title="Administrar" sub="Solo lo ves tú" onBack />
      {err && <p className="error">{err}</p>}
      <section className="card">
        <button className="btn primary big" onClick={shareApp}><Icon n="share" />Pasar la app a alguien</button>
        <p className="muted tiny">Cada persona o pareja tiene su propia casa: nadie ve lo de los demás, y tú tampoco ves sus muebles ni sus tickets, solo cuánto ocupan.</p>
      </section>
      {s && <>
        <section className="card">
          <h2>Plan gratis de Supabase</h2>
          <p className="tiny" style={{ marginBottom: 4 }}>Base de datos: <b>{num(s.db_mb)} MB</b> de 500 MB</p>
          <Meter value={s.db_mb} max={500} />
          <p className="tiny" style={{ marginBottom: 4 }}>Tickets y fotos: <b>{num(s.files_mb)} MB</b> de 1024 MB</p>
          <Meter value={s.files_mb} max={1024} />
          <p className="tiny">{s.users} personas en {s.houses.length} casas ({others.length} de amigos y conocidos).</p>
        </section>
        <section className="card">
          <h2>Casas</h2>
          {s.houses.map(h => (
            <div key={h.id} style={{ padding: '10px 0', borderTop: '1px solid var(--line, #0001)' }}>
              <Toggle label={h.name + (h.id === household.id ? ' (la tuya)' : '')}
                hint={`${h.members} pers. · ${h.links} enlaces · ${h.items} muebles · ${num(h.files_mb)} MB${h.last ? ' · activo ' + ago(h.last) : ''}`}
                checked={h.unlimited} disabled={busy || h.id === household.id}
                onChange={v => run(() => db.adminSetUnlimited(h.id, v))} />
            </div>
          ))}
          <p className="muted tiny">El interruptor quita los límites a esa casa (por ejemplo, a tu familia).</p>
        </section>
        <section className="card form">
          <h2>Límites por casa</h2>
          {LIMITS.map(([k, label]) => (
            <label key={k}>{label}<input type="number" inputMode="numeric" min="0" value={lim[k] ?? ''} onChange={e => setLim({ ...lim, [k]: e.target.value })} /></label>
          ))}
          <button className="btn primary big" disabled={busy} onClick={saveLimits}>Guardar límites</button>
        </section>
      </>}
      <form className="card form" onSubmit={setPassword}>
        <h2>Contraseña olvidada</h2>
        <p className="muted tiny">El correo gratis de Supabase no llega a otras personas, así que si alguien olvida su contraseña le pones una nueva aquí y se la pasas.</p>
        <label>Email de su cuenta<input type="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label>Contraseña nueva<input required minLength={6} value={pw} onChange={e => setPw(e.target.value)} /></label>
        <button className="btn big" disabled={busy}>Cambiar contraseña</button>
      </form>
    </div>
  )
}
