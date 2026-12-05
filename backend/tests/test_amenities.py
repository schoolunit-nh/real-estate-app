from pathlib import Path
import tempfile
import unittest

from fastapi import HTTPException
from sqlmodel import SQLModel, Session, create_engine, select

from app.main import app
from app.models.amenity import Amenity
from app.models.property import Property
from app.models.user import User
from app.rbac import PERMISSIONS_CATALOG, ROLE_PERMISSIONS
from app.routers.amenities import (
    AmenityCreate,
    AmenityUpdate,
    create_amenity,
    delete_amenity,
    list_amenities,
    list_amenities_admin,
    update_amenity,
)
from app.routers.locations import get_locations_and_catalog
from app.security import hash_password
from app.seed import seed_data
from app.services.amenity_catalog import DEFAULT_AMENITIES, seed_amenities_if_needed
from app.services.nigeria_locations import AMENITIES_CATALOG


class AmenitiesTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        db_path = Path(self.tmp_dir.name) / "test_amenities.db"
        self.engine = create_engine(
            f"sqlite:///{db_path}",
            connect_args={"check_same_thread": False},
        )
        SQLModel.metadata.create_all(self.engine)
        with Session(self.engine) as session:
            self.admin_id = "usr-admin-test"
            admin = User(
                id=self.admin_id,
                name="Admin User",
                email="admin@test.local",
                password_hash=hash_password("secret123"),
                role="admin",
                is_active=True,
            )
            session.add(admin)
            session.commit()

    def tearDown(self) -> None:
        self.engine.dispose()
        self.tmp_dir.cleanup()

    def test_app_routes_and_rbac(self) -> None:
        paths = {route.path for route in app.routes}
        self.assertIn("/api/amenities", paths)
        self.assertIn("/api/amenities/admin", paths)
        self.assertIn("/api/amenities/{amenity_id}", paths)
        self.assertIn("/api/catalog/locations", paths)

        perm_keys = {p["key"] for p in PERMISSIONS_CATALOG}
        self.assertIn("amenities.manage", perm_keys)
        self.assertIn("amenities.manage", ROLE_PERMISSIONS["admin"])
        self.assertNotIn("amenities.manage", ROLE_PERMISSIONS["agent"])
        self.assertNotIn("amenities.manage", ROLE_PERMISSIONS["landlord"])
        self.assertNotIn("amenities.manage", ROLE_PERMISSIONS["customer"])

    def test_idempotent_seeding_matches_existing_catalog(self) -> None:
        with Session(self.engine) as session:
            first_count = seed_amenities_if_needed(session)
            second_count = seed_amenities_if_needed(session)
            self.assertEqual(first_count, len(AMENITIES_CATALOG))
            self.assertEqual(second_count, 0)

            seeded = session.exec(
                select(Amenity).order_by(Amenity.display_order.asc())
            ).all()
            self.assertEqual([a.name for a in seeded], AMENITIES_CATALOG)
            self.assertEqual(len(DEFAULT_AMENITIES), 16)

            # Deleting a seeded item must not cause re-seeding while table is non-empty.
            session.delete(seeded[0])
            session.commit()
            self.assertEqual(seed_amenities_if_needed(session), 0)

    def test_crud_uniqueness_rename_propagation_and_catalog(self) -> None:
        with Session(self.engine) as session:
            admin = session.get(User, self.admin_id)
            assert admin is not None
            seed_amenities_if_needed(session)

            prop = Property(
                id="prop-1",
                slug="prop-1-lekki",
                title="Lekki Duplex",
                state="Lagos",
                city="Lagos Island & Eti-Osa",
                area="Lekki Phase 1",
                amenities=["Swimming Pool", "24/7 Power Supply"],
                created_by_id=admin.id,
                status="published",
            )
            session.add(prop)
            session.commit()

            # Duplicate exact and case-insensitive creation fails with 409.
            with self.assertRaises(HTTPException) as exact_err:
                create_amenity(
                    AmenityCreate(name="Swimming Pool", icon="waves", category="Leisure & Lifestyle"),
                    _=admin,
                    session=session,
                )
            self.assertEqual(exact_err.exception.status_code, 409)

            with self.assertRaises(HTTPException) as ci_err:
                create_amenity(
                    AmenityCreate(name="  swimming   pool ", icon="waves", category="Leisure & Lifestyle"),
                    _=admin,
                    session=session,
                )
            self.assertEqual(ci_err.exception.status_code, 409)

            # Create custom amenity
            created = create_amenity(
                AmenityCreate(
                    name="EV Charging Station",
                    icon="zap",
                    category="Power & Utilities",
                ),
                _=admin,
                session=session,
            )
            self.assertEqual(created.name, "EV Charging Station")
            self.assertEqual(created.icon, "zap")
            self.assertEqual(created.usage_count, 0)

            # Rename an existing amenity and verify propagation to Property.amenities
            pool = session.exec(
                select(Amenity).where(Amenity.name == "Swimming Pool")
            ).one()
            updated = update_amenity(
                pool.id,
                AmenityUpdate(name="Heated Infinity Pool", icon="sparkles"),
                _=admin,
                session=session,
            )
            self.assertEqual(updated.name, "Heated Infinity Pool")
            self.assertEqual(updated.icon, "sparkles")
            self.assertEqual(updated.usage_count, 1)

            refreshed_prop = session.get(Property, "prop-1")
            self.assertIsNotNone(refreshed_prop)
            self.assertEqual(
                refreshed_prop.amenities,
                ["Heated Infinity Pool", "24/7 Power Supply"],
            )

            # Duplicate rename fails with 409
            with self.assertRaises(HTTPException) as rename_err:
                update_amenity(
                    created.id,
                    AmenityUpdate(name="heated infinity pool"),
                    _=admin,
                    session=session,
                )
            self.assertEqual(rename_err.exception.status_code, 409)

            # Hide an amenity and verify public vs admin endpoints and catalog payload
            update_amenity(
                created.id,
                AmenityUpdate(is_active=False),
                _=admin,
                session=session,
            )
            public_items = list_amenities(session=session)
            admin_items = list_amenities_admin(_=admin, session=session)
            self.assertNotIn("EV Charging Station", [a.name for a in public_items])
            self.assertIn("EV Charging Station", [a.name for a in admin_items])

            catalog = get_locations_and_catalog(session=session)
            self.assertIn("Heated Infinity Pool", catalog["amenities"])
            self.assertNotIn("EV Charging Station", catalog["amenities"])
            catalog_items_by_name = {i["name"]: i for i in catalog["amenity_items"]}
            self.assertEqual(catalog_items_by_name["Heated Infinity Pool"]["icon"], "sparkles")
            self.assertFalse(catalog_items_by_name["EV Charging Station"]["is_active"])

            # Delete amenity returns affected_properties count
            deleted = delete_amenity(pool.id, _=admin, session=session)
            self.assertTrue(deleted["deleted"])
            self.assertEqual(deleted["affected_properties"], 1)

    def test_seed_data_populates_amenities_once(self) -> None:
        with Session(self.engine) as session:
            res1 = seed_data(session)
            res2 = seed_data(session)
            self.assertEqual(res1["amenities_added"], 16)
            self.assertEqual(res2["amenities_added"], 0)
