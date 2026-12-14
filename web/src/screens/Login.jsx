import { useState } from 'react'
import * as db from '../db'
import { Icon } from '../ui'

export default function Login({ onDone }) {
  const [mode, setMode] = useState('in')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault(); setBusy(true); setMsg(null)
    try { onDone(await (mode === 'in' ? db.auth.signIn(email, pw) : db.auth.signUp(email, pw))) }
    catch (er) { setMsg(er.message) } finally { setBusy(false) }
  }
  return (
    <div className="login">
      <div className="login-art"><Icon n="sofa" /></div>
      <h1 className="display">Amueblar <em>sin pasarse</em></h1>
      <p>Tus muebles, sus precios al día y lo que llevas gastado, en un solo sitio. Solo o en pareja, gratis.</p>
      {db.DEMO ? (
        <button className="btn primary big" onClick={() => db.auth.signIn().then(onDone)}>Probar la app</button>
      ) : (
        <form onSubmit={submit} className="form">
          <div className="seg">
            <button type="button" className={mode === 'in' ? 'on' : ''} onClick={() => setMode('in')}>Entrar</button>
            <button type="button" className={mode === 'up' ? 'on' : ''} onClick={() => setMode('up')}>Crear cuenta</button>
          </div>
          <label>Email<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
          <label>Contraseña<input type="password" required minLength={6} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={pw} onChange={e => setPw(e.target.value)} /></label>
          {msg && <p className="error">{msg}</p>}
          <button className="btn primary big" disabled={busy}>{busy ? '…' : mode === 'in' ? 'Entrar' : 'Crear cuenta'}</button>
          <small className="muted">{mode === 'in'
            ? '¿Has olvidado la contraseña? Pídele a quien te pasó la app que te ponga una nueva.'
            : 'Tus muebles y tickets solo los verás tú (y tu pareja, si la invitas).'}</small>
        </form>
      )}
    </div>
  )
}

export function Onboarding({ user, onDone }) {
  const [name, setName] = useState('')
  const [house, setHouse] = useState('Mi casa')
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const run = fn => async e => {
    e.preventDefault(); setBusy(true); setMsg(null)
    try { await fn(); await onDone() } catch (er) { setMsg(er.message) } finally { setBusy(false) }
  }
  return (
    <div className="page">
      <h1 className="display" style={{ marginTop: 40 }}>¡Hola!</h1>
      <label className="card form">¿Cómo te llamas?<input value={name} onChange={e => setName(e.target.value)} placeholder="Tu nombre" /></label>
      <form className="card form" onSubmit={run(() => db.createHousehold(house, name, user))}>
        <h2>Empezar mi casa</h2>
        <label>Nombre<input value={house} onChange={e => setHouse(e.target.value)} /></label>
        <button className="btn primary big" disabled={busy}>Crear casa</button>
        <small className="muted">Se crean las estancias típicas; luego puedes cambiarlas. Si vas en pareja, crea la casa uno de los dos y el otro se une con el código.</small>
      </form>
      {!db.DEMO && (
        <form className="card form" onSubmit={run(() => db.joinHousehold(code, name))}>
          <h2>Unirme a la casa de mi pareja</h2>
          <label>Código de invitación<input value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="Ej. 7F3A9C" /></label>
          <button className="btn lime big" disabled={busy || code.length < 4}>Unirme</button>
          <small className="muted">El código está en Ajustes → Casa, en el móvil de tu pareja.</small>
        </form>
      )}
      {msg && <p className="error">{msg}</p>}
    </div>
  )
}
