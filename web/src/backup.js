// Copia de seguridad descargable: datos, hojas para Excel y todos los tickets en un ZIP
import { zipSync, strToU8 } from 'fflate'
import * as db from './db'
import { warrantyEnd } from './util'

const csv = rows => '﻿' + rows.map(r => r.map(v => {
  const s = v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : String(v)
  return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}).join(';')).join('\r\n')
const safe = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').replace(/_+/g, '_').slice(0, 60)

export async function downloadBackup(data, onProgress = () => {}) {
  const roomName = id => data.rooms.find(r => r.id === id)?.name || ''
  const files = {}
  const { activity, notifications, ...rest } = data
  files['datos.json'] = strToU8(JSON.stringify({ fecha: new Date().toISOString(), app: 'AMUEBLAPP', tablas: rest }, null, 1))
  files['muebles.csv'] = strToU8(csv([
    ['Nombre', 'Estancia', 'Estado', 'Tienda', 'Precio anotado', 'Precio actual', 'Pagado', 'Regalo', 'Fecha compra', 'Garantía hasta', 'Ancho', 'Fondo', 'Alto', 'Opción', 'Enlace', 'Notas'],
    ...data.items.map(i => [i.name, roomName(i.room_id), { pending: 'Pendiente', bought: 'Comprado', discarded: 'Descartado' }[i.status], i.store,
      i.noted_price, i.current_price, i.status === 'bought' ? i.bought_price : null, i.gift ? 'Sí' : '', i.bought_at,
      i.status === 'bought' ? warrantyEnd(i) : null, i.width, i.depth, i.height, i.variant, i.url, i.notes]),
  ]))
  const receipts = data.receipts || []
  const urls = await db.receiptUrls(receipts.map(r => r.path)).catch(() => ({}))
  let k = 0, fallos = 0
  for (const r of receipts) {
    onProgress(`${++k} / ${receipts.length} tickets`)
    try {
      const it = data.items.find(i => i.id === r.item_id)
      const ext = (r.mime === 'application/pdf' ? 'pdf' : r.path.startsWith('data:') ? 'jpg' : r.path.split('.').pop()) || 'jpg'
      const name = `tickets/${it?.bought_at || r.created_at.slice(0, 10)}_${safe(it?.name || 'sin_mueble')}_${r.kind}_${r.id.slice(0, 4)}.${ext}`
      const res = await fetch(urls[r.path] || await db.receiptUrl(r.path))
      if (!res.ok) throw new Error(res.status)
      files[name] = [new Uint8Array(await res.arrayBuffer()), { level: 0 }]
    } catch { fallos++ }
  }
  files['LEEME.txt'] = strToU8(`Copia de seguridad de AMUEBLAPP (${new Date().toLocaleString('es-ES')}).\r\n\r\n` +
    `- muebles.csv: todos los muebles, ábrelo con Excel o Numbers.\r\n- tickets/: tickets y facturas de las compras.\r\n- datos.json: todos los datos, para poder restaurarlos.\r\n` +
    (fallos ? `\r\nOjo: ${fallos} archivos no se pudieron descargar.\r\n` : ''))
  const zip = zipSync(files, { level: 6 })
  const blob = new Blob([zip], { type: 'application/zip' })
  const fname = `amueblapp-copia-${new Date().toISOString().slice(0, 10)}.zip`
  const file = new File([blob], fname, { type: 'application/zip' })
  // En el móvil, mejor el menú de compartir (Guardar en Archivos, Drive, enviar por correo…)
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: fname }); return { fallos } } catch (e) { if (e.name === 'AbortError') return { fallos, cancelled: true } }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = fname
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60e3)
  return { fallos }
}
