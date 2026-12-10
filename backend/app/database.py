import json
from functools import partial

from sqlalchemy import event
from sqlmodel import SQLModel, Session, create_engine

from .config import get_settings

settings = get_settings()

json_serializer = partial(json.dumps, default=str)
json_deserializer = json.loads

engine = create_engine(
    settings.database_url,
    echo=settings.echo_sql,
    connect_args={"check_same_thread": False}
    if settings.database_url.startswith("sqlite")
    else {},
    json_serializer=json_serializer,
    json_deserializer=json_deserializer,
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
