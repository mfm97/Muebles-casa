# Muebles · Nuestra casa

App móvil (instalable desde el navegador) para amueblar la casa: estancias, listas, alternativas,
precios que se revisan solos, avisos push configurables y control de lo gastado por estancia.

## Cómo está montada
- `web/`: la app (React + Vite). Se publica sola en GitHub Pages al subir cambios.
- `supabase/schema.sql`: tablas y permisos. Se aplica solo con la acción "Preparar base de datos".
- `scripts/check_prices.py`: lee precio, foto, descuento y stock de cada tienda y manda avisos.
- `.github/workflows/`: publicar app, revisar precios (cada día a las 7:00 y cada 15 min para muebles nuevos),
  preparar base de datos y probar la lectura de tiendas.

## Configuración (una sola vez)
Variables del repositorio (Settings → Secrets and variables → Actions):
- Variables: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `VAPID_PUBLIC_KEY`, `APP_URL`.
- Secretos: `DATABASE_URL` (cadena "Session pooler" de Supabase), `VAPID_PRIVATE_KEY`.

Sin Supabase configurado, la app arranca en "modo prueba" y guarda los datos solo en el móvil.

## Tiendas
La lectura usa los datos estructurados de cada página (schema.org, Open Graph). Algunas tiendas
(IKEA, Kave Home, Vente-unique) bloquean la lectura automática: en esos muebles se pone el precio a mano.
