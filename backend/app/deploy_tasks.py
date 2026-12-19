import argparse
from typing import Optional, Sequence

from sqlmodel import Session

from .database import create_db_and_tables, engine
from .services.amenity_catalog import seed_amenities_if_needed
from .services.nigeria_dataset import seed_locations_if_needed


def init_tables() -> None:
    """Create missing SQLModel base tables on fresh databases without altering existing ones."""
    create_db_and_tables()


def seed_reference() -> None:
    """Idempotently seed reference catalog data (never seeds demo user accounts)."""
    with Session(engine) as session:
        seed_locations_if_needed(session)
        seed_amenities_if_needed(session)


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Idempotent cPanel deployment database tasks.")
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
    args = parser.parse_args(argv)

    run_both = not args.init_tables and not args.seed_reference
    if run_both or args.init_tables:
        init_tables()
    if run_both or args.seed_reference:
        seed_reference()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
