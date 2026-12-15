from datetime import datetime, timedelta
import hashlib
import hmac
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlalchemy.pool import StaticPool
from sqlmodel import SQLModel, Session, create_engine, select

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("ENV_FILE", str(BACKEND_DIR / ".env"))

from app.config import get_settings  # noqa: E402
from app.database import get_session  # noqa: E402
from app.main import app  # noqa: E402
from app.models.deal import Inspection  # noqa: E402
from app.models.notification import Notification  # noqa: E402
from app.models.ops import OpsSettings  # noqa: E402
from app.models.payment import Payment, PaystackWebhookEvent  # noqa: E402
from app.models.property import Property  # noqa: E402
from app.security import utc_now  # noqa: E402
from app.seed import DEMO_PASSWORD, seed_data  # noqa: E402
from app.services.amenity_catalog import seed_amenities_if_needed  # noqa: E402
from app.services.nigeria_dataset import seed_locations_if_needed  # noqa: E402
from app.services.paystack import PaystackService  # noqa: E402


TEST_PAYSTACK_SECRET = "sk_test_booking_safety_secret_123456"


def _sign_paystack(raw_body: bytes, secret: str = TEST_PAYSTACK_SECRET) -> str:
    return hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha512).hexdigest()


class BookingAndPaymentSafetyTests(unittest.TestCase):
    def setUp(self) -> None:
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

        self._orig_paystack_secret = get_settings().paystack_secret_key
        get_settings().paystack_secret_key = TEST_PAYSTACK_SECRET

    def tearDown(self) -> None:
        get_settings().paystack_secret_key = self._orig_paystack_secret
        app.dependency_overrides.clear()
        self.engine.dispose()

    def _login(self, email: str) -> str:
        res = self.client.post("/api/auth/login", json={"email": email, "password": DEMO_PASSWORD})
        self.assertEqual(res.status_code, 200, res.text)
        return res.json()["token"]

    def _auth(self, email: str) -> dict:
        return {"Authorization": f"Bearer {self._login(email)}"}

    def _set_property_fee(self, property_id: str, fee_ngn: int, platform_fee_ngn: int = 0) -> None:
        with Session(self.engine) as session:
            prop = session.get(Property, property_id)
            assert prop is not None
            prop.inspection_fee_ngn = fee_ngn
            session.add(prop)
            cfg = session.get(OpsSettings, "default")
            if not cfg:
                cfg = OpsSettings(id="default")
            cfg.booking_platform_fee_ngn = platform_fee_ngn
            session.add(cfg)
            session.commit()

    def test_fee_snapshot_immutability_and_24h_response_expiry(self) -> None:
        cust_h = self._auth("customer@jajarent.com")
        agent_h = self._auth("agent@jajarent.com")
        self._set_property_fee("prop-ikoyi-1", fee_ngn=5000, platform_fee_ngn=500)

        slot = (utc_now() + timedelta(days=3)).isoformat()
        booked = self.client.post(
            "/api/inspections",
            headers=cust_h,
            json={"property_id": "prop-ikoyi-1", "scheduled_at": slot, "mode": "in_person"},
        )
        self.assertEqual(booked.status_code, 201, booked.text)
        bdata = booked.json()
        booking_id = bdata["id"]
        self.assertEqual(bdata["status"], "pending_advertiser")
        self.assertEqual(bdata["inspection_fee_ngn"], 5000)
        self.assertEqual(bdata["platform_fee_ngn"], 500)
        self.assertEqual(bdata["total_fee_ngn"], 5500)
        self.assertEqual(bdata["fee_currency"], "NGN")
        self.assertIsNotNone(bdata["response_deadline"])
        self.assertIsNone(bdata["payment_id"])

        # Changing the property fee afterward must NOT mutate the booking's fee snapshot
        self._set_property_fee("prop-ikoyi-1", fee_ngn=25000, platform_fee_ngn=2000)
        fetched = self.client.get(f"/api/inspections/{booking_id}", headers=cust_h)
        self.assertEqual(fetched.status_code, 200)
        self.assertEqual(fetched.json()["total_fee_ngn"], 5500)

        # Simulate elapsed 24h response deadline -> booking expires and slot is freed
        with Session(self.engine) as session:
            row = session.get(Inspection, booking_id)
            assert row is not None
            row.response_deadline = utc_now() - timedelta(minutes=5)
            session.add(row)
            session.commit()

        # Advertiser accepting an overdue booking must fail and mark it expired
        late_accept = self.client.post(f"/api/inspections/{booking_id}/accept", headers=agent_h)
        self.assertEqual(late_accept.status_code, 400)

        expired_view = self.client.get(f"/api/inspections/{booking_id}", headers=cust_h).json()
        self.assertEqual(expired_view["status"], "expired")
        self.assertEqual(expired_view["expired_reason"], "advertiser_timeout")

        # Renter can now request the same slot again since the expired booking released it
        re_request = self.client.post(
            "/api/inspections",
            headers=cust_h,
            json={"property_id": "prop-ikoyi-1", "scheduled_at": slot, "mode": "in_person"},
        )
        self.assertEqual(re_request.status_code, 201, re_request.text)
        self.assertEqual(re_request.json()["total_fee_ngn"], 27000)

    def test_decline_frees_slot_and_free_vs_paid_accept_paths(self) -> None:
        cust_h = self._auth("customer@jajarent.com")
        agent_h = self._auth("agent@jajarent.com")

        # 1. Free (₦0) listing accepts directly to 'confirmed'
        slot_free = (utc_now() + timedelta(days=2)).isoformat()
        free_req = self.client.post(
            "/api/inspections",
            headers=cust_h,
            json={"property_id": "prop-banana-2", "scheduled_at": slot_free, "mode": "video_call"},
        ).json()
        free_acc = self.client.post(f"/api/inspections/{free_req['id']}/accept", headers=agent_h)
        self.assertEqual(free_acc.status_code, 200, free_acc.text)
        self.assertEqual(free_acc.json()["status"], "confirmed")
        self.assertIsNone(free_acc.json()["payment_deadline"])

        # 2. Decline releases slot so renter can book another time at the same slot
        slot_paid = (utc_now() + timedelta(days=4)).isoformat()
        self._set_property_fee("prop-ikoyi-1", fee_ngn=10000)
        req1 = self.client.post(
            "/api/inspections",
            headers=cust_h,
            json={"property_id": "prop-ikoyi-1", "scheduled_at": slot_paid, "mode": "in_person"},
        ).json()
        declined = self.client.post(
            f"/api/inspections/{req1['id']}/decline",
            headers=agent_h,
            json={"reason": "Owner unavailable at that hour"},
        )
        self.assertEqual(declined.status_code, 200, declined.text)
        self.assertEqual(declined.json()["status"], "declined")
        self.assertEqual(declined.json()["decline_reason"], "Owner unavailable at that hour")

        req2 = self.client.post(
            "/api/inspections",
            headers=cust_h,
            json={"property_id": "prop-ikoyi-1", "scheduled_at": slot_paid, "mode": "in_person"},
        )
        self.assertEqual(req2.status_code, 201, req2.text)

        # 3. Paid booking accept -> awaiting_payment with payment_deadline
        acc = self.client.post(f"/api/inspections/{req2.json()['id']}/accept", headers=agent_h)
        self.assertEqual(acc.status_code, 200, acc.text)
        self.assertEqual(acc.json()["status"], "awaiting_payment")
        self.assertIsNotNone(acc.json()["payment_deadline"])

    def test_payment_failure_retry_and_idempotent_paystack_webhook_and_verify(self) -> None:
        cust_h = self._auth("customer@jajarent.com")
        agent_h = self._auth("agent@jajarent.com")
        self._set_property_fee("prop-ikoyi-1", fee_ngn=7500, platform_fee_ngn=500)

        slot = (utc_now() + timedelta(days=5)).isoformat()
        booking = self.client.post(
            "/api/inspections",
            headers=cust_h,
            json={"property_id": "prop-ikoyi-1", "scheduled_at": slot, "mode": "in_person"},
        ).json()
        bid = booking["id"]
        self.client.post(f"/api/inspections/{bid}/accept", headers=agent_h)

        # 1. Initialize first payment attempt -> fails via Paystack verify
        with patch.object(
            PaystackService,
            "initialize_transaction",
            side_effect=lambda **kw: {
                "authorization_url": f"https://checkout.paystack.com/{kw['reference']}",
                "access_code": "acc_fail_1",
                "reference": kw["reference"],
            },
        ):
            init1 = self.client.post(f"/api/inspections/{bid}/pay", headers=cust_h)
        self.assertEqual(init1.status_code, 200, init1.text)
        ref1 = init1.json()["reference"]
        self.assertEqual(init1.json()["amount_ngn"], 8000)

        with patch.object(
            PaystackService,
            "verify_transaction",
            return_value={
                "id": 90001,
                "status": "failed",
                "reference": ref1,
                "amount": 8000 * 100,
                "currency": "NGN",
                "gateway_response": "Insufficient funds",
            },
        ):
            fail_res = self.client.get("/api/payments/paystack/verify", params={"reference": ref1})
        self.assertEqual(fail_res.status_code, 402)

        after_fail = self.client.get(f"/api/inspections/{bid}", headers=cust_h).json()
        self.assertEqual(after_fail["status"], "payment_failed")

        # 2. Retry payment before deadline -> creates new Payment & returns to awaiting_payment
        with patch.object(
            PaystackService,
            "initialize_transaction",
            side_effect=lambda **kw: {
                "authorization_url": f"https://checkout.paystack.com/{kw['reference']}",
                "access_code": "acc_ok_2",
                "reference": kw["reference"],
            },
        ):
            init2 = self.client.post(f"/api/inspections/{bid}/pay", headers=cust_h)
        self.assertEqual(init2.status_code, 200, init2.text)
        ref2 = init2.json()["reference"]
        self.assertNotEqual(ref1, ref2)

        # 3. Webhook signature validation: missing/bad signature -> 401
        raw_payload = json.dumps(
            {
                "event": "charge.success",
                "data": {"id": 90002, "reference": ref2, "amount": 800000, "currency": "NGN"},
            }
        ).encode("utf-8")
        bad_sig = self.client.post(
            "/api/payments/paystack/webhook",
            content=raw_payload,
            headers={"Content-Type": "application/json", "x-paystack-signature": "bad-sig"},
        )
        self.assertEqual(bad_sig.status_code, 401)

        with Session(self.engine) as session:
            notifs_before = len(session.exec(select(Notification)).all())

        # 4. Valid charge.success webhook verifies with Paystack and transitions booking -> 'paid' once
        verify_mock_payload = {
            "id": 90002,
            "status": "success",
            "reference": ref2,
            "amount": 8000 * 100,
            "currency": "NGN",
            "channel": "card",
            "gateway_response": "Successful",
            "paid_at": datetime.utcnow().isoformat() + "Z",
        }
        with patch.object(
            PaystackService,
            "verify_transaction",
            return_value=verify_mock_payload,
        ) as mock_verify:
            wh1 = self.client.post(
                "/api/payments/paystack/webhook",
                content=raw_payload,
                headers={
                    "Content-Type": "application/json",
                    "x-paystack-signature": _sign_paystack(raw_payload),
                },
            )
            self.assertEqual(wh1.status_code, 200, wh1.text)
            self.assertEqual(wh1.json()["status"], "paid")
            self.assertFalse(wh1.json()["duplicate"])
            self.assertEqual(mock_verify.call_count, 1)

            with Session(self.engine) as session:
                notifs_after_first = len(session.exec(select(Notification)).all())
                self.assertEqual(notifs_after_first - notifs_before, 2)  # renter + host

            # 5. Repeated identical webhook returns duplicate=True with ZERO extra verify calls, payments, or notifications
            wh2 = self.client.post(
                "/api/payments/paystack/webhook",
                content=raw_payload,
                headers={
                    "Content-Type": "application/json",
                    "x-paystack-signature": _sign_paystack(raw_payload),
                },
            )
            self.assertEqual(wh2.status_code, 200, wh2.text)
            self.assertTrue(wh2.json()["duplicate"])
            self.assertEqual(mock_verify.call_count, 1)

            # 6. Subsequent /verify callback is also strictly idempotent
            verify_again = self.client.get("/api/payments/paystack/verify", params={"reference": ref2})
            self.assertEqual(verify_again.status_code, 200, verify_again.text)
            self.assertTrue(verify_again.json()["already_applied"])
            self.assertEqual(verify_again.json()["booking_status"], "paid")
            self.assertEqual(mock_verify.call_count, 1)

        with Session(self.engine) as session:
            notifs_final = len(session.exec(select(Notification)).all())
            self.assertEqual(notifs_final, notifs_after_first)
            events = session.exec(select(PaystackWebhookEvent)).all()
            self.assertEqual(len(events), 1)
            payments = session.exec(select(Payment).where(Payment.booking_id == bid)).all()
            self.assertEqual(len(payments), 2)
            self.assertEqual(sum(1 for p in payments if p.status == "succeeded"), 1)

        # 7. Host completes paid booking -> creates review prompt
        done = self.client.patch(
            f"/api/inspections/{bid}",
            headers=agent_h,
            json={"status": "completed"},
        )
        self.assertEqual(done.status_code, 200, done.text)
        self.assertEqual(done.json()["status"], "completed")

    def test_late_payment_flagged_for_reconciliation_and_admin_resolution(self) -> None:
        cust_h = self._auth("customer@jajarent.com")
        agent_h = self._auth("agent@jajarent.com")
        admin_h = self._auth("admin@jajarent.com")
        self._set_property_fee("prop-ikoyi-1", fee_ngn=15000)

        slot = (utc_now() + timedelta(days=6)).isoformat()
        booking = self.client.post(
            "/api/inspections",
            headers=cust_h,
            json={"property_id": "prop-ikoyi-1", "scheduled_at": slot, "mode": "in_person"},
        ).json()
        bid = booking["id"]
        self.client.post(f"/api/inspections/{bid}/accept", headers=agent_h)

        with patch.object(
            PaystackService,
            "initialize_transaction",
            side_effect=lambda **kw: {
                "authorization_url": f"https://checkout.paystack.com/{kw['reference']}",
                "access_code": "acc_late",
                "reference": kw["reference"],
            },
        ):
            init = self.client.post(f"/api/inspections/{bid}/pay", headers=cust_h).json()
        ref = init["reference"]
        pid = init["payment_id"]

        # Payment deadline elapses before webhook arrives
        with Session(self.engine) as session:
            row = session.get(Inspection, bid)
            assert row is not None
            row.payment_deadline = utc_now() - timedelta(minutes=10)
            session.add(row)
            session.commit()

        raw_payload = json.dumps(
            {
                "event": "charge.success",
                "data": {"id": 91001, "reference": ref, "amount": 1500000, "currency": "NGN"},
            }
        ).encode("utf-8")

        with patch.object(
            PaystackService,
            "verify_transaction",
            return_value={
                "id": 91001,
                "status": "success",
                "reference": ref,
                "amount": 15000 * 100,
                "currency": "NGN",
                "channel": "bank_transfer",
                "gateway_response": "Approved",
                "paid_at": datetime.utcnow().isoformat() + "Z",
            },
        ):
            wh = self.client.post(
                "/api/payments/paystack/webhook",
                content=raw_payload,
                headers={
                    "Content-Type": "application/json",
                    "x-paystack-signature": _sign_paystack(raw_payload),
                },
            )
        self.assertEqual(wh.status_code, 200, wh.text)
        self.assertEqual(wh.json()["status"], "paid_late")
        self.assertEqual(wh.json()["reconciliation_status"], "flagged")

        # Booking MUST remain expired & flagged for reconciliation, NOT silently confirmed as paid
        booking_after = self.client.get(f"/api/inspections/{bid}", headers=cust_h).json()
        self.assertEqual(booking_after["status"], "expired")
        self.assertEqual(booking_after["expired_reason"], "payment_timeout")
        self.assertTrue(booking_after["needs_reconciliation"])

        # Admin sees flagged payment in reconciliation queue and resolves by marking refunded
        queue = self.client.get("/api/payments/reconciliation", headers=admin_h)
        self.assertEqual(queue.status_code, 200, queue.text)
        flagged_items = queue.json()
        self.assertTrue(any(item["id"] == pid for item in flagged_items))

        counts = self.client.get("/api/ops/queue-counts", headers=admin_h).json()
        self.assertGreaterEqual(counts["payments_flagged_reconciliation"], 1)

        reconciled = self.client.post(
            f"/api/payments/{pid}/reconcile",
            headers=admin_h,
            json={"action": "refund_marked", "notes": "Refunded via Paystack dashboard."},
        )
        self.assertEqual(reconciled.status_code, 200, reconciled.text)
        self.assertEqual(reconciled.json()["reconciliation_status"], "resolved_refunded")
        self.assertEqual(reconciled.json()["status"], "refunded")

        booking_resolved = self.client.get(f"/api/inspections/{bid}", headers=cust_h).json()
        self.assertFalse(booking_resolved["needs_reconciliation"])
        self.assertEqual(booking_resolved["status"], "expired")

    def test_duplicate_payment_flagged_and_honor_booking_reconciliation(self) -> None:
        cust_h = self._auth("customer@jajarent.com")
        agent_h = self._auth("agent@jajarent.com")
        admin_h = self._auth("admin@jajarent.com")
        self._set_property_fee("prop-ikoyi-1", fee_ngn=12000)

        # 1. Second payment reference settling on an already-paid booking is flagged for reconciliation
        slot1 = (utc_now() + timedelta(days=7)).isoformat()
        b1 = self.client.post(
            "/api/inspections",
            headers=cust_h,
            json={"property_id": "prop-ikoyi-1", "scheduled_at": slot1, "mode": "in_person"},
        ).json()
        b1_id = b1["id"]
        self.client.post(f"/api/inspections/{b1_id}/accept", headers=agent_h)

        with patch.object(
            PaystackService,
            "initialize_transaction",
            side_effect=lambda **kw: {
                "authorization_url": f"https://checkout.paystack.com/{kw['reference']}",
                "access_code": "acc_1",
                "reference": kw["reference"],
            },
        ):
            init_primary = self.client.post(f"/api/inspections/{b1_id}/pay", headers=cust_h).json()

        # Simulate a second payment attempt row created for the same booking (e.g. concurrent checkout)
        dup_ref = "JJR-BK-DUPTEST0001"
        with Session(self.engine) as session:
            dup_pay = Payment(
                id="pay-dup-1",
                provider="paystack",
                purpose="inspection_booking",
                reference=dup_ref,
                booking_id=b1_id,
                property_id="prop-ikoyi-1",
                payer_id="u-customer-1",
                amount_ngn=12000,
                amount_kobo=1200000,
                currency="NGN",
                status="initialized",
            )
            session.add(dup_pay)
            session.commit()

        # Primary payment succeeds
        with patch.object(
            PaystackService,
            "verify_transaction",
            return_value={
                "id": 92001,
                "status": "success",
                "reference": init_primary["reference"],
                "amount": 1200000,
                "currency": "NGN",
            },
        ):
            res_primary = self.client.get(
                "/api/payments/paystack/verify", params={"reference": init_primary["reference"]}
            )
        self.assertEqual(res_primary.status_code, 200)
        self.assertEqual(res_primary.json()["booking_status"], "paid")

        # Duplicate payment settles later -> flagged without overwriting primary booking.payment_id
        with patch.object(
            PaystackService,
            "verify_transaction",
            return_value={
                "id": 92002,
                "status": "success",
                "reference": dup_ref,
                "amount": 1200000,
                "currency": "NGN",
            },
        ):
            res_dup = self.client.get("/api/payments/paystack/verify", params={"reference": dup_ref})
        self.assertEqual(res_dup.status_code, 200, res_dup.text)
        self.assertEqual(res_dup.json()["reconciliation_status"], "flagged")

        b1_state = self.client.get(f"/api/inspections/{b1_id}", headers=cust_h).json()
        self.assertEqual(b1_state["payment_reference"], init_primary["reference"])
        self.assertTrue(b1_state["needs_reconciliation"])

        # 2. Admin can honor an expired booking when slot is still free
        slot2 = (utc_now() + timedelta(days=8)).isoformat()
        b2 = self.client.post(
            "/api/inspections",
            headers=cust_h,
            json={"property_id": "prop-ikoyi-1", "scheduled_at": slot2, "mode": "in_person"},
        ).json()
        b2_id = b2["id"]
        self.client.post(f"/api/inspections/{b2_id}/accept", headers=agent_h)
        with patch.object(
            PaystackService,
            "initialize_transaction",
            side_effect=lambda **kw: {
                "authorization_url": f"https://checkout.paystack.com/{kw['reference']}",
                "access_code": "acc_2",
                "reference": kw["reference"],
            },
        ):
            init2 = self.client.post(f"/api/inspections/{b2_id}/pay", headers=cust_h).json()

        with Session(self.engine) as session:
            row2 = session.get(Inspection, b2_id)
            assert row2 is not None
            row2.payment_deadline = utc_now() - timedelta(minutes=5)
            session.add(row2)
            session.commit()

        with patch.object(
            PaystackService,
            "verify_transaction",
            return_value={
                "id": 92003,
                "status": "success",
                "reference": init2["reference"],
                "amount": 1200000,
                "currency": "NGN",
            },
        ):
            late_res = self.client.get(
                "/api/payments/paystack/verify", params={"reference": init2["reference"]}
            )
        self.assertEqual(late_res.status_code, 200)
        self.assertEqual(late_res.json()["reconciliation_status"], "flagged")

        honored = self.client.post(
            f"/api/payments/{init2['payment_id']}/reconcile",
            headers=admin_h,
            json={"action": "honor_booking", "notes": "Slot still open; honored by Ops."},
        )
        self.assertEqual(honored.status_code, 200, honored.text)
        self.assertEqual(honored.json()["reconciliation_status"], "resolved_honored")
        self.assertEqual(honored.json()["booking_status"], "paid")


if __name__ == "__main__":
    unittest.main()
