import { useEffect, useState } from 'react'
import { Header, Empty, go, Icon, Photo } from '../ui'
import { ago } from '../util'

const VERB = {
  added: 'ha añadido', bought: 'ha comprado', edited: 'ha cambiado', discarded: 'ha descartado',
  restored: 'ha vuelto a poner pendiente', deleted: 'ha borrado', space: 'ha apuntado las medidas de', coupon: 'ha guardado el código',
}
export function describe(a, who) {
  if (a.kind === 'rewind') return `${who} ${who === 'Tú' ? 'has devuelto' : 'ha devuelto'} la casa a como estaba ${a.title}`
  return `${who} ${VERB[a.kind] || 'ha cambiado'} «${a.title}»${a.detail ? ' ' + (a.kind === 'coupon' ? 'de ' + a.detail : a.detail) : ''}`
}

export default function Alerts({ data, api, user, params }) {
  const [tab, setTab] = useState(params.get('tab') === 'novedades' ? 'news' : (data.notifications.some(n => !n.read) ? 'alerts' : 'news'))
  const list = [...data.notifications].sort((a, b) => b.created_at.localeCompare(a.created_at))
  const acts = data.activity || []
  const name = id => id === user.id ? 'Tú' : (data.members.find(m => m.user_id === id)?.display_name || 'Tu pareja')
  const [seenBefore] = useState(() => localStorage.getItem('novedadesVistas') || '')
  useEffect(() => {
    list.filter(n => !n.read).forEach(n => api.save('notifications', n.id, { read: true }).catch(() => {}))
    localStorage.setItem('novedadesVistas', new Date().toISOString())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className="page">
      <Header title="Novedades" onBack right={<button className="icon-btn" onClick={() => go('/ajustes')} aria-label="Configurar"><Icon n="gear" /></button>} />
      <div className="seg">
        <button className={tab === 'news' ? 'on' : ''} onClick={() => setTab('news')}>Cambios en la casa</button>
        <button className={tab === 'alerts' ? 'on' : ''} onClick={() => setTab('alerts')}>Precios y stock</button>
      </div>
      {tab === 'news' ? (
        acts.length === 0 ? <Empty icon="bell" title="Sin cambios todavía">Aquí veréis lo que cada uno añade, compra o cambia, con lo más reciente arriba.</Empty> :
          <div className="list">{acts.map(a => (
            <button key={a.id} className={'row' + (a.actor !== user.id && a.updated_at > seenBefore ? ' unread' : '')} onClick={() => a.item_id && data.items.some(i => i.id === a.item_id) ? go('/item/' + a.item_id) : a.kind === 'coupon' ? go('/cupones') : null}>
              {a.image_url ? <Photo src={a.image_url} size={46} /> : <span className="avatar sm">{name(a.actor)[0]}</span>}
              <div className="row-m"><b style={{ whiteSpace: 'normal' }}>{describe(a, name(a.actor))}</b><small>{ago(a.updated_at)}</small></div>
            </button>))}
          </div>
      ) : (
        list.length === 0 ? <Empty icon="bell" title="Sin avisos todavía">Aquí aparecerán las bajadas y subidas de precio, ofertas y avisos de stock. Configúralos en Ajustes.</Empty> :
          <div className="list">{list.map(n => (
            <button key={n.id} className={'row' + (n.read ? '' : ' unread')} onClick={() => n.item_id && go('/item/' + n.item_id)}>
              <div className="row-m"><b style={{ whiteSpace: 'normal' }}>{n.title}</b><small>{n.body}</small><small>{ago(n.created_at)}</small></div>
            </button>))}
          </div>
      )}
    </div>
  )
}
