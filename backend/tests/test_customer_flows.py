from datetime import datetime, timedelta
from pathlib import Path
import tempfile
import unittest

from fastapi.testclient import TestClient
from sqlmodel import SQLModel, Session, create_engine, select

from app.database import get_session
from app.main import app
from app.seed import DEMO_PASSWORD, seed_data


class CustomerFlowsTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        db_path = Path(self.tmp_dir.name) / "test_flows.db"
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

    def _headers(self, email: str) -> dict:
        return {"Authorization": f"Bearer {self._login(email)['token']}"}

    def test_phase1_search_backwards_price_fuzzy_area_and_closest_options(self) -> None:
        # 1. Backwards price range auto-swap
        res = self.client.get(
            "/api/properties/search",
            params={"min_price": 900_000_000, "max_price": 500_000_000},
        )
        self.assertEqual(res.status_code, 200, res.text)
        data = res.json()
        self.assertTrue(data["price_swapped"])
        self.assertEqual(data["effective_min_price"], 500_000_000)
        self.assertEqual(data["effective_max_price"], 900_000_000)
        self.assertGreaterEqual(len(data["items"]), 1)

        # 2. Unlisted area suggests closest listed areas
        fuzzy = self.client.get("/api/properties/search", params={"area": "Ikoyii"})
        self.assertEqual(fuzzy.status_code, 200)
        fdata = fuzzy.json()
        self.assertTrue(fdata["area_not_found"])
        suggested_names = [s["area"] for s in fdata["area_suggestions"]]
        self.assertIn("Ikoyi", suggested_names)

        # 3. Zero exact matches -> Closest Options bundle (higher_price, typical_prices, relaxed_filter)
        zero = self.client.get(
            "/api/properties/search",
            params={
                "listing_type": "buy",
                "area": "Ikoyi",
                "max_price": 550_000_000,
                "bedrooms": 5,
            },
        )
        self.assertEqual(zero.status_code, 200, zero.text)
        zdata = zero.json()
        self.assertEqual(len(zdata["items"]), 0)
        bundle = zdata["closest_options"]
        self.assertIsNotNone(bundle)
        self.assertGreaterEqual(len(bundle["higher_price"]), 1)
        self.assertEqual(bundle["higher_price"][0]["price_gap_ngn"], 130_000_000)
        self.assertIsNotNone(bundle["typical_prices"])
        self.assertEqual(bundle["typical_prices"]["area"], "Ikoyi")

        # 4. Nearest area lookup (Lagos Island coords -> Ikoyi/VI)
        near = self.client.get("/api/catalog/nearest-area", params={"lat": 6.454, "lng": 3.435})
        self.assertEqual(near.status_code, 200)
        self.assertEqual(near.json()["match"]["area"], "Ikoyi")

        # 5. Similar properties for a sold listing
        sim = self.client.get("/api/properties/chevron-stone-terrace-lagos/similar")
        self.assertEqual(sim.status_code, 200)
        self.assertGreaterEqual(len(sim.json()), 1)

    def test_phase1_and_2_saved_alerts_and_notifications(self) -> None:
        cust_h = self._headers("customer@jajarent.com")

        # Save & list saved property
        saved = self.client.post("/api/saved-properties/prop-ikoyi-1", headers=cust_h)
        self.assertEqual(saved.status_code, 201, saved.text)
        self.assertTrue(saved.json()["property"]["is_saved"])

        # Create search alert -> creates confirmation notification + delivery logs
        alert = self.client.post(
            "/api/alerts",
            headers=cust_h,
            json={"filters": {"area": "Ikoyi", "listing_type": "buy", "max_price": 500_000_000}},
        )
        self.assertEqual(alert.status_code, 201, alert.text)

        notifs = self.client.get("/api/notifications", headers=cust_h)
        self.assertEqual(notifs.status_code, 200)
        items = notifs.json()
        self.assertGreaterEqual(len(items), 1)
        alert_notif = next(n for n in items if n["category"] == "search_alert")

        # Verify delivery logs record in_app, fcm_push, and email_resend (never sms)
        logs = self.client.get(
            f"/api/notifications/{alert_notif['id']}/delivery-logs", headers=cust_h
        )
        self.assertEqual(logs.status_code, 200)
        channels = {l["channel"] for l in logs.json()}
        self.assertEqual(channels, {"in_app", "fcm_push", "email_resend"})

        # Register FCM web push token
        reg = self.client.post(
            "/api/notifications/push-tokens",
            headers=cust_h,
            json={"token": "fcm-test-token-123", "device_label": "Chrome Desktop"},
        )
        self.assertEqual(reg.status_code, 201)

    def test_phase3_agent_cancellations_priority_rebook_and_ops_pattern_flag(self) -> None:
        cust_h = self._headers("customer@jajarent.com")
        agent_h = self._headers("agent@jajarent.com")
        admin_h = self._headers("admin@jajarent.com")

        # Book & cancel 3 inspections by agent -> triggers 3-in-30-days Ops Review Case
        first_insp_id = ""
        for idx in range(3):
            booked = self.client.post(
                "/api/inspections",
                headers=cust_h,
                json={
                    "property_id": "prop-ikoyi-1",
                    "scheduled_at": (datetime.utcnow() + timedelta(days=2 + idx)).isoformat(),
                    "mode": "in_person",
                    "notes": f"Viewing #{idx + 1}",
                },
            )
            self.assertEqual(booked.status_code, 201, booked.text)
            insp_id = booked.json()["id"]
            if idx == 0:
                first_insp_id = insp_id

            cancelled = self.client.post(
                f"/api/inspections/{insp_id}/cancel-or-noshow",
                headers=agent_h,
                json={"reason": f"Traffic delay #{idx + 1}", "is_no_show": False},
            )
            self.assertEqual(cancelled.status_code, 200, cancelled.text)
            self.assertTrue(cancelled.json()["priority_rebook_eligible"])

        # Customer gets priority slots (same agent + new verified agent) and priority rebooks
        slots_res = self.client.get(
            f"/api/inspections/{first_insp_id}/priority-slots", headers=cust_h
        )
        self.assertEqual(slots_res.status_code, 200, slots_res.text)
        slots = slots_res.json()
        self.assertTrue(any(s["is_same_agent"] for s in slots))
        self.assertTrue(any(not s["is_same_agent"] for s in slots))

        new_agent_slot = next(s for s in slots if not s["is_same_agent"])
        rebook = self.client.post(
            f"/api/inspections/{first_insp_id}/priority-rebook",
            headers=cust_h,
            json={
                "host_id": new_agent_slot["host_id"],
                "scheduled_at": new_agent_slot["scheduled_at"],
                "mode": "in_person",
            },
        )
        self.assertEqual(rebook.status_code, 201, rebook.text)
        self.assertEqual(rebook.json()["status"], "confirmed")
        self.assertEqual(rebook.json()["priority_rebook_of_id"], first_insp_id)

        # Customer cannot view ops-only agent record
        forbid = self.client.get("/api/ops/agents/u-agent-1/record", headers=cust_h)
        self.assertEqual(forbid.status_code, 403)

        # Admin sees auto-flagged OpsReviewCase (cancellation_pattern) and resolves with warning
        cases = self.client.get(
            "/api/ops/cases", params={"trigger_type": "cancellation_pattern"}, headers=admin_h
        )
        self.assertEqual(cases.status_code, 200)
        self.assertGreaterEqual(len(cases.json()), 1)
        case_id = cases.json()[0]["id"]

        resolved = self.client.post(
            f"/api/ops/cases/{case_id}/resolve",
            headers=admin_h,
            json={"outcome": "warning", "notes": "Please maintain viewing reliability."},
        )
        self.assertEqual(resolved.status_code, 200, resolved.text)
        self.assertEqual(resolved.json()["outcome"], "warning")

        record = self.client.get("/api/ops/agents/u-agent-1/record", headers=admin_h)
        self.assertEqual(record.status_code, 200)
        self.assertEqual(record.json()["warning_count"], 1)
        self.assertEqual(record.json()["cancellations_total"], 3)

    def test_phase4_verified_reviews_moderation_dispute_and_dismiss_once(self) -> None:
        cust_h = self._headers("customer@jajarent.com")
        agent_h = self._headers("agent@jajarent.com")
        admin_h = self._headers("admin@jajarent.com")

        # 1. Unverified customer cannot review a property without a completed viewing
        unverified = self.client.post(
            "/api/reviews",
            headers=cust_h,
            json={"property_id": "prop-banana-2", "rating": 5, "comment": "Looks nice online"},
        )
        self.assertEqual(unverified.status_code, 403)
        self.assertIn("viewing or closed deal", unverified.json()["detail"])

        # 2. Complete a viewing -> generates pending review prompt
        booked = self.client.post(
            "/api/inspections",
            headers=cust_h,
            json={
                "property_id": "prop-banana-2",
                "scheduled_at": (datetime.utcnow() + timedelta(days=1)).isoformat(),
                "mode": "in_person",
            },
        )
        insp_id = booked.json()["id"]
        confirmed = self.client.patch(
            f"/api/inspections/{insp_id}",
            headers=agent_h,
            json={"status": "confirmed"},
        )
        self.assertEqual(confirmed.status_code, 200)
        done = self.client.patch(
            f"/api/inspections/{insp_id}",
            headers=agent_h,
            json={"status": "completed"},
        )
        self.assertEqual(done.status_code, 200)

        prompts = self.client.get("/api/reviews/pending-prompts", headers=cust_h).json()
        self.assertEqual(len(prompts), 1)
        prompt_id = prompts[0]["id"]

        # Dismiss once -> reminds once; dismiss twice -> never nags again
        d1 = self.client.post(f"/api/reviews/prompts/{prompt_id}/dismiss", headers=cust_h)
        self.assertEqual(d1.status_code, 200)
        self.assertEqual(d1.json()["dismiss_count"], 1)
        d2 = self.client.post(f"/api/reviews/prompts/{prompt_id}/dismiss", headers=cust_h)
        self.assertEqual(d2.status_code, 200)
        self.assertEqual(d2.json()["dismiss_count"], 2)
        self.assertEqual(len(self.client.get("/api/reviews/pending-prompts", headers=cust_h).json()), 0)

        # 3. Auto-moderation holds abusive review & notifies reviewer
        abusive = self.client.post(
            "/api/reviews",
            headers=cust_h,
            json={
                "property_id": "prop-banana-2",
                "rating": 1,
                "comment": "Total scammer wasted my time!",
            },
        )
        self.assertEqual(abusive.status_code, 201)
        self.assertEqual(abusive.json()["moderation_status"], "held")
        self.assertIsNotNone(abusive.json()["auto_flag_reason"])

        # 4. Clean review goes to human moderation, then publishes
        clean = self.client.post(
            "/api/reviews",
            headers=cust_h,
            json={
                "property_id": "prop-banana-2",
                "rating": 4,
                "tags": ["Punctual", "Accurate listing"],
                "comment": "Very professional tour and transparent fee breakdown.",
            },
        )
        self.assertEqual(clean.status_code, 201)
        self.assertEqual(clean.json()["moderation_status"], "pending_moderation")
        rev_id = clean.json()["id"]

        pub = self.client.post(
            f"/api/reviews/{rev_id}/moderate",
            headers=admin_h,
            json={"decision": "publish"},
        )
        self.assertEqual(pub.status_code, 200)
        self.assertEqual(pub.json()["moderation_status"], "published")

        # 5. Agent disputes published review -> Ops keeps or removes
        dispute = self.client.post(
            f"/api/reviews/{rev_id}/dispute",
            headers=agent_h,
            json={"reason": "Customer confused this unit with another tower."},
        )
        self.assertEqual(dispute.status_code, 201)
        dispute_id = dispute.json()["id"]

        resolved = self.client.post(
            f"/api/reviews/disputes/{dispute_id}/resolve",
            headers=admin_h,
            json={"decision": "keep", "notes": "Verified viewing record matches."},
        )
        self.assertEqual(resolved.status_code, 200)
        self.assertEqual(resolved.json()["status"], "kept")

    def test_live_catalog_and_location_inference_recommendations(self) -> None:
        # 1. Live catalog returns active_markets with real counts & searchable_locations
        cat = self.client.get("/api/catalog/locations")
        self.assertEqual(cat.status_code, 200)
        cdata = cat.json()
        self.assertIn("active_markets", cdata)
        self.assertIn("searchable_locations", cdata)
        active_states = {m["state"] for m in cdata["active_markets"]}
        self.assertEqual(
            active_states,
            {"Lagos", "Abuja (FCT)", "Rivers", "Oyo", "Ogun", "Enugu", "Kano"},
        )

        # 2. Guest fallback infers top popular market (Lagos)
        guest = self.client.get("/api/properties/recommendations")
        self.assertEqual(guest.status_code, 200, guest.text)
        gdata = guest.json()
        self.assertEqual(gdata["inferred_location"]["source"], "popular_market")
        self.assertEqual(gdata["inferred_location"]["state"], "Lagos")
        self.assertGreaterEqual(len(gdata["recommended"]), 4)

        # 3. Client recent search clue infers Maitama -> prioritizes Abuja listings
        clue = self.client.get(
            "/api/properties/recommendations", params={"recent_area": "Maitama"}
        )
        self.assertEqual(clue.status_code, 200)
        cldata = clue.json()
        self.assertEqual(cldata["inferred_location"]["source"], "recent_search")
        self.assertEqual(cldata["inferred_location"]["area"], "Maitama")
        self.assertEqual(cldata["recommended"][0]["area"], "Maitama")

        # 4. Signed-in user with seeded offer infers past_activity (damilola -> Victoria Island)
        dam_h = self._headers("damilola.ogunleye@jajarent.com")
        act_rec = self.client.get("/api/properties/recommendations", headers=dam_h)
        self.assertEqual(act_rec.status_code, 200)
        adata = act_rec.json()
        self.assertEqual(adata["inferred_location"]["source"], "past_activity")
        self.assertEqual(adata["inferred_location"]["area"], "Victoria Island")

        # 4b. Fresh user with profile bio clue infers profile location ("Lekki Phase 1")
        reg = self.client.post(
            "/api/auth/register",
            json={
                "name": "Bio Clue User",
                "email": "bioclue@jajarent.com",
                "password": "password123",
                "role": "customer",
            },
        )
        self.assertEqual(reg.status_code, 201, reg.text)
        from app.models.user import User

        with Session(self.engine) as s:
            u = s.get(User, reg.json()["user"]["id"])
            u.bio = "Relocating to Lekki Phase 1 next quarter"
            s.add(u)
            s.commit()

        bio_h = {"Authorization": f"Bearer {reg.json()['token']}"}
        prof_rec = self.client.get("/api/properties/recommendations", headers=bio_h)
        self.assertEqual(prof_rec.status_code, 200)
        pdata = prof_rec.json()
        self.assertEqual(pdata["inferred_location"]["source"], "profile")
        self.assertEqual(pdata["inferred_location"]["area"], "Lekki Phase 1")
        self.assertEqual(pdata["recommended"][0]["area"], "Lekki Phase 1")

        # 5. Signed-in search history overrides profile/activity on subsequent recommendations
        cust_h = self._headers("customer@jajarent.com")
        self.client.get("/api/properties/search", params={"area": "Guzape"}, headers=cust_h)
        hist_rec = self.client.get("/api/properties/recommendations", headers=cust_h)
        self.assertEqual(hist_rec.status_code, 200)
        hdata = hist_rec.json()
        self.assertEqual(hdata["inferred_location"]["source"], "recent_search")
        self.assertEqual(hdata["inferred_location"]["area"], "Guzape")
        self.assertEqual(hdata["recommended"][0]["area"], "Guzape")

    def test_all_nigeria_locations_places_and_geo_radius_search(self) -> None:
        from app.models.location import Location

        # 1. All 36 States + Abuja (FCT) seeded in Location table
        with Session(self.engine) as s:
            state_rows = s.exec(select(Location).where(Location.level == "state")).all()
            self.assertEqual(len(state_rows), 37)

        # 2. Places search finds any Nigerian state/LGA/alias without external calls
        uyo = self.client.get("/api/catalog/places", params={"q": "Uyo", "external": "false"})
        self.assertEqual(uyo.status_code, 200)
        self.assertTrue(any(p["state"] == "Akwa Ibom" for p in uyo.json()["places"]))

        vi = self.client.get("/api/catalog/places", params={"q": "VI", "external": "false"})
        self.assertEqual(vi.status_code, 200)
        self.assertTrue(any(p["area"] == "Victoria Island" for p in vi.json()["places"]))

        # 3. Publishing a listing in a brand-new estate auto-registers it in Location
        agent_h = self._headers("agent@jajarent.com")
        admin_h = self._headers("admin@jajarent.com")
        draft = self.client.post(
            "/api/properties",
            headers=agent_h,
            json={
                "title": "Orchid Estate Modern Semi-Detached",
                "price_ngn": 120_000_000,
                "state": "Lagos",
                "city": "Lagos Island & Eti-Osa",
                "area": "Orchid Estate",
                "submit_for_review": True,
            },
        )
        self.assertEqual(draft.status_code, 201, draft.text)
        pid = draft.json()["id"]
        pub = self.client.post(
            f"/api/properties/{pid}/review",
            headers=admin_h,
            json={"decision": "approve", "notes": "Approved", "title_verified": True},
        )
        self.assertEqual(pub.status_code, 200)

        orchid = self.client.get(
            "/api/catalog/places", params={"q": "Orchid", "external": "false"}
        )
        self.assertEqual(orchid.status_code, 200)
        self.assertTrue(any(p["area"] == "Orchid Estate" for p in orchid.json()["places"]))

        # 4. Radius search around Lekki Phase 1 returns nearby Lagos Island properties
        rad = self.client.get(
            "/api/properties/search",
            params={"lat": 6.4478, "lng": 3.4723, "radius_km": 6, "place_label": "Lekki Phase 1"},
        )
        self.assertEqual(rad.status_code, 200, rad.text)
        rdata = rad.json()
        self.assertGreaterEqual(len(rdata["items"]), 2)
        self.assertTrue(all(p["state"] == "Lagos" for p in rdata["items"]))

        # 5. Tight radius with 0 matches expands closest_options.nearby_areas
        tight = self.client.get(
            "/api/properties/search",
            params={"lat": 6.45, "lng": 3.45, "radius_km": 0.2, "place_label": "Mid Lagoon"},
        )
        self.assertEqual(tight.status_code, 200)
        tdata = tight.json()
        self.assertEqual(len(tdata["items"]), 0)
        self.assertGreaterEqual(len(tdata["closest_options"]["nearby_areas"]), 1)

        # 6. Map viewport bounds filter returns Lagos Island and excludes Abuja
        bounds = self.client.get(
            "/api/properties/search",
            params={"sw_lat": 6.40, "sw_lng": 3.40, "ne_lat": 6.50, "ne_lng": 3.55},
        )
        self.assertEqual(bounds.status_code, 200)
        b_items = bounds.json()["items"]
        self.assertGreaterEqual(len(b_items), 3)
        self.assertTrue(all(p["state"] == "Lagos" for p in b_items))

    def test_agent_draft_custom_locations_coordinates_and_reverse_geocode(self) -> None:
        from app.services.geocoder import _normalize_nigeria_state

        # 1. State normalization maps common external geocoder variants
        self.assertEqual(_normalize_nigeria_state("Lagos State"), "Lagos")
        self.assertEqual(_normalize_nigeria_state("Federal Capital Territory"), "Abuja (FCT)")
        self.assertEqual(_normalize_nigeria_state("Akwa Ibom State"), "Akwa Ibom")

        agent_h = self._headers("agent@jajarent.com")
        admin_h = self._headers("admin@jajarent.com")

        # 2. Agent creates a draft in a non-curated state & custom neighborhood with exact coordinates
        draft = self.client.post(
            "/api/properties",
            headers=agent_h,
            json={
                "title": "Ewet Housing Modern Villa",
                "price_ngn": 95_000_000,
                "state": "Akwa Ibom",
                "city": "Uyo",
                "area": "Ewet Housing Estate",
                "address": "Plot 12 G-Line",
                "latitude": 5.0211,
                "longitude": 7.9478,
                "floors": 0,
                "submit_for_review": True,
            },
        )
        self.assertEqual(draft.status_code, 201, draft.text)
        ddata = draft.json()
        self.assertAlmostEqual(ddata["latitude"], 5.0211, places=4)
        self.assertAlmostEqual(ddata["longitude"], 7.9478, places=4)
        self.assertEqual(ddata["area"], "Ewet Housing Estate")
        self.assertEqual(ddata["city"], "Uyo")
        self.assertEqual(ddata["state"], "Akwa Ibom")
        self.assertEqual(ddata["floors"], 0)
        pid = ddata["id"]

        # 3. Updating coordinates explicitly persists; updating area without coordinates re-resolves
        patch_coords = self.client.patch(
            f"/api/properties/{pid}",
            headers=agent_h,
            json={"latitude": 5.0255, "longitude": 7.9511},
        )
        self.assertEqual(patch_coords.status_code, 200, patch_coords.text)
        self.assertAlmostEqual(patch_coords.json()["latitude"], 5.0255, places=4)
        self.assertAlmostEqual(patch_coords.json()["longitude"], 7.9511, places=4)

        patch_area = self.client.patch(
            f"/api/properties/{pid}",
            headers=agent_h,
            json={"state": "Lagos", "city": "Lagos Island & Eti-Osa", "area": "Ikoyi"},
        )
        self.assertEqual(patch_area.status_code, 200, patch_area.text)
        self.assertAlmostEqual(patch_area.json()["latitude"], 6.4549, places=4)

        # Restore Akwa Ibom + Ewet Housing Estate coordinates before publishing
        restore = self.client.patch(
            f"/api/properties/{pid}",
            headers=agent_h,
            json={
                "state": "Akwa Ibom",
                "city": "Uyo",
                "area": "Ewet Housing Estate",
                "latitude": 5.0211,
                "longitude": 7.9478,
            },
        )
        self.assertEqual(restore.status_code, 200, restore.text)

        # 4. Publish property -> searchable via state-scoped places & public area search
        pub = self.client.post(
            f"/api/properties/{pid}/review",
            headers=admin_h,
            json={"decision": "approve", "notes": "Verified", "title_verified": True},
        )
        self.assertEqual(pub.status_code, 200, pub.text)

        places = self.client.get(
            "/api/catalog/places",
            params={"q": "Ewet", "state": "Akwa Ibom", "external": "false"},
        )
        self.assertEqual(places.status_code, 200)
        self.assertTrue(
            any(p["label"] == "Ewet Housing Estate, Akwa Ibom" for p in places.json()["places"])
        )

        search = self.client.get(
            "/api/properties/search",
            params={"area": "Ewet Housing Estate"},
        )
        self.assertEqual(search.status_code, 200, search.text)
        sdata = search.json()
        self.assertFalse(sdata["area_not_found"])
        self.assertTrue(any(item["id"] == pid for item in sdata["items"]))

        # 5. Reverse geocode returns valid Lagos place
        rev = self.client.get(
            "/api/catalog/reverse-geocode",
            params={"lat": 6.4549, "lng": 3.4346},
        )
        self.assertEqual(rev.status_code, 200, rev.text)
        place = rev.json()["place"]
        self.assertIsNotNone(place)
        self.assertEqual(place["state"], "Lagos")


if __name__ == "__main__":
    unittest.main()
