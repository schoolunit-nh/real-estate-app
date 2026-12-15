import io
from pathlib import Path
import tempfile
import unittest

from fastapi.testclient import TestClient
from PIL import Image
from sqlmodel import SQLModel, Session, create_engine

from app.config import get_settings
from app.database import get_session
from app.main import app
from app.seed import DEMO_PASSWORD, seed_data


class RealEstatePlatformTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        db_path = Path(self.tmp_dir.name) / "test.db"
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

    def test_admin_analytics_exposes_dashboard_breakdowns(self) -> None:
        admin_auth = self._login("admin@jajarent.com")
        headers = {"Authorization": f"Bearer {admin_auth['token']}"}
        res = self.client.get("/api/analytics/admin", headers=headers)
        self.assertEqual(res.status_code, 200, res.text)
        data = res.json()

        self.assertEqual(set(data["role_breakdown"]), {"admin", "landlord", "agent", "customer"})
        self.assertEqual(sum(data["role_breakdown"].values()), data["total_users"])
        self.assertEqual(len(data["monthly_series"]), 12)
        latest = data["monthly_series"][-1]
        for key in ("label", "listings_created", "listings_published", "deals_closed", "gmv_ngn"):
            self.assertIn(key, latest)
        # Seeded listings are created "now", so the current month must carry them.
        self.assertGreater(latest["listings_created"], 0)
        self.assertLessEqual(data["new_users_30d"], data["total_users"])
        self.assertIsInstance(data["kyc_pending_count"], int)
        self.assertIsInstance(data["ops_open_count"], int)
        self.assertTrue(all("listing_type" in row for row in data["listing_type_breakdown"]))

        customer_auth = self._login("customer@jajarent.com")
        forbidden = self.client.get(
            "/api/analytics/admin",
            headers={"Authorization": f"Bearer {customer_auth['token']}"},
        )
        self.assertEqual(forbidden.status_code, 403)

    def test_admin_users_paged_search_filters_and_totals(self) -> None:
        admin = self._login("admin@jajarent.com")
        h = {"Authorization": f"Bearer {admin['token']}"}

        everyone = self.client.get("/api/users", headers=h).json()
        first = self.client.get("/api/users/paged?limit=2&offset=0", headers=h)
        self.assertEqual(first.status_code, 200, first.text)
        body = first.json()
        self.assertEqual(body["total"], len(everyone))
        self.assertEqual(len(body["items"]), min(2, len(everyone)))
        self.assertEqual((body["limit"], body["offset"]), (2, 0))

        # Pages don't overlap and together cover every account.
        seen = []
        offset = 0
        while offset < body["total"]:
            page = self.client.get(f"/api/users/paged?limit=2&offset={offset}", headers=h).json()
            seen.extend(u["id"] for u in page["items"])
            offset += 2
        self.assertEqual(sorted(seen), sorted(u["id"] for u in everyone))

        agents = self.client.get("/api/users/paged?role=agent", headers=h).json()
        self.assertTrue(agents["items"])
        self.assertTrue(all(u["role"] == "agent" for u in agents["items"]))

        search = self.client.get("/api/users/paged?q=ADMIN@jajarent", headers=h).json()
        self.assertIn("admin@jajarent.com", [u["email"] for u in search["items"]])

        active = self.client.get("/api/users/paged?status=active", headers=h).json()
        self.assertTrue(all(u["is_active"] and not u.get("is_suspended") for u in active["items"]))
        self.assertEqual(self.client.get("/api/users/paged?status=bogus", headers=h).status_code, 400)
        self.assertEqual(self.client.get("/api/users/paged?limit=500", headers=h).status_code, 422)

        customer = self._login("customer@jajarent.com")
        forbidden = self.client.get(
            "/api/users/paged", headers={"Authorization": f"Bearer {customer['token']}"}
        )
        self.assertEqual(forbidden.status_code, 403)

    def test_ops_queue_counts_match_list_endpoints(self) -> None:
        admin = self._login("admin@jajarent.com")
        h = {"Authorization": f"Bearer {admin['token']}"}

        res = self.client.get("/api/ops/queue-counts", headers=h)
        self.assertEqual(res.status_code, 200, res.text)
        counts = res.json()
        for status in ("open", "resolved"):
            rows = self.client.get(f"/api/ops/cases?status={status}&limit=300", headers=h).json()
            self.assertEqual(counts[f"cases_{status}"], len(rows))
        for status in ("pending_moderation", "held", "published", "removed"):
            rows = self.client.get(
                f"/api/reviews/admin/queue?status={status}&limit=300", headers=h
            ).json()
            self.assertEqual(counts[f"reviews_{status}"], len(rows))

        customer = self._login("customer@jajarent.com")
        denied = self.client.get(
            "/api/ops/queue-counts",
            headers={"Authorization": f"Bearer {customer['token']}"},
        )
        self.assertEqual(denied.status_code, 403)

    def test_registration_normalizes_and_validates_phone(self) -> None:
        ok = self.client.post(
            "/api/auth/register",
            json={
                "name": "Tunde Local",
                "email": "tunde.local@example.com",
                "phone": "0803 123 4567",
                "password": "password123",
                "role": "landlord",
            },
        )
        self.assertEqual(ok.status_code, 201, ok.text)
        self.assertEqual(ok.json()["user"]["phone"], "+2348031234567")

        intl = self.client.post(
            "/api/auth/register",
            json={
                "name": "Ama Abroad",
                "email": "ama.abroad@example.com",
                "phone": "+44 7911 123456",
                "password": "password123",
                "role": "customer",
            },
        )
        self.assertEqual(intl.status_code, 201, intl.text)
        self.assertEqual(intl.json()["user"]["phone"], "+447911123456")

        for bad_phone, role in (("12345", "customer"), ("", "agent")):
            bad = self.client.post(
                "/api/auth/register",
                json={
                    "name": "Bad Phone",
                    "email": f"bad.{role}@example.com",
                    "phone": bad_phone,
                    "password": "password123",
                    "role": role,
                    "agency_name": "Somewhere Realty",
                },
            )
            self.assertEqual(bad.status_code, 400, bad.text)

    def test_unverified_advertiser_cannot_go_live(self) -> None:
        reg = self.client.post(
            "/api/auth/register",
            json={
                "name": "New Landlord",
                "email": "new.landlord@example.com",
                "phone": "+2348031234567",
                "password": "password123",
                "role": "landlord",
            },
        )
        self.assertEqual(reg.status_code, 201, reg.text)
        self.assertFalse(reg.json()["user"]["is_verified_partner"])
        h = {"Authorization": f"Bearer {reg.json()['token']}"}
        draft = {
            "title": "Test Mode Duplex",
            "listing_type": "rent",
            "property_type": "duplex",
            "price_ngn": 5000000,
            "rent_period": "yearly",
            "state": "Lagos",
            "city": "Lagos Island & Eti-Osa",
            "area": "Oniru",
        }

        # Drafts are fine in test mode, but nothing can be sent for review.
        direct = self.client.post("/api/properties", headers=h, json={**draft, "submit_for_review": True})
        self.assertEqual(direct.status_code, 403, direct.text)
        created = self.client.post("/api/properties", headers=h, json={**draft, "submit_for_review": False})
        self.assertEqual(created.status_code, 201, created.text)
        prop_id = created.json()["id"]
        submit = self.client.post(f"/api/properties/{prop_id}/submit", headers=h)
        self.assertEqual(submit.status_code, 403, submit.text)

        # Even if a listing reaches the queue, an admin can't publish it until the owner is verified.
        admin = self._login("admin@jajarent.com")
        ah = {"Authorization": f"Bearer {admin['token']}"}
        from app.models.property import Property

        with Session(self.engine) as session:
            prop = session.get(Property, prop_id)
            prop.status = "pending_review"
            session.add(prop)
            session.commit()
        approve = self.client.post(
            f"/api/properties/{prop_id}/review", headers=ah, json={"decision": "approve", "notes": ""}
        )
        self.assertEqual(approve.status_code, 400, approve.text)

        # Once their identity is verified the normal flow works.
        user_id = reg.json()["user"]["id"]
        verify = self.client.patch(f"/api/users/{user_id}", headers=ah, json={"is_verified_partner": True})
        self.assertEqual(verify.status_code, 200, verify.text)
        approve = self.client.post(
            f"/api/properties/{prop_id}/review", headers=ah, json={"decision": "approve", "notes": ""}
        )
        self.assertEqual(approve.status_code, 200, approve.text)
        self.assertEqual(approve.json()["status"], "published")

    def test_registration_rejects_blank_name(self) -> None:
        res = self.client.post(
            "/api/auth/register",
            json={"name": "   ", "email": "blank@jajarent.com", "password": "password123", "role": "agent"},
        )
        self.assertEqual(res.status_code, 400, res.text)

    def test_rbac_config_and_registration_guards(self) -> None:
        rbac = self.client.get("/api/auth/rbac")
        self.assertEqual(rbac.status_code, 200)
        roles = {r["key"] for r in rbac.json()["roles"]}
        self.assertEqual(roles, {"admin", "landlord", "agent", "customer"})

        # Admin self-registration must be rejected
        bad_reg = self.client.post(
            "/api/auth/register",
            json={
                "name": "Fake Admin",
                "email": "fakeadmin@jajarent.com",
                "password": "password123",
                "role": "admin",
            },
        )
        self.assertEqual(bad_reg.status_code, 422)

        # Agent self-registration succeeds
        good_reg = self.client.post(
            "/api/auth/register",
            json={
                "name": "Kemi Adeyemi",
                "email": "kemi@lagosrealty.ng",
                "phone": "+2348012345678",
                "password": "password123",
                "role": "agent",
                "agency_name": "Lagos Realty",
            },
        )
        self.assertEqual(good_reg.status_code, 201)
        self.assertEqual(good_reg.json()["user"]["role"], "agent")
        self.assertIn("properties.create_draft", good_reg.json()["user"]["permissions"])

    def test_review_pipeline_and_reapproval_on_edit(self) -> None:
        agent_auth = self._login("agent@jajarent.com")
        admin_auth = self._login("admin@jajarent.com")
        customer_auth = self._login("customer@jajarent.com")

        agent_headers = {"Authorization": f"Bearer {agent_auth['token']}"}
        admin_headers = {"Authorization": f"Bearer {admin_auth['token']}"}
        cust_headers = {"Authorization": f"Bearer {customer_auth['token']}"}

        # Customer cannot create drafts
        forbid = self.client.post(
            "/api/properties",
            headers=cust_headers,
            json={
                "title": "Illegal Customer Draft",
                "price_ngn": 50000000,
                "state": "Lagos",
                "city": "Lagos Island & Eti-Osa",
            },
        )
        self.assertEqual(forbid.status_code, 403)

        # Agent creates draft -> hidden from public marketplace
        create_res = self.client.post(
            "/api/properties",
            headers=agent_headers,
            json={
                "title": "Oniru Monolith Penthouse",
                "summary": "Sea-facing penthouse",
                "description": "Private terrace",
                "listing_type": "buy",
                "property_type": "penthouse",
                "price_ngn": 420000000,
                "rent_period": "one_time",
                "state": "Lagos",
                "city": "Lagos Island & Eti-Osa",
                "area": "Oniru",
                "bedrooms": 4,
                "bathrooms": 4,
                "title_document_type": "c_of_o",
                "landlord_id": "u-landlord-1",
                "submit_for_review": False,
            },
        )
        self.assertEqual(create_res.status_code, 201)
        prop_id = create_res.json()["id"]
        self.assertEqual(create_res.json()["status"], "draft")

        public_ids = {p["id"] for p in self.client.get("/api/properties").json()}
        self.assertNotIn(prop_id, public_ids)

        # Submit for review -> still hidden from public marketplace
        sub_res = self.client.post(f"/api/properties/{prop_id}/submit", headers=agent_headers)
        self.assertEqual(sub_res.status_code, 200)
        self.assertEqual(sub_res.json()["status"], "pending_review")

        public_ids = {p["id"] for p in self.client.get("/api/properties").json()}
        self.assertNotIn(prop_id, public_ids)

        # Agent cannot approve own listing
        agent_approve = self.client.post(
            f"/api/properties/{prop_id}/review",
            headers=agent_headers,
            json={"decision": "approve", "notes": "Self approve"},
        )
        self.assertEqual(agent_approve.status_code, 403)

        # Admin approves -> now visible publicly with verified title
        admin_approve = self.client.post(
            f"/api/properties/{prop_id}/review",
            headers=admin_headers,
            json={"decision": "approve", "notes": "C of O verified", "title_verified": True},
        )
        self.assertEqual(admin_approve.status_code, 200)
        self.assertEqual(admin_approve.json()["status"], "published")
        self.assertTrue(admin_approve.json()["title_verified"])

        public_ids = {p["id"] for p in self.client.get("/api/properties").json()}
        self.assertIn(prop_id, public_ids)

        # Agent edits published listing -> stays published with pending_edit staged for admin approval
        edit_res = self.client.patch(
            f"/api/properties/{prop_id}",
            headers=agent_headers,
            json={"price_ngn": 435000000},
        )
        self.assertEqual(edit_res.status_code, 200)
        self.assertEqual(edit_res.json()["status"], "published")
        self.assertTrue(edit_res.json()["has_pending_edit"])
        self.assertEqual(edit_res.json()["price_ngn"], 420000000)

        public_ids = {p["id"] for p in self.client.get("/api/properties").json()}
        self.assertIn(prop_id, public_ids)

        # Admin approves pending edit -> new price goes live
        reapprove = self.client.post(
            f"/api/properties/{prop_id}/review",
            headers=admin_headers,
            json={"decision": "approve", "notes": "Price update verified"},
        )
        self.assertEqual(reapprove.status_code, 200)
        self.assertEqual(reapprove.json()["price_ngn"], 435000000)
        self.assertFalse(reapprove.json()["has_pending_edit"])

    def test_offer_to_admin_buyer_ledger_flow(self) -> None:
        cust_headers = {"Authorization": f"Bearer {self._login('customer@jajarent.com')['token']}"}
        agent_headers = {"Authorization": f"Bearer {self._login('agent@jajarent.com')['token']}"}
        admin_headers = {"Authorization": f"Bearer {self._login('admin@jajarent.com')['token']}"}

        # Customer places offer on published Ikoyi villa
        offer_res = self.client.post(
            "/api/offers",
            headers=cust_headers,
            json={
                "property_id": "prop-ikoyi-1",
                "deal_type": "purchase",
                "offered_amount_ngn": 670000000,
                "message": "Ready for closing.",
            },
        )
        self.assertEqual(offer_res.status_code, 201)
        offer_id = offer_res.json()["id"]

        # Agent accepts offer first, then customer submits payment proof
        accept_res = self.client.patch(
            f"/api/offers/{offer_id}/status",
            headers=agent_headers,
            json={"status": "accepted"},
        )
        self.assertEqual(accept_res.status_code, 200)
        self.assertEqual(accept_res.json()["status"], "accepted")

        # Customer submits bank transfer reference
        paid_res = self.client.patch(
            f"/api/offers/{offer_id}/status",
            headers=cust_headers,
            json={
                "status": "payment_pending_verification",
                "payment_reference_note": "ZENITH-991822",
            },
        )
        self.assertEqual(paid_res.status_code, 200)
        self.assertEqual(paid_res.json()["status"], "payment_pending_verification")

        # Agent cannot finalize into Buyer Ledger
        agent_finalize = self.client.post(
            f"/api/transactions/confirm-offer/{offer_id}",
            headers=agent_headers,
            json={"payment_method": "bank_transfer", "payment_reference": "ZENITH-991822"},
        )
        self.assertEqual(agent_finalize.status_code, 403)

        # Admin confirms -> written to Buyer Ledger & property marked sold
        confirm_res = self.client.post(
            f"/api/transactions/confirm-offer/{offer_id}",
            headers=admin_headers,
            json={"payment_method": "bank_transfer", "payment_reference": "ZENITH-991822"},
        )
        self.assertEqual(confirm_res.status_code, 201)
        txn = confirm_res.json()
        self.assertEqual(txn["buyer"]["email"], "customer@jajarent.com")
        self.assertEqual(txn["property"]["id"], "prop-ikoyi-1")

        # Verify in Admin Buyer Ledger
        ledger = self.client.get("/api/transactions", headers=admin_headers).json()
        self.assertTrue(any(t["id"] == txn["id"] for t in ledger))

        # Property status is now sold
        prop_detail = self.client.get("/api/properties/prop-ikoyi-1").json()
        self.assertEqual(prop_detail["status"], "sold")

    def test_file_upload_endpoint(self) -> None:
        agent_headers = {"Authorization": f"Bearer {self._login('agent@jajarent.com')['token']}"}

        buf = io.BytesIO()
        Image.new("RGB", (2400, 1600), color=(36, 92, 120)).save(buf, format="PNG")
        res = self.client.post(
            "/api/uploads",
            headers=agent_headers,
            files={"file": ("sample.png", buf.getvalue(), "image/png")},
        )
        self.assertEqual(res.status_code, 200)
        body = res.json()
        uploads_dir = Path(get_settings().uploads_dir)
        self.addCleanup(
            lambda: (uploads_dir / Path(body["url"]).name).unlink(missing_ok=True)
        )
        self.addCleanup(
            lambda: (uploads_dir / Path(body["thumbnail_url"]).name).unlink(missing_ok=True)
        )
        self.assertTrue(body["url"].startswith("/uploads/"))
        self.assertTrue(body["url"].endswith("_main.webp"))
        self.assertTrue(body["thumbnail_url"].startswith("/uploads/"))
        self.assertTrue(body["thumbnail_url"].endswith("_thumb.webp"))
        self.assertEqual(body["format"], "webp")
        self.assertEqual(body["content_type"], "image/webp")
        self.assertLessEqual(body["width"], 1920)
        self.assertLessEqual(body["height"], 1440)
        self.assertLessEqual(body["thumb_width"], 640)
        self.assertLessEqual(body["thumb_height"], 480)

        main_res = self.client.get(body["url"])
        self.assertEqual(main_res.status_code, 200)
        self.assertIn("immutable", main_res.headers.get("cache-control", ""))
        self.assertIn("max-age=31536000", main_res.headers.get("cache-control", ""))
        with Image.open(io.BytesIO(main_res.content)) as main_img:
            self.assertEqual(main_img.format, "WEBP")

        thumb_res = self.client.get(body["thumbnail_url"])
        self.assertEqual(thumb_res.status_code, 200)
        with Image.open(io.BytesIO(thumb_res.content)) as thumb_img:
            self.assertEqual(thumb_img.format, "WEBP")

    def test_corrupt_image_and_pdf_upload(self) -> None:
        agent_headers = {"Authorization": f"Bearer {self._login('agent@jajarent.com')['token']}"}

        bad_res = self.client.post(
            "/api/uploads",
            headers=agent_headers,
            files={"file": ("broken.png", b"\x89PNG\r\n\x1a\nfake", "image/png")},
        )
        self.assertEqual(bad_res.status_code, 400)

        pdf_res = self.client.post(
            "/api/uploads",
            headers=agent_headers,
            files={"file": ("deed.pdf", b"%PDF-1.4\n%test\n", "application/pdf")},
        )
        self.assertEqual(pdf_res.status_code, 200)
        pdf_body = pdf_res.json()
        uploads_dir = Path(get_settings().uploads_dir)
        self.addCleanup(
            lambda: (uploads_dir / Path(pdf_body["url"]).name).unlink(missing_ok=True)
        )
        self.assertTrue(pdf_body["url"].endswith(".pdf"))
        self.assertIsNone(pdf_body["thumbnail_url"])
        self.assertEqual(pdf_body["format"], "pdf")

    def test_property_sectioned_gallery_sync(self) -> None:
        agent_headers = {"Authorization": f"Bearer {self._login('agent@jajarent.com')['token']}"}
        create_res = self.client.post(
            "/api/properties",
            headers=agent_headers,
            json={
                "title": "Sectioned Gallery Test Villa",
                "summary": "Testing Airbnb room sections",
                "description": "Full architectural room gallery test.",
                "listing_type": "buy",
                "property_type": "villa",
                "price_ngn": 250000000,
                "state": "Lagos",
                "city": "Lagos Island & Eti-Osa",
                "area": "Ikoyi",
                "gallery": [
                    {
                        "url": "/uploads/test1_main.webp",
                        "thumbnail_url": "/uploads/test1_thumb.webp",
                        "section": "Living Room",
                        "caption": "Double-height salon",
                    },
                    {
                        "url": "/uploads/test2_main.webp",
                        "thumbnail_url": "/uploads/test2_thumb.webp",
                        "section": "Kitchen",
                        "caption": "Chef island",
                    },
                ],
            },
        )
        self.assertEqual(create_res.status_code, 201)
        created = create_res.json()
        self.assertEqual(
            created["images"],
            ["/uploads/test1_main.webp", "/uploads/test2_main.webp"],
        )
        self.assertEqual(created["cover_thumbnail"], "/uploads/test1_thumb.webp")
        self.assertEqual(created["gallery"][0]["section"], "Living Room")
        self.assertEqual(created["gallery"][1]["section"], "Kitchen")

        patch_res = self.client.patch(
            f"/api/properties/{created['id']}",
            headers=agent_headers,
            json={
                "gallery": [
                    {
                        "url": "/uploads/test2_main.webp",
                        "thumbnail_url": "/uploads/test2_thumb.webp",
                        "section": "Kitchen",
                        "caption": "Updated cover",
                    }
                ]
            },
        )
        self.assertEqual(patch_res.status_code, 200)
        patched = patch_res.json()
        self.assertEqual(patched["images"], ["/uploads/test2_main.webp"])
        self.assertEqual(patched["cover_thumbnail"], "/uploads/test2_thumb.webp")
        self.assertEqual(patched["gallery"][0]["caption"], "Updated cover")


if __name__ == "__main__":
    unittest.main()
