"""Descuentos encontrados solos.

1) Avisos de la propia tienda: la franja de promoción que sale en sus páginas ("-15% ... | Código: KITCHEN15").
   Se aprovecha la página que ya se descarga para revisar el precio: no hace ninguna petición más.
2) Chollometro: su página pública de cupones de cada tienda (/cupones/<dominio>, permitida en su robots.txt).
   Solo se lee lo que la página muestra (título, %, caducidad). El código en sí se ve tocando "Ver cupón" en su web:
   no se entra en las rutas que Chollometro pide no visitar.
"""
import html as htmllib
import json
import re
from datetime import datetime, timezone

import requests

CODE_RE = re.compile(r"(?i:c[oó]digo|cup[oó]n|code)\s*(?i:promocional|descuento|de descuento)?\s*[:：]?\s*[\"'«]?([A-Z0-9][A-Z0-9_-]{3,19})\b")
PCT_RE = re.compile(r"(-?\d{1,2}\s?%|\d+\s?€\s*(?:de\s*)?(?:dto|descuento))", re.I)
NOT_CODES = {"POSTAL", "PROMOCIONAL", "DESCUENTO", "CUPON", "CODIGO", "HTTPS", "EUR", "IVA"}


def find_web_promos(page_html):
    """Líneas de promoción con código en la página de la tienda → [(código, texto)]."""
    text = re.sub(r"<script.*?</script>|<style.*?</style>", " ", page_html, flags=re.S | re.I)
    text = htmllib.unescape(re.sub(r"<[^>]+>", "\n", text))
    out, seen = [], set()
    for line in (l.strip() for l in text.split("\n")):
        if not line or len(line) > 220:
            continue
        m = CODE_RE.search(line)
        if not m:
            continue
        code = m.group(1)
        if code in NOT_CODES or code in seen or not re.search(r"[A-Z]", code) or code.isdigit():
            continue
        if not PCT_RE.search(line) and "envío" not in line.lower() and "envio" not in line.lower():
            continue  # sin % ni envío gratis, probablemente no es una promoción
        seen.add(code)
        out.append((code, re.sub(r"\s*\|\s*", " · ", line)[:200]))
    return out[:5]


OTHER_STORES = ["la redoute", "ikea", "leroy merlin", "amazon", "maisons du monde", "el corte ingl", "conforama",
                "kave home", "westwing", "zara home", "h&m", "lidl", "aldi", "carrefour", "mediamarkt", "pccomponentes",
                "brico d", "bauhaus", "sklum", "decowood", "homary", "themasie", "vente-unique", "miliboo"]


def _flight(page):
    """Datos de la página (Next.js) en texto plano."""
    parts = []
    for m in re.finditer(r'self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)', page):
        try:
            parts.append(json.loads(m.group(1)))
        except Exception:
            pass
    return "".join(parts)


def chollometro(domain, store_name, session=None):
    """Cupones vigentes de una tienda en Chollometro → (url, [dict]). Vacío si la tienda no está o la página cambia."""
    s = session or requests
    url = f"https://www.chollometro.com/cupones/{domain}"
    r = s.get(url, timeout=30, headers={"User-Agent": "Mozilla/5.0 (compatible; AmueblappBot/1.0; uso personal)",
                                         "Accept-Language": "es-ES,es;q=0.9"})
    if r.status_code != 200:
        return url, []
    flight = _flight(r.text)
    key = '"RlpListing2Offers":'
    k = flight.find(key)
    if k < 0:
        return url, []
    try:
        obj, _ = json.JSONDecoder().raw_decode(flight, k + len(key))
        offers = obj["data"]["offers"]["data"]
    except Exception:
        return url, []
    now = datetime.now(timezone.utc)
    me = store_name.lower()
    out = []
    for o in offers:
        v = o.get("voucher") or {}
        title = (v.get("title") or "").strip()
        if not title:
            continue
        low = title.lower()
        # Chollometro a veces mezcla cupones de otras tiendas en la página: fuera
        if any(st in low for st in OTHER_STORES if st not in me and me not in st):
            continue
        end = v.get("endTime")
        try:
            end_dt = datetime.fromisoformat(end.replace("Z", "+00:00")) if end else None
        except ValueError:
            end_dt = None
        if end_dt and end_dt < now:
            continue
        terms = re.sub(r"\s+", " ", v.get("termsAndConditions") or "").strip()
        terms = re.split(r"(?<=\.)\s", terms)[0][:140] if terms else ""
        out.append({"id": v.get("idPool") or title, "title": title, "pct": (v.get("caption1") or "").strip(),
                    "code": (v.get("code") or "").strip() or None, "terms": terms,
                    "kind": "code" if v.get("voucherTypeName") == "Code" else "deal",
                    "expires": end_dt.date().isoformat() if end_dt and end_dt.year < 2030 else None})
    return url, out[:10]
