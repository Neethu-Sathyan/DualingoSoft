"""Passwords (bcrypt) and login tokens.

A token is a JWS (RFC 7515, compact form, HMAC-SHA256) whose payload is a JWT: the server
signs the student's id and an expiry date, and can check both without a database lookup.
Changing one character of a token breaks its signature.
"""
import asyncio
import os
import re
import secrets
import time
from concurrent.futures import ThreadPoolExecutor

import bcrypt
import jwt
from fastapi import Depends, Request
from fastapi.security import HTTPBearer

from . import retention
from .db import db
from .errors import AppError

ALGORITHM = "HS256"
# bcrypt is slow on purpose. It runs on its own thread so that logins don't hold up everyone else.
_hashing = ThreadPoolExecutor(max_workers=1, thread_name_prefix="bcrypt")
MAX_QUEUE = 60   # about 40 seconds of work on Render's free server; beyond that, ask students to retry
_queue = 0
_secret: str | None = None
_checked: dict[str, tuple[int, int]] = {}   # recently verified tokens: (student id, expiry)


def setup() -> None:
    """Use JWT_SECRET, or create a secret once and keep it in the database."""
    global _secret
    _checked.clear()
    _secret = os.environ.get("JWT_SECRET")
    if not _secret:
        row = db.get("SELECT v FROM kv WHERE k = 'jwt_secret'")
        _secret = row["v"] if row else secrets.token_hex(48)
        if not row:
            db.insert("kv", k="jwt_secret", v=_secret)


def _ttl_seconds() -> int:
    m = re.fullmatch(r"(\d+)\s*([smhd])", os.environ.get("JWT_TTL", "7d").strip())
    return int(m[1]) * {"s": 1, "m": 60, "h": 3600, "d": 86400}[m[2]] if m else 7 * 86400


def sign(user) -> str:
    now = int(time.time())
    return jwt.encode({"sub": str(user["id"]), "username": user["username"], "iat": now, "exp": now + _ttl_seconds()}, _secret, ALGORITHM)


def _password_bytes(password: str) -> bytes:
    return password.encode()[:72]   # bcrypt reads 72 bytes at most


async def _hash(work):
    global _queue
    if _queue >= MAX_QUEUE:
        raise AppError("Many students are logging in right now. Please try again in a minute.", 503)
    _queue += 1
    try:
        return await asyncio.get_running_loop().run_in_executor(_hashing, work)
    finally:
        _queue -= 1


async def hash_password(password: str) -> str:
    return await _hash(lambda: bcrypt.hashpw(_password_bytes(password), bcrypt.gensalt(10)).decode())


async def check_password(password: str, hashed: str) -> bool:
    def work():
        try:
            return bcrypt.checkpw(_password_bytes(password), hashed.encode())
        except ValueError:
            return False
    return await _hash(work)


# Adds the "Authorize" button to the test page at /api/docs. The check itself is below.
_docs_button = HTTPBearer(auto_error=False, description="Paste the token you got from /api/auth/login")


async def current_user(request: Request, _=Depends(_docs_button)) -> int:
    """Requires `Authorization: Bearer <token>`. Returns the student's id."""
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    if scheme != "Bearer" or not token:
        raise AppError("Please log in.", 401)
    user_id, expires = _checked.get(token, (0, 0))
    if expires <= time.time():
        try:
            claims = jwt.decode(token, _secret, [ALGORITHM], options={"require": ["exp", "sub"]})
            user_id = int(claims["sub"])
        except (jwt.InvalidTokenError, ValueError):
            raise AppError("Your session expired. Please log in again.", 401) from None
        if len(_checked) >= 3000:
            _checked.clear()
        _checked[token] = (user_id, int(claims["exp"]))
    if not retention.touch(user_id):
        raise AppError("Account not found.", 401)
    return user_id
