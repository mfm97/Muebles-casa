import { createRoot } from 'react-dom/client'
import App from './App'
import '@fontsource/inter-tight/latin-400.css'
import '@fontsource/inter-tight/latin-500.css'
import '@fontsource/inter-tight/latin-600.css'
import '@fontsource/inter-tight/latin-700.css'
import '@fontsource/instrument-serif/latin-400.css'
import '@fontsource/instrument-serif/latin-400-italic.css'
import './styles.css'

// Compartir desde otra app (Android): abre el formulario con el enlace
const q = new URLSearchParams(location.search)
const shared = q.get('url') || (q.get('text') || '').match(/https?:\/\/\S+/)?.[0]
if (shared) {
  history.replaceState(null, '', location.pathname + '#/nuevo?url=' + encodeURIComponent(shared))
}

// iPhone: sin esto los botones no se "hunden" al tocarlos
document.addEventListener('touchstart', () => {}, { passive: true })

createRoot(document.getElementById('root')).render(<App />)

if ('serviceWorker' in navigator && !import.meta.env.DEV) {
  navigator.serviceWorker.register('./sw.js').catch(() => {})
}
