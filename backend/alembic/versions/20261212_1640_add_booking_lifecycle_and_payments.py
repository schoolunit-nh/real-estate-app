"""add_booking_lifecycle_and_payments

Revision ID: a8b3c2d1e4f5
Revises: 4167401c47ed
Create Date: 2026-12-12 16:40:00+00:00

"""
from datetime import datetime, timedelta
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "a8b3c2d1e4f5"
down_revision: Union[str, Sequence[str], None] = "4167401c47ed"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _table_names(bind) -> set[str]:
    return set(sa.inspect(bind).get_table_names())


def _column_names(bind, table_name: str) -> set[str]:
    return {c["name"] for c in sa.inspect(bind).get_columns(table_name)}


def _index_names(bind, table_name: str) -> set[str]:
    return {ix["name"] for ix in sa.inspect(bind).get_indexes(table_name) if ix.get("name")}


def _parse_dt(val) -> datetime:
    if isinstance(val, datetime):
        return val.replace(tzinfo=None)
    if isinstance(val, str):
        cleaned = val.replace("Z", "+00:00")
        try:
            return datetime.fromisoformat(cleaned).replace(tzinfo=None)
        except ValueError:
            pass
    return datetime.utcnow()


def upgrade() -> None:
    bind = op.get_bind()
    tables = _table_names(bind)

    # 1. Create normalized Payment table
    if "payment" not in tables:
        op.create_table(
            "payment",
            sa.Column("id", sa.String(), nullable=False),
            sa.Column("provider", sa.String(), nullable=False, server_default="paystack"),
            sa.Column("purpose", sa.String(), nullable=False, server_default="inspection_booking"),
            sa.Column("reference", sa.String(), nullable=False),
            sa.Column("provider_transaction_id", sa.String(), nullable=True),
            sa.Column("booking_id", sa.String(), nullable=True),
            sa.Column("property_id", sa.String(), nullable=True),
            sa.Column("payer_id", sa.String(), nullable=False),
            sa.Column("amount_ngn", sa.Integer(), nullable=False),
            sa.Column("amount_kobo", sa.Integer(), nullable=False),
            sa.Column("currency", sa.String(), nullable=False, server_default="NGN"),
            sa.Column("authorization_url", sa.String(), nullable=True),
            sa.Column("access_code", sa.String(), nullable=True),
            sa.Column("status", sa.String(), nullable=False, server_default="initialized"),
            sa.Column("channel", sa.String(), nullable=True),
            sa.Column("gateway_response", sa.String(), nullable=False, server_default=""),
            sa.Column("verified_at", sa.DateTime(), nullable=True),
            sa.Column("paid_at", sa.DateTime(), nullable=True),
            sa.Column("transition_applied_at", sa.DateTime(), nullable=True),
            sa.Column("reconciliation_status", sa.String(), nullable=False, server_default="none"),
            sa.Column("reconciliation_reason", sa.String(), nullable=False, server_default=""),
            sa.Column("reconciled_by_id", sa.String(), nullable=True),
            sa.Column("reconciled_at", sa.DateTime(), nullable=True),
            sa.Column("reconciliation_notes", sa.String(), nullable=False, server_default=""),
            sa.Column("metadata_json", sa.JSON(), nullable=True),
            sa.Column("provider_payload_json", sa.JSON(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.ForeignKeyConstraint(["payer_id"], ["user.id"]),
            sa.ForeignKeyConstraint(["property_id"], ["property.id"]),
            sa.ForeignKeyConstraint(["reconciled_by_id"], ["user.id"]),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_payment_provider", "payment", ["provider"], unique=False)
        op.create_index("ix_payment_purpose", "payment", ["purpose"], unique=False)
        op.create_index("ix_payment_reference", "payment", ["reference"], unique=True)
        op.create_index("ix_payment_provider_transaction_id", "payment", ["provider_transaction_id"], unique=True)
        op.create_index("ix_payment_booking_id", "payment", ["booking_id"], unique=False)
        op.create_index("ix_payment_property_id", "payment", ["property_id"], unique=False)
        op.create_index("ix_payment_payer_id", "payment", ["payer_id"], unique=False)
        op.create_index("ix_payment_status", "payment", ["status"], unique=False)
        op.create_index("ix_payment_reconciliation_status", "payment", ["reconciliation_status"], unique=False)

    # 2. Create PaystackWebhookEvent table
    if "paystackwebhookevent" not in tables:
        op.create_table(
            "paystackwebhookevent",
            sa.Column("id", sa.String(), nullable=False),
            sa.Column("provider", sa.String(), nullable=False, server_default="paystack"),
            sa.Column("event_type", sa.String(), nullable=False),
            sa.Column("provider_event_id", sa.String(), nullable=True),
            sa.Column("reference", sa.String(), nullable=False, server_default=""),
            sa.Column("dedupe_key", sa.String(), nullable=False),
            sa.Column("payment_id", sa.String(), nullable=True),
            sa.Column("processing_status", sa.String(), nullable=False, server_default="received"),
            sa.Column("processing_note", sa.String(), nullable=False, server_default=""),
            sa.Column("payload_json", sa.JSON(), nullable=True),
            sa.Column("received_at", sa.DateTime(), nullable=False),
            sa.Column("processed_at", sa.DateTime(), nullable=True),
            sa.ForeignKeyConstraint(["payment_id"], ["payment.id"]),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_paystackwebhookevent_event_type", "paystackwebhookevent", ["event_type"], unique=False)
        op.create_index("ix_paystackwebhookevent_provider_event_id", "paystackwebhookevent", ["provider_event_id"], unique=False)
        op.create_index("ix_paystackwebhookevent_reference", "paystackwebhookevent", ["reference"], unique=False)
        op.create_index("ix_paystackwebhookevent_dedupe_key", "paystackwebhookevent", ["dedupe_key"], unique=True)
        op.create_index("ix_paystackwebhookevent_payment_id", "paystackwebhookevent", ["payment_id"], unique=False)
        op.create_index("ix_paystackwebhookevent_processing_status", "paystackwebhookevent", ["processing_status"], unique=False)

    # 3. Extend Property with inspection_fee_ngn
    if "property" in tables:
        prop_cols = _column_names(bind, "property")
        if "inspection_fee_ngn" not in prop_cols:
            with op.batch_alter_table("property") as batch_op:
                batch_op.add_column(
                    sa.Column("inspection_fee_ngn", sa.Integer(), nullable=False, server_default="0")
                )

    # 4. Extend OpsSettings with booking deadline & fee defaults
    if "opssettings" in tables:
        ops_cols = _column_names(bind, "opssettings")
        with op.batch_alter_table("opssettings") as batch_op:
            if "booking_response_window_hours" not in ops_cols:
                batch_op.add_column(
                    sa.Column("booking_response_window_hours", sa.Integer(), nullable=False, server_default="24")
                )
            if "booking_payment_window_hours" not in ops_cols:
                batch_op.add_column(
                    sa.Column("booking_payment_window_hours", sa.Integer(), nullable=False, server_default="24")
                )
            if "booking_platform_fee_ngn" not in ops_cols:
                batch_op.add_column(
                    sa.Column("booking_platform_fee_ngn", sa.Integer(), nullable=False, server_default="0")
                )

    # 5. Extend Inspection with deadlines, fee snapshot, payment link & reconciliation flag
    if "inspection" in tables:
        insp_cols = _column_names(bind, "inspection")
        insp_indexes = _index_names(bind, "inspection")
        with op.batch_alter_table("inspection") as batch_op:
            if "response_deadline" not in insp_cols:
                batch_op.add_column(sa.Column("response_deadline", sa.DateTime(), nullable=True))
            if "accepted_at" not in insp_cols:
                batch_op.add_column(sa.Column("accepted_at", sa.DateTime(), nullable=True))
            if "payment_deadline" not in insp_cols:
                batch_op.add_column(sa.Column("payment_deadline", sa.DateTime(), nullable=True))
            if "paid_at" not in insp_cols:
                batch_op.add_column(sa.Column("paid_at", sa.DateTime(), nullable=True))
            if "expired_at" not in insp_cols:
                batch_op.add_column(sa.Column("expired_at", sa.DateTime(), nullable=True))
            if "expired_reason" not in insp_cols:
                batch_op.add_column(sa.Column("expired_reason", sa.String(), nullable=True))
            if "declined_at" not in insp_cols:
                batch_op.add_column(sa.Column("declined_at", sa.DateTime(), nullable=True))
            if "decline_reason" not in insp_cols:
                batch_op.add_column(sa.Column("decline_reason", sa.String(), nullable=False, server_default=""))
            if "inspection_fee_ngn" not in insp_cols:
                batch_op.add_column(sa.Column("inspection_fee_ngn", sa.Integer(), nullable=False, server_default="0"))
            if "platform_fee_ngn" not in insp_cols:
                batch_op.add_column(sa.Column("platform_fee_ngn", sa.Integer(), nullable=False, server_default="0"))
            if "total_fee_ngn" not in insp_cols:
                batch_op.add_column(sa.Column("total_fee_ngn", sa.Integer(), nullable=False, server_default="0"))
            if "fee_currency" not in insp_cols:
                batch_op.add_column(sa.Column("fee_currency", sa.String(), nullable=False, server_default="NGN"))
            if "fee_snapshot_json" not in insp_cols:
                batch_op.add_column(sa.Column("fee_snapshot_json", sa.JSON(), nullable=True))
            if "payment_id" not in insp_cols:
                batch_op.add_column(sa.Column("payment_id", sa.String(), nullable=True))
                batch_op.create_foreign_key("fk_inspection_payment_id", "payment", ["payment_id"], ["id"])
            if "payment_reference" not in insp_cols:
                batch_op.add_column(sa.Column("payment_reference", sa.String(), nullable=True))
            if "needs_reconciliation" not in insp_cols:
                batch_op.add_column(
                    sa.Column("needs_reconciliation", sa.Boolean(), nullable=False, server_default=sa.false())
                )
            if "updated_at" not in insp_cols:
                batch_op.add_column(sa.Column("updated_at", sa.DateTime(), nullable=True))

            for idx_name, cols in [
                ("ix_inspection_response_deadline", ["response_deadline"]),
                ("ix_inspection_payment_deadline", ["payment_deadline"]),
                ("ix_inspection_payment_id", ["payment_id"]),
                ("ix_inspection_payment_reference", ["payment_reference"]),
                ("ix_inspection_needs_reconciliation", ["needs_reconciliation"]),
            ]:
                if idx_name not in insp_indexes:
                    batch_op.create_index(idx_name, cols, unique=False)

        # Data migration: convert legacy 'requested' rows to 'pending_advertiser' and backfill deadlines
        bind.execute(sa.text("UPDATE inspection SET status = 'pending_advertiser' WHERE status = 'requested'"))
        bind.execute(sa.text("UPDATE inspection SET updated_at = created_at WHERE updated_at IS NULL"))
        pending_rows = bind.execute(
            sa.text(
                "SELECT id, created_at, scheduled_at FROM inspection "
                "WHERE status = 'pending_advertiser' AND response_deadline IS NULL"
            )
        ).fetchall()
        for row_id, created_at, scheduled_at in pending_rows:
            created_dt = _parse_dt(created_at)
            sched_dt = _parse_dt(scheduled_at)
            deadline = min(created_dt + timedelta(hours=24), sched_dt)
            bind.execute(
                sa.text("UPDATE inspection SET response_deadline = :dl WHERE id = :id"),
                {"dl": deadline, "id": row_id},
            )


def downgrade() -> None:
    bind = op.get_bind()
    tables = _table_names(bind)

    if "inspection" in tables:
        bind.execute(sa.text("UPDATE inspection SET status = 'requested' WHERE status = 'pending_advertiser'"))
        insp_cols = _column_names(bind, "inspection")
        insp_indexes = _index_names(bind, "inspection")
        with op.batch_alter_table("inspection") as batch_op:
            for idx_name in [
                "ix_inspection_needs_reconciliation",
                "ix_inspection_payment_reference",
                "ix_inspection_payment_id",
                "ix_inspection_payment_deadline",
                "ix_inspection_response_deadline",
            ]:
                if idx_name in insp_indexes:
                    batch_op.drop_index(idx_name)
            for col in [
                "updated_at",
                "needs_reconciliation",
                "payment_reference",
                "payment_id",
                "fee_snapshot_json",
                "fee_currency",
                "total_fee_ngn",
                "platform_fee_ngn",
                "inspection_fee_ngn",
                "decline_reason",
                "declined_at",
                "expired_reason",
                "expired_at",
                "paid_at",
                "payment_deadline",
                "accepted_at",
                "response_deadline",
            ]:
                if col in insp_cols:
                    batch_op.drop_column(col)

    if "opssettings" in tables:
        ops_cols = _column_names(bind, "opssettings")
        with op.batch_alter_table("opssettings") as batch_op:
            for col in [
                "booking_platform_fee_ngn",
                "booking_payment_window_hours",
                "booking_response_window_hours",
            ]:
                if col in ops_cols:
                    batch_op.drop_column(col)

    if "property" in tables:
        prop_cols = _column_names(bind, "property")
        if "inspection_fee_ngn" in prop_cols:
            with op.batch_alter_table("property") as batch_op:
                batch_op.drop_column("inspection_fee_ngn")

    if "paystackwebhookevent" in tables:
        op.drop_table("paystackwebhookevent")
    if "payment" in tables:
        op.drop_table("payment")
