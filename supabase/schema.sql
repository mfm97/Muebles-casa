-- Esquema de la app de muebles. Idempotente: se puede ejecutar varias veces. (v12)

create extension if not exists pgcrypto;

-- Casas (hogares). Varias personas comparten una casa.
create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Nuestra casa',
  budget numeric,
  target_date date,
  invite_code text not null unique default upper(substr(md5(random()::text), 1, 6)),
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null,
  icon text default '🏠',
  budget numeric,
  position int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null,
  icon text default '📋',
  created_at timestamptz not null default now()
);

create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  room_id uuid references public.rooms(id) on delete set null,
  list_id uuid references public.lists(id) on delete set null,
  name text not null,
  url text,
  store text,
  image_url text,
  quantity int not null default 1,
  priority int not null default 2,           -- 1 alta, 2 media, 3 baja
  option_group text,                          -- alternativas para el mismo mueble
  noted_price numeric,                        -- precio anotado a mano
  current_price numeric,                      -- último precio leído
  regular_price numeric,                      -- precio sin descuento, si la tienda lo muestra
  currency text default 'EUR',
  in_stock boolean,
  stock_text text,
  target_price numeric,                       -- avísame si baja de aquí
  status text not null default 'pending' check (status in ('pending','bought','discarded')),
  bought_price numeric,
  bought_at date,
  notes text,
  last_checked timestamptz,
  last_error text,
  fetch_requested boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.price_history (
  id bigserial primary key,
  item_id uuid not null references public.items(id) on delete cascade,
  price numeric,
  regular_price numeric,
  in_stock boolean,
  checked_at timestamptz not null default now()
);
create index if not exists price_history_item_idx on public.price_history(item_id, checked_at desc);

