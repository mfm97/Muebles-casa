import { useEffect, useState } from 'react'
import * as db from '../db'
import { Header, Toggle, go, Icon } from '../ui'
import seed from '../seed.json'
import { storeFromUrl } from '../util'

const DEF = { partner_activity: true, price_down: true, price_up: false, discount: true, target_reached: true, low_stock: true, back_in_stock: true, min_change_pct: 0 }

export default function Settings({ data, api, user, household }) {
  const prefs = { ...DEF, ...(data.notification_prefs.find(p => p.user_id === user.id) || {}) }
  const [push, setPush] = useState(null)
  const [pushMsg, setPushMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [h, setH] = useState({ name: household.name, budget: household.budget ?? '', target_date: household.target_date ?? '' })
  const me = data.members.find(m => m.user_id === user.id)
  const [myName, setMyName] = useState(me?.display_name || '')
  useEffect(() => { db.pushStatus().then(setPush).catch(() => setPush(false)) }, [])
  const support = db.pushSupport()

  async function togglePush(on) {
    setBusy(true); setPushMsg(null)
    try { on ? await db.enablePush(user) : await db.disablePush(); setPush(on); if (on) setPushMsg('✅ Avisos activados en este dispositivo') }
    catch (e) { setPushMsg(e.message) } finally { setBusy(false) }
  }
  async function importSeed() {
    if (!confirm(`Se añadirán ${seed.length} muebles de vuestra lista original. ¿Seguimos?`)) return
    setBusy(true)
    try {
      const rooms = Object.fromEntries(data.rooms.map(r => [r.name, r.id]))
      for (const s of seed) {
        if (!rooms[s.room]) { const r = await api.add('rooms', { name: s.room, icon: '🏠', position: Object.keys(rooms).length + 1 }); rooms[s.room] = r.id }
        await api.add('items', { name: s.name, url: s.url, store: s.url ? storeFromUrl(s.url) : (s.name.includes('IKEA') ? 'IKEA' : null), noted_price: s.noted_price, option_group: s.option_group, notes: s.notes, room_id: rooms[s.room], fetch_requested: !!s.url, quantity: 1, priority: 2, status: 'pending' })
      }
      alert('¡Lista importada! Los precios y fotos de las tiendas se irán completando solos en unos minutos.')
      go('/')
    } catch (e) { alert('Error al importar: ' + e.message) } finally { setBusy(false) }
  }
  const share = () => {
    const text = `Únete a "${household.name}" en nuestra app de muebles: ${location.origin + location.pathname} — crea tu cuenta y usa el código ${household.invite_code}`
    navigator.share ? navigator.share({ text }).catch(() => {}) : navigator.clipboard.writeText(text).then(() => alert('Copiado'))
  }

  return (
    <div className="page">
      <Header title="Ajustes" onBack />

      <section className="card">
        <h2>Avisos</h2>
        <Toggle label="Recibir avisos en este móvil" hint={support || (push ? 'Activado' : 'Desactivado')} checked={push} disabled={!!support || busy || push === null} onChange={togglePush} />
        {pushMsg && <p className="tiny">{pushMsg}</p>}
        <p className="muted tiny">Avísame cuando…</p>
        <Toggle label="Mi pareja añada, compre o cambie algo" hint="Agrupado: un aviso con todo lo nuevo" checked={prefs.partner_activity} onChange={v => api.savePrefs({ partner_activity: v })} />
        <Toggle label="Baje el precio de un mueble" checked={prefs.price_down} onChange={v => api.savePrefs({ price_down: v })} />
        <Toggle label="Suba el precio de un mueble" checked={prefs.price_up} onChange={v => api.savePrefs({ price_up: v })} />
        <Toggle label="Aparezca un descuento en la tienda" checked={prefs.discount} onChange={v => api.savePrefs({ discount: v })} />
        <Toggle label="Se alcance mi precio objetivo" checked={prefs.target_reached} onChange={v => api.savePrefs({ target_reached: v })} />
        <Toggle label="Queden pocas unidades o se agote" checked={prefs.low_stock} onChange={v => api.savePrefs({ low_stock: v })} />
        <Toggle label="Vuelva a haber stock" checked={prefs.back_in_stock} onChange={v => api.savePrefs({ back_in_stock: v })} />
        <label className="inline">Solo si el cambio es de al menos
          <select value={prefs.min_change_pct} onChange={e => api.savePrefs({ min_change_pct: Number(e.target.value) })}>
            {[0, 3, 5, 10, 15, 20].map(v => <option key={v} value={v}>{v ? v + ' %' : 'cualquier cambio'}</option>)}
          </select></label>
        <p className="muted tiny">Los precios se revisan cada día por la mañana. Los muebles nuevos se revisan a los pocos minutos de añadirlos.</p>
      </section>

      <section className="card form">
        <h2>Casa</h2>
        <label>Nombre<input value={h.name} onChange={e => setH({ ...h, name: e.target.value })} /></label>
        <div className="two">
          <label>Presupuesto total (€)<input type="number" inputMode="decimal" value={h.budget} onChange={e => setH({ ...h, budget: e.target.value })} /></label>
          <label>Fecha objetivo<input type="date" value={h.target_date} onChange={e => setH({ ...h, target_date: e.target.value })} /></label>
        </div>
        <button className="btn primary big" onClick={() => api.saveHousehold({ name: h.name, budget: h.budget === '' ? null : Number(h.budget), target_date: h.target_date || null })}>Guardar</button>
        <label>Tu nombre<input value={myName} onBlur={() => !db.DEMO && myName !== me?.display_name && db.supabase.from('members').update({ display_name: myName }).eq('user_id', user.id).eq('household_id', household.id).then(api.reload)} onChange={e => setMyName(e.target.value)} /></label>
        <p className="tiny">Personas: {data.members.map(m => m.display_name || 'Sin nombre').join(', ')}</p>
        {!db.DEMO && <div className="invite"><span><small>Código para invitar</small><br /><b>{household.invite_code}</b></span><button className="btn small primary" onClick={share}><Icon n="share" />Compartir</button></div>}
      </section>

      <section className="card">
        <h2>Más</h2>
        <button className="row" onClick={() => go('/estancias')}><span className="row-i"><Icon n="rooms" /></span><div className="row-m"><b>Gestionar estancias</b></div></button>
        <button className="row" onClick={() => go('/cupones')}><span className="row-i"><Icon n="tag" /></span><div className="row-m"><b>Códigos de descuento</b></div></button>
        <button className="row" onClick={() => go('/varios')}><span className="row-i"><Icon n="layers" /></span><div className="row-m"><b>Añadir varios o importar una lista</b><small>Pega enlaces o una lista de texto con estancias y precios</small></div></button>
        <button className="row" disabled={busy} onClick={importSeed}><span className="row-i"><Icon n="download" /></span><div className="row-m"><b>Importar nuestra lista original</b><small>{seed.length} muebles de vuestra lista de 12/12/2026</small></div></button>
        <button className="row" onClick={() => db.auth.signOut().then(() => location.reload())}><span className="row-i"><Icon n="out" /></span><div className="row-m"><b>Cerrar sesión</b><small>{db.DEMO ? 'Modo prueba' : user.email}</small></div></button>
      </section>
      <p className="muted center tiny">Para instalarla: en iPhone, Safari → Compartir → "Añadir a pantalla de inicio". En Android, Chrome → menú ⋮ → "Instalar app".</p>
    </div>
  )
}
