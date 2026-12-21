import argparse
import getpass
import os
from typing import Optional, Sequence, Tuple

from sqlmodel import Session, select

from .database import create_db_and_tables, engine
from .models.user import User
from .security import hash_password, new_id
from .services.amenity_catalog import seed_amenities_if_needed
from .services.nigeria_dataset import seed_locations_if_needed
from .services.notifications import send_transactional_email

MIN_ADMIN_PASSWORD_LENGTH = 8


def init_tables() -> None:
    """Create missing SQLModel base tables on fresh databases without altering existing ones."""
    create_db_and_tables()


def seed_reference() -> None:
    """Idempotently seed reference catalog data (never seeds demo user accounts)."""
    with Session(engine) as session:
        seed_locations_if_needed(session)
        seed_amenities_if_needed(session)


def create_or_promote_admin(
    *,
    email: str,
    name: str,
    password: str,
    phone: str = "",
) -> Tuple[str, User]:
    """Create a new admin user or promote/reset an existing user to admin."""
    clean_email = (email or "").strip().lower()
    clean_name = (name or "").strip()
    clean_phone = (phone or "").strip()

    if not clean_email or "@" not in clean_email or "." not in clean_email.split("@", 1)[-1]:
        raise ValueError("Please provide a valid admin email address.")
    if not clean_name:
        raise ValueError("Please provide the admin's full name.")
    if len(password or "") < MIN_ADMIN_PASSWORD_LENGTH:
        raise ValueError(
            f"Admin password must be at least {MIN_ADMIN_PASSWORD_LENGTH} characters."
        )

    with Session(engine) as session:
        existing = session.exec(
            select(User).where(User.email.ilike(clean_email))
        ).first()
        if existing:
            existing.name = clean_name
            if clean_phone:
                existing.phone = clean_phone
            existing.role = "admin"
            existing.password_hash = hash_password(password)
            existing.is_verified_partner = True
            existing.is_active = True
            existing.is_suspended = False
            session.add(existing)
            session.commit()
            session.refresh(existing)
            return ("updated", existing)

        user = User(
            id=new_id(),
            name=clean_name,
            email=clean_email,
            phone=clean_phone,
            role="admin",
            password_hash=hash_password(password),
            is_verified_partner=True,
            is_active=True,
            is_suspended=False,
        )
        session.add(user)
        session.commit()
        session.refresh(user)
        return ("created", user)


def _run_create_admin_cli(
    email: Optional[str],
    name: Optional[str],
    phone: Optional[str],
) -> int:
    resolved_email = (email or input("Admin email: ")).strip()
    resolved_name = (name or input("Admin full name: ")).strip()
    resolved_phone = (
        phone if phone is not None else input("Admin phone (optional, press Enter to skip): ")
    ).strip()

    env_password = os.environ.get("JAJARENT_ADMIN_PASSWORD")
    if env_password is not None:
        password = env_password
    else:
        password = getpass.getpass("Admin password (min 8 chars): ")
        confirm = getpass.getpass("Confirm admin password: ")
        if password != confirm:
            print("Error: passwords do not match.")
            return 1

    try:
        action, user = create_or_promote_admin(
            email=resolved_email,
            name=resolved_name,
            password=password,
            phone=resolved_phone,
        )
    except ValueError as exc:
        print(f"Error: {exc}")
        return 1

    print(f"Admin account {action}: id={user.id} email={user.email} role={user.role}")
    return 0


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
        "--create-admin",
        action="store_true",
        help="Interactively create a production admin account (or promote an existing user).",
    )
    parser.add_argument("--email", default=None, help="Admin email (used with --create-admin).")
    parser.add_argument("--name", default=None, help="Admin full name (used with --create-admin).")
    parser.add_argument("--phone", default=None, help="Admin phone (used with --create-admin).")
    parser.add_argument(
        "--test-email",
        default=None,
        help="Send a single test email using the configured SMTP/Resend provider.",
    )
    args = parser.parse_args(argv)

    standalone_op = (args.test_email or args.create_admin) and not args.init_tables and not args.seed_reference

    if not standalone_op:
        run_both = not args.init_tables and not args.seed_reference
        if run_both or args.init_tables:
            init_tables()
        if run_both or args.seed_reference:
            seed_reference()

    if args.create_admin:
        rc = _run_create_admin_cli(args.email, args.name, args.phone)
        if rc != 0:
            return rc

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
