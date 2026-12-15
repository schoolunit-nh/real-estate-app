import os
import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine, select
from starlette.websockets import WebSocketDisconnect

# Ensure backend/app is importable regardless of working directory
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("ENV_FILE", str(BACKEND_DIR / ".env"))

from app.database import get_session  # noqa: E402
from app.main import app  # noqa: E402
from app.models.ops import AgentCancellationLog, OpsReviewCase  # noqa: E402
from app.models.review import Review, ReviewDispute  # noqa: E402
from app.seed import DEMO_PASSWORD, seed_data  # noqa: E402
from app.services.amenity_catalog import seed_amenities_if_needed  # noqa: E402
from app.services.nigeria_dataset import seed_locations_if_needed  # noqa: E402
from app.services.review_moderation import auto_check_review  # noqa: E402


class AuditFixesTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )

        @event.listens_for(self.engine, "connect")
        def _fk_on(dbapi_conn, _rec):
            cur = dbapi_conn.cursor()
            cur.execute("PRAGMA foreign_keys=ON")
            cur.close()

        SQLModel.metadata.create_all(self.engine)
        with Session(self.engine) as session:
            seed_locations_if_needed(session)
            seed_amenities_if_needed(session)
            seed_data(session)

        def override_session():
            with Session(self.engine) as session:
                yield session

        app.dependency_overrides[get_session] = override_session
        self.client = TestClient(app)

    def tearDown(self):
        app.dependency_overrides.clear()

    def _login(self, email: str, password: str = DEMO_PASSWORD) -> str:
        res = self.client.post("/api/auth/login", json={"email": email, "password": password})
        self.assertEqual(res.status_code, 200, res.text)
        return res.json()["token"]

    def _auth(self, email: str) -> dict:
        return {"Authorization": f"Bearer {self._login(email)}"}

    # ------------------------------------------------------------------
    # Phase 1: Security, Privacy, Admin Governance, Uploads
    # ------------------------------------------------------------------

    def test_public_pii_stripped_and_draft_property_gated(self):
        # Draft property must 404 for anonymous and other customers
        agent_h = self._auth("agent@jajarent.com")
        cust_h = self._auth("customer@jajarent.com")
        admin_h = self._auth("admin@jajarent.com")

        draft = self.client.post(
            "/api/properties",
            headers=agent_h,
            json={
                "title": "Hidden Draft Villa",
                "description": "Private draft description",
                "listing_type": "buy",
                "property_type": "detached",
                "price_ngn": 95000000,
                "state": "Lagos",
                "city": "Lagos",
                "area": "Ikoyi",
                "address": "14 Bourdillon Road",
                "bedrooms": 4,
                "bathrooms": 4,
                "toilets": 5,
                "internal_notes": "Secret owner reserve price 88M",
            },
        )
        self.assertEqual(draft.status_code, 201, draft.text)
        draft_id = draft.json()["id"]

        self.assertEqual(self.client.get(f"/api/properties/{draft_id}").status_code, 404)
        self.assertEqual(self.client.get(f"/api/properties/{draft_id}", headers=cust_h).status_code, 404)
        self.assertEqual(self.client.get(f"/api/properties/{draft_id}", headers=agent_h).status_code, 200)
        self.assertEqual(self.client.get(f"/api/properties/{draft_id}", headers=admin_h).status_code, 200)

        # Published property public response must strip email/phone & internal notes
        pub = self.client.get("/api/properties/prop-ikoyi-1")
        self.assertEqual(pub.status_code, 200)
        body = pub.json()
        self.assertIsNone(body.get("internal_notes"))
        for role_key in ("creator", "agent", "landlord"):
            if body.get(role_key):
                self.assertNotIn("email", body[role_key])
                self.assertNotIn("phone", body[role_key])

    def test_directory_rbac_and_admin_demotion_and_suspension_lifecycle(self):
        cust_h = self._auth("customer@jajarent.com")
        agent_h = self._auth("agent@jajarent.com")
        admin_h = self._auth("admin@jajarent.com")

        # Customer forbidden from user directory
        self.assertEqual(self.client.get("/api/users/directory", headers=cust_h).status_code, 403)

        # Agent cannot dump all landlords without a search query, and directory strips email/phone PII
        empty_dir = self.client.get("/api/users/directory?role=landlord", headers=agent_h)
        self.assertEqual(empty_dir.status_code, 200)
        self.assertEqual(empty_dir.json(), [])
        dir_res = self.client.get("/api/users/directory?role=landlord&q=Babajide", headers=agent_h)
        self.assertEqual(dir_res.status_code, 200)
        self.assertGreaterEqual(len(dir_res.json()), 1)
        for u in dir_res.json():
            self.assertNotIn("email", u)
            self.assertNotIn("phone", u)

        # Admin cannot demote or deactivate self / last active admin
        me_admin = self.client.get("/api/auth/me", headers=admin_h).json()
        demote = self.client.patch(
            f"/api/users/{me_admin['id']}",
            headers=admin_h,
            json={"role": "customer"},
        )
        self.assertEqual(demote.status_code, 400)
        deact = self.client.patch(
            f"/api/users/{me_admin['id']}",
            headers=admin_h,
            json={"is_active": False},
        )
        self.assertEqual(deact.status_code, 400)

        # Ops suspend revokes sessions immediately and blocks login/me until admin unsuspends
        with Session(self.engine) as session:
            case = OpsReviewCase(
                id="case-suspend-test",
                agent_id="u-agent-1",
                trigger_type="repeated_cancellations",
                status="open",
                summary="Test suspension",
            )
            session.add(case)
            session.commit()

        agent_token = self._login("agent@jajarent.com")
        agent_headers = {"Authorization": f"Bearer {agent_token}"}
        self.assertEqual(self.client.get("/api/auth/me", headers=agent_headers).status_code, 200)

        res_susp = self.client.post(
            "/api/ops/cases/case-suspend-test/resolve",
            headers=admin_h,
            json={"outcome": "suspend", "notes": "Suspended during review"},
        )
        self.assertEqual(res_susp.status_code, 200, res_susp.text)

        # Existing token was revoked by suspend -> 401; new login fails with 403
        self.assertEqual(self.client.get("/api/auth/me", headers=agent_headers).status_code, 401)
        login_blocked = self.client.post(
            "/api/auth/login", json={"email": "agent@jajarent.com", "password": DEMO_PASSWORD}
        )
        self.assertEqual(login_blocked.status_code, 403)

        # Admin unsuspends user -> login works again
        unsusp = self.client.patch(
            "/api/users/u-agent-1",
            headers=admin_h,
            json={"is_suspended": False},
        )
        self.assertEqual(unsusp.status_code, 200, unsusp.text)
        self.assertFalse(unsusp.json()["is_suspended"])
        _ = self._login("agent@jajarent.com")

    def test_delete_property_blocked_when_referenced_and_pdf_magic_bytes(self):
        admin_h = self._auth("admin@jajarent.com")
        cust_h = self._auth("customer@jajarent.com")

        # Create an offer on prop-ikoyi-1 so deleting it must return 409
        offer_res = self.client.post(
            "/api/offers",
            headers=cust_h,
            json={"property_id": "prop-ikoyi-1", "deal_type": "purchase", "offered_amount_ngn": 400000000},
        )
        self.assertEqual(offer_res.status_code, 201, offer_res.text)

        del_res = self.client.delete("/api/properties/prop-ikoyi-1", headers=admin_h)
        self.assertEqual(del_res.status_code, 409, del_res.text)

        # Fake PDF without %PDF- magic bytes must be rejected
        bad_pdf = self.client.post(
            "/api/uploads",
            headers=admin_h,
            files={"file": ("evil.pdf", b"<html>not a pdf</html>", "application/pdf")},
        )
        self.assertEqual(bad_pdf.status_code, 400, bad_pdf.text)

        good_pdf = self.client.post(
            "/api/uploads",
            headers=admin_h,
            files={"file": ("valid.pdf", b"%PDF-1.4\n%test\n", "application/pdf")},
        )
        self.assertEqual(good_pdf.status_code, 200, good_pdf.text)

    # ------------------------------------------------------------------
    # Phase 2: Reviews, Moderation, Disputes, Ops & Ranking Penalty
    # ------------------------------------------------------------------

    def test_review_validation_privacy_disputes_and_ops_sync(self):
        cust_h = self._auth("customer@jajarent.com")
        agent_h = self._auth("agent@jajarent.com")
        admin_h = self._auth("admin@jajarent.com")

        # Direct unit check: Naira price should NOT trigger phone spam; tag URLs & inflections SHOULD trigger hold
        clean_ok, _ = auto_check_review("Fair agency fees around N5,500,000 or Ã¢â€šÂ¦5500000 total.", 5)
        self.assertTrue(clean_ok)
        tag_ok, _ = auto_check_review("Good property", 4, ["https://spam.example.com"])
        self.assertFalse(tag_ok)
        inflection_ok, _ = auto_check_review("He is a serial scammer who keeps defrauding people.", 1)
        self.assertFalse(inflection_ok)

        # Invalid rating -> 422 (no silent clamping)
        bad_rating = self.client.post(
            "/api/reviews",
            headers=cust_h,
            json={"property_id": "prop-ikoyi-1", "rating": 9, "tags": ["Responsive"], "comment": "Test"},
        )
        self.assertEqual(bad_rating.status_code, 422)

        # Unknown tag outside allowlist -> 422
        bad_tag = self.client.post(
            "/api/reviews",
            headers=cust_h,
            json={"property_id": "prop-ikoyi-1", "rating": 5, "tags": ["CustomArbitraryTag"], "comment": "Great"},
        )
        self.assertEqual(bad_tag.status_code, 422)

        # Agent cannot self-review
        self_rev = self.client.post(
            "/api/reviews",
            headers=agent_h,
            json={"property_id": "prop-ikoyi-1", "rating": 5, "tags": ["Responsive"], "comment": "I am great"},
        )
        self.assertEqual(self_rev.status_code, 403)

        # Customer without completed viewing or closed deal cannot leave a review (403)
        unverified_rev = self.client.post(
            "/api/reviews",
            headers=cust_h,
            json={
                "property_id": "prop-ikoyi-1",
                "rating": 5,
                "tags": ["Punctual"],
                "comment": "Should be blocked before viewing.",
            },
        )
        self.assertEqual(unverified_rev.status_code, 403)

        # Complete an inspection for prop-ikoyi-1 so customer becomes a verified reviewer
        insp = self.client.post(
            "/api/inspections",
            headers=cust_h,
            json={
                "property_id": "prop-ikoyi-1",
                "scheduled_at": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
                "mode": "in_person",
            },
        )
        self.assertEqual(insp.status_code, 201, insp.text)
        insp_id = insp.json()["id"]
        self.assertEqual(
            self.client.patch(f"/api/inspections/{insp_id}", headers=agent_h, json={"status": "confirmed"}).status_code,
            200,
        )
        self.assertEqual(
            self.client.patch(f"/api/inspections/{insp_id}", headers=agent_h, json={"status": "completed"}).status_code,
            200,
        )

        # Customer submits a low review that publishes; agent gets notified & sees it in /my-agent-reviews
        rev = self.client.post(
            "/api/reviews",
            headers=cust_h,
            json={
                "property_id": "prop-ikoyi-1",
                "rating": 2,
                "tags": ["Late or no-show"],
                "comment": "Arrived thirty minutes late without prior notice.",
            },
        )
        self.assertEqual(rev.status_code, 201, rev.text)
        review_id = rev.json()["id"]

        # Duplicate active review for same property blocked with 409
        dup_rev = self.client.post(
            "/api/reviews",
            headers=cust_h,
            json={
                "property_id": "prop-ikoyi-1",
                "rating": 4,
                "tags": ["Responsive"],
                "comment": "Trying duplicate review",
            },
        )
        self.assertEqual(dup_rev.status_code, 409)

        # Customer sees own pending_moderation review via /mine
        mine = self.client.get("/api/reviews/mine", headers=cust_h)
        self.assertEqual(mine.status_code, 200)
        self.assertTrue(any(r["id"] == review_id for r in mine.json()))

        # Admin publishes the review -> agent sees it in /my-agent-reviews
        pub_mod = self.client.post(
            f"/api/reviews/{review_id}/moderate",
            headers=admin_h,
            json={"decision": "publish", "notes": "Approved for display"},
        )
        self.assertEqual(pub_mod.status_code, 200, pub_mod.text)

        # Agent sees published reviews via /my-agent-reviews
        agent_revs = self.client.get("/api/reviews/my-agent-reviews", headers=agent_h)
        self.assertEqual(agent_revs.status_code, 200)
        self.assertTrue(any(r["id"] == review_id for r in agent_revs.json()))

        # Public review endpoint omits reviewer email/phone & moderation internal flags
        pub_rev = self.client.get("/api/reviews/property/prop-ikoyi-1")
        self.assertEqual(pub_rev.status_code, 200)
        self.assertGreaterEqual(pub_rev.json()["total_reviews"], 1)
        item = next(r for r in pub_rev.json()["reviews"] if r["id"] == review_id)
        self.assertNotIn("moderation_status", item)
        self.assertNotIn("flag_reasons", item)
        if item.get("customer"):
            self.assertNotIn("email", item["customer"])
            self.assertNotIn("phone", item["customer"])

        # Agent disputes review -> duplicate dispute blocked (409)
        disp = self.client.post(
            f"/api/reviews/{review_id}/dispute",
            headers=agent_h,
            json={"reason": "Customer came at wrong gate"},
        )
        self.assertEqual(disp.status_code, 201, disp.text)
        dup_disp = self.client.post(
            f"/api/reviews/{review_id}/dispute",
            headers=agent_h,
            json={"reason": "Retry same dispute"},
        )
        self.assertEqual(dup_disp.status_code, 409)

        # Ops queue returns disputed_review snippet; resolve with remove_review also auto-resolves low_rating_trend
        with Session(self.engine) as session:
            trend_case = OpsReviewCase(
                id="case-low-trend",
                agent_id="u-agent-1",
                trigger_type="low_rating_trend",
                status="open",
                summary="Low rating trend test",
            )
            session.add(trend_case)
            session.commit()

        cases = self.client.get("/api/ops/cases?status=open", headers=admin_h).json()
        disp_case = next(c for c in cases if c["trigger_type"] == "review_dispute")
        self.assertIsNotNone(disp_case["disputed_review"])
        self.assertEqual(disp_case["disputed_review"]["review_id"], review_id)

        resolved = self.client.post(
            f"/api/ops/cases/{disp_case['id']}/resolve",
            headers=admin_h,
            json={"outcome": "remove_review", "notes": "Gate confusion verified"},
        )
        self.assertEqual(resolved.status_code, 200, resolved.text)

        # Resolving same case again fails cleanly (idempotency guard)
        again = self.client.post(
            f"/api/ops/cases/{disp_case['id']}/resolve",
            headers=admin_h,
            json={"outcome": "dismissed", "notes": "Double resolve"},
        )
        self.assertEqual(again.status_code, 400)

        with Session(self.engine) as session:
            rev_row = session.get(Review, review_id)
            disp_row = session.exec(select(ReviewDispute).where(ReviewDispute.review_id == review_id)).first()
            trend_row = session.get(OpsReviewCase, "case-low-trend")
            self.assertEqual(rev_row.moderation_status, "removed")
            self.assertEqual(disp_row.status, "removed")
            self.assertEqual(trend_row.status, "resolved")

    def test_ranking_penalty_demotes_agent_listings_in_search(self):
        admin_h = self._auth("admin@jajarent.com")
        agent_h = self._auth("agent@jajarent.com")

        # Baseline search: check a property owned by u-agent-1 appears before or near top
        with Session(self.engine) as session:
            case = OpsReviewCase(
                id="case-rank-penalty",
                agent_id="u-agent-1",
                trigger_type="repeated_cancellations",
                status="open",
                summary="Apply ranking penalty",
            )
            session.add(case)
            session.commit()

        res = self.client.post(
            "/api/ops/cases/case-rank-penalty/resolve",
            headers=admin_h,
            json={"outcome": "lower_ranking", "notes": "Penalize agent ranking"},
        )
        self.assertEqual(res.status_code, 200)

        search = self.client.get("/api/properties/search?limit=50")
        self.assertEqual(search.status_code, 200)
        items = search.json()["items"]
        penalized_indices = [
            idx for idx, p in enumerate(items) if p.get("agent") and p["agent"]["id"] == "u-agent-1"
        ]
        non_penalized_indices = [
            idx for idx, p in enumerate(items) if not (p.get("agent") and p["agent"]["id"] == "u-agent-1")
        ]
        if penalized_indices and non_penalized_indices:
            self.assertGreater(min(penalized_indices), max(non_penalized_indices))
        _ = agent_h

    # ------------------------------------------------------------------
    # Phase 3: Inquiries, Unread Counts & Hardened WebSockets
    # ------------------------------------------------------------------

    def test_inquiries_unread_dedup_and_websocket_tickets(self):
        cust_h = self._auth("customer@jajarent.com")
        agent_h = self._auth("agent@jajarent.com")
        landlord_h = self._auth("landlord@jajarent.com")
        admin_h = self._auth("admin@jajarent.com")

        # Self-inquiry blocked
        self_inq = self.client.post(
            "/api/inquiries",
            headers=agent_h,
            json={"property_id": "prop-ikoyi-1", "initial_message": "Self message"},
        )
        self.assertEqual(self_inq.status_code, 400)

        # Start inquiry + duplicate identical initial_message must not create duplicate message
        t1 = self.client.post(
            "/api/inquiries",
            headers=cust_h,
            json={"property_id": "prop-banana-2", "initial_message": "Hello, is this still available?"},
        )
        self.assertEqual(t1.status_code, 201, t1.text)
        thread_id = t1.json()["id"]
        msgs_before = self.client.get(f"/api/inquiries/{thread_id}/messages", headers=cust_h).json()

        t2 = self.client.post(
            "/api/inquiries",
            headers=cust_h,
            json={"property_id": "prop-banana-2", "initial_message": "Hello, is this still available?"},
        )
        self.assertEqual(t2.status_code, 201)
        msgs = self.client.get(f"/api/inquiries/{thread_id}/messages", headers=cust_h).json()
        self.assertEqual(len(msgs), len(msgs_before))

        # Agent sees unread_count == 1 until POST /read
        agent_threads = self.client.get("/api/inquiries", headers=agent_h).json()
        matched = next(t for t in agent_threads if t["id"] == thread_id)
        self.assertEqual(matched["unread_count"], 1)
        self.assertEqual(
            self.client.post(f"/api/inquiries/{thread_id}/read", headers=agent_h).status_code,
            200,
        )
        agent_threads_after = self.client.get("/api/inquiries", headers=agent_h).json()
        matched_after = next(t for t in agent_threads_after if t["id"] == thread_id)
        self.assertEqual(matched_after["unread_count"], 0)

        # Non-participant landlord cannot request a ws-ticket and cannot connect via token
        self.assertEqual(
            self.client.post(f"/api/inquiries/{thread_id}/ws-ticket", headers=landlord_h).status_code,
            403,
        )
        landlord_tok = self._login("landlord@jajarent.com")
        for bad_url in (
            f"/ws/inquiries/{thread_id}?token={landlord_tok}",
            f"/ws/inquiries/{thread_id}?ticket=invalid-ticket",
        ):
            with self.assertRaises(WebSocketDisconnect) as ctx:
                with self.client.websocket_connect(bad_url) as ws:
                    ws.receive_text()
            self.assertEqual(ctx.exception.code, 4401)

        # Issue WS ticket and connect via WebSocket: malformed JSON -> error frame, valid JSON -> broadcast frame
        ticket_res = self.client.post(f"/api/inquiries/{thread_id}/ws-ticket", headers=cust_h)
        self.assertEqual(ticket_res.status_code, 200)
        ticket = ticket_res.json()["ticket"]
        with self.client.websocket_connect(f"/ws/inquiries/{thread_id}?ticket={ticket}") as ws:
            ws.send_text("not-valid-json{{{")
            err_frame = ws.receive_json()
            self.assertIn("error", err_frame)

            ws.send_json({"content": "Can I inspect tomorrow?"})
            msg_frame = ws.receive_json()
            self.assertEqual(msg_frame["content"], "Can I inspect tomorrow?")

        # Ticket cannot be reused
        with self.assertRaises(WebSocketDisconnect) as ctx:
            with self.client.websocket_connect(f"/ws/inquiries/{thread_id}?ticket={ticket}") as ws:
                ws.receive_text()
        self.assertEqual(ctx.exception.code, 4401)

        # Suspended user cannot open WS even with a pre-issued ticket
        t3 = self.client.post(f"/api/inquiries/{thread_id}/ws-ticket", headers=cust_h).json()["ticket"]
        self.assertEqual(
            self.client.patch("/api/users/u-customer-1", headers=admin_h, json={"is_suspended": True}).status_code,
            200,
        )
        with self.assertRaises(WebSocketDisconnect) as ctx:
            with self.client.websocket_connect(f"/ws/inquiries/{thread_id}?ticket={t3}") as ws:
                ws.receive_text()
        self.assertEqual(ctx.exception.code, 4401)

    # ------------------------------------------------------------------
    # Phase 4 & 5: Inspections, Offers, Transactions, Alerts
    # ------------------------------------------------------------------

    def test_inspection_booking_guards_and_noshow_antigriefing(self):
        cust_h = self._auth("customer@jajarent.com")
        agent_h = self._auth("agent@jajarent.com")
        landlord_h = self._auth("landlord@jajarent.com")

        # Past date rejected
        past = self.client.post(
            "/api/inspections",
            headers=cust_h,
            json={
                "property_id": "prop-ikoyi-1",
                "scheduled_at": (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat(),
                "mode": "in_person",
            },
        )
        self.assertEqual(past.status_code, 400)

        # Valid booking + host overlap rejection (409)
        slot_time = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()
        ok = self.client.post(
            "/api/inspections",
            headers=cust_h,
            json={"property_id": "prop-ikoyi-1", "scheduled_at": slot_time, "mode": "in_person"},
        )
        self.assertEqual(ok.status_code, 201, ok.text)
        insp_id = ok.json()["id"]

        overlap = self.client.post(
            "/api/inspections",
            headers=cust_h,
            json={"property_id": "prop-banana-2", "scheduled_at": slot_time, "mode": "in_person"},
        )
        self.assertEqual(overlap.status_code, 409)

        # Landlord of agent-managed property can see the inspection
        ll_insp = self.client.get("/api/inspections", headers=landlord_h)
        self.assertEqual(ll_insp.status_code, 200)
        self.assertTrue(any(i["id"] == insp_id for i in ll_insp.json()))

        # Host cannot cancel via PATCH (must use /cancel-or-noshow)
        bypass = self.client.patch(
            f"/api/inspections/{insp_id}",
            headers=agent_h,
            json={"status": "cancelled"},
        )
        self.assertEqual(bypass.status_code, 400)

        # Customer cannot grief-report no-show on a 'requested' or future inspection
        grief = self.client.post(
            f"/api/inspections/{insp_id}/cancel-or-noshow",
            headers=cust_h,
            json={"reason": "No show", "is_no_show": True},
        )
        self.assertEqual(grief.status_code, 400)

        # Host reporting customer no-show does NOT penalize host or grant priority rebook
        cust_ns = self.client.post(
            f"/api/inspections/{insp_id}/cancel-or-noshow",
            headers=agent_h,
            json={"reason": "Customer missed viewing", "is_no_show": True, "no_show_party": "customer"},
        )
        self.assertEqual(cust_ns.status_code, 200, cust_ns.text)
        self.assertFalse(cust_ns.json()["priority_rebook_eligible"])

        # Book another inspection and have host cancel -> logs 1 AgentCancellationLog; priority-rebook validates host role
        ok2 = self.client.post(
            "/api/inspections",
            headers=cust_h,
            json={
                "property_id": "prop-ikoyi-1",
                "scheduled_at": (datetime.now(timezone.utc) + timedelta(days=3)).isoformat(),
                "mode": "video_call",
            },
        ).json()
        host_cancel = self.client.post(
            f"/api/inspections/{ok2['id']}/cancel-or-noshow",
            headers=agent_h,
            json={"reason": "Sudden traffic emergency", "is_no_show": False},
        )
        self.assertEqual(host_cancel.status_code, 200)
        self.assertTrue(host_cancel.json()["priority_rebook_eligible"])

        with Session(self.engine) as session:
            logs = session.exec(
                select(AgentCancellationLog).where(AgentCancellationLog.inspection_id == ok2["id"])
            ).all()
            self.assertEqual(len(logs), 1)

        bad_rebook = self.client.post(
            f"/api/inspections/{ok2['id']}/priority-rebook",
            headers=cust_h,
            json={
                "host_id": "u-customer-1",
                "scheduled_at": (datetime.now(timezone.utc) + timedelta(days=4)).isoformat(),
                "mode": "in_person",
            },
        )
        self.assertEqual(bad_rebook.status_code, 400)

    def test_offer_state_machine_closing_after_closing_prompt_and_alerts(self):
        cust_h = self._auth("customer@jajarent.com")
        agent_h = self._auth("agent@jajarent.com")
        admin_h = self._auth("admin@jajarent.com")

        # Negative offer & mismatched deal_type rejected
        self.assertEqual(
            self.client.post(
                "/api/offers",
                headers=cust_h,
                json={"property_id": "prop-ikoyi-1", "deal_type": "purchase", "offered_amount_ngn": -100},
            ).status_code,
            422,
        )
        self.assertEqual(
            self.client.post(
                "/api/offers",
                headers=cust_h,
                json={"property_id": "prop-ikoyi-1", "deal_type": "shortlet", "offered_amount_ngn": 500000},
            ).status_code,
            400,
        )

        # Create customer alert with bad max_price -> 422; valid alert notifies on property publish
        self.assertEqual(
            self.client.post(
                "/api/alerts",
                headers=cust_h,
                json={"label": "Bad", "filters": {"max_price": "abc"}},
            ).status_code,
            422,
        )
        alert = self.client.post(
            "/api/alerts",
            headers=cust_h,
            json={"label": "Ikoyi Detached", "filters": {"city": "Lagos", "listing_type": "buy", "max_price": 200000000}},
        )
        self.assertEqual(alert.status_code, 201)

        # Create & submit & approve new property -> triggers search alert notification
        new_prop = self.client.post(
            "/api/properties",
            headers=agent_h,
            json={
                "title": "Ikoyi Garden House",
                "description": "Alert match listing",
                "listing_type": "buy",
                "property_type": "detached",
                "price_ngn": 150000000,
                "state": "Lagos",
                "city": "Lagos",
                "area": "Ikoyi",
                "address": "22 Glover Road",
                "bedrooms": 4,
                "bathrooms": 4,
                "toilets": 5,
            },
        ).json()
        self.client.post(f"/api/properties/{new_prop['id']}/submit", headers=agent_h)
        pub_res = self.client.post(
            f"/api/properties/{new_prop['id']}/review",
            headers=admin_h,
            json={"decision": "approve", "notes": "Looks good"},
        )
        self.assertEqual(pub_res.status_code, 200, pub_res.text)

        cust_notifs = self.client.get("/api/notifications", headers=cust_h).json()
        self.assertTrue(any(n["category"] == "search_alert" for n in cust_notifs))

        # Two offers on prop-ikoyi-1: accepting o1 reserves property so o2 cannot double-reserve (409);
        # declining o1 releases property back to published so o2 can then be accepted and closed.
        o1 = self.client.post(
            "/api/offers",
            headers=cust_h,
            json={"property_id": "prop-ikoyi-1", "deal_type": "purchase", "offered_amount_ngn": 410000000},
        ).json()
        o2 = self.client.post(
            "/api/offers",
            headers=cust_h,
            json={"property_id": "prop-ikoyi-1", "deal_type": "purchase", "offered_amount_ngn": 420000000},
        ).json()
        self.assertEqual(
            self.client.patch(f"/api/offers/{o1['id']}/status", headers=agent_h, json={"status": "accepted"}).status_code,
            200,
        )
        self.assertEqual(
            self.client.patch(f"/api/offers/{o2['id']}/status", headers=agent_h, json={"status": "accepted"}).status_code,
            409,
        )
        # Customer cannot cancel an already-accepted offer; declining o1 returns property to published, then accepting o2 reserves it
        self.assertEqual(
            self.client.patch(f"/api/offers/{o1['id']}/status", headers=cust_h, json={"status": "cancelled"}).status_code,
            400,
        )
        self.assertEqual(
            self.client.patch(f"/api/offers/{o1['id']}/status", headers=agent_h, json={"status": "declined"}).status_code,
            200,
        )
        self.assertEqual(self.client.get("/api/properties/prop-ikoyi-1").json()["status"], "published")
        self.assertEqual(
            self.client.patch(f"/api/offers/{o2['id']}/status", headers=agent_h, json={"status": "accepted"}).status_code,
            200,
        )
        prop_after_accept = self.client.get("/api/properties/prop-ikoyi-1").json()
        self.assertEqual(prop_after_accept["status"], "reserved")

        # Cannot reopen declined offer
        self.assertEqual(
            self.client.patch(f"/api/offers/{o1['id']}/status", headers=agent_h, json={"status": "accepted"}).status_code,
            400,
        )

        # Negative fee rejected on confirm-offer; valid confirm-offer closes deal & creates after_closing prompt
        self.assertEqual(
            self.client.post(
                f"/api/transactions/confirm-offer/{o2['id']}",
                headers=admin_h,
                json={"agency_fee_ngn": -50},
            ).status_code,
            422,
        )
        closed = self.client.post(
            f"/api/transactions/confirm-offer/{o2['id']}",
            headers=admin_h,
            json={"payment_method": "bank_transfer", "payment_reference": "REF-AUDIT-1"},
        )
        self.assertEqual(closed.status_code, 201, closed.text)

        # Direct transaction on now-sold property is blocked (400)
        double_sale = self.client.post(
            "/api/transactions",
            headers=admin_h,
            json={
                "property_id": "prop-ikoyi-1",
                "buyer_id": "u-customer-1",
                "transaction_type": "purchase",
                "base_amount_ngn": 420000000,
            },
        )
        self.assertEqual(double_sale.status_code, 400)

        # Customer receives after_closing review prompt
        prompts = self.client.get("/api/reviews/pending-prompts", headers=cust_h).json()
        self.assertTrue(any(p["trigger_type"] == "after_closing" for p in prompts))


if __name__ == "__main__":
    unittest.main()
