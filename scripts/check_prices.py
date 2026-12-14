"""Revisa los precios de los muebles y envía avisos.

Uso (se ejecuta solo desde GitHub Actions):
  python scripts/check_prices.py            # revisa todos los muebles pendientes
  python scripts/check_prices.py --pending  # solo los recién añadidos o pedidos a mano

Variables de entorno: DATABASE_URL, VAPID_PRIVATE_KEY, VAPID_SUBJECT, APP_URL.
"""
import json
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse

import psycopg
import requests
from bs4 import BeautifulSoup
from psycopg.rows import dict_row

import promos

UA = (
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"
)
HEADERS = {
    "User-Agent": UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "es-ES,es;q=0.9",
}

STORE_NAMES = {
    "sklum.com": "Sklum", "decowood.com": "Decowood", "homary.com": "Homary",
    "pccomponentes.com": "PcComponentes", "create-store.com": "Create",
    "themasie.com": "Themasie", "bricodepot.es": "Brico Depôt", "kavehome.com": "Kave Home",
    "ikea.com": "IKEA", "vente-unique.es": "Vente-unique", "amazon.es": "Amazon",
    "leroymerlin.es": "Leroy Merlin", "maisonsdumonde.com": "Maisons du Monde",
    "zarahome.com": "Zara Home", "elcorteingles.es": "El Corte Inglés",
}


def store_from_url(url):
    host = urlparse(url).netloc.lower()
    for k, v in STORE_NAMES.items():
        if k in host:
            return v
    return host.replace("www.", "").split(".")[0].capitalize()


def to_num(v):
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip().replace("\xa0", "").replace("€", "").replace(" ", "")
    if not s:
        return None
    # 1.299,00 -> 1299.00 ; 1299.00 -> 1299.00
    if "," in s and "." in s:
        s = s.replace(".", "").replace(",", ".") if s.rfind(",") > s.rfind(".") else s.replace(",", "")
    elif "," in s:
        s = s.replace(",", ".")
    m = re.search(r"\d+(\.\d+)?", s)
    return float(m.group(0)) if m else None


def iter_jsonld(soup):
    for tag in soup.find_all("script", type="application/ld+json"):
        try:
            data = json.loads(tag.string or tag.get_text() or "")
        except Exception:
            continue
        stack = [data]
        while stack:
            d = stack.pop()
            if isinstance(d, list):
                stack.extend(d)
            elif isinstance(d, dict):
                yield d
                for k in ("@graph", "mainEntity", "itemListElement"):
                    if k in d:
                        stack.append(d[k])


def is_type(d, name):
    t = d.get("@type")
    return t == name or (isinstance(t, list) and name in t)


AVAIL = {
    "instock": (True, "En stock"), "limitedavailability": (True, "Pocas unidades"),
    "outofstock": (False, "Agotado"), "soldout": (False, "Agotado"),
    "preorder": (True, "Reserva"), "backorder": (True, "Bajo pedido"),
    "instoreonly": (False, "Solo en tienda"), "discontinued": (False, "Descatalogado"),
}


