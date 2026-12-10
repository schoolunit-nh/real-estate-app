from collections import Counter
from pathlib import Path
import tempfile
import unittest

from fastapi.testclient import TestClient
from sqlmodel import SQLModel, Session, create_engine, select

from app.database import get_session
from app.main import app
from app.models.customer_features import SavedProperty, SearchAlert, UserSearchHistory
from app.models.deal import Inspection
from app.models.ops import OpsReviewCase
from app.models.property import Property
from app.models.review import Review, ReviewDispute
from app.models.user import User
from app.seed import CATALOG_SPECS, DEMO_PASSWORD, seed_data
from app.services.nigeria_locations import NIGERIA_LOCATIONS


class SeedAndRecommendationsTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        db_path = Path(self.tmp_dir.name) / "test_seed_recs.db"
        self.engine = create_engine(
            f"sqlite:///{db_path}",
            connect_args={"check_same_thread": False},
        )
        SQLModel.metadata.create_all(self.engine)
        with Session(self.engine) as session:
            seed_data(session)

        def override_session():
            with Session(self.engine) as session:
                yield session

        app.dependency_overrides[get_session] = override_session
        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        self.engine.dispose()
        self.tmp_dir.cleanup()

    def _headers(self, email: str) -> dict:
        res = self.client.post(
            "/api/auth/login",
            json={"email": email, "password": DEMO_PASSWORD},
        )
        self.assertEqual(res.status_code, 200, res.text)
        return {"Authorization": f"Bearer {res.json()['token']}"}

    def test_catalog_coverage_price_bands_and_geography(self) -> None:
        self.assertEqual(len(CATALOG_SPECS), 200)

        with Session(self.engine) as session:
            all_props = session.exec(select(Property)).all()
            cat_props = [p for p in all_props if p.id.startswith("prop-cat-")]

        self.assertEqual(len(cat_props), 200)
        self.assertEqual(len(all_props), 213)
        self.assertEqual(len({p.slug for p in all_props}), len(all_props))

        # Every catalog property strictly in Ã¢â€šÂ¦300k Ã¢â‚¬â€œ Ã¢â€šÂ¦50M with valid coordinates & gallery
        for p in cat_props:
            self.assertGreaterEqual(p.price_ngn, 300_000)
            self.assertLessEqual(p.price_ngn, 50_000_000)
            self.assertIsNotNone(p.latitude)
            self.assertIsNotNone(p.longitude)
            self.assertGreaterEqual(len(p.gallery), 3)
            self.assertEqual(len(p.images), len(p.gallery))

        self.assertEqual(min(p.price_ngn for p in cat_props), 300_000)
        self.assertEqual(max(p.price_ngn for p in cat_props), 50_000_000)

        # Verify all 6 price bands are meaningfully populated
        bands = {
            "300k-1M": sum(1 for p in cat_props if 300_000 <= p.price_ngn <= 1_000_000),
            "1M-3M": sum(1 for p in cat_props if 1_000_000 < p.price_ngn <= 3_000_000),
            "3M-8M": sum(1 for p in cat_props if 3_000_000 < p.price_ngn <= 8_000_000),
            "8M-18M": sum(1 for p in cat_props if 8_000_000 < p.price_ngn <= 18_000_000),
            "18M-35M": sum(1 for p in cat_props if 18_000_000 < p.price_ngn <= 35_000_000),
            "35M-50M": sum(1 for p in cat_props if 35_000_000 < p.price_ngn <= 50_000_000),
        }
        for band_name, cnt in bands.items():
            self.assertGreaterEqual(cnt, 20, f"Band {band_name} too small: {cnt}")

        # Verify all 7 states, all 45 areas, and all 6 listing types are covered
        expected_areas = {
            area
            for st in NIGERIA_LOCATIONS
            for ct in st["cities"]
            for area in ct["areas"]
        }
        seeded_areas = {p.area for p in cat_props}
        self.assertEqual(seeded_areas, expected_areas)

        listing_types = {p.listing_type for p in cat_props}
        self.assertEqual(
            listing_types,
            {"buy", "rent", "shortlet", "land", "off_plan", "commercial"},
        )

    def test_seed_data_is_idempotent(self) -> None:
        models_to_check = [
            User,
            Property,
            Inspection,
            Review,
            ReviewDispute,
            OpsReviewCase,
            SavedProperty,
            SearchAlert,
            UserSearchHistory,
        ]
        with Session(self.engine) as session:
            before = {m.__name__: len(session.exec(select(m)).all()) for m in models_to_check}
            second_summary = seed_data(session)
            after = {m.__name__: len(session.exec(select(m)).all()) for m in models_to_check}

        self.assertEqual(before, after)
        self.assertEqual(second_summary["users_added"], 0)
        self.assertEqual(second_summary["catalog_properties_added"], 0)
        self.assertEqual(second_summary["reviews_and_ops"]["reviews"], 0)

    def test_seeded_reviews_moderation_disputes_and_ops(self) -> None:
        with Session(self.engine) as session:
            reviews = session.exec(select(Review)).all()
            status_counts = Counter(r.moderation_status for r in reviews)
            reviewed_props = {r.property_id for r in reviews}

        self.assertEqual(len(reviews), 240)
        self.assertEqual(status_counts["published"], 220)
        self.assertEqual(status_counts["pending_moderation"], 10)
        self.assertEqual(status_counts["held"], 6)
        self.assertEqual(status_counts["removed"], 4)
        self.assertGreaterEqual(len(reviewed_props), 115)

        # Public property reviews endpoint returns published reviews & rating average
        ikoyi_revs = self.client.get("/api/reviews/property/prop-ikoyi-1")
        self.assertEqual(ikoyi_revs.status_code, 200)
        self.assertEqual(ikoyi_revs.json()["total_reviews"], 3)
        self.assertIsNotNone(ikoyi_revs.json()["average_rating"])

        # Agent reviews endpoint differentiates high-rated vs low-rated agents
        agent3_revs = self.client.get("/api/reviews/agent/u-agent-3").json()
        agent6_revs = self.client.get("/api/reviews/agent/u-agent-6").json()
        self.assertGreaterEqual(agent3_revs["average_rating"], 4.0)
        self.assertLessEqual(agent6_revs["average_rating"], 3.2)

        # Admin moderation queue exposes pending_moderation + held items
        admin_h = self._headers("admin@jajarent.com")
        queue = self.client.get("/api/reviews/admin/queue", headers=admin_h)
        self.assertEqual(queue.status_code, 200)
        q_statuses = Counter(item["moderation_status"] for item in queue.json())
        self.assertEqual(q_statuses["pending_moderation"], 10)
        self.assertEqual(q_statuses["held"], 6)

        # Admin ops queue exposes open review_dispute and low_rating_trend cases
        cases = self.client.get("/api/ops/cases", headers=admin_h)
        self.assertEqual(cases.status_code, 200)
        open_triggers = {
            (c["trigger_type"], c["status"], c["agent_id"]) for c in cases.json()
        }
        self.assertIn(("low_rating_trend", "open", "u-agent-6"), open_triggers)
        self.assertIn(("review_dispute", "open", "u-agent-5"), open_triggers)
        self.assertIn(("review_dispute", "open", "u-agent-6"), open_triggers)

    def test_recommendation_system_across_all_personas_and_price_tiers(self) -> None:
        persona_expectations = [
            ("tolu.balogun@jajarent.com", "recent_search", "Yaba", "Lagos"),
            ("halima.yusuf@jajarent.com", "recent_search", "Gwarinpa", "Abuja (FCT)"),
            ("kelechi.nwachukwu@jajarent.com", "recent_search", "Lekki Phase 1", "Lagos"),
            ("funmi.adebayo@jajarent.com", "saved_listings", "Surulere", "Lagos"),
            ("tamuno.briggs@jajarent.com", "saved_listings", "Old GRA", "Rivers"),
            ("yetunde.salami@jajarent.com", "search_alerts", "Ajah", "Lagos"),
            ("babatunde.lawal@jajarent.com", "search_alerts", "Bodija", "Oyo"),
            ("chiamaka.obi@jajarent.com", "past_activity", "Independence Layout", "Enugu"),
            ("musa.garba@jajarent.com", "profile", "Nassarawa GRA", "Kano"),
            ("olumide.akindele@jajarent.com", "profile", "Ibara GRA", "Ogun"),
            ("ruth.danladi@jajarent.com", "profile", "Jabi", "Abuja (FCT)"),
            ("adeola.fashola@jajarent.com", "profile", "Ikeja GRA", "Lagos"),
        ]

        for email, exp_source, exp_area, exp_state in persona_expectations:
            headers = self._headers(email)
            res = self.client.get("/api/properties/recommendations", headers=headers)
            self.assertEqual(res.status_code, 200, f"{email}: {res.text}")
            body = res.json()
            self.assertEqual(body["inferred_location"]["source"], exp_source, email)
            self.assertEqual(body["inferred_location"]["area"], exp_area, email)
            self.assertEqual(body["inferred_location"]["state"], exp_state, email)
            self.assertGreaterEqual(len(body["recommended"]), 4, email)
            self.assertEqual(body["recommended"][0]["area"], exp_area, email)

        # Geolocation inference (near Port Harcourt Old GRA)
        geo = self.client.get(
            "/api/properties/recommendations",
            params={"lat": 4.7923, "lng": 7.0056},
        )
        self.assertEqual(geo.status_code, 200)
        self.assertEqual(geo.json()["inferred_location"]["source"], "geolocation")
        self.assertEqual(geo.json()["inferred_location"]["area"], "Old GRA")

        # Price-range search across Ã¢â€šÂ¦300kÃ¢â‚¬â€œÃ¢â€šÂ¦50M tiers returns populated inventory
        for lo, hi in [
            (300_000, 1_000_000),
            (1_000_000, 5_000_000),
            (5_000_000, 20_000_000),
            (20_000_000, 50_000_000),
        ]:
            s_res = self.client.get(
                "/api/properties/search",
                params={"min_price": lo, "max_price": hi},
            )
            self.assertEqual(s_res.status_code, 200)
            items = s_res.json()["items"]
            self.assertGreaterEqual(len(items), 15, f"Range {lo}-{hi} returned {len(items)}")
            self.assertTrue(all(lo <= item["price_ngn"] <= hi for item in items))


if __name__ == "__main__":
    unittest.main()
