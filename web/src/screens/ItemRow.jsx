import { Photo, Badge, go } from '../ui'
import { eur, linePrice, changePct, discountPct } from '../util'

export default function ItemRow({ it, room, showRoom }) {
  const ch = changePct(it), disc = discountPct(it)
  return (
    <button className={'row' + (it.status !== 'pending' ? ' done' : '')} onClick={() => go('/item/' + it.id)}>
      <Photo src={it.image_url} alt={it.name} size={58} icon={room?.icon || '🪑'} />
      <div className="row-m">
        <b>{it.name}</b>
        <small>
          {showRoom && room ? room.icon + ' ' + room.name + ' · ' : ''}
          {it.store || (it.url ? 'Enlace' : 'Sin enlace')}
          {it.quantity > 1 ? ` · ${it.quantity} uds.` : ''}
        </small>
        <span className="row-b">
          {it.status === 'bought' && <Badge kind="ok">✓ Comprado</Badge>}
          {it.status === 'discarded' && <Badge kind="mute">Descartado</Badge>}
          {it.status === 'pending' && disc > 1 && <Badge kind="deal">−{Math.round(disc)} % oferta</Badge>}
          {it.status === 'pending' && it.in_stock === false && <Badge kind="warn">Agotado</Badge>}
          {it.status === 'pending' && it.stock_text === 'Pocas unidades' && <Badge kind="warn">Pocas uds.</Badge>}
          {it.option_group && it.status === 'pending' && <Badge kind="mute">Opción: {it.option_group}</Badge>}
        </span>
      </div>
      <div className="row-p">
        <b>{eur(it.status === 'bought' ? it.bought_price : linePrice(it))}</b>
        {it.status === 'pending' && ch != null && Math.abs(ch) >= .5 && (
          <small className={ch < 0 ? 'down' : 'up'}>{ch < 0 ? '▼' : '▲'} {Math.abs(ch).toFixed(0)} %</small>
        )}
      </div>
    </button>
  )
}