def parse_product(html, url):
    soup = BeautifulSoup(html, "html.parser")
    out = {"name": None, "image": None, "price": None, "regular": None,
           "in_stock": None, "stock_text": None}
    for d in iter_jsonld(soup):
        if not (is_type(d, "Product") or is_type(d, "ProductGroup")):
            continue
        out["name"] = out["name"] or d.get("name")
        img = d.get("image")
        if isinstance(img, list) and img:
            img = img[0]
        if isinstance(img, dict):
            img = img.get("url")
        out["image"] = out["image"] or img
        offers = d.get("offers") or (d.get("hasVariant") or [{}])[0].get("offers")
        if isinstance(offers, list) and offers:
            # Si hay varias opciones (tamaños, colores), la del enlace guardado
            want = re.search(r"id_c=(\d+)", url or "")
            match = [o for o in offers if isinstance(o, dict) and want and f"id_c={want.group(1)}" in str(o.get("url", ""))]
            offers = match[0] if match else offers[0]
        if isinstance(offers, dict):
            if is_type(offers, "AggregateOffer"):
                p = to_num(offers.get("lowPrice") or offers.get("price"))
            else:
                p = to_num(offers.get("price"))
            spec = offers.get("priceSpecification")
            if p is None and spec:
                specs = spec if isinstance(spec, list) else [spec]
                for s in specs:
                    if s.get("priceType", "").lower().endswith("strikethroughprice") or "ListPrice" in str(s.get("priceType", "")):
                        out["regular"] = to_num(s.get("price"))
                    elif p is None:
                        p = to_num(s.get("price"))
            if out["price"] is None:
                out["price"] = p
            av = str(offers.get("availability", "")).rsplit("/", 1)[-1].lower()
            if av in AVAIL:
                out["in_stock"], out["stock_text"] = AVAIL[av]
        if out["price"] is not None:
            break

    def meta(*names):
        for n in names:
            t = soup.find("meta", attrs={"property": n}) or soup.find("meta", attrs={"name": n}) \
                or soup.find("meta", attrs={"itemprop": n})
            if t and t.get("content"):
                return t["content"].strip()
        return None

    out["name"] = out["name"] or meta("og:title", "twitter:title") or (soup.title.string.strip() if soup.title and soup.title.string else None)
    out["image"] = out["image"] or meta("og:image", "twitter:image")
    if out["price"] is None:
        out["price"] = to_num(meta("product:price:amount", "og:price:amount", "price"))
    if out["regular"] is None:
        out["regular"] = to_num(meta("product:original_price:amount", "og:original_price:amount"))
    if out["in_stock"] is None:
        av = (meta("product:availability", "og:availability", "availability") or "").lower().replace(" ", "")
        for k, v in AVAIL.items():
            if k in av:
                out["in_stock"], out["stock_text"] = v
                break

    # Precio tachado típico (PrestaShop: Sklum, Themasie, Create, Decowood...)
    if out["regular"] is None:
        for sel in [".regular-price", ".old-price", ".price--old", "del", "s.price", ".product-discount .regular-price"]:
            el = soup.select_one(sel)
            if el:
                v = to_num(el.get_text())
                if v and out["price"] and v > out["price"]:
                    out["regular"] = v
                    break
    # Pocas unidades
    text = soup.get_text(" ", strip=True).lower()[:200000]
    if out["in_stock"] and re.search(r"(últimas unidades|ultimas unidades|pocas unidades|quedan \d+ unidades|solo quedan)", text):
        out["stock_text"] = "Pocas unidades"
    if out["regular"] and out["price"] and out["regular"] <= out["price"]:
        out["regular"] = None
    if out["image"] and out["image"].startswith("//"):
        out["image"] = "https:" + out["image"]
    if out["name"]:
        out["name"] = re.sub(r"\s*[|\-–]\s*(Sklum|SKLUM|Decowood|Homary|PcComponentes.*|Kave Home|IKEA).*$", "", out["name"]).strip()
    return out


def fetch(url):
    r = requests.get(url, headers=HEADERS, timeout=30, allow_redirects=True)
    if r.status_code in (401, 403, 429, 503):
        raise RuntimeError(f"La tienda no deja leer el precio automáticamente (código {r.status_code})")
    if r.status_code >= 400:
        raise RuntimeError(f"La página no existe o ha cambiado (código {r.status_code})")
    if "charset" not in r.headers.get("content-type", "").lower():
        r.encoding = r.apparent_encoding
    return r.text, r.url


def fmt(n):
    return f"{n:,.2f} €".replace(",", "X").replace(".", ",").replace("X", ".")


VAPID_KEY = os.environ.get("VAPID_PRIVATE_KEY")


def send_push(sub, payload):
    from pywebpush import webpush, WebPushException
    key = VAPID_KEY
    if not key:
        return True
    try:
        webpush(
            subscription_info={"endpoint": sub["endpoint"], "keys": {"p256dh": sub["p256dh"], "auth": sub["auth"]}},
            data=json.dumps(payload),
            vapid_private_key=key,
            vapid_claims={"sub": os.environ.get("VAPID_SUBJECT", "mailto:avisos@example.com")},
            ttl=86400,
        )
        return True
    except WebPushException as e:
        code = getattr(e.response, "status_code", None)
        return code not in (404, 410)  # False = suscripción caducada
    except Exception as e:  # un móvil sin conexión no debe frenar los demás avisos
        print(f"Aviso no enviado: {e}")
        return True


WEB_PROMOS = {}  # tienda → {código: texto} vistos hoy en sus páginas


