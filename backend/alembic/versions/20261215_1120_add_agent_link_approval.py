"""add_agent_link_approval

Revision ID: c0d5e4f3a2b1
Revises: b9c4d3e2f1a0
Create Date: 2026-12-15 11:20:00+00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c0d5e4f3a2b1"
down_revision: Union[str, Sequence[str], None] = "b9c4d3e2f1a0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_names(bind, table_name: str) -> set[str]:
    return {c["name"] for c in sa.inspect(bind).get_columns(table_name)}


def _index_names(bind, table_name: str) -> set[str]:
    return {ix["name"] for ix in sa.inspect(bind).get_indexes(table_name) if ix.get("name")}


def _add_col_if_missing(bind, table: str, column: sa.Column) -> None:
    if column.name not in _column_names(bind, table):
        op.add_column(table, column)


def _add_idx_if_missing(bind, table: str, index_name: str, cols: list[str]) -> None:
    if index_name not in _index_names(bind, table):
        op.create_index(index_name, table, cols, unique=False)


def upgrade() -> None:
    bind = op.get_bind()

    _add_col_if_missing(
        bind,
        "property",
        sa.Column("agent_link_status", sa.String(), nullable=False, server_default="none"),
    )
    _add_col_if_missing(
        bind,
        "property",
        sa.Column("agent_link_requested_by_id", sa.String(), nullable=True),
    )
    _add_col_if_missing(
        bind,
        "property",
        sa.Column("agent_link_decided_at", sa.DateTime(), nullable=True),
    )
    _add_idx_if_missing(bind, "property", "ix_property_agent_link_status", ["agent_link_status"])

    # Backfill existing assigned agents as approved for backward compatibility
    op.execute(
        sa.text(
            "UPDATE property SET agent_link_status = 'approved' "
            "WHERE agent_id IS NOT NULL AND (agent_link_status IS NULL OR agent_link_status = 'none')"
        )
    )


def downgrade() -> None:
    bind = op.get_bind()
    for ix in ("ix_property_agent_link_status",):
        if ix in _index_names(bind, "property"):
            op.drop_index(ix, table_name="property")
    cols = _column_names(bind, "property")
    for col in ("agent_link_decided_at", "agent_link_requested_by_id", "agent_link_status"):
        if col in cols:
            op.drop_column("property", col)
