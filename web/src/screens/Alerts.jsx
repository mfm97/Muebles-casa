import { useEffect } from 'react'
import { Header, Empty, go, Icon } from '../ui'
import { ago } from '../util'

export default function Alerts({ data, api }) {
  const list = [...data.notifications].sort((a, b) => b.created_at.localeCompare(a.created_at))
  useEffect(() => {
    const unread = list.filter(n => !n.read)
    unread.forEach(n => api.save('notifications', n.id, { read: true }).catch(() => {}))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className="page">
      <Header title="Avisos" onBack right={<button className="icon-btn" onClick={() => go('/ajustes')} aria-label="Configurar"><Icon n="gear" /></button>} />
      {list.length === 0 ? <Empty icon="bell" title="Sin avisos todavía">Aquí aparecerán las bajadas y subidas de precio, ofertas y avisos de stock. Configúralos en Ajustes.</Empty> :
        <div className="list">{list.map(n => (
          <button key={n.id} className={'row' + (n.read ? '' : ' unread')} onClick={() => n.item_id && go('/item/' + n.item_id)}>
            <div className="row-m"><b>{n.title}</b><small>{n.body}</small><small className="muted">{ago(n.created_at)}</small></div>
          </button>))}
        </div>}
    </div>
  )
}