def save_promos(conn):
    """Guarda los descuentos encontrados (web de la tienda + Chollometro) en cada casa que siga esa tienda."""
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute("""select household_id, array_agg(distinct url) urls from items
                       where status = 'pending' and url is not null and url <> '' group by household_id""")
        homes = cur.fetchall()
    found = {}  # dominio → lista de cupones
    hosts = {urlparse(u).netloc.lower() for h in homes for u in h["urls"]}
    for host in sorted(hosts):
        store = store_from_url("https://" + host)
        lst = [{"ext": f"web:{host}:{c}", "store": store, "code": c, "description": t, "kind": "code",
                "source": "web", "url": "https://" + host + "/", "expires": None}
               for c, t in WEB_PROMOS.get(host, {}).items()]
        domain = next((k for k in STORE_NAMES if k in host), ".".join(host.split(".")[-2:]))  # applink.ikea.com → ikea.com
        try:
            page, offers = promos.chollometro(domain, store)
            for o in offers:
                if not o["code"]:
                    continue  # Marc solo quiere códigos que se puedan copiar, no ofertas sueltas
                desc = o["title"] + (f" ({o['terms']})" if o["terms"] else "")
                lst.append({"ext": f"ch:{o['id']}", "store": store, "code": o["code"], "description": desc[:300],
                            "kind": o["kind"] if o["code"] or o["kind"] == "deal" else "code", "source": "chollometro",
                            "url": page, "expires": o["expires"]})
            time.sleep(2)
        except Exception as e:
            print(f"Chollometro {domain}: {e}")
        found[host] = lst
    total = new = 0
    for h in homes:
        my_hosts = {urlparse(u).netloc.lower() for u in h["urls"]}
        with conn.cursor() as cur:
            cur.execute("select count(*) from coupons where household_id = %s and source <> 'manual'", (h["household_id"],))
            first_time = cur.fetchone()[0] == 0  # la primera vez no se avisa de todo de golpe
        sent = 0
        for host in my_hosts:
            for c in found.get(host, []):
                with conn.cursor() as cur:
                    cur.execute("""insert into coupons(household_id, store, code, description, expires, source, kind, url, ext_id, last_seen)
                                   values (%s,%s,%s,%s,%s,%s,%s,%s,%s,now())
                                   on conflict (household_id, ext_id) do update set last_seen = now(), description = excluded.description,
                                     code = coalesce(excluded.code, coupons.code), expires = excluded.expires
                                   returning (xmax = 0) as inserted""",
                                (h["household_id"], c["store"], c["code"], c["description"], c["expires"], c["source"],
                                 c["kind"], c["url"], c["ext"]))
                    inserted = cur.fetchone()[0]
                total += 1
                if inserted and c["code"]:
                    new += 1
                    if first_time or sent >= 3:
                        continue
                    sent += 1
                    notify_household(conn, h["household_id"], "discount",
                                     f"🏷️ Nuevo código en {c['store']}: {c['code']}", c["description"][:160],
                                     "#/cupones")
        # Los encontrados solos que ya no aparecen en ningún sitio desde hace 2 días se quitan
        with conn.cursor() as cur:
            cur.execute("""delete from coupons where household_id = %s and source <> 'manual' and not used
                           and (last_seen < now() - interval '2 days' or code is null)""", (h["household_id"],))
    print(f"::notice title=Descuentos::{total} descuentos vistos, {new} códigos nuevos. "
          + " · ".join(f"{k}: {len(v)}" for k, v in found.items()))


def notify_household(conn, household_id, pref, title, body, path):
    """Aviso (en la app y al móvil) a cada persona de la casa que tenga activado ese tipo de aviso."""
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute("""select m.user_id, p.* from members m left join notification_prefs p on p.user_id = m.user_id
                       where m.household_id = %s""", (household_id,))
        for u in cur.fetchall():
            if u.get(pref) is False:
                continue
            cur.execute("insert into notifications(household_id,user_id,kind,title,body) values (%s,%s,%s,%s,%s)",
                        (household_id, u["user_id"], pref, title, body))
            cur.execute("select * from push_subscriptions where user_id=%s", (u["user_id"],))
            for sub in cur.fetchall():
                if not send_push(sub, {"title": title, "body": body, "tag": "cupon-" + title[-20:],
                                       "url": os.environ.get("APP_URL", "./") + path}):
                    cur.execute("delete from push_subscriptions where id=%s", (sub["id"],))