-- Preferencias de aviso por persona
create table if not exists public.notification_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  price_down boolean not null default true,
  price_up boolean not null default false,
  low_stock boolean not null default true,
  back_in_stock boolean not null default true,
  target_reached boolean not null default true,
  discount boolean not null default true,
  min_change_pct numeric not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id bigserial primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid references public.items(id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications(user_id, created_at desc);

-- Funciones auxiliares ----------------------------------------------------
create or replace function public.is_member(h uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists(select 1 from public.members where household_id = h and user_id = auth.uid());
$$;

create or replace function public.create_household(p_name text, p_display_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  insert into households(name) values (coalesce(nullif(p_name,''),'Nuestra casa')) returning id into h;
  insert into members(household_id, user_id, display_name) values (h, auth.uid(), p_display_name);
  insert into rooms(household_id, name, icon, position) values
    (h,'Salón-comedor','🛋️',1),(h,'Recibidor','🚪',2),(h,'Dormitorio principal','🛏️',3),
    (h,'Vestidor','👗',4),(h,'Despacho / invitados','💻',5),(h,'Baños','🛁',6),
    (h,'Cocina','🍳',7),(h,'Terraza','🌿',8),(h,'Otros','📦',9);
  insert into notification_prefs(user_id) values (auth.uid()) on conflict do nothing;
  return h;
end $$;

create or replace function public.join_household(p_code text, p_display_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  select id into h from households where invite_code = upper(trim(p_code));
  if h is null then raise exception 'Código no válido'; end if;
  insert into members(household_id, user_id, display_name) values (h, auth.uid(), p_display_name)
    on conflict do nothing;
  insert into notification_prefs(user_id) values (auth.uid()) on conflict do nothing;
  return h;
end $$;

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists items_touch on public.items;
create trigger items_touch before update on public.items for each row execute function public.touch_updated_at();

-- Seguridad (RLS) ----------------------------------------------------------
alter table public.households enable row level security;
alter table public.members enable row level security;
alter table public.rooms enable row level security;
alter table public.lists enable row level security;
alter table public.items enable row level security;
alter table public.price_history enable row level security;
alter table public.notification_prefs enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.notifications enable row level security;

drop policy if exists hh_sel on public.households;
create policy hh_sel on public.households for select using (public.is_member(id));
drop policy if exists hh_upd on public.households;
create policy hh_upd on public.households for update using (public.is_member(id));

drop policy if exists mem_sel on public.members;
create policy mem_sel on public.members for select using (public.is_member(household_id));
drop policy if exists mem_upd on public.members;
create policy mem_upd on public.members for update using (user_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['rooms','lists','items'] loop
    execute format('drop policy if exists %1$s_all on public.%1$s', t);
    execute format('create policy %1$s_all on public.%1$s for all using (public.is_member(household_id)) with check (public.is_member(household_id))', t);
  end loop;
end $$;

drop policy if exists ph_sel on public.price_history;
create policy ph_sel on public.price_history for select using (
  exists(select 1 from public.items i where i.id = item_id and public.is_member(i.household_id)));

drop policy if exists np_all on public.notification_prefs;
create policy np_all on public.notification_prefs for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists ps_all on public.push_subscriptions;
create policy ps_all on public.push_subscriptions for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists n_all on public.notifications;
create policy n_all on public.notifications for all using (user_id = auth.uid()) with check (user_id = auth.uid());

grant execute on function public.create_household(text,text) to authenticated;
grant execute on function public.join_household(text,text) to authenticated;

-- Fotos subidas desde el móvil
insert into storage.buckets (id, name, public) values ('fotos','fotos', true)
  on conflict (id) do nothing;
drop policy if exists fotos_ins on storage.objects;
create policy fotos_ins on storage.objects for insert to authenticated with check (bucket_id = 'fotos');
drop policy if exists fotos_del on storage.objects;
create policy fotos_del on storage.objects for delete to authenticated using (bucket_id = 'fotos' and owner = auth.uid());

-- Configuración interna (claves de avisos). Sin políticas: solo accesible desde el servidor.
create table if not exists public.app_config (key text primary key, value text not null);
alter table public.app_config enable row level security;
create or replace function public.vapid_public_key() returns text
language sql security definer stable set search_path = public as $$
  select value from public.app_config where key = 'vapid_public';
$$;
grant execute on function public.vapid_public_key() to anon, authenticated;

-- Cambios en tiempo real entre los móviles de la casa
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['items','rooms','lists','households','members','notifications'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- Lectura inmediata de un enlace (nombre, foto, precio) al añadir un mueble
create extension if not exists http with schema extensions;

create or replace function public.parse_product_html(html text) returns jsonb
language plpgsql immutable set search_path = public, extensions as $$
declare
  m text[]; j jsonb; p jsonb; o jsonb;
  r jsonb := '{}'::jsonb;
  v text;
begin
  for m in select regexp_matches(html, '<script[^>]*application/ld\+json[^>]*>(.*?)</script>', 'gis') loop
    begin j := m[1]::jsonb; exception when others then continue; end;
    for p in select x from jsonb_path_query(j, 'lax $.** ? (@."@type" == "Product" || @."@type" == "ProductGroup")') x loop
      r := r || jsonb_strip_nulls(jsonb_build_object('name', p->>'name'));
      v := coalesce(jsonb_path_query_first(p, 'lax $.image[0].url') #>> '{}', jsonb_path_query_first(p, 'lax $.image[0] ? (@.type() == "string")') #>> '{}');
      if v is not null and not r ? 'image' then r := r || jsonb_build_object('image', v); end if;
      o := coalesce(jsonb_path_query_first(p, 'lax $.offers[0]'), jsonb_path_query_first(p, 'lax $.hasVariant[0].offers[0]'));
      if o is not null and not r ? 'price' then
        v := coalesce(o->>'price', o->>'lowPrice', jsonb_path_query_first(o, 'lax $.priceSpecification.price') #>> '{}');
        if v is not null then r := r || jsonb_build_object('price', v); end if;
        v := lower(regexp_replace(coalesce(o->>'availability', ''), '^.*/', ''));
        if v <> '' then r := r || jsonb_build_object('availability', v); end if;
      end if;
    end loop;
  end loop;
  if not r ? 'image' then
    v := substring(html from '<meta[^>]+property=["'']og:image["''][^>]+content=["'']([^"'']+)');
    v := coalesce(v, substring(html from '<meta[^>]+content=["'']([^"'']+)["''][^>]+property=["'']og:image["'']'));
    if v is not null then r := r || jsonb_build_object('image', v); end if;
  end if;
  if not r ? 'name' then
    v := coalesce(substring(html from '<meta[^>]+property=["'']og:title["''][^>]+content=["'']([^"'']+)'), substring(html from '<title[^>]*>([^<]+)</title>'));
    if v is not null then r := r || jsonb_build_object('name', trim(v)); end if;
  end if;
  if not r ? 'price' then
    v := coalesce(substring(html from '<meta[^>]+property=["''](?:product|og):price:amount["''][^>]+content=["'']([^"'']+)'),
                  substring(html from '<meta[^>]+itemprop=["'']price["''][^>]+content=["'']([^"'']+)'),
                  substring(html from 'itemprop=["'']price["''][^>]*content=["'']([^"'']+)'),
                  substring(html from '<meta[^>]+content=["'']([0-9.,]+)["''][^>]+property=["''](?:product|og):price:amount'),
                  substring(html from 'content=["'']([0-9.,]+)["''][^>]*itemprop=["'']price'),
                  substring(html from 'data-price-amount=["'']([0-9.,]+)'),
                  substring(html from '"price"\s*:\s*"?([0-9]+(?:[.,][0-9]+)?)'));
    if v is not null then r := r || jsonb_build_object('price', v); end if;
  end if;
  return r;
end $$;

create or replace function public.preview_url(p_url text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare res extensions.http_response;
begin
  if auth.uid() is null then raise exception 'No autorizado'; end if;
  if p_url !~* '^https?://[a-z0-9.-]+\.[a-z]{2,}(/|$)' or p_url ~* '^https?://(localhost|127\.|10\.|192\.168\.|169\.254\.|\[)' then
    raise exception 'Enlace no válido';
  end if;
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '7');
  select * into res from extensions.http((
    'GET', p_url,
    array[extensions.http_header('User-Agent', 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'),
          extensions.http_header('Accept-Language', 'es-ES,es;q=0.9')],
    null, null)::extensions.http_request);
  if res.status >= 400 then
    return jsonb_build_object('error', 'La tienda no deja leerlo (' || res.status || ')', 'status', res.status);
  end if;
  return public.parse_product_html(res.content) || jsonb_build_object('status', res.status, 'html', left(res.content, 1500000));
exception when others then
  return jsonb_build_object('error', 'No se pudo abrir el enlace');
end $$;
revoke execute on function public.preview_url(text) from public, anon;
grant execute on function public.preview_url(text) to authenticated;

-- Huecos con medidas máximas (ej. "Mueble TV": como mucho 180 x 45 x 60 cm)
create table if not exists public.spaces (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  room_id uuid references public.rooms(id) on delete cascade,
  name text not null,
  max_width numeric, max_depth numeric, max_height numeric,
  notes text,
  created_at timestamptz not null default now()
);
alter table public.items add column if not exists width numeric;
alter table public.items add column if not exists depth numeric;
alter table public.items add column if not exists height numeric;
alter table public.items add column if not exists space_id uuid references public.spaces(id) on delete set null;

-- Códigos de descuento por tienda
create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  store text not null,
  code text not null,
  description text,
  expires date,
  used boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.spaces enable row level security;
alter table public.coupons enable row level security;
do $$
declare t text;
begin
  foreach t in array array['spaces','coupons'] loop
    execute format('drop policy if exists %1$s_all on public.%1$s', t);
    execute format('create policy %1$s_all on public.%1$s for all using (public.is_member(household_id)) with check (public.is_member(household_id))', t);
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- Novedades: quién ha añadido, comprado o cambiado qué
create table if not exists public.activity (
  id bigserial primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  actor uuid references auth.users(id) on delete set null,
  kind text not null,              -- added, bought, discarded, restored, edited, deleted, space, coupon
  item_id uuid references public.items(id) on delete set null,
  title text not null,             -- nombre del mueble / hueco / código
  detail text,
  image_url text,
  pushed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists activity_hh_idx on public.activity(household_id, updated_at desc);
alter table public.activity enable row level security;
drop policy if exists act_sel on public.activity;
create policy act_sel on public.activity for select using (public.is_member(household_id));
alter table public.notification_prefs add column if not exists partner_activity boolean not null default true;

-- Durante una vuelta atrás no se apuntan novedades fila a fila (se apunta una sola)
create or replace function public.skip_activity_when_rewinding() returns boolean language sql stable as
$$ select coalesce(current_setting('app.rewinding', true), '') = 'on' $$;

create or replace function public.log_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  who uuid := auth.uid();
  k text; t text; d text; img text; hh uuid; iid uuid;
  recent bigint;
begin
  if who is null or public.skip_activity_when_rewinding() then return coalesce(new, old); end if;  -- cambios automáticos (revisión de precios): no cuentan
  if tg_table_name = 'items' then
    hh := coalesce(new.household_id, old.household_id); iid := coalesce(new.id, old.id);
    t := coalesce(new.name, old.name); img := coalesce(new.image_url, old.image_url);
    if tg_op = 'INSERT' then
      k := case when new.status = 'bought' then 'bought' else 'added' end;
      d := case when new.status = 'bought' then case when new.gift then '(regalo)' else 'por ' || coalesce(new.bought_price::text || ' €', '?') end else null end;
    elsif tg_op = 'DELETE' then k := 'deleted'; iid := null;
    elsif new.status is distinct from old.status then
      k := case new.status when 'bought' then 'bought' when 'discarded' then 'discarded' else 'restored' end;
      d := case when new.status = 'bought' then case when new.gift then '(regalo)' else 'por ' || coalesce(new.bought_price::text || ' €', '?') end end;
    elsif (new.name, new.url, new.noted_price, new.room_id, new.list_id, new.quantity, new.option_group, new.target_price, new.notes, new.image_url, new.width, new.depth, new.height, new.space_id, new.bought_price)
          is distinct from (old.name, old.url, old.noted_price, old.room_id, old.list_id, old.quantity, old.option_group, old.target_price, old.notes, old.image_url, old.width, old.depth, old.height, old.space_id, old.bought_price) then
      k := 'edited';
    else
      return new;
    end if;
    if k = 'edited' then
      select id into recent from activity where actor = who and item_id = iid and kind in ('edited', 'added') and updated_at > now() - interval '15 minutes' order by id desc limit 1;
      if recent is not null then
        update activity set updated_at = now(), title = t, image_url = img where id = recent;
        return new;
      end if;
    end if;
  elsif tg_table_name = 'spaces' then
    if tg_op <> 'INSERT' then return coalesce(new, old); end if;
    hh := new.household_id; k := 'space'; t := new.name;
    d := concat_ws(' × ', new.max_width, new.max_depth, new.max_height) || ' cm';
  elsif tg_table_name = 'coupons' then
    if tg_op <> 'INSERT' then return coalesce(new, old); end if;
    hh := new.household_id; k := 'coupon'; t := new.code; d := new.store;
  end if;
  insert into activity(household_id, actor, kind, item_id, title, detail, image_url)
    values (hh, who, k, iid, t, d, img);
  return coalesce(new, old);
end $$;

drop trigger if exists items_activity on public.items;
create trigger items_activity after insert or update or delete on public.items for each row execute function public.log_activity();
drop trigger if exists spaces_activity on public.spaces;
create trigger spaces_activity after insert on public.spaces for each row execute function public.log_activity();
drop trigger if exists coupons_activity on public.coupons;
create trigger coupons_activity after insert on public.coupons for each row execute function public.log_activity();

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'activity') then
    alter publication supabase_realtime add table public.activity;
  end if;
end $$;

alter table public.items add column if not exists variant text;

-- ── Botón de seguridad: historial de cambios para volver a como estaba la casa a una hora concreta ──
create table if not exists public.changes (
  id bigserial primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  tbl text not null,
  row_id uuid not null,
  op text not null,            -- INSERT, UPDATE, DELETE
  old jsonb,                   -- cómo estaba la fila antes del cambio (null si se acababa de crear)
  title text,
  actor uuid,
  at timestamptz not null default now()
);
create index if not exists changes_hh_idx on public.changes(household_id, at);
alter table public.changes enable row level security;
drop policy if exists changes_sel on public.changes;
create policy changes_sel on public.changes for select using (public.is_member(household_id));

create or replace function public.track_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  who uuid := auth.uid();
  o jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  n jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  r jsonb := coalesce(n, o);
begin
  -- La revisión automática de precios solo cambia precios y stock: no hace falta guardarla
  if tg_op = 'UPDATE' and (who is null or o = n) then return new; end if;
  -- Al borrar una casa entera (cuenta borrada) no hay nada que guardar
  if coalesce(current_setting('app.purging', true), '') = 'on' then return coalesce(new, old); end if;
  insert into changes(household_id, tbl, row_id, op, old, title, actor)
  values (case when tg_table_name = 'households' then (r->>'id')::uuid else (r->>'household_id')::uuid end,
          tg_table_name, (r->>'id')::uuid, tg_op, o, coalesce(r->>'name', r->>'code'), who);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['rooms','lists','items','spaces','coupons'] loop
    execute format('drop trigger if exists %1$s_changes on public.%1$s', t);
    execute format('create trigger %1$s_changes after insert or update or delete on public.%1$s for each row execute function public.track_change()', t);
  end loop;
end $$;
drop trigger if exists households_changes on public.households;
create trigger households_changes after update on public.households for each row execute function public.track_change();


-- Qué se desharía si volvemos a p_at (para enseñarlo antes de confirmar)
create or replace function public.rewind_preview(p_household uuid, p_at timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare res jsonb;
begin
  if not public.is_member(p_household) then raise exception 'No perteneces a esta casa'; end if;
  with first as (
    select distinct on (tbl, row_id) tbl, row_id, op, title from changes
    where household_id = p_household and at > p_at order by tbl, row_id, id
  ), last as (
    select distinct on (tbl, row_id) tbl, row_id, op from changes
    where household_id = p_household and at > p_at order by tbl, row_id, id desc
  ), eff as (
    select f.tbl, f.title,
      case when f.op = 'INSERT' and l.op = 'DELETE' then null
           when f.op = 'INSERT' then 'remove'
           when l.op = 'DELETE' then 'recover'
           else 'revert' end as what
    from first f join last l using (tbl, row_id)
  )
  select jsonb_build_object(
    'remove', count(*) filter (where what = 'remove'),
    'recover', count(*) filter (where what = 'recover'),
    'revert', count(*) filter (where what = 'revert'),
    'examples', coalesce((select jsonb_agg(x) from (select jsonb_build_object('what', what, 'tbl', tbl, 'title', title) x
                 from eff where what is not null order by (tbl = 'items') desc limit 8) s), '[]'::jsonb),
    'oldest', (select min(at) from changes where household_id = p_household),
    -- "Deshacer el último cambio": justo antes de la última tanda de cambios de una persona (cambios separados por menos de 3 s cuentan como uno)
    'before_last', (select (max(at) - interval '1 microsecond')::text from (
       select at, lag(at) over (order by at, id) prev from changes where household_id = p_household and actor is not null) x
       where prev is null or at - prev > interval '3 seconds'))
  into res from eff;
  return res;
end $$;

-- Vuelve la casa a como estaba en p_at. Se puede deshacer volviendo a 'undo_at'.
create or replace function public.rewind_to(p_household uuid, p_at timestamptz) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c record; cols text; ok boolean; n int := 0;
  skip text[] := array['id','household_id','created_at','updated_at','current_price','regular_price','in_stock','stock_text',
                       'last_checked','last_error','fetch_requested','invite_code','created_by'];
  ord text[] := array['households','rooms','lists','spaces','items','coupons','receipts'];
begin
  if not public.is_member(p_household) then raise exception 'No perteneces a esta casa'; end if;
  perform set_config('app.rewinding', 'on', true);
  create temp table if not exists _rw (tbl text, row_id uuid, first_op text, target jsonb) on commit drop;
  truncate _rw;
  insert into _rw select distinct on (tbl, row_id) tbl, row_id, op, old from changes
    where household_id = p_household and at > p_at order by tbl, row_id, id;
  -- 1) Recuperar lo borrado y deshacer cambios (primero estancias, luego muebles)
  for c in select * from _rw where target is not null order by array_position(ord, tbl) loop
    execute format('select exists(select 1 from public.%I where id = $1)', c.tbl) into ok using c.row_id;
    if ok then
      select string_agg(quote_ident(column_name), ',') into cols from information_schema.columns
        where table_schema = 'public' and table_name = c.tbl and column_name <> all(skip);
      execute format('update public.%1$I t set (%2$s) = (select %2$s from jsonb_populate_record(null::public.%1$I, $1)) where id = $2', c.tbl, cols)
        using c.target, c.row_id;
    else
      execute format('insert into public.%1$I select * from jsonb_populate_record(null::public.%1$I, $1)', c.tbl) using c.target;
    end if;
    n := n + 1;
  end loop;
  -- 2) Quitar lo que se añadió después (primero muebles, luego estancias)
  for c in select * from _rw where target is null order by array_position(ord, tbl) desc loop
    execute format('delete from public.%I where id = $1', c.tbl) using c.row_id;
    n := n + 1;
  end loop;
  insert into activity(household_id, actor, kind, title)
    values (p_household, auth.uid(), 'rewind',
            'el ' || to_char(p_at at time zone 'Europe/Madrid', 'DD/MM "a las" HH24:MI'));
  return jsonb_build_object('changed', n, 'undo_at', now() - interval '1 microsecond');
end $$;
revoke execute on function public.rewind_to(uuid, timestamptz) from public, anon;
grant execute on function public.rewind_to(uuid, timestamptz) to authenticated;
revoke execute on function public.rewind_preview(uuid, timestamptz) from public, anon;
grant execute on function public.rewind_preview(uuid, timestamptz) to authenticated;

-- ── Regalos y tickets/facturas de las compras ──
alter table public.items add column if not exists gift boolean not null default false;
alter table public.items add column if not exists warranty_until date;   -- si no se pone, se calculan 3 años desde la compra

create table if not exists public.receipts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  item_id uuid references public.items(id) on delete set null,   -- si se borra el mueble, el ticket se conserva
  path text not null,              -- ruta en el almacén privado "tickets"
  file_name text,
  mime text,
  kind text not null default 'ticket',   -- ticket, factura, garantia, otro
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists receipts_item_idx on public.receipts(item_id);
alter table public.receipts enable row level security;
drop policy if exists receipts_all on public.receipts;
create policy receipts_all on public.receipts for all using (public.is_member(household_id)) with check (public.is_member(household_id));
drop trigger if exists receipts_changes on public.receipts;
create trigger receipts_changes after insert or update or delete on public.receipts for each row execute function public.track_change();
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'receipts') then
    alter publication supabase_realtime add table public.receipts;
  end if;
end $$;

-- Almacén PRIVADO: los tickets llevan datos personales. Carpeta = id de la casa; solo sus miembros pueden ver o subir.
-- Los archivos no se borran al quitar un ticket, para que "Volver atrás" pueda recuperarlo.
insert into storage.buckets (id, name, public, file_size_limit) values ('tickets', 'tickets', false, 15728640)
  on conflict (id) do update set public = false;
drop policy if exists tickets_sel on storage.objects;
create policy tickets_sel on storage.objects for select to authenticated
  using (bucket_id = 'tickets' and public.is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists tickets_ins on storage.objects;
create policy tickets_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'tickets' and public.is_member(((storage.foldername(name))[1])::uuid));

-- ── Seguimiento básico: precio del día en que se guarda, precios a mano y estado del enlace ──
alter table public.price_history add column if not exists manual boolean not null default false;
alter table public.items add column if not exists link_status text;            -- ok, blocked, gone, no_price, error
alter table public.items add column if not exists fail_count int not null default 0;
alter table public.notification_prefs add column if not exists link_problem boolean not null default true;

-- Primer punto del historial = precio del día en que se guarda; y cada precio puesto a mano también cuenta
create or replace function public.log_manual_price() returns trigger
language plpgsql security definer set search_path = public as $$
declare p numeric;
begin
  if tg_op = 'INSERT' then
    p := coalesce(new.current_price, new.noted_price);
    if p is not null then
      insert into price_history(item_id, price, regular_price, in_stock, manual)
      values (new.id, p, new.regular_price, new.in_stock, new.current_price is null);
    end if;
  elsif new.noted_price is distinct from old.noted_price and new.noted_price is not null and auth.uid() is not null
        and new.current_price is null then
    insert into price_history(item_id, price, manual) values (new.id, new.noted_price, true);
  end if;
  return new;
end $$;
drop trigger if exists items_manual_price on public.items;
create trigger items_manual_price after insert or update of noted_price on public.items
  for each row execute function public.log_manual_price();

-- Muebles guardados antes de esto: el precio anotado pasa a ser el punto del día en que se guardaron
insert into public.price_history(item_id, price, manual, checked_at)
select i.id, i.noted_price, true, i.created_at from public.items i
where i.noted_price is not null
  and not exists (select 1 from public.price_history h where h.item_id = i.id and h.checked_at <= i.created_at + interval '10 minutes');
update public.items set link_status = case when last_error like '%no deja leer%' then 'blocked' when last_error like '%no existe%' then 'gone' else link_status end
where link_status is null and last_error is not null;

-- ── Descuentos encontrados solos: avisos de la propia web y cupones de Chollometro ──
alter table public.coupons alter column code drop not null;
alter table public.coupons add column if not exists source text not null default 'manual';   -- manual, web, chollometro
alter table public.coupons add column if not exists kind text not null default 'code';        -- code (hay que poner un código) o deal (oferta sin código)
alter table public.coupons add column if not exists url text;
alter table public.coupons add column if not exists ext_id text;
alter table public.coupons add column if not exists last_seen timestamptz;
create unique index if not exists coupons_ext_idx on public.coupons(household_id, ext_id);

-- ══ v12: la app abierta a amigos y conocidos ══════════════════════════════════════════════════
-- Cada casa (persona o pareja) ve solo lo suyo gracias a RLS (is_member). Para no salir del plan
-- gratis de Supabase cada casa tiene límites; las casas "sin límites" (la de Marc) no los tienen.
-- Los límites se cambian en app_config (o desde Ajustes → Administrar, en el móvil de Marc).
alter table public.households add column if not exists unlimited boolean not null default false;

-- Las casas que ya existían antes de abrir la app son las de Marc: sin límites (solo la primera vez)
do $$ begin
  if not exists (select 1 from public.app_config where key = 'v12_admin_set') then
    update public.households set unlimited = true;
    insert into public.app_config(key, value) values ('v12_admin_set', now()::text);
  end if;
end $$;

insert into public.app_config(key, value) values
  ('max_households', '40'),        -- casas nuevas como mucho (sin contar las de Marc)
  ('max_members', '4'),            -- personas por casa
  ('max_items', '600'),            -- muebles por casa
  ('max_links', '150'),            -- muebles con enlace en seguimiento diario por casa
  ('max_files_mb', '40'),          -- fotos + tickets por casa
  ('max_total_files_mb', '850'),   -- entre todas las casas (el plan gratis da 1 GB)
  ('max_previews_hour', '120')     -- enlaces leídos al momento por persona y hora
on conflict (key) do nothing;

create or replace function public.cfg_int(k text, d int) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(value, '')::int from public.app_config where key = k), d);
$$;

create or replace function public.is_unlimited(h uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select unlimited from public.households where id = h), false);
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.members m join public.households h on h.id = m.household_id
                where m.user_id = auth.uid() and h.unlimited);
$$;
grant execute on function public.is_admin() to authenticated;

-- Nadie se pone "sin límites" a sí mismo: solo el administrador (o el servidor)
create or replace function public.protect_household() returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and not public.is_admin() then new.unlimited := old.unlimited; end if;
  return new;
end $$;
drop trigger if exists households_protect on public.households;
create trigger households_protect before update on public.households for each row execute function public.protect_household();

-- Registro de intentos (lecturas de enlaces, códigos de invitación) para frenar abusos
create table if not exists public.rate_log (
  id bigserial primary key,
  user_id uuid not null,
  kind text not null,
  at timestamptz not null default now()
);
create index if not exists rate_log_idx on public.rate_log(user_id, kind, at);
alter table public.rate_log enable row level security;   -- sin políticas: solo el servidor

create or replace function public.rate_hit(p_kind text, p_max int, p_window interval) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  select count(*) into n from rate_log where user_id = auth.uid() and kind = p_kind and at > now() - p_window;
  if n >= p_max then return false; end if;
  insert into rate_log(user_id, kind) values (auth.uid(), p_kind);
  return true;
end $$;
revoke execute on function public.rate_hit(text, int, interval) from public, anon, authenticated;

-- Límites de muebles por casa
create or replace function public.enforce_item_limits() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int; mx int;
begin
  if auth.uid() is null or public.skip_activity_when_rewinding() or public.is_unlimited(new.household_id) then return new; end if;
  if tg_op = 'INSERT' then
    mx := cfg_int('max_items', 600);
    select count(*) into n from items where household_id = new.household_id;
    if n >= mx then
      raise exception 'Habéis llegado al máximo de % muebles. Borra los descartados o los que ya no necesitéis.', mx;
    end if;
  end if;
  if new.status = 'pending' and coalesce(new.url, '') <> ''
     and (tg_op = 'INSERT' or old.status <> 'pending' or coalesce(old.url, '') = '') then
    mx := cfg_int('max_links', 150);
    select count(*) into n from items where household_id = new.household_id and status = 'pending'
      and coalesce(url, '') <> '' and id <> new.id;
    if n >= mx then
      raise exception 'Habéis llegado al máximo de % muebles con enlace en seguimiento. Marca como comprados o descartados los que ya no sigáis, o guárdalo sin enlace.', mx;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists items_limits on public.items;
create trigger items_limits before insert or update of status, url on public.items
  for each row execute function public.enforce_item_limits();

-- Casas: una por persona al registrarse, con estancias genéricas
create or replace function public.create_household(p_name text, p_display_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'No autorizado'; end if;
  select household_id into h from members where user_id = auth.uid() limit 1;
  if h is not null then return h; end if;       -- ya tiene casa (doble toque, otra pestaña…)
  if (select count(*) from households where not unlimited) >= cfg_int('max_households', 40) then
    raise exception 'La app está completa ahora mismo. Pide a quien te la pasó que te haga hueco.';
  end if;
  insert into households(name) values (coalesce(nullif(trim(p_name), ''), 'Mi casa')) returning id into h;
  insert into members(household_id, user_id, display_name) values (h, auth.uid(), nullif(trim(p_display_name), ''));
  insert into rooms(household_id, name, icon, position) values
    (h,'Salón','🛋️',1),(h,'Comedor','🍽️',2),(h,'Cocina','🍳',3),(h,'Dormitorio','🛏️',4),
    (h,'Baño','🛁',5),(h,'Recibidor','🚪',6),(h,'Terraza','🌿',7),(h,'Otros','📦',8);
  insert into notification_prefs(user_id) values (auth.uid()) on conflict do nothing;
  return h;
end $$;

-- Unirse a la casa de la pareja con su código. Se sale de la casa en la que estaba; si se queda vacía, se borra.
drop function if exists public.join_household(text, text);
create or replace function public.join_household(p_code text, p_display_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'No autorizado'; end if;
  if not rate_hit('join', 10, interval '1 hour') then
    raise exception 'Demasiados intentos. Prueba otra vez dentro de un rato.';
  end if;
  select id into h from households where invite_code = upper(trim(p_code));
  if h is null then return null; end if;   -- sin excepción, para que el intento fallido quede apuntado
  if exists (select 1 from members where household_id = h and user_id = auth.uid()) then return h; end if;
  if not is_unlimited(h) and (select count(*) from members where household_id = h) >= cfg_int('max_members', 4) then
    raise exception 'Esa casa ya tiene el máximo de personas';
  end if;
  perform public.leave_households(h);
  insert into members(household_id, user_id, display_name) values (h, auth.uid(), nullif(trim(p_display_name), ''));
  insert into notification_prefs(user_id) values (auth.uid()) on conflict do nothing;
  return h;
end $$;
grant execute on function public.create_household(text,text) to authenticated;

-- Antes de unirse: a qué casa lleva el código (para confirmarlo sin tocar nada)
create or replace function public.check_invite_code(p_code text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'No autorizado'; end if;
  if not rate_hit('join', 10, interval '1 hour') then
    raise exception 'Demasiados intentos. Prueba otra vez dentro de un rato.';
  end if;
  return (select name from households where invite_code = upper(trim(p_code)));
end $$;
revoke execute on function public.check_invite_code(text) from public, anon;
grant execute on function public.check_invite_code(text) to authenticated;

-- Sale de todas sus casas menos p_keep; las que se quedan sin nadie se borran con todo lo suyo
create or replace function public.leave_households(p_keep uuid) returns void
language plpgsql security definer set search_path = public as $$
declare gone uuid[];
begin
  perform set_config('app.purging', 'on', true);
  perform set_config('app.rewinding', 'on', true);   -- tampoco se apuntan novedades
  with d as (delete from members where user_id = auth.uid() and household_id is distinct from p_keep returning household_id)
  select array_agg(household_id) into gone from d;
  delete from households x where x.id = any(coalesce(gone, '{}')) and not x.unlimited
    and not exists (select 1 from members m where m.household_id = x.id);
  perform set_config('app.purging', 'off', true);
  perform set_config('app.rewinding', 'off', true);
end $$;
revoke execute on function public.leave_households(uuid) from public, anon, authenticated;
grant execute on function public.join_household(text,text) to authenticated;

-- Código nuevo (si el anterior se ha compartido de más)
create or replace function public.new_invite_code(p_household uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not is_member(p_household) then raise exception 'No perteneces a esta casa'; end if;
  loop
    c := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    exit when not exists (select 1 from households where invite_code = c);
  end loop;
  update households set invite_code = c where id = p_household;
  return c;
end $$;
grant execute on function public.new_invite_code(uuid) to authenticated;

-- Borrar mi cuenta: sale de su casa (que se borra si se queda vacía) y se elimina el usuario.
-- Los archivos de la casa los borra antes la app (el almacén no deja borrarlos desde SQL).
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'No autorizado'; end if;
  perform public.leave_households(null);
  update items set created_by = null where created_by = me;
  update receipts set created_by = null where created_by = me;
  delete from push_subscriptions where user_id = me;
  delete from notification_prefs where user_id = me;
  begin
    delete from auth.users where id = me;
  exception when others then
    raise warning 'No se pudo borrar el usuario %: %', me, sqlerrm;
  end;
end $$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Espacio de archivos (fotos + tickets) por casa
create or replace function public.files_used(h uuid) returns bigint
language sql stable security definer set search_path = public, storage as $$
  select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects
  where bucket_id in ('tickets', 'fotos') and name like h::text || '/%';
$$;
create or replace function public.can_upload(h uuid) returns boolean
language sql stable security definer set search_path = public, storage as $$
  select public.is_member(h) and (public.is_unlimited(h) or (
    public.files_used(h) < public.cfg_int('max_files_mb', 40)::bigint * 1048576
    and (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects where bucket_id in ('tickets', 'fotos'))
        < public.cfg_int('max_total_files_mb', 850)::bigint * 1048576));
$$;

-- Lo que lleva gastado mi casa, para enseñarlo en Ajustes
create or replace function public.my_usage(p_household uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_household) then raise exception 'No perteneces a esta casa'; end if;
  return jsonb_build_object(
    'unlimited', is_unlimited(p_household),
    'items', (select count(*) from items where household_id = p_household),
    'links', (select count(*) from items where household_id = p_household and status = 'pending' and coalesce(url, '') <> ''),
    'files_mb', round(files_used(p_household) / 1048576.0, 1),
    'max_items', cfg_int('max_items', 600), 'max_links', cfg_int('max_links', 150),
    'max_files_mb', cfg_int('max_files_mb', 40), 'max_members', cfg_int('max_members', 4));
end $$;
grant execute on function public.my_usage(uuid) to authenticated;

-- Almacenes: tamaño máximo por archivo (las fotos se reducen en el móvil antes de subirlas)
update storage.buckets set file_size_limit = 8388608 where id = 'tickets';   -- 8 MB (PDF); las fotos de tickets quedan en ~300 KB
update storage.buckets set file_size_limit = 2097152 where id = 'fotos';     -- 2 MB; las fotos de muebles quedan en ~150 KB

drop policy if exists tickets_ins on storage.objects;
create policy tickets_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'tickets' and public.can_upload(((storage.foldername(name))[1])::uuid));
drop policy if exists tickets_del on storage.objects;
create policy tickets_del on storage.objects for delete to authenticated
  using (bucket_id = 'tickets' and public.is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists fotos_ins on storage.objects;
create policy fotos_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and public.can_upload(((storage.foldername(name))[1])::uuid));
drop policy if exists fotos_del on storage.objects;
create policy fotos_del on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (owner = auth.uid() or public.is_member(((storage.foldername(name))[1])::uuid)));
-- Para poder listar (y borrar) las fotos de la propia casa al borrar la cuenta
drop policy if exists fotos_sel on storage.objects;
create policy fotos_sel on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and public.is_member(((storage.foldername(name))[1])::uuid));

-- Lectura inmediata de enlaces: como mucho N por persona y hora (la casa de Marc, sin límite)
create or replace function public.preview_url(p_url text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare res extensions.http_response;
begin
  if auth.uid() is null then raise exception 'No autorizado'; end if;
  if p_url !~* '^https?://[a-z0-9.-]+\.[a-z]{2,}(/|$)' or p_url ~* '^https?://(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|169\.254\.|0\.|\[)' then
    raise exception 'Enlace no válido';
  end if;
  if not public.is_admin() and not public.rate_hit('preview', public.cfg_int('max_previews_hour', 120), interval '1 hour') then
    return jsonb_build_object('error', 'Has leído muchos enlaces seguidos. Espera un rato y vuelve a probar.');
  end if;
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '7');
  select * into res from extensions.http((
    'GET', p_url,
    array[extensions.http_header('User-Agent', 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'),
          extensions.http_header('Accept-Language', 'es-ES,es;q=0.9')],
    null, null)::extensions.http_request);
  if res.status >= 400 then
    return jsonb_build_object('error', 'La tienda no deja leerlo (' || res.status || ')', 'status', res.status);
  end if;
  return public.parse_product_html(res.content) || jsonb_build_object('status', res.status, 'html', left(res.content, 1500000));
exception when others then
  return jsonb_build_object('error', 'No se pudo abrir el enlace');
end $$;
revoke execute on function public.preview_url(text) from public, anon;
grant execute on function public.preview_url(text) to authenticated;

-- Limpieza diaria (la lanza la revisión de precios) para que la base de datos no crezca sin control
create or replace function public.housekeeping() returns jsonb
language plpgsql security definer set search_path = public as $$
declare a int; b int; c int; d int;
begin
  -- Historial de precios: más de 30 días y repetido (mismo precio y stock que el punto anterior) → fuera
  with x as (
    select id, checked_at, manual,
           (price, regular_price, in_stock) is not distinct from
             (lag(price) over w, lag(regular_price) over w, lag(in_stock) over w) as same,
           lead(id) over w as nxt
    from price_history window w as (partition by item_id order by checked_at, id))
  delete from price_history p using x
  where p.id = x.id and x.same and not x.manual and x.nxt is not null and x.checked_at < now() - interval '30 days';
  get diagnostics a = row_count;
  delete from notifications where created_at < now() - interval '120 days'; get diagnostics b = row_count;
  delete from activity where updated_at < now() - interval '120 days'; get diagnostics c = row_count;
  delete from rate_log where at < now() - interval '2 days'; get diagnostics d = row_count;
  delete from changes where at < now() - interval '15 days';
  return jsonb_build_object('price_history', a, 'notifications', b, 'activity', c, 'rate_log', d);
end $$;
revoke execute on function public.housekeeping() from public, anon, authenticated;

-- ── Administración (solo Marc): uso de cada casa, límites y contraseñas olvidadas ──
create or replace function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = public, storage as $$
begin
  if not is_admin() then raise exception 'Solo para el administrador'; end if;
  return jsonb_build_object(
    'db_mb', round(pg_database_size(current_database()) / 1048576.0, 1),
    'files_mb', (select round(coalesce(sum((metadata->>'size')::bigint), 0) / 1048576.0, 1) from storage.objects where bucket_id in ('tickets', 'fotos')),
    'users', (select count(distinct user_id) from members),
    'limits', (select jsonb_object_agg(key, value) from app_config where key like 'max\_%'),
    'houses', (select coalesce(jsonb_agg(x order by x->>'last' desc nulls last), '[]'::jsonb) from (
      select jsonb_build_object(
        'id', h.id, 'name', h.name, 'unlimited', h.unlimited, 'created', h.created_at,
        'members', (select count(*) from members m where m.household_id = h.id),
        'items', (select count(*) from items i where i.household_id = h.id),
        'links', (select count(*) from items i where i.household_id = h.id and i.status = 'pending' and coalesce(i.url, '') <> ''),
        'files_mb', round(files_used(h.id) / 1048576.0, 1),
        'last', (select max(updated_at) from activity a where a.household_id = h.id)) x
      from households h) s));
end $$;
grant execute on function public.admin_stats() to authenticated;

create or replace function public.admin_set_limit(p_key text, p_value int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Solo para el administrador'; end if;
  if p_key not in ('max_households','max_members','max_items','max_links','max_files_mb','max_total_files_mb','max_previews_hour') then
    raise exception 'Límite desconocido';
  end if;
  insert into app_config(key, value) values (p_key, greatest(p_value, 0)::text)
    on conflict (key) do update set value = excluded.value;
end $$;
grant execute on function public.admin_set_limit(text, int) to authenticated;

create or replace function public.admin_set_unlimited(p_household uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Solo para el administrador'; end if;
  update households set unlimited = p_on where id = p_household;
end $$;
grant execute on function public.admin_set_unlimited(uuid, boolean) to authenticated;

-- Contraseña olvidada: el correo gratis de Supabase solo llega a Marc, así que la cambia él y se la pasa
create or replace function public.admin_set_password(p_email text, p_password text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare n int;
begin
  if not is_admin() then raise exception 'Solo para el administrador'; end if;
  if length(coalesce(p_password, '')) < 6 then raise exception 'La contraseña debe tener al menos 6 caracteres'; end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now()
    where lower(email) = lower(trim(p_email));
  get diagnostics n = row_count;
  if n = 0 then raise exception 'No hay ninguna cuenta con ese email'; end if;
end $$;
revoke execute on function public.admin_set_password(text, text) from public, anon;
grant execute on function public.admin_set_password(text, text) to authenticated;

revoke execute on function public.admin_stats() from anon;
revoke execute on function public.admin_set_limit(text, int) from anon;
revoke execute on function public.admin_set_unlimited(uuid, boolean) from anon;
revoke execute on function public.my_usage(uuid) from anon;
revoke execute on function public.new_invite_code(uuid) from anon;
