import { useEffect, useState } from 'react'
import * as db from '../db'
import { Header, Toggle, go, Icon } from '../ui'
import seed from '../seed.json'
import { downloadBackup } from '../backup'
import { storeFromUrl, itemKey, findDuplicates, previewPatch, pool } from '../util'

const DEF = { partner_activity: true, price_down: true, price_up: false, discount: true, target_reached: true, low_stock: true, back_in_stock: true, link_problem: true, min_change_pct: 0 }

export default function Settings({ data, api, user, household }) {
  const prefs = { ...DEF, ...(data.notification_prefs.find(p => p.user_id === user.id) || {}) }
  const [push, setPush] = useState(null)
  const [pushMsg, setPushMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [h, setH] = useState({ name: household.name, budget: household.budget ?? '', target_date: household.target_date ?? '' })
  const me = data.members.find(m => m.user_id === user.id)
  const [myName, setMyName] = useState(me?.display_name || '')
  useEffect(() => { db.pushStatus().then(setPush).catch(() => setPush(false)) }, [])
  const [usage, setUsage] = useState(null)
  const nFiles = (data.receipts || []).length
  useEffect(() => { db.myUsage(household.id).then(setUsage).catch(() => {}) }, [household.id, data.items.length, nFiles])
  const admin = !!household.unlimited
  const alone = data.members.length <= 1
  const support = db.pushSupport()

  async function togglePush(on) {
    setBusy(true); setPushMsg(null)
    try { on ? await db.enablePush(user) : await db.disablePush(); setPush(on); if (on) setPushMsg('✅ Avisos activados en este dispositivo') }
    catch (e) { setPushMsg(e.message) } finally { setBusy(false) }
  }
  const dups = findDuplicates(data.items)
  const dupCount = dups.reduce((n, g) => n + g.remove.length, 0)
  const [prog, setProg] = useState(null)
  const [bprog, setBprog] = useState(null)

  async function importSeed() {
    const keys = new Map(data.items.map(i => [itemKey(i), i]))
    const rooms = Object.fromEntries(data.rooms.map(r => [r.name, r.id]))
    const isOld = s => keys.get(itemKey({ url: s.url, name: s.name, room_id: rooms[s.room] || '' }))
    const nuevos = seed.filter(s => !isOld(s)).length
    if (!confirm(nuevos ? `Se añadirán ${nuevos} muebles de vuestra lista original${nuevos < seed.length ? ` (los otros ${seed.length - nuevos} ya están y no se duplican)` : ''}. ¿Seguimos?` : 'Ya tenéis toda la lista original. Solo se completarán los datos que falten. ¿Seguimos?')) return
    setBusy(true)
    try {
      for (const s of seed) {
        const old = isOld(s)
        if (old) {
          const patch = {}
          for (const k of ['noted_price', 'option_group', 'notes']) if (old[k] == null && s[k] != null) patch[k] = s[k]
          if (Object.keys(patch).length) await api.save('items', old.id, patch)
          continue
        }
        if (!rooms[s.room]) { const r = await api.add('rooms', { name: s.room, icon: '🏠', position: Object.keys(rooms).length + 1 }); rooms[s.room] = r.id }
        const it = await api.add('items', { name: s.name, url: s.url, store: s.url ? storeFromUrl(s.url) : (s.name.includes('IKEA') ? 'IKEA' : null), noted_price: s.noted_price, option_group: s.option_group, notes: s.notes, room_id: rooms[s.room], fetch_requested: !!s.url, quantity: 1, priority: 2, status: 'pending' })
        keys.set(itemKey(it), it)
      }
      alert(nuevos ? '¡Lista importada! Los precios y fotos se irán completando solos. Para las medidas usa "Actualizar medidas y fotos".' : 'Hecho. No se ha duplicado nada.')
      go('/')
    } catch (e) { alert('Error al importar: ' + e.message) } finally { setBusy(false) }
  }

  async function removeDups() {
    if (!confirm(`Hay ${dupCount} muebles repetidos. Nos quedamos con el más completo de cada uno (el comprado si lo hay) y le pasamos lo que tuvieran los otros, como medidas o fotos. ¿Seguimos?`)) return
    setBusy(true)
    try {
      for (const g of dups) if (Object.keys(g.patch).length) await api.save('items', g.keep.id, g.patch)
      await api.delMany('items', dups.flatMap(g => g.remove.map(r => r.id)))
      alert(`Listo: ${dupCount} repetidos eliminados.`)
    } catch (e) { alert('Error: ' + e.message) } finally { setBusy(false) }
  }

  async function refreshAll() {
    const todo = data.items.filter(i => i.url && i.status !== 'discarded' && (i.width == null || !i.image_url || (i.current_price == null && i.status !== 'bought')))
    if (!todo.length) return alert('Todos los muebles con enlace ya tienen medidas, foto y precio.')
    if (!confirm(`Vamos a leer de nuevo ${todo.length} enlaces para completar medidas, fotos y precios que falten. No se pisa nada de lo que ya tenéis. Tarda un par de minutos. ¿Seguimos?`)) return
    setBusy(true); let done = 0, got = 0; setProg(`0 / ${todo.length}`)
    try {
      await pool(todo, 4, async it => {
        const r = await db.previewUrl(it.url).catch(() => ({}))
        const patch = previewPatch(it, r, true)
        if (Object.keys(patch).length) { got++; await api.save('items', it.id, patch).catch(() => {}) }
        setProg(`${++done} / ${todo.length}`)
      })
      alert(`Listo: ${got} de ${todo.length} muebles actualizados. Los de tiendas que bloquean la lectura hay que completarlos a mano.`)
    } finally { setBusy(false); setProg(null) }
  }

  async function backup() {
    setBusy(true); setBprog('…')
    try {
      const r = await downloadBackup(data, setBprog)
      if (r.fallos) alert(`Copia descargada, pero ${r.fallos} tickets no se pudieron incluir.`)
    } catch (e) { alert('No se pudo hacer la copia: ' + e.message) } finally { setBusy(false); setBprog(null) }
  }

  async function resetAll() {
    const n = data.items.length
    const word = prompt(`Esto borra los ${n} muebles, los huecos con medidas y los códigos de descuento de la casa, para los dos. Las estancias se quedan (vacías). Si te arrepientes, podrás recuperarlo en "Volver atrás".\n\nEscribe BORRAR para confirmar.`)
    if (word?.trim().toUpperCase() !== 'BORRAR') return
    setBusy(true)
    try {
      await api.delMany('items', data.items.map(i => i.id))
      await api.delMany('spaces', data.spaces.map(i => i.id))
      await api.delMany('coupons', data.coupons.map(i => i.id))
      if (confirm('Hecho. ¿Borramos también las estancias para crearlas de nuevo?')) await api.delMany('rooms', data.rooms.map(i => i.id))
      go('/')
    } catch (e) { alert('Error: ' + e.message) } finally { setBusy(false) }
  }
  async function newCode() {
    if (!confirm('El código actual dejará de servir. Quien ya está en la casa sigue dentro. ¿Creamos uno nuevo?')) return
    try { await db.newInviteCode(household.id); await api.reload() } catch (e) { alert(e.message) }
  }

  async function joinOther() {
    const code = prompt('Código de la casa a la que te quieres unir (te lo da tu pareja: Ajustes → Casa):')
    if (!code?.trim()) return
    setBusy(true)
    try {
      const name = await db.checkInvite(code)
      if (!name) throw new Error('Código no válido')
      if (name && household.invite_code === code.trim().toUpperCase()) throw new Error('Ese es el código de tu propia casa')
      const n = data.items.length
      const lose = alone && !admin
      if (!confirm(`¿Unirte a "${name}"?` + (lose ? `\n\nTu casa actual "${household.name}"${n ? ` y sus ${n} muebles` : ''} se borrará, porque nadie más la usa.` : ''))) return
      if (lose) await db.purgeHouseFiles(household.id)
      await db.joinHousehold(code, myName)
      location.hash = '#/'; location.reload()
    } catch (e) { alert(e.message) } finally { setBusy(false) }
  }

  async function deleteAccount() {
    const word = prompt(alone
      ? `Se borrará tu cuenta y la casa "${household.name}" con todos sus muebles, tickets y fotos. No se puede deshacer.\n\nEscribe BORRAR para confirmar.`
      : `Se borrará tu cuenta. La casa y sus muebles se quedan para ${data.members.filter(m => m.user_id !== user.id).map(m => m.display_name || 'tu pareja').join(', ')}.\n\nEscribe BORRAR para confirmar.`)
    if (word?.trim().toUpperCase() !== 'BORRAR') return
    setBusy(true)
    try { await db.deleteAccount(household, data.members); location.hash = '#/'; location.reload() }
    catch (e) { alert('No se pudo borrar: ' + e.message); setBusy(false) }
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
        <Toggle label="Un enlace deje de funcionar" hint="La página desaparece o ya no muestra el precio" checked={prefs.link_problem} onChange={v => api.savePrefs({ link_problem: v })} />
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
        {!db.DEMO && <div className="invite"><span><small>Código para invitar a tu pareja</small><br /><b>{household.invite_code}</b></span><button className="btn small primary" onClick={share}><Icon n="share" />Compartir</button></div>}
        {!db.DEMO && <><button type="button" className="link tiny" onClick={newCode}>Cambiar el código</button>
          <button type="button" className="link tiny" disabled={busy} onClick={joinOther}>Unirme a otra casa con un código</button></>}
        {usage && !usage.unlimited && (
          <p className="tiny muted">Espacio de la casa (la app es gratis y tiene un tope por casa): {usage.links} de {usage.max_links} muebles con enlace en seguimiento ·
            {' '}{usage.items} de {usage.max_items} muebles · {String(usage.files_mb).replace('.', ',')} de {usage.max_files_mb} MB de tickets y fotos.</p>
        )}
      </section>

      <section className="card">
        <h2>Más</h2>
        <button className="row" onClick={() => go('/estancias')}><span className="row-i"><Icon n="rooms" /></span><div className="row-m"><b>Gestionar estancias</b></div></button>
        <button className="row" onClick={() => go('/tickets')}><span className="row-i"><Icon n="receipt" /></span><div className="row-m"><b>Tickets y garantías</b></div></button>
        <button className="row" onClick={() => go('/cupones')}><span className="row-i"><Icon n="tag" /></span><div className="row-m"><b>Códigos de descuento</b></div></button>
        <button className="row" onClick={() => go('/varios')}><span className="row-i"><Icon n="layers" /></span><div className="row-m"><b>Añadir varios o importar una lista</b><small>Pega enlaces o una lista de texto con estancias y precios</small></div></button>
        {admin && <button className="row" disabled={busy} onClick={importSeed}><span className="row-i"><Icon n="download" /></span><div className="row-m"><b>Importar nuestra lista original</b><small>{seed.length} muebles de vuestra lista de 12/12/2026</small></div></button>}
        {admin && !db.DEMO && <button className="row" onClick={() => go('/admin')}><span className="row-i"><Icon n="shield" /></span><div className="row-m"><b>Administrar la app</b><small>Quién la usa, cuánto ocupa, límites y contraseñas olvidadas</small></div></button>}
      </section>

      <section className="card">
        <h2>Ordenar la casa</h2>
        <button className="row" onClick={() => go('/atras')}><span className="row-i"><Icon n="undo" /></span><div className="row-m"><b>Volver atrás</b><small>Deja la casa como estaba hace 1 h, 6 h, 24 h…</small></div></button>
        <button className="row" disabled={busy || !dupCount} onClick={removeDups}><span className="row-i"><Icon n="copy" /></span><div className="row-m"><b>Quitar repetidos{dupCount ? ` (${dupCount})` : ''}</b><small>{dupCount ? 'Se queda el más completo de cada uno, sin perder medidas ni fotos' : 'No hay muebles repetidos'}</small></div></button>
        <button className="row" disabled={busy} onClick={backup}><span className="row-i"><Icon n="download" /></span><div className="row-m"><b>Descargar copia de seguridad</b><small>{bprog ? 'Preparando… ' + bprog : 'Muebles en Excel, tickets y todos los datos en un ZIP.' + (admin ? ' Además se guarda sola cada domingo.' : ' Descárgala de vez en cuando.')}</small></div></button>
        <button className="row" disabled={busy} onClick={refreshAll}><span className="row-i"><Icon n="ruler" /></span><div className="row-m"><b>Actualizar medidas y fotos</b><small>{prog ? 'Leyendo… ' + prog : 'Vuelve a leer los enlaces y rellena lo que falte'}</small></div></button>
        <button className="row danger" disabled={busy} onClick={resetAll}><span className="row-i"><Icon n="trash" /></span><div className="row-m"><b>Empezar de cero</b><small>Borra todos los muebles de la casa</small></div></button>
      </section>
      <section className="card">
        <button className="row" onClick={() => db.auth.signOut().then(() => location.reload())}><span className="row-i"><Icon n="out" /></span><div className="row-m"><b>Cerrar sesión</b><small>{db.DEMO ? 'Modo prueba' : user.email}</small></div></button>
        {!db.DEMO && !admin && <button className="row danger" disabled={busy} onClick={deleteAccount}><span className="row-i"><Icon n="trash" /></span><div className="row-m"><b>Borrar mi cuenta</b><small>{alone ? 'Y la casa con todo lo que tiene' : 'La casa se queda para tu pareja'}</small></div></button>}
      </section>
      <p className="muted center tiny">Para instalarla: en iPhone, Safari → Compartir → "Añadir a pantalla de inicio". En Android, Chrome → menú ⋮ → "Instalar app".</p>
    </div>
  )
}