def read(url):
    """Descarga y lee una página. Devuelve lo leído (o el error) sin guardar el HTML, que ocupa mucho."""
    try:
        html, _final = fetch(url)
        try:
            found = list(promos.find_web_promos(html))
        except Exception as e:
            print(f"Promos: {e}")
            found = []
        return {"data": parse_product(html, url), "promos": found}
    except Exception as e:
        return {"error": str(e)}


def read_all(urls, pause=2.5, workers=8):
    """Lee cada enlace una sola vez aunque lo sigan varias casas. Las tiendas se leen a la vez,
    pero dentro de cada tienda de una en una y con pausas, para no molestar."""
    by_host = {}
    for u in dict.fromkeys(urls):
        by_host.setdefault(urlparse(u).netloc.lower(), []).append(u)
    out = {}

    def one_store(lst):
        for i, u in enumerate(lst):
            if i:
                time.sleep(pause)
            out[u] = read(u)

    with ThreadPoolExecutor(max_workers=workers) as ex:
        list(ex.map(one_store, by_host.values()))
    return out


def process(conn, item, got=None):
    for k in ("current_price", "regular_price", "target_price", "noted_price"):
        if item.get(k) is not None:
            item[k] = float(item[k])
    url = item["url"]
    got = got or read(url)
    if "error" in got:
        raise RuntimeError(got["error"])
    for code, text in got["promos"]:
        WEB_PROMOS.setdefault(urlparse(url).netloc.lower(), {})[code] = text
    data = got["data"]
    price = data["price"]
    changes = []
    old = item["current_price"]
    if price is not None and old is not None and abs(price - old) >= 0.01:
        pct = (price - old) / old * 100 if old else 0
        changes.append(("price_down" if price < old else "price_up", pct,
                        f"{'⬇️ Ha bajado' if price < old else '⬆️ Ha subido'}: {item['name']}",
                        f"De {fmt(old)} a {fmt(price)} ({pct:+.1f} %) en {item['store'] or ''}".strip()))
    if price is not None and item["target_price"] and price <= float(item["target_price"]) and (old is None or old > float(item["target_price"])):
        changes.append(("target", 100, f"🎯 Precio objetivo alcanzado: {item['name']}",
                        f"Ahora cuesta {fmt(price)} (tu objetivo: {fmt(float(item['target_price']))})"))
    if data["regular"] and not item["regular_price"] and old is not None:
        dpct = (1 - price / data["regular"]) * 100 if price else 0
        changes.append(("discount", 100, f"🏷️ Descuento activo: {item['name']}",
                        f"{fmt(price)} en lugar de {fmt(data['regular'])} (−{dpct:.0f} %)"))
    if price is None and (item.get("fail_count") or 0) + 1 == 2 and item["current_price"] is not None:
        changes.append(("link_problem", 100, f"🔗 Revisa el enlace: {item['name']}",
                        f"Ya no encontramos el precio en la página de {item['store'] or 'la tienda'}. Puede que el producto se haya retirado o el enlace haya cambiado."))
    was_in = item["in_stock"]
    if data["in_stock"] is False and was_in is not False and old is not None:
        changes.append(("low_stock", 100, f"⚠️ Agotado: {item['name']}", f"{item['store'] or 'La tienda'} lo marca como agotado"))
    elif data["stock_text"] == "Pocas unidades" and item["stock_text"] != "Pocas unidades" and old is not None:
        changes.append(("low_stock", 100, f"⚠️ Quedan pocas unidades: {item['name']}", f"Precio actual {fmt(price) if price else '—'}"))
    elif data["in_stock"] is True and was_in is False:
        changes.append(("back_in_stock", 100, f"✅ Vuelve a haber stock: {item['name']}", f"Precio actual {fmt(price) if price else '—'}"))

    with conn.cursor() as cur:
        cur.execute(
            """update items set current_price = coalesce(%s, current_price), regular_price = %s,
                 in_stock = %s, stock_text = %s, image_url = coalesce(image_url, %s),
                 name = case when name = '' or name = url then coalesce(%s, name) else name end,
                 store = coalesce(store, %s), last_checked = now(), last_error = %s,
                 fetch_requested = false, link_status = %s, fail_count = %s
               where id = %s""",
            (price, data["regular"], data["in_stock"], data["stock_text"], data["image"], data["name"],
             store_from_url(url), None if price is not None else "No se encontró el precio en la página",
             "ok" if price is not None else "no_price", 0 if price is not None else (item.get("fail_count") or 0) + 1, item["id"]))
        cur.execute("insert into price_history(item_id, price, regular_price, in_stock) values (%s,%s,%s,%s)",
                    (item["id"], price, data["regular"], data["in_stock"]))
    return changes, price is not None


