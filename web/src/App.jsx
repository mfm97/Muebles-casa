import { useCallback, useEffect, useMemo, useState } from 'react'
import * as db from './db'
import { go, Icon } from './ui'
import BulkAdd from './screens/BulkAdd'
import Rewind from './screens/Rewind'
import Coupons from './screens/Coupons'
import Login, { Onboarding } from './screens/Login'
import Home from './screens/Home'
import { Rooms, RoomDetail } from './screens/Rooms'
import { Lists, ListDetail } from './screens/Lists'
import ItemDetail from './screens/ItemDetail'
import ItemForm from './screens/ItemForm'
import Spending from './screens/Spending'
import Planner from './screens/Planner'
import Settings from './screens/Settings'
import Alerts from './screens/Alerts'

function useHash() {
  const [h, setH] = useState(location.hash.slice(1) || '/')
  useEffect(() => {
    const f = () => { setH(location.hash.slice(1) || '/'); window.scrollTo(0, 0) }
    addEventListener('hashchange', f); return () => removeEventListener('hashchange', f)
  }, [])
  return h
}

export default function App() {
  const [user, setUser] = useState(undefined)
  const [data, setData] = useState(null)
  const [err, setErr] = useState(null)
  const hash = useHash()

  useEffect(() => {
    db.auth.getUser().then(setUser)
    return db.auth.onChange(u => setUser(prev => (prev?.id === u?.id ? prev : u)))
  }, [])

  const reload = useCallback(async () => {
    if (!user) return
    try { setData(await db.loadAll(user)); setErr(null) } catch (e) { setErr(e.message) }
  }, [user])
  useEffect(() => { setData(null); reload() }, [reload])
  // Tiempo real: si la otra persona cambia algo, se recarga al momento
  useEffect(() => {
    if (db.DEMO || !user) return
    let t
    const ch = db.supabase.channel('casa')
    for (const table of ['items', 'rooms', 'lists', 'households', 'members', 'notifications', 'spaces', 'coupons', 'activity'])
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => { clearTimeout(t); t = setTimeout(reload, 400) })
    ch.subscribe()
    return () => { clearTimeout(t); db.supabase.removeChannel(ch) }
  }, [user, reload])
  useEffect(() => {
    const f = () => document.visibilityState === 'visible' && reload()
    document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f)
  }, [reload])

  const household = data?.households?.[0]

  const api = useMemo(() => {
    const patchLocal = (table, row, key = 'id') => setData(d => ({ ...d, [table]: d[table].some(x => x[key] === row[key]) ? d[table].map(x => x[key] === row[key] ? { ...x, ...row } : x) : [...d[table], row] }))
    return {
      user, household, reload,
      async add(table, row) { const r = await db.insert(table, { household_id: household?.id, ...row }); patchLocal(table, r); return r },
      async save(table, id, patch) { patchLocal(table, { id, ...patch }); const r = await db.update(table, id, patch); if (r) patchLocal(table, r); return r },
      async del(table, id) { setData(d => ({ ...d, [table]: d[table].filter(x => x.id !== id) })); await db.remove(table, id) },
      async delMany(table, ids) { const set = new Set(ids); setData(d => ({ ...d, [table]: d[table].filter(x => !set.has(x.id)) })); await db.removeMany(table, ids) },
      async savePrefs(patch) { const row = { user_id: user.id, ...(data?.notification_prefs.find(p => p.user_id === user.id) || {}), ...patch }; patchLocal('notification_prefs', row, 'user_id'); await db.upsert('notification_prefs', row) },
      async saveHousehold(patch) { patchLocal('households', { id: household.id, ...patch }); await db.update('households', household.id, patch) },
    }
  }, [user, household, data, reload])

  if (user === undefined) return <div className="splash">Muebles</div>
  if (!user) return <Login onDone={setUser} />
  if (err && !data) return <div className="page"><p className="error">No se pudieron cargar los datos: {err}</p><button className="btn" onClick={reload}>Reintentar</button></div>
  if (!data) return <div className="splash">Muebles</div>
  if (!household) return <Onboarding user={user} onDone={reload} />

  const [, route, id] = hash.split('?')[0].split('/')
  const params = new URLSearchParams(hash.split('?')[1] || '')
  const props = { data, api, user, household, params }
  let screen, tab = route || ''
  switch (route) {
    case 'estancias': screen = <Rooms {...props} />; break
    case 'estancia': screen = <RoomDetail {...props} id={id} />; tab = 'estancias'; break
    case 'listas': screen = <Lists {...props} />; break
    case 'lista': screen = <ListDetail {...props} id={id} />; tab = 'listas'; break
    case 'item': screen = <ItemDetail key={id} {...props} id={id} />; tab = ''; break
    case 'nuevo': screen = <ItemForm key={hash} {...props} />; break
    case 'cupones': screen = <Coupons {...props} />; tab = ''; break
    case 'varios': screen = <BulkAdd {...props} />; tab = ''; break
    case 'atras': screen = <Rewind {...props} />; tab = ''; break
    case 'editar': screen = <ItemForm key={id} {...props} id={id} />; break
    case 'gastos': screen = <Spending {...props} />; break
    case 'plan': screen = <Planner {...props} />; tab = ''; break
    case 'ajustes': screen = <Settings {...props} />; break
    case 'avisos': screen = <Alerts {...props} />; tab = ''; break
    default: screen = <Home {...props} />
  }
  const seen = localStorage.getItem('novedadesVistas') || ''
  const unread = data.notifications.filter(n => !n.read).length + (data.activity || []).filter(a => a.actor !== user.id && a.updated_at > seen).length
  const tabs = [['', 'home', 'Inicio'], ['estancias', 'rooms', 'Estancias'], null, ['listas', 'list', 'Listas'], ['gastos', 'euro', 'Gastos']]
  const hideNav = ['nuevo', 'editar', 'item', 'varios', 'atras'].includes(route)
  return (
    <>
      {db.DEMO && <div className="demo">Modo prueba: los datos se guardan solo en este móvil</div>}
      <main>{screen}</main>
      {!hideNav && (
        <nav className="tabs">
          {tabs.map(t => t ? (
            <a key={t[0]} href={'#/' + t[0]} className={tab === t[0] ? 'on' : ''}><Icon n={t[1]} />{t[2]}{t[0] === '' && unread > 0 && <em />}</a>
          ) : (
            <button key="add" className="add" aria-label="Añadir mueble" onClick={() => go('/nuevo' + (route === 'estancia' ? '?room=' + id : route === 'lista' ? '?list=' + id : ''))}><Icon n="plus" /></button>
          ))}
        </nav>
      )}
    </>
  )
}
