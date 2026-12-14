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
- Los datos públicos (URL de Supabase, clave publicable, clave pública VAPID) están en `web/.env.production`.
- Secretos del repositorio (Settings → Secrets and variables → Actions): `DATABASE_URL` (cadena "Session pooler"
  de Supabase) y `VAPID_PRIVATE_KEY`.
- Settings → Pages → Source: "GitHub Actions".

Sin Supabase configurado, la app arranca en "modo prueba" y guarda los datos solo en el móvil.

## Amigos y conocidos
Cualquiera con el enlace puede crear su cuenta y su propia casa (o unirse a la de su pareja con el código).
Cada casa solo ve lo suyo (RLS). Para no salir del plan gratis hay límites por casa (enlaces en seguimiento,
muebles, MB de tickets y fotos) que se cambian en Ajustes → Administrar; las casas "sin límites" no los tienen.
En Supabase, Authentication → Sign In / Providers → Email: "Confirm email" desactivado (el correo gratis solo
llega a los miembros del proyecto). Las contraseñas olvidadas se cambian desde Ajustes → Administrar.

## Tiendas
La lectura usa los datos estructurados de cada página (schema.org, Open Graph). Algunas tiendas
(IKEA, Kave Home, Vente-unique) bloquean la lectura automática: en esos muebles se pone el precio a mano.