PREF_COL = {"price_down": "price_down", "price_up": "price_up", "low_stock": "low_stock",
            "back_in_stock": "back_in_stock", "target": "target_reached", "discount": "discount",
            "link_problem": "link_problem"}


def deliver(conn, item, changes):
    if not changes or item["status"] != "pending":
        return
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute("""select m.user_id, p.* from members m
                       left join notification_prefs p on p.user_id = m.user_id
                       where m.household_id = %s""", (item["household_id"],))
        users = cur.fetchall()
        order = {"target": 0, "price_down": 1, "price_up": 1, "discount": 2, "low_stock": 3, "back_in_stock": 3, "link_problem": 4}
        changes = sorted(changes, key=lambda c: order[c[0]])
        for u in users:
            sent_price = sent_stock = False
            for kind, pct, title, body in changes:
                is_stock = kind in ("low_stock", "back_in_stock", "link_problem")
                if (is_stock and sent_stock) or (not is_stock and sent_price):
                    continue
                on = u.get(PREF_COL[kind])
                if on is False:
                    continue
                if on is None and kind == "price_up":
                    continue  # por defecto no avisamos de subidas
                if kind in ("price_down", "price_up") and abs(pct) < float(u.get("min_change_pct") or 0):
                    continue
                if is_stock:
                    sent_stock = True
                else:
                    sent_price = True
                cur.execute("insert into notifications(household_id,user_id,item_id,kind,title,body) values (%s,%s,%s,%s,%s,%s)",
                            (item["household_id"], u["user_id"], item["id"], kind, title, body))
                cur.execute("select * from push_subscriptions where user_id=%s", (u["user_id"],))
                for sub in cur.fetchall():
                    payload = {"title": title, "body": body, "tag": f"{item['id']}-{kind}",
                               "url": os.environ.get("APP_URL", "./") + f"#/item/{item['id']}",
                               "image": item["image_url"]}
                    if not send_push(sub, payload):
                        cur.execute("delete from push_subscriptions where id=%s", (sub["id"],))


VERBS = {"added": ("ha añadido", "mueble", "muebles"), "bought": ("ha comprado", "mueble", "muebles"),
         "edited": ("ha cambiado", "mueble", "muebles"), "discarded": ("ha descartado", "mueble", "muebles"),
         "restored": ("ha recuperado", "mueble", "muebles"), "deleted": ("ha borrado", "mueble", "muebles"),
         "space": ("ha apuntado medidas de", "hueco", "huecos"), "coupon": ("ha guardado", "código", "códigos"),
         "rewind": ("ha devuelto la casa a como estaba", "momento", "momentos")}


def push_activity(conn):
    """Avisa a cada persona de lo que ha hecho la otra (agrupado)."""
    try:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute("""select a.*, coalesce(m.display_name, 'Tu pareja') as who from activity a
                           left join members m on m.user_id = a.actor and m.household_id = a.household_id
                           where not a.pushed and a.updated_at < now() - interval '2 minutes'
                           order by a.id""")
            rows = cur.fetchall()
            if not rows:
                return
            groups = {}
            for r in rows:
                groups.setdefault((r["household_id"], r["actor"]), []).append(r)
            for (hh, actor), acts in groups.items():
                counts = {}
                for a in acts:
                    counts.setdefault(a["kind"], []).append(a["title"])
                parts = []
                for kind, titles in counts.items():
                    verb, one, many = VERBS.get(kind, ("ha cambiado", "cosa", "cosas"))
                    parts.append(f"{verb} {titles[0]}" if kind == "rewind" else f"{verb} «{titles[0]}»" if len(titles) == 1 else f"{verb} {len(titles)} {many}")
                who = acts[0]["who"]
                title = f"Novedades de {who}"
                body = (who + " " + ", ".join(parts))[:180]
                img = next((a["image_url"] for a in acts if a["image_url"]), None)
                cur.execute("""select m.user_id from members m left join notification_prefs p on p.user_id = m.user_id
                               where m.household_id = %s and m.user_id is distinct from %s and coalesce(p.partner_activity, true)""",
                            (hh, actor))
                for (uid,) in [(u["user_id"],) for u in cur.fetchall()]:
                    cur.execute("select * from push_subscriptions where user_id=%s", (uid,))
                    for sub in cur.fetchall():
                        ok = send_push(sub, {"title": title, "body": body, "tag": f"actividad-{actor}",
                                             "url": os.environ.get("APP_URL", "./") + "#/avisos?tab=novedades", "image": img})
                        if not ok:
                            cur.execute("delete from push_subscriptions where id=%s", (sub["id"],))
                cur.execute("update activity set pushed = true where id = any(%s)", ([a["id"] for a in acts],))
                print(f"Novedades enviadas: {body}")
    except Exception as e:
        print(f"No se pudieron enviar las novedades: {e}")


