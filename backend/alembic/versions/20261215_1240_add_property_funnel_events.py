"""add_property_funnel_events

Revision ID: d1e6f5a4b3c2
Revises: c0d5e4f3a2b1
Create Date: 2026-12-15 12:40:00+00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d1e6f5a4b3c2"
down_revision: Union[str, Sequence[str], None] = "c0d5e4f3a2b1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "propertyfunnelevent" in inspector.get_table_names():
        return

    op.create_table(
        "propertyfunnelevent",
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("property_id", sa.String(), nullable=False),
        sa.Column("event_type", sa.String(), nullable=False),
        sa.Column("source", sa.String(), nullable=False, server_default="feed"),
        sa.Column("viewer_id", sa.String(), nullable=True),
        sa.Column("session_key", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["property_id"], ["property.id"]),
        sa.ForeignKeyConstraint(["viewer_id"], ["user.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_propertyfunnelevent_property_id", "propertyfunnelevent", ["property_id"])
    op.create_index("ix_propertyfunnelevent_event_type", "propertyfunnelevent", ["event_type"])
    op.create_index("ix_propertyfunnelevent_viewer_id", "propertyfunnelevent", ["viewer_id"])
    op.create_index("ix_propertyfunnelevent_session_key", "propertyfunnelevent", ["session_key"])
    op.create_index("ix_propertyfunnelevent_created_at", "propertyfunnelevent", ["created_at"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "propertyfunnelevent" in inspector.get_table_names():
        op.drop_table("propertyfunnelevent")
