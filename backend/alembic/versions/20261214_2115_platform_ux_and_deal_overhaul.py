"""platform_ux_and_deal_overhaul

Revision ID: b9c4d3e2f1a0
Revises: a8b3c2d1e4f5
Create Date: 2026-12-14 21:15:00+00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b9c4d3e2f1a0"
down_revision: Union[str, Sequence[str], None] = "a8b3c2d1e4f5"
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

    # Property columns
    _add_col_if_missing(bind, "property", sa.Column("agency_fee_mode", sa.String(), nullable=False, server_default="percent"))
    _add_col_if_missing(bind, "property", sa.Column("agency_fee_pct", sa.Float(), nullable=True))
    _add_col_if_missing(bind, "property", sa.Column("legal_fee_mode", sa.String(), nullable=False, server_default="percent"))
    _add_col_if_missing(bind, "property", sa.Column("legal_fee_pct", sa.Float(), nullable=True))
    _add_col_if_missing(bind, "property", sa.Column("caution_fee_mode", sa.String(), nullable=False, server_default="fixed"))
    _add_col_if_missing(bind, "property", sa.Column("caution_fee_pct", sa.Float(), nullable=True))
    _add_col_if_missing(bind, "property", sa.Column("service_charge_mode", sa.String(), nullable=False, server_default="fixed"))
    _add_col_if_missing(bind, "property", sa.Column("service_charge_pct", sa.Float(), nullable=True))
    _add_col_if_missing(bind, "property", sa.Column("inspection_mode", sa.String(), nullable=False, server_default="optional"))
    _add_col_if_missing(bind, "property", sa.Column("landlord_link_status", sa.String(), nullable=False, server_default="none"))
    _add_col_if_missing(bind, "property", sa.Column("landlord_mandate_url", sa.String(), nullable=True))
    _add_col_if_missing(bind, "property", sa.Column("landlord_link_requested_by_id", sa.String(), nullable=True))
    _add_col_if_missing(bind, "property", sa.Column("landlord_link_decided_at", sa.DateTime(), nullable=True))
    _add_col_if_missing(bind, "property", sa.Column("has_pending_edit", sa.Boolean(), nullable=False, server_default=sa.text("0")))
    _add_col_if_missing(bind, "property", sa.Column("pending_edit_json", sa.JSON(), nullable=True))
    _add_col_if_missing(bind, "property", sa.Column("draft_expires_at", sa.DateTime(), nullable=True))

    _add_idx_if_missing(bind, "property", "ix_property_landlord_link_status", ["landlord_link_status"])
    _add_idx_if_missing(bind, "property", "ix_property_has_pending_edit", ["has_pending_edit"])

    # Backfill existing linked landlords as approved so seeded/legacy listings keep working
    bind.execute(
        sa.text(
            "UPDATE property SET landlord_link_status = 'approved' "
            "WHERE landlord_id IS NOT NULL AND landlord_link_status = 'none'"
        )
    )

    # Offer columns
    _add_col_if_missing(bind, "offer", sa.Column("counter_amount_ngn", sa.Integer(), nullable=True))
    _add_col_if_missing(bind, "offer", sa.Column("counter_by_id", sa.String(), nullable=True))
    _add_col_if_missing(bind, "offer", sa.Column("counter_message", sa.String(), nullable=False, server_default=""))
    _add_col_if_missing(bind, "offer", sa.Column("counter_at", sa.DateTime(), nullable=True))
    _add_col_if_missing(bind, "offer", sa.Column("partner_confirmed_receipt", sa.Boolean(), nullable=False, server_default=sa.text("0")))
    _add_col_if_missing(bind, "offer", sa.Column("partner_confirmed_receipt_at", sa.DateTime(), nullable=True))
    _add_col_if_missing(bind, "offer", sa.Column("proof_revision_note", sa.String(), nullable=False, server_default=""))

    # Transaction columns
    _add_col_if_missing(bind, "transaction", sa.Column("proof_url", sa.String(), nullable=True))

    # Inspection columns
    _add_col_if_missing(bind, "inspection", sa.Column("proposed_scheduled_at", sa.DateTime(), nullable=True))
    _add_col_if_missing(bind, "inspection", sa.Column("proposed_by_role", sa.String(), nullable=True))
    _add_col_if_missing(bind, "inspection", sa.Column("proposal_note", sa.String(), nullable=False, server_default=""))
    _add_col_if_missing(bind, "inspection", sa.Column("customer_confirmed_at", sa.DateTime(), nullable=True))
    _add_col_if_missing(bind, "inspection", sa.Column("host_confirmed_at", sa.DateTime(), nullable=True))

    # User columns
    _add_col_if_missing(bind, "user", sa.Column("notify_email", sa.Boolean(), nullable=False, server_default=sa.text("1")))
    _add_col_if_missing(bind, "user", sa.Column("notify_push", sa.Boolean(), nullable=False, server_default=sa.text("1")))
    _add_col_if_missing(bind, "user", sa.Column("notify_deals", sa.Boolean(), nullable=False, server_default=sa.text("1")))
    _add_col_if_missing(bind, "user", sa.Column("notify_inspections", sa.Boolean(), nullable=False, server_default=sa.text("1")))
    _add_col_if_missing(bind, "user", sa.Column("notify_marketing", sa.Boolean(), nullable=False, server_default=sa.text("0")))

    # KYC columns
    _add_col_if_missing(bind, "advertiserkycsubmission", sa.Column("nin_verified_by_provider", sa.Boolean(), nullable=False, server_default=sa.text("0")))


def downgrade() -> None:
    pass
