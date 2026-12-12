-- Esquema de la app de muebles. Idempotente: se puede ejecutar varias veces. (v7)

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

create or replace function public.log_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  who uuid := auth.uid();
  k text; t text; d text; img text; hh uuid; iid uuid;
  recent bigint;
begin
  if who is null then return coalesce(new, old); end if;  -- cambios automáticos (revisión de precios): no cuentan
  if tg_table_name = 'items' then
    hh := coalesce(new.household_id, old.household_id); iid := coalesce(new.id, old.id);
    t := coalesce(new.name, old.name); img := coalesce(new.image_url, old.image_url);
    if tg_op = 'INSERT' then
      k := case when new.status = 'bought' then 'bought' else 'added' end;
      d := case when new.status = 'bought' then 'por ' || coalesce(new.bought_price::text || ' €', '?') else null end;
    elsif tg_op = 'DELETE' then k := 'deleted'; iid := null;
    elsif new.status is distinct from old.status then
      k := case new.status when 'bought' then 'bought' when 'discarded' then 'discarded' else 'restored' end;
      d := case when new.status = 'bought' then 'por ' || coalesce(new.bought_price::text || ' €', '?') end;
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