def probe(urls):
    for u in urls:
        try:
            html, final = fetch(u)
            print(json.dumps({"url": u, **parse_product(html, final)}, ensure_ascii=False))
        except Exception as e:
            print(json.dumps({"url": u, "error": str(e)}, ensure_ascii=False))
        time.sleep(2)


def main():
    if "--probe" in sys.argv:
        return probe([a for a in sys.argv[1:] if a.startswith("http")])
    pending_only = "--pending" in sys.argv
    global VAPID_KEY
    conn = psycopg.connect(os.environ["DATABASE_URL"], autocommit=True, prepare_threshold=None)
    if not VAPID_KEY:
        try:
            row = conn.execute("select value from app_config where key = 'vapid_private'").fetchone()
            VAPID_KEY = row[0] if row else None
        except Exception:
            VAPID_KEY = None
    with conn.cursor(row_factory=dict_row) as cur:
        q = "select * from items where url is not null and url <> '' and status <> 'discarded'"
        if pending_only:
            q += " and fetch_requested"
        else:
            q += " and status = 'pending'"
        cur.execute(q + " order by store, created_at")
        items = cur.fetchall()
    push_activity(conn)
    if not pending_only:
        try:
            with conn.cursor() as cur:
                cur.execute("select public.housekeeping()")
                print(f"Limpieza: {cur.fetchone()[0]}")
        except Exception as e:
            print(f"No se pudo limpiar el historial: {e}")
    urls = [i["url"] for i in items]
    print(f"Revisando {len(items)} muebles ({len(set(urls))} enlaces distintos)")
    pages = read_all(urls)
    ok = fail = 0
    by_store = {}
    for item in items:
        try:
            changes, got_price = process(conn, item, pages.get(item["url"]))
            deliver(conn, item, changes)
            ok += 1
            st = by_store.setdefault(store_from_url(item["url"]), [0, 0, ""])
            if got_price:
                st[0] += 1
            else:
                st[1] += 1
                st[2] = "sin precio en la página: " + item["url"][-60:]
            print(f"OK   {item['name'][:50]:50} {changes and [c[0] for c in changes] or ''}")
        except Exception as e:
            fail += 1
            st = by_store.setdefault(store_from_url(item["url"]), [0, 0, ""])
            st[1] += 1
            st[2] = str(e)[:80]
            msg = str(e)
            status = "blocked" if "no deja leer" in msg else "gone" if "no existe" in msg else "error"
            n = (item.get("fail_count") or 0) + 1
            with conn.cursor() as cur:
                cur.execute("update items set last_error=%s, last_checked=now(), fetch_requested=false, link_status=%s, fail_count=%s where id=%s",
                            (msg[:300], status, n, item["id"]))
            # Avisar una sola vez: enlace roto al momento; otros fallos si se repiten (no por un corte puntual)
            if status != "blocked" and n == (1 if status == "gone" else 3):
                body = ("La página ya no existe en la tienda. Puede que hayan retirado el producto o cambiado el enlace."
                        if status == "gone" else "No conseguimos abrir la página desde hace varias revisiones.")
                try:
                    deliver(conn, item, [("link_problem", 100, f"🔗 Enlace roto: {item['name']}", body)])
                except Exception as e2:
                    print(f"No se pudo avisar: {e2}")
            print(f"FAIL {item['name'][:50]:50} {e}")
    print(f"Hecho: {ok} bien, {fail} con error")
    if not pending_only:
        try:
            save_promos(conn)
        except Exception as e:
            print(f"No se pudieron guardar los descuentos: {e}")
    if items:
        lines = [f"{k}: {v[0]} con precio, {v[1]} sin precio. {v[2]}" for k, v in sorted(by_store.items())]
        print("::notice title=Resumen tiendas::" + "%0A".join(lines).replace("::", ":"))


if __name__ == "__main__":
    main()
