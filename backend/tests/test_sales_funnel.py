from datetime import datetime, timedelta
from pathlib import Path
import tempfile
import unittest

from fastapi.testclient import TestClient
from sqlmodel import SQLModel, Session, create_engine, select

from app.database import get_session
from app.main import app
from app.models.analytics import PropertyFunnelEvent
from app.seed import DEMO_PASSWORD, seed_data


class SalesFunnelTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        db_path = Path(self.tmp_dir.name) / "test_sales_funnel.db"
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
        res = self.client.post("/api/auth/login", json={"email": email, "password": DEMO_PASSWORD})
        self.assertEqual(res.status_code, 200, res.text)
        return {"Authorization": f"Bearer {res.json()['token']}"}

    def test_record_events_and_detail_view_tracking(self) -> None:
        # Pick one published property from search
        search_res = self.client.get("/api/properties/search?page=1&page_size=5")
        self.assertEqual(search_res.status_code, 200, search_res.text)
        prop = search_res.json()["items"][0]

        batch = self.client.post(
            "/api/analytics/events",
            json={
                "events": [
                    {
                        "property_id": prop["id"],
                        "event_type": "impression",
                        "source": "search",
                        "session_key": "test-sess-1",
                    },
                    {
                        "property_id": prop["id"],
                        "event_type": "click",
                        "source": "search",
                        "session_key": "test-sess-1",
                    },
                    {
                        "property_id": "non-existent-prop-id",
                        "event_type": "impression",
                        "source": "search",
                    },
                ]
            },
        )
        self.assertEqual(batch.status_code, 200, batch.text)
        self.assertEqual(batch.json()["recorded"], 2)

        detail = self.client.get(f"/api/properties/{prop['slug']}?increment_view=true")
        self.assertEqual(detail.status_code, 200, detail.text)

        with Session(self.engine) as session:
            rows = session.exec(
                select(PropertyFunnelEvent).where(
                    PropertyFunnelEvent.property_id == prop["id"],
                    ~PropertyFunnelEvent.id.startswith("fevt-seed-"),
                )
            ).all()
            event_types = sorted(r.event_type for r in rows)
            self.assertEqual(event_types, ["click", "impression", "view"])

    def test_admin_funnel_presets_and_custom_range_validation(self) -> None:
        admin_h = self._headers("admin@jajarent.com")

        for rng, expected_buckets in [("24h", 12), ("7d", 8), ("14d", 15), ("30d", 31)]:
            res = self.client.get(f"/api/analytics/funnel/admin?range={rng}", headers=admin_h)
            self.assertEqual(res.status_code, 200, res.text)
            body = res.json()
            self.assertEqual(body["range"], rng)
            self.assertEqual(len(body["series"]), expected_buckets)
            self.assertGreater(body["stages"]["impressions"]["count"], 0)
            self.assertGreater(body["stages"]["views"]["count"], 0)

        today = datetime.utcnow().date()
        start = (today - timedelta(days=10)).isoformat()
        end = today.isoformat()
        custom_res = self.client.get(
            f"/api/analytics/funnel/admin?range=custom&start_date={start}&end_date={end}",
            headers=admin_h,
        )
        self.assertEqual(custom_res.status_code, 200, custom_res.text)
        self.assertEqual(custom_res.json()["range"], "custom")
        self.assertEqual(custom_res.json()["start_date"], start)
        self.assertEqual(custom_res.json()["end_date"], end)

        bad_custom = self.client.get(
            f"/api/analytics/funnel/admin?range=custom&start_date={end}&end_date={start}",
            headers=admin_h,
        )
        self.assertEqual(bad_custom.status_code, 400)

    def test_studio_funnel_scoping_and_conversion_attribution(self) -> None:
        agent_h = self._headers("agent@jajarent.com")
        landlord_h = self._headers("landlord@jajarent.com")
        customer_h = self._headers("customer@jajarent.com")

        # Non-admins cannot use custom ranges
        forbidden = self.client.get("/api/analytics/funnel/studio?range=custom", headers=agent_h)
        self.assertEqual(forbidden.status_code, 403)

        # Pick an agent-owned published property not linked to landlord@jajarent.com
        landlord_me = self.client.get("/api/auth/me", headers=landlord_h).json()
        agent_props = self.client.get("/api/properties/mine?status=published", headers=agent_h).json()
        target_prop = next(
            p
            for p in agent_props
            if p.get("landlord_id") != landlord_me["id"] and p.get("created_by_id") != landlord_me["id"]
        )

        before = self.client.get("/api/analytics/funnel/studio?range=30d", headers=agent_h).json()
        landlord_before = self.client.get(
            "/api/analytics/funnel/studio?range=30d", headers=landlord_h
        ).json()

        # Record fresh events + inspection + offer on target_prop
        ev_res = self.client.post(
            "/api/analytics/events",
            json={
                "events": [
                    {"property_id": target_prop["id"], "event_type": "impression", "source": "home"},
                    {"property_id": target_prop["id"], "event_type": "click", "source": "home"},
                ]
            },
        )
        self.assertEqual(ev_res.status_code, 200)
        view_res = self.client.get(f"/api/properties/{target_prop['slug']}?increment_view=true")
        self.assertEqual(view_res.status_code, 200)

        insp_res = self.client.post(
            "/api/inspections",
            headers=customer_h,
            json={
                "property_id": target_prop["id"],
                "scheduled_at": (datetime.utcnow() + timedelta(days=3)).isoformat(),
                "mode": "in_person",
                "notes": "Funnel test viewing",
            },
        )
        self.assertEqual(insp_res.status_code, 201, insp_res.text)

        lt = target_prop["listing_type"]
        deal_type = "rental" if lt == "rent" else ("shortlet" if lt == "shortlet" else "purchase")
        offer_res = self.client.post(
            "/api/offers",
            headers=customer_h,
            json={
                "property_id": target_prop["id"],
                "deal_type": deal_type,
                "offered_amount_ngn": target_prop["price_ngn"],
                "message": "Funnel test offer",
            },
        )
        self.assertEqual(offer_res.status_code, 201, offer_res.text)

        after = self.client.get("/api/analytics/funnel/studio?range=30d", headers=agent_h).json()
        self.assertEqual(
            after["stages"]["impressions"]["count"],
            before["stages"]["impressions"]["count"] + 1,
        )
        self.assertEqual(
            after["stages"]["clicks"]["count"],
            before["stages"]["clicks"]["count"] + 1,
        )
        self.assertEqual(
            after["stages"]["views"]["count"],
            before["stages"]["views"]["count"] + 1,
        )
        self.assertEqual(
            after["stages"]["inspections"]["count"],
            before["stages"]["inspections"]["count"] + 1,
        )
        self.assertEqual(
            after["stages"]["offers"]["count"],
            before["stages"]["offers"]["count"] + 1,
        )
        self.assertEqual(
            after["stages"]["conversions"]["count"],
            before["stages"]["conversions"]["count"] + 2,
        )

        # Landlord who is not linked to target_prop should NOT see these conversions
        landlord_after = self.client.get(
            "/api/analytics/funnel/studio?range=30d", headers=landlord_h
        ).json()
        self.assertEqual(
            landlord_after["stages"]["conversions"]["count"],
            landlord_before["stages"]["conversions"]["count"],
        )
