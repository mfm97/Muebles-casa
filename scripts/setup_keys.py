"""Crea las claves VAPID de los avisos push si aún no existen y las guarda en la base de datos."""
import base64
import os

import psycopg
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec


def b64(x):
    return base64.urlsafe_b64encode(x).rstrip(b"=").decode()


with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True, prepare_threshold=None) as conn:
    row = conn.execute("select value from app_config where key = 'vapid_private'").fetchone()
    if row:
        print("Las claves de avisos ya existían")
    else:
        k = ec.generate_private_key(ec.SECP256R1())
        priv = b64(k.private_numbers().private_value.to_bytes(32, "big"))
        pub = b64(k.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))
        conn.execute("insert into app_config(key, value) values ('vapid_private', %s), ('vapid_public', %s)", (priv, pub))
        print("Claves de avisos creadas")
