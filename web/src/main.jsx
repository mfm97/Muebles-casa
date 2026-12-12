import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'

// Compartir desde otra app (Android): abre el formulario con el enlace
const q = new URLSearchParams(location.search)
const shared = q.get('url') || (q.get('text') || '').match(/https?:\/\/\S+/)?.[0]
if (shared) {
  history.replaceState(null, '', location.pathname + '#/nuevo?url=' + encodeURIComponent(shared))
}

createRoot(document.getElementById('root')).render(<App />)

if ('serviceWorker' in navigator && !import.meta.env.DEV) {
  navigator.serviceWorker.register('./sw.js').catch(() => {})
}
