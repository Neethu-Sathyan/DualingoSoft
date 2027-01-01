"""Notifications: stored in an in-app inbox and, when the browser subscribed,
delivered as real Web Push notifications (works with the app closed)."""
import asyncio
import base64
import json
import logging
import os
from concurrent.futures import ThreadPoolExecutor

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec

from .db import db

log = logging.getLogger("dualigosoft.push")
_pushing = ThreadPoolExecutor(max_workers=2, thread_name_prefix="push")
_keys: dict = {}


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def setup() -> None:
    """The VAPID key pair identifies this server to browsers. Created once, kept in the database."""
    global _keys
    row = db.get("SELECT v FROM kv WHERE k = 'vapid'")
    if row:
        _keys = json.loads(row["v"])
        return
    key = ec.generate_private_key(ec.SECP256R1())
    point = key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    _keys = {"publicKey": _b64(point), "privateKey": _b64(key.private_numbers().private_value.to_bytes(32, "big"))}
    db.insert("kv", k="vapid", v=json.dumps(_keys))


def public_key() -> str:
    return _keys["publicKey"]


def _push(subscription: dict, payload: str) -> bool:
    """Send one push (on a worker thread). Returns False when the browser has unsubscribed."""
    from pywebpush import WebPushException, webpush   # imported on first use to keep the idle server small
    try:
        webpush(subscription, payload, vapid_private_key=_keys["privateKey"], timeout=10,
                vapid_claims={"sub": os.environ.get("VAPID_SUBJECT", "mailto:admin@dualigosoft.local")})
    except WebPushException as e:
        if e.response is not None and e.response.status_code in (404, 410):
            return False
        log.warning("push failed: %s", e)
    except Exception as e:   # bad key from a browser, network trouble: the inbox still has the message
        log.warning("push failed: %s", e)
    return True


async def _deliver(sub_id: int, subscription: str, payload: str) -> None:
    try:
        if not await asyncio.get_running_loop().run_in_executor(_pushing, _push, json.loads(subscription), payload):
            db.run("DELETE FROM push_subscriptions WHERE id = ?", sub_id)
    except Exception:
        log.exception("push delivery failed")


_tasks: set = set()


def notify(user_id: int, kind: str, title: str, body: str, dedupe: str | None = None, url: str = "/#/home") -> bool:
    """Add a notification (once per dedupe key) and push it. Returns True if new."""
    if db.insert("notifications", ignore=True, user_id=user_id, kind=kind, title=title, body=body, dedupe_key=dedupe) is None:
        return False
    for s in db.all("SELECT id, json FROM push_subscriptions WHERE user_id = ?", user_id):
        try:
            task = asyncio.get_running_loop().create_task(_deliver(s["id"], s["json"], json.dumps({"title": title, "body": body, "url": url, "tag": kind})))
        except RuntimeError:   # no server running (scripts and tests)
            break
        _tasks.add(task)
        task.add_done_callback(_tasks.discard)
    return True
