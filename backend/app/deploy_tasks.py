import argparse
from typing import Optional, Sequence

from sqlmodel import Session

from .database import create_db_and_tables, engine
from .services.amenity_catalog import seed_amenities_if_needed
from .services.nigeria_dataset import seed_locations_if_needed
from .services.notifications import send_transactional_email


def init_tables() -> None:
    """Create missing SQLModel base tables on fresh databases without altering existing ones."""
    create_db_and_tables()


def seed_reference() -> None:
    """Idempotently seed reference catalog data (never seeds demo user accounts)."""
    with Session(engine) as session:
        seed_locations_if_needed(session)
        seed_amenities_if_needed(session)


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Idempotent cPanel deployment database & ops tasks.")
    parser.add_argument(
        "--init-tables",
        action="store_true",
        help="Create missing SQLModel tables (safe on empty databases).",
    )
    parser.add_argument(
        "--seed-reference",
        action="store_true",
        help="Seed Nigeria locations and amenities reference data if empty.",
    )
    parser.add_argument(
        "--test-email",
        default=None,
        help="Send a single test email using the configured SMTP/Resend provider.",
    )
    args = parser.parse_args(argv)

    if args.test_email and not args.init_tables and not args.seed_reference:
        channel, status, response = send_transactional_email(
            args.test_email,
            "JajaRent SMTP Test",
            "Your JajaRent cPanel email configuration is working.",
        )
        print(f"channel={channel} status={status} response={response}")
        return 0 if status == "sent" else 1

    run_both = not args.init_tables and not args.seed_reference
    if run_both or args.init_tables:
        init_tables()
    if run_both or args.seed_reference:
        seed_reference()
    if args.test_email:
        channel, status, response = send_transactional_email(
            args.test_email,
            "JajaRent SMTP Test",
            "Your JajaRent cPanel email configuration is working.",
        )
        print(f"channel={channel} status={status} response={response}")
        return 0 if status == "sent" else 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
