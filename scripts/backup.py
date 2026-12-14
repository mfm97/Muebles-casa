"""Copia de seguridad: todos los datos de la app (y, si hay clave, los archivos de tickets y fotos de la casa de Marc) en una carpeta.

Uso: python scripts/backup.py <carpeta_destino>
Necesita DATABASE_URL. Con SUPABASE_URL y SUPABASE_SECRET_KEY descarga además los archivos guardados (tickets y fotos).
"""
import datetime
import json
import os
import sys
from decimal import Decimal

import psycopg
import requests
from psycopg.rows import dict_row

TABLES = ["households", "members", "rooms", "lists", "items", "price_history", "spaces", "coupons",
          "receipts", "notification_prefs", "activity"]


def default(o):
    if isinstance(o, Decimal):
        return float(o)
    if isinstance(o, (datetime.date, datetime.datetime)):
        return o.isoformat()
    return str(o)


def main(dest):
    os.makedirs(dest, exist_ok=True)
    resumen = {}
    with psycopg.connect(os.environ["DATABASE_URL"], prepare_threshold=None) as conn, conn.cursor(row_factory=dict_row) as cur:
        datos = {}
        for t in TABLES:
            try:
                cur.execute(f"select * from public.{t}")
                datos[t] = cur.fetchall()
            except Exception as e:  # tabla que aún no existe
                conn.rollback()
                datos[t] = []
                print(f"Aviso: {t}: {e}")
            resumen[t] = len(datos[t])
        with open(os.path.join(dest, "datos.json"), "w", encoding="utf-8") as f:
            json.dump({"fecha": datetime.datetime.now(datetime.timezone.utc).isoformat(), "tablas": datos},
                      f, ensure_ascii=False, indent=1, default=default)
        try:
            # Archivos: solo los de las casas sin límites (la de Marc). Los de amigos y conocidos ocuparían
            # demasiado en el repositorio; sus datos sí van en datos.json.
            cur.execute("""select o.bucket_id, o.name from storage.objects o
                           where o.bucket_id in ('tickets', 'fotos')
                             and exists (select 1 from public.households h
                                         where h.unlimited and o.name like h.id::text || '/%')""")
            objetos = cur.fetchall()
        except Exception as e:
            print(f"Aviso: no se pudo listar los archivos: {e}")
            objetos = []

    url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_SECRET_KEY")
    bajados = fallos = 0
    if url and key:
        s = requests.Session()
        s.headers.update({"apikey": key})
        for o in objetos:
            path = os.path.join(dest, "archivos", o["bucket_id"], o["name"])
            os.makedirs(os.path.dirname(path), exist_ok=True)
            r = s.get(f"{url}/storage/v1/object/{o['bucket_id']}/{o['name']}", timeout=60)
            if r.ok:
                with open(path, "wb") as f:
                    f.write(r.content)
                bajados += 1
            else:
                fallos += 1
                print(f"No se pudo bajar {o['bucket_id']}/{o['name']}: {r.status_code}")
    archivos = (f"{bajados} archivos guardados" + (f", {fallos} fallidos" if fallos else "")) if url and key \
        else f"{len(objetos)} archivos sin copiar (falta la clave secreta de Supabase)"
    texto = ", ".join(f"{k}: {v}" for k, v in resumen.items() if v) + f". {archivos}"
    print(f"::notice title=Copia de seguridad::{texto}")
    if url and key and fallos and not bajados:
        sys.exit(1)


if __name__ == "__main__":
    main(sys.argv[1])
