from pathlib import Path
import tempfile
import unittest

from fastapi.testclient import TestClient
from sqlmodel import SQLModel, Session, create_engine

from app.database import get_session
from app.main import app
from app.seed import DEMO_PASSWORD, seed_data


class ReviewItemsTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        db_path = Path(self.tmp_dir.name) / "test_review_items.db"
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

    def _login(self, email: str) -> dict:
        res = self.client.post(
            "/api/auth/login",
            json={"email": email, "password": DEMO_PASSWORD},
        )
        self.assertEqual(res.status_code, 200, res.text)
        return res.json()

    def test_approve_does_not_auto_verify_title_and_admin_can_suspend_restore(self) -> None:
        agent_token = self._login("agent@jajarent.com")["token"]
        admin_token = self._login("admin@jajarent.com")["token"]

        created = self.client.post(
            "/api/properties",
            headers={"Authorization": f"Bearer {agent_token}"},
            json={
                "title": "Victoria Island Test Flat",
                "listing_type": "buy",
                "property_type": "apartment",
                "price_ngn": 95000000,
                "rent_period": "one_time",
                "state": "Lagos",
                "city": "Lagos",
                "area": "Victoria Island",
                "title_document_type": "c_of_o",
                "submit_for_review": True,
            },
        )
        self.assertEqual(created.status_code, 201, created.text)
        prop_id = created.json()["id"]
        self.assertFalse(created.json()["title_verified"])

        # Approving listing without explicit title verification must NOT auto-verify title
        approved = self.client.post(
            f"/api/properties/{prop_id}/review",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"decision": "approve", "notes": "Listing approved"},
        )
        self.assertEqual(approved.status_code, 200, approved.text)
        self.assertEqual(approved.json()["status"], "published")
        self.assertFalse(approved.json()["title_verified"])
        self.assertEqual(approved.json()["title_verification_status"], "unverified")

        # Admin can suspend and restore
        suspended = self.client.post(
            f"/api/properties/{prop_id}/suspend",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"reason": "Awaiting original title inspection"},
        )
        self.assertEqual(suspended.status_code, 200, suspended.text)
        self.assertEqual(suspended.json()["status"], "suspended")

        restored = self.client.post(
            f"/api/properties/{prop_id}/restore",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"target_status": "published", "notes": "Cleared"},
        )
        self.assertEqual(restored.status_code, 200, restored.text)
        self.assertEqual(restored.json()["status"], "published")

    def test_paystack_promote_requires_configuration_and_rejects_rentals(self) -> None:
        agent_token = self._login("agent@jajarent.com")["token"]

        rent_prop = self.client.post(
            "/api/properties",
            headers={"Authorization": f"Bearer {agent_token}"},
            json={
                "title": "Lekki Free Rental",
                "listing_type": "rent",
                "property_type": "apartment",
                "price_ngn": 3500000,
                "rent_period": "yearly",
                "state": "Lagos",
                "city": "Lagos",
                "area": "Lekki Phase 1",
            },
        )
        self.assertEqual(rent_prop.status_code, 201)
        rent_id = rent_prop.json()["id"]

        rent_promote = self.client.post(
            f"/api/properties/{rent_id}/promote",
            headers={"Authorization": f"Bearer {agent_token}"},
            json={"tier": "featured_sale"},
        )
        self.assertEqual(rent_promote.status_code, 400)

        sale_prop = self.client.post(
            "/api/properties",
            headers={"Authorization": f"Bearer {agent_token}"},
            json={
                "title": "Ikoyi Paid Sale",
                "listing_type": "buy",
                "property_type": "duplex",
                "price_ngn": 320000000,
                "rent_period": "one_time",
                "state": "Lagos",
                "city": "Lagos",
                "area": "Ikoyi",
            },
        )
        self.assertEqual(sale_prop.status_code, 201)
        sale_id = sale_prop.json()["id"]

        # Without REALESTATE_PAYSTACK_SECRET_KEY, must return 503 (no demo bypass)
        sale_promote = self.client.post(
            f"/api/properties/{sale_id}/promote",
            headers={"Authorization": f"Bearer {agent_token}"},
            json={"tier": "featured_sale"},
        )
        self.assertEqual(sale_promote.status_code, 503, sale_promote.text)
        self.assertIn("Paystack is not configured", sale_promote.json()["detail"])

    def test_mono_kyc_falls_back_to_manual_three_business_days_and_admin_approves(self) -> None:
        agent_token = self._login("agent@jajarent.com")["token"]
        admin_token = self._login("admin@jajarent.com")["token"]

        submitted = self.client.post(
            "/api/kyc/submit",
            headers={"Authorization": f"Bearer {agent_token}"},
            json={
                "id_type": "nin",
                "id_number": "12345678901",
                "id_document_url": "/uploads/sample-nin.jpg",
                "business_name": "Lagos Prime Realty",
            },
        )
        self.assertEqual(submitted.status_code, 201, submitted.text)
        body = submitted.json()
        self.assertEqual(body["status"], "pending_manual_review")
        self.assertEqual(body["verification_source"], "manual_fallback")
        self.assertIsNone(body["provider_error"])
        self.assertIn("3 business days", body["notice"])

        queue = self.client.get(
            "/api/kyc/admin/queue?status=pending_manual_review",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        self.assertEqual(queue.status_code, 200)
        matched_queue = next((item for item in queue.json() if item["id"] == body["id"]), None)
        self.assertIsNotNone(matched_queue)
        self.assertTrue(matched_queue["provider_error"])

        approved = self.client.post(
            f"/api/kyc/{body['id']}/review",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"decision": "approve", "notes": "ID verified manually"},
        )
        self.assertEqual(approved.status_code, 200, approved.text)
        self.assertEqual(approved.json()["status"], "verified")

    def test_public_search_pagination_returns_pages_and_has_more(self) -> None:
        page1 = self.client.get("/api/properties/search?page=1&page_size=5")
        self.assertEqual(page1.status_code, 200, page1.text)
        data1 = page1.json()
        self.assertEqual(len(data1["items"]), 5)
        self.assertEqual(data1["page"], 1)
        self.assertEqual(data1["page_size"], 5)
        self.assertGreater(data1["total"], 5)
        self.assertTrue(data1["has_more"])

        page2 = self.client.get("/api/properties/search?page=2&page_size=5")
        self.assertEqual(page2.status_code, 200, page2.text)
        data2 = page2.json()
        self.assertEqual(len(data2["items"]), 5)
        self.assertEqual(data2["page"], 2)
        ids1 = {item["id"] for item in data1["items"]}
        ids2 = {item["id"] for item in data2["items"]}
        self.assertTrue(ids1.isdisjoint(ids2))
