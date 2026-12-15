from datetime import datetime, timedelta
from pathlib import Path
import tempfile
import unittest

from fastapi.testclient import TestClient
from sqlmodel import SQLModel, Session, create_engine

from app.database import get_session
from app.main import app
from app.seed import DEMO_PASSWORD, seed_data


class PlatformOverhaulTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        db_path = Path(self.tmp_dir.name) / "test_overhaul.db"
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

    def test_percentage_fees_recalculate_on_bargain_and_counter_offer(self) -> None:
        agent_h = self._headers("agent@jajarent.com")
        admin_h = self._headers("admin@jajarent.com")
        cust_h = self._headers("customer@jajarent.com")

        # Create listing with 10% agency, 5% legal, fixed 200k caution, fixed 100k service charge
        created = self.client.post(
            "/api/properties",
            headers=agent_h,
            json={
                "title": "Lekki Percentage Fee Villa",
                "listing_type": "buy",
                "property_type": "duplex",
                "price_ngn": 100_000_000,
                "agency_fee_mode": "percent",
                "agency_fee_pct": 10,
                "legal_fee_mode": "percent",
                "legal_fee_pct": 5,
                "caution_fee_mode": "fixed",
                "caution_fee_ngn": 200_000,
                "service_charge_mode": "fixed",
                "service_charge_ngn": 100_000,
                "state": "Lagos",
                "city": "Lagos",
                "area": "Lekki Phase 1",
                "submit_for_review": True,
            },
        )
        self.assertEqual(created.status_code, 201, created.text)
        prop = created.json()
        self.assertEqual(prop["agency_fee_ngn"], 10_000_000)
        self.assertEqual(prop["legal_fee_ngn"], 5_000_000)

        approved = self.client.post(
            f"/api/properties/{prop['id']}/review",
            headers=admin_h,
            json={"decision": "approve", "notes": "OK"},
        )
        self.assertEqual(approved.status_code, 200)

        # Customer bargains down to 80M -> percentage fees drop to 8M & 4M, fixed stay 200k & 100k
        offer_res = self.client.post(
            "/api/offers",
            headers=cust_h,
            json={
                "property_id": prop["id"],
                "deal_type": "purchase",
                "offered_amount_ngn": 80_000_000,
                "message": "Negotiating",
            },
        )
        self.assertEqual(offer_res.status_code, 201, offer_res.text)
        offer = offer_res.json()
        self.assertEqual(offer["agency_fee_ngn"], 8_000_000)
        self.assertEqual(offer["legal_fee_ngn"], 4_000_000)
        self.assertEqual(offer["caution_fee_ngn"], 200_000)
        self.assertEqual(offer["service_charge_ngn"], 100_000)

        # Agent counters at 90M -> fees become 9M & 4.5M
        counter = self.client.post(
            f"/api/offers/{offer['id']}/counter",
            headers=agent_h,
            json={"counter_amount_ngn": 90_000_000, "message": "Meet at 90M"},
        )
        self.assertEqual(counter.status_code, 200, counter.text)
        self.assertEqual(counter.json()["status"], "countered")
        self.assertEqual(counter.json()["agency_fee_ngn"], 9_000_000)
        self.assertEqual(counter.json()["legal_fee_ngn"], 4_500_000)

        # Customer accepts counter -> property reserved
        acc = self.client.post(f"/api/offers/{offer['id']}/accept-counter", headers=cust_h)
        self.assertEqual(acc.status_code, 200, acc.text)
        self.assertEqual(acc.json()["status"], "accepted")
        self.assertEqual(acc.json()["offered_amount_ngn"], 90_000_000)

        # Editing core pricing while reserved is blocked with 409
        blocked_edit = self.client.patch(
            f"/api/properties/{prop['id']}",
            headers=agent_h,
            json={"price_ngn": 95_000_000},
        )
        self.assertEqual(blocked_edit.status_code, 409)

        # Customer submits bank transfer proof with receipt
        proof_res = self.client.patch(
            f"/api/offers/{offer['id']}/status",
            headers=cust_h,
            json={
                "status": "payment_pending_verification",
                "payment_reference_note": "GTB-889911",
                "proof_url": "/uploads/receipt-889911.webp",
            },
        )
        self.assertEqual(proof_res.status_code, 200, proof_res.text)

        # Admin requests proof revision instead of killing deal -> moves back to accepted
        rev = self.client.post(
            f"/api/offers/{offer['id']}/request-proof-revision",
            headers=admin_h,
            json={"notes": "Receipt is blurry, re-upload"},
        )
        self.assertEqual(rev.status_code, 200, rev.text)
        self.assertEqual(rev.json()["status"], "accepted")
        self.assertIn("blurry", rev.json()["proof_revision_note"])

        # Customer re-submits proof, agent confirms receipt, admin finalizes & proof_url preserved on Transaction
        reproof = self.client.patch(
            f"/api/offers/{offer['id']}/status",
            headers=cust_h,
            json={
                "status": "payment_pending_verification",
                "payment_reference_note": "GTB-889911-CLEAR",
                "proof_url": "/uploads/receipt-clear.webp",
            },
        )
        self.assertEqual(reproof.status_code, 200)
        rcpt = self.client.post(f"/api/offers/{offer['id']}/confirm-receipt", headers=agent_h)
        self.assertEqual(rcpt.status_code, 200)
        self.assertTrue(rcpt.json()["partner_confirmed_receipt"])

        txn = self.client.post(
            f"/api/transactions/confirm-offer/{offer['id']}",
            headers=admin_h,
            json={"payment_method": "bank_transfer"},
        )
        self.assertEqual(txn.status_code, 201, txn.text)
        self.assertEqual(txn.json()["proof_url"], "/uploads/receipt-clear.webp")
        self.assertEqual(txn.json()["total_paid_ngn"], 90_000_000 + 9_000_000 + 4_500_000 + 200_000 + 100_000)

    def test_draft_extend_reject_vs_request_changes_and_landlord_antifraud(self) -> None:
        agent_h = self._headers("agent@jajarent.com")
        landlord_h = self._headers("landlord@jajarent.com")
        admin_h = self._headers("admin@jajarent.com")

        # Agent creates draft linked to landlord -> landlord link starts pending_approval
        draft_res = self.client.post(
            "/api/properties",
            headers=agent_h,
            json={
                "title": "Mandate Protected Duplex",
                "listing_type": "rent",
                "property_type": "duplex",
                "price_ngn": 4_000_000,
                "rent_period": "yearly",
                "state": "Lagos",
                "city": "Lagos",
                "area": "Oniru",
                "landlord_id": "u-landlord-1",
                "submit_for_review": False,
            },
        )
        self.assertEqual(draft_res.status_code, 201, draft_res.text)
        prop = draft_res.json()
        self.assertEqual(prop["landlord_link_status"], "pending_approval")
        self.assertIsNotNone(prop["draft_expires_at"])

        # Landlord sees incoming link request and approves it
        incoming = self.client.get("/api/properties/landlord-requests/incoming", headers=landlord_h)
        self.assertEqual(incoming.status_code, 200)
        self.assertTrue(any(p["id"] == prop["id"] for p in incoming.json()))

        approved_link = self.client.post(
            f"/api/properties/{prop['id']}/landlord-link/respond",
            headers=landlord_h,
            json={"decision": "approve", "notes": "Mandate signed"},
        )
        self.assertEqual(approved_link.status_code, 200)
        self.assertEqual(approved_link.json()["landlord_link_status"], "approved")

        # Extend draft adds 30 days
        ext = self.client.post(f"/api/properties/{prop['id']}/extend-draft", headers=agent_h)
        self.assertEqual(ext.status_code, 200)
        self.assertNotEqual(ext.json()["draft_expires_at"], prop["draft_expires_at"])

        # Submit -> Request changes (resubmittable) -> Resubmit -> Reject (terminal)
        sub1 = self.client.post(f"/api/properties/{prop['id']}/submit", headers=agent_h)
        self.assertEqual(sub1.status_code, 200)
        chg = self.client.post(
            f"/api/properties/{prop['id']}/review",
            headers=admin_h,
            json={"decision": "request_changes", "notes": "Add clearer photos"},
        )
        self.assertEqual(chg.status_code, 200)
        self.assertEqual(chg.json()["status"], "changes_requested")

        sub2 = self.client.post(f"/api/properties/{prop['id']}/submit", headers=agent_h)
        self.assertEqual(sub2.status_code, 200)
        rej = self.client.post(
            f"/api/properties/{prop['id']}/review",
            headers=admin_h,
            json={"decision": "reject", "notes": "Duplicate fraudulent listing"},
        )
        self.assertEqual(rej.status_code, 200)
        self.assertEqual(rej.json()["status"], "rejected")

        blocked_sub = self.client.post(f"/api/properties/{prop['id']}/submit", headers=agent_h)
        self.assertEqual(blocked_sub.status_code, 400)

    def test_inspection_propose_time_disabled_mode_and_rating_aware_review_tags(self) -> None:
        agent_h = self._headers("agent@jajarent.com")
        cust_h = self._headers("customer@jajarent.com")
        admin_h = self._headers("admin@jajarent.com")

        # Host proposes alternative time, customer accepts
        booked = self.client.post(
            "/api/inspections",
            headers=cust_h,
            json={
                "property_id": "prop-ikoyi-1",
                "scheduled_at": (datetime.utcnow() + timedelta(days=3)).isoformat(),
                "mode": "in_person",
            },
        )
        self.assertEqual(booked.status_code, 201, booked.text)
        insp_id = booked.json()["id"]

        new_time = (datetime.utcnow() + timedelta(days=4)).isoformat()
        proposed = self.client.post(
            f"/api/inspections/{insp_id}/propose-time",
            headers=agent_h,
            json={"scheduled_at": new_time, "note": "Traffic in morning, afternoon works"},
        )
        self.assertEqual(proposed.status_code, 200, proposed.text)
        self.assertEqual(proposed.json()["status"], "reschedule_proposed")

        accepted = self.client.post(f"/api/inspections/{insp_id}/accept-proposal", headers=cust_h)
        self.assertEqual(accepted.status_code, 200, accepted.text)
        self.assertEqual(accepted.json()["status"], "confirmed")

        # Review tags must match star rating tier
        mismatch = self.client.post(
            "/api/reviews",
            headers=cust_h,
            json={
                "property_id": "prop-ikoyi-1",
                "rating": 1,
                "tags": ["Punctual"],
                "comment": "Bad experience",
            },
        )
        # First verify customer can't attach positive tag to 1-star rating (403 or 422; tags validated before eligibility -> 422)
        self.assertEqual(mismatch.status_code, 422)

        # Profile update, password change, notification preferences
        prof = self.client.patch(
            "/api/auth/me",
            headers=cust_h,
            json={"name": "Adaeze Updated", "bio": "Looking in Ikoyi"},
        )
        self.assertEqual(prof.status_code, 200)
        self.assertEqual(prof.json()["name"], "Adaeze Updated")

        prefs = self.client.patch(
            "/api/notifications/preferences",
            headers=cust_h,
            json={"notify_marketing": True, "notify_email": False},
        )
        self.assertEqual(prefs.status_code, 200)
        self.assertTrue(prefs.json()["notify_marketing"])
        self.assertFalse(prefs.json()["notify_email"])

        counts = self.client.get("/api/ops/queue-counts", headers=admin_h)
        self.assertEqual(counts.status_code, 200)
        self.assertIn("payments_all_reconciliation", counts.json())

    def test_agent_assignment_requires_acceptance_and_pending_edits_stay_hidden_until_approved(self) -> None:
        landlord_h = self._headers("landlord@jajarent.com")
        agent_h = self._headers("agent@jajarent.com")
        admin_h = self._headers("admin@jajarent.com")

        # Landlord assigns agent -> starts pending_approval & hidden from public listing until agent accepts
        create_res = self.client.post(
            "/api/properties",
            headers=landlord_h,
            json={
                "title": "Victoria Island Partner Consent Suite",
                "listing_type": "rent",
                "property_type": "apartment",
                "price_ngn": 6_000_000,
                "rent_period": "yearly",
                "state": "Lagos",
                "city": "Lagos",
                "area": "Victoria Island",
                "agent_id": "u-agent-1",
                "submit_for_review": True,
            },
        )
        self.assertEqual(create_res.status_code, 201, create_res.text)
        prop = create_res.json()
        self.assertEqual(prop["agent_link_status"], "pending_approval")

        # Admin publishes listing while agent link is still pending
        pub_res = self.client.post(
            f"/api/properties/{prop['id']}/review",
            headers=admin_h,
            json={"decision": "approve", "notes": "Published"},
        )
        self.assertEqual(pub_res.status_code, 200)

        # Public viewer does NOT see unapproved agent or internal flags
        pub_view = self.client.get(f"/api/properties/{prop['slug']}").json()
        self.assertIsNone(pub_view["agent"])
        self.assertIsNone(pub_view["agent_id"])

        # Agent sees incoming request and accepts representation -> now visible publicly
        inc_ag = self.client.get("/api/properties/agent-requests/incoming", headers=agent_h)
        self.assertEqual(inc_ag.status_code, 200)
        self.assertTrue(any(p["id"] == prop["id"] for p in inc_ag.json()))

        acc_ag = self.client.post(
            f"/api/properties/{prop['id']}/agent-link/respond",
            headers=agent_h,
            json={"decision": "approve", "notes": "Happy to represent"},
        )
        self.assertEqual(acc_ag.status_code, 200)
        self.assertEqual(acc_ag.json()["agent_link_status"], "approved")

        pub_after_agent = self.client.get(f"/api/properties/{prop['slug']}").json()
        self.assertIsNotNone(pub_after_agent["agent"])

        # Landlord edits published listing: full form resend keeps ONLY changed fields in pending_edit_json
        # and does NOT change the public live listing until Admin approves
        patch_res = self.client.patch(
            f"/api/properties/{prop['id']}",
            headers=landlord_h,
            json={
                "title": "Victoria Island Renovated Penthouse",
                "summary": pub_view["summary"],
                "description": pub_view["description"],
                "price_ngn": 6_000_000,
                "state": "Lagos",
                "city": "Lagos",
                "area": "Victoria Island",
            },
        )
        self.assertEqual(patch_res.status_code, 200, patch_res.text)
        patched = patch_res.json()
        self.assertTrue(patched["has_pending_edit"])
        self.assertEqual(patched["title"], "Victoria Island Partner Consent Suite")
        self.assertEqual(list(patched["pending_edit_json"].keys()), ["title"])

        # Public still sees old title AND no pending_edit_json leak
        pub_before_approve = self.client.get(f"/api/properties/{prop['slug']}").json()
        self.assertEqual(pub_before_approve["title"], "Victoria Island Partner Consent Suite")
        self.assertFalse(pub_before_approve["has_pending_edit"])
        self.assertIsNone(pub_before_approve["pending_edit_json"])

        # Admin approves -> new title goes live
        rev_ok = self.client.post(
            f"/api/properties/{prop['id']}/review",
            headers=admin_h,
            json={"decision": "approve", "notes": "Edit approved"},
        )
        self.assertEqual(rev_ok.status_code, 200)
        pub_after_approve = self.client.get(f"/api/properties/{prop['slug']}").json()
        self.assertEqual(pub_after_approve["title"], "Victoria Island Renovated Penthouse")
