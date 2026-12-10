import json
import os
from functools import partial
from typing import Any, Dict, Tuple

from sqlalchemy import event
from sqlalchemy.engine import make_url
from sqlalchemy.pool import NullPool
from sqlmodel import SQLModel, Session, create_engine

from .config import get_settings

settings = get_settings()

json_serializer = partial(json.dumps, default=str)
json_deserializer = json.loads

LOCAL_HOSTS = {None, "", "localhost", "127.0.0.1", "::1"}
# Supabase's pooler in transaction mode (Supavisor/PgBouncer) listens on 6543.
TRANSACTION_POOLER_PORT = 6543


def is_serverless() -> bool:
    return bool(os.getenv("VERCEL") or os.getenv("AWS_LAMBDA_FUNCTION_NAME"))


def build_engine_options(
    database_url: str,
    pool_mode: str = "auto",
    pool_size: int = 3,
    max_overflow: int = 2,
    serverless: bool = False,
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """Return ``(connect_args, pool_kwargs)`` for ``create_engine``.

    - SQLite: single-file dev/test database, no pooling concerns.
    - Postgres on serverless: ``NullPool`` so each request opens one connection and closes it,
      leaving pooling to Supabase's pooler instead of every warm instance hoarding a pool.
    - Remote Postgres: SSL required unless the URL already sets ``sslmode``.
    - Transaction-mode pooler (port 6543): psycopg prepared statements disabled, because a
      pooled server connection can change between statements.
    """
    url = make_url(database_url)
    if url.get_backend_name() == "sqlite":
        return {"check_same_thread": False}, {}

    connect_args: Dict[str, Any] = {}
    if url.host not in LOCAL_HOSTS and "sslmode" not in url.query:
        connect_args["sslmode"] = "require"
    if url.get_driver_name() == "psycopg" and url.port == TRANSACTION_POOLER_PORT:
        connect_args["prepare_threshold"] = None

    mode = pool_mode.lower()
    if mode == "auto":
        mode = "null" if serverless else "queue"
    if mode == "null":
        pool_kwargs: Dict[str, Any] = {"poolclass": NullPool}
    else:
        pool_kwargs = {
            "pool_size": pool_size,
            "max_overflow": max_overflow,
            "pool_pre_ping": True,  # drop connections the pooler closed while idle
            "pool_recycle": 300,
        }
    return connect_args, pool_kwargs


_connect_args, _pool_kwargs = build_engine_options(
    settings.database_url,
    pool_mode=settings.db_pool_mode,
    pool_size=settings.db_pool_size,
    max_overflow=settings.db_max_overflow,
    serverless=is_serverless(),
)

engine = create_engine(
    settings.database_url,
    echo=settings.echo_sql,
    connect_args=_connect_args,
    json_serializer=json_serializer,
    json_deserializer=json_deserializer,
    **_pool_kwargs,
)


if settings.database_url.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


def create_db_and_tables() -> None:
    """Create missing tables if running without Alembic (e.g. in-memory tests)."""
    from . import models  # noqa: F401

    SQLModel.metadata.create_all(engine)


def get_session():
    with Session(engine) as session:
        yield session
