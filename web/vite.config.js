import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
// supabase y react van aparte: cambian poco y el móvil los guarda en caché entre versiones
export default defineConfig({
  plugins: [react()], base: './',
  build: { rollupOptions: { output: { manualChunks: id => id.includes('node_modules/@supabase') ? 'supabase' : id.includes('node_modules/react') || id.includes('node_modules/scheduler') ? 'react' : undefined } } },
})
