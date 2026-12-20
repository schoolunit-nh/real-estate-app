from datetime import datetime, timedelta
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from sqlmodel import SQLModel, Session, create_engine, select

from app.config import Settings
from app.models.location import GeocodeCache, Location
from app.services.geocoder import (
    _fetch_external_places,
    _parse_mapbox_v6_feature,
    _parse_nominatim_address,
    _parse_photon_properties,
    build_provider_chain,
    reverse_geocode_coords,
    search_places,
)
from app.services.nigeria_dataset import seed_locations_if_needed
from app.services.nigeria_locations import find_nearest_area, suggest_closest_areas


def _settings_for(provider: str = "photon", mapbox_token: str = "", google_key: str = "") -> Settings:
    return Settings(
        _env_file=None,
        geocode_provider=provider,
        mapbox_token=mapbox_token or None,
        google_maps_api_key=google_key or None,
    )


class GeocoderTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        db_path = Path(self.tmp_dir.name) / "test_geocoder.db"
        self.engine = create_engine(
            f"sqlite:///{db_path}",
            connect_args={"check_same_thread": False},
        )
        SQLModel.metadata.create_all(self.engine)
        with Session(self.engine) as session:
            seed_locations_if_needed(session)

    def tearDown(self) -> None:
        self.engine.dispose()
        self.tmp_dir.cleanup()

    def test_seed_populates_all_37_states_and_774_lgas_idempotently(self) -> None:
        with Session(self.engine) as session:
            states = session.exec(select(Location).where(Location.level == "state")).all()
            lgas = session.exec(select(Location).where(Location.level == "lga")).all()
            self.assertEqual(len(states), 37)
            self.assertEqual(len(lgas), 774)
            # LGAs should not carry fake state-centroid coordinates
            self.assertTrue(all(l.latitude is None and l.longitude is None for l in lgas))

            # Re-running seed on an already-populated DB is a fast no-op
            self.assertEqual(seed_locations_if_needed(session), 0)

            # Legacy fake-centroid LGAs and typos are automatically repaired on next deploy
            bauchi = session.exec(
                select(Location).where(Location.level == "state", Location.state == "Bauchi")
            ).first()
            assert bauchi is not None
            ningi = session.exec(
                select(Location).where(Location.level == "lga", Location.name == "Ningi")
            ).first()
            assert ningi is not None
            ningi.name = "Ningil"
            ningi.latitude = bauchi.latitude
            ningi.longitude = bauchi.longitude
            session.add(ningi)
            session.commit()

            repaired = seed_locations_if_needed(session)
            self.assertGreaterEqual(repaired, 1)
            fixed = session.exec(
                select(Location).where(Location.level == "lga", Location.name == "Ningi")
            ).first()
            self.assertIsNotNone(fixed)
            assert fixed is not None
            self.assertIsNone(fixed.latitude)
            self.assertIsNone(fixed.longitude)

    def test_parse_mapbox_v6_feature(self) -> None:
        parsed = _parse_mapbox_v6_feature(
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [3.4723, 6.4478]},
                "properties": {
                    "feature_type": "street",
                    "name": "Admiralty Way",
                    "full_address": "Admiralty Way, Lekki Phase 1, Lagos, Nigeria",
                    "context": {
                        "country": {"country_code": "NG", "name": "Nigeria"},
                        "region": {"name": "Lagos State"},
                        "place": {"name": "Lagos"},
                        "locality": {"name": "Lekki Phase 1"},
                        "street": {"name": "Admiralty Way"},
                    },
                },
            }
        )
        self.assertIsNotNone(parsed)
        assert parsed is not None
        self.assertEqual(parsed["state"], "Lagos")
        self.assertEqual(parsed["area"], "Lekki Phase 1")
        self.assertEqual(parsed["address"], "Admiralty Way")
        self.assertEqual(parsed["level"], "street")
        self.assertEqual(parsed["source"], "mapbox")

    def test_provider_chain_orders_primary_and_fallbacks(self) -> None:
        mb_chain = build_provider_chain(_settings_for("mapbox", mapbox_token="pk.test"))
        self.assertEqual([p.name for p in mb_chain], ["mapbox", "photon"])

        g_chain = build_provider_chain(
            _settings_for("google", mapbox_token="pk.test", google_key="AIzaTest")
        )
        self.assertEqual([p.name for p in g_chain], ["google", "mapbox", "photon"])

        # Missing primary key transparently falls back to OSM
        fallback_chain = build_provider_chain(_settings_for("mapbox", mapbox_token=""))
        self.assertEqual([p.name for p in fallback_chain], ["photon"])

        none_chain = build_provider_chain(_settings_for("none"))
        self.assertEqual(none_chain, [])

    def test_mapbox_failure_automatically_falls_back_to_osm(self) -> None:
        osm_hit = [
            {
                "label": "Admiralty Way, Lekki Phase 1, Lagos",
                "name": "Admiralty Way",
                "level": "street",
                "area": "Lekki Phase 1",
                "city": "Lagos",
                "state": "Lagos",
                "address": "Admiralty Way",
                "latitude": 6.4478,
                "longitude": 3.4723,
                "count": 0,
                "source": "photon",
            }
        ]
        with Session(self.engine) as session:
            with (
                patch(
                    "app.services.geocoder.get_settings",
                    return_value=_settings_for("mapbox", mapbox_token="pk.test"),
                ),
                patch("app.services.geocoder._query_mapbox", side_effect=RuntimeError("rate limited")),
                patch("app.services.geocoder._query_photon", return_value=osm_hit),
                patch("app.services.geocoder._query_nominatim", return_value=[]),
            ):
                hits = _fetch_external_places(session, "Admiralty Way", limit=5)
                self.assertEqual(len(hits), 1)
                self.assertEqual(hits[0]["source"], "photon")

    def test_parse_photon_properties_street_feature(self) -> None:
        parsed = _parse_photon_properties(
            {
                "osm_key": "highway",
                "type": "street",
                "name": "Victoria Arobieke Street",
                "district": "Ikate",
                "city": "Lekki Phase I",
                "county": "Eti Osa",
                "state": "Lagos",
                "country": "Nigeria",
                "countrycode": "NG",
            }
        )
        self.assertIsNotNone(parsed)
        assert parsed is not None
        self.assertEqual(parsed["address"], "Victoria Arobieke Street")
        self.assertEqual(parsed["area"], "Ikate")
        self.assertEqual(parsed["city"], "Eti Osa")
        self.assertEqual(parsed["state"], "Lagos")
        self.assertEqual(parsed["level"], "street")

    def test_parse_photon_properties_building_with_housenumber(self) -> None:
        parsed = _parse_photon_properties(
            {
                "osm_key": "building",
                "type": "house",
                "name": "Lennox Mall",
                "housenumber": "18",
                "street": "Bourdillon Road",
                "district": "Old Ikoyi",
                "city": "Ikoyi",
                "county": "Eti Osa",
                "state": "Lagos State",
                "country": "Nigeria",
                "countrycode": "NG",
            }
        )
        self.assertIsNotNone(parsed)
        assert parsed is not None
        self.assertEqual(parsed["address"], "18 Bourdillon Road")
        self.assertEqual(parsed["area"], "Old Ikoyi")
        self.assertEqual(parsed["city"], "Eti Osa")
        self.assertEqual(parsed["state"], "Lagos")

    def test_parse_nominatim_address_extracts_street_area_city_state(self) -> None:
        parsed = _parse_nominatim_address(
            {
                "house_number": "14",
                "road": "Admiralty Way",
                "suburb": "Lekki Phase 1",
                "town": "Lekki",
                "county": "Eti Osa",
                "state": "Lagos",
                "country": "Nigeria",
                "country_code": "ng",
            },
            "14, Admiralty Way, Lekki Phase 1, Eti Osa, Lagos, Nigeria",
        )
        self.assertEqual(parsed["address"], "14 Admiralty Way")
        self.assertEqual(parsed["area"], "Lekki Phase 1")
        self.assertEqual(parsed["city"], "Eti Osa")
        self.assertEqual(parsed["state"], "Lagos")

    def test_tokenized_and_fuzzy_local_search_places(self) -> None:
        with Session(self.engine) as session:
            wuse_hits = search_places(session, "Wuse 2, Abuja", allow_external=False)
            self.assertTrue(
                any(h["state"] == "Abuja (FCT)" and "wuse" in h["label"].lower() for h in wuse_hits),
                wuse_hits,
            )

            ikoyi_hits = search_places(session, "Ikoyi, Lagos", allow_external=False)
            self.assertTrue(
                any(h["state"] == "Lagos" and h["area"] == "Ikoyi" for h in ikoyi_hits),
                ikoyi_hits,
            )

            # Typo tolerance: "Maitma" -> "Maitama"
            typo_hits = search_places(session, "Maitma", allow_external=False)
            self.assertTrue(
                any(h["area"] == "Maitama" and h["state"] == "Abuja (FCT)" for h in typo_hits),
                typo_hits,
            )

    def test_external_autocomplete_blends_even_when_many_local_matches_exist(self) -> None:
        ext_hit = [
            {
                "label": "Lekki Conservation Centre, Lagos",
                "name": "Lekki Conservation Centre",
                "level": "place",
                "area": "Lekki",
                "city": "Lagos",
                "state": "Lagos",
                "address": None,
                "latitude": 6.4412,
                "longitude": 3.5356,
                "count": 0,
                "source": "mapbox",
            }
        ]
        with Session(self.engine) as session:
            with (
                patch(
                    "app.services.geocoder.get_settings",
                    return_value=_settings_for("mapbox", mapbox_token="pk.test"),
                ),
                patch("app.services.geocoder._query_mapbox", return_value=ext_hit),
            ):
                # "Lagos" matches 20+ local rows, yet external results should still blend in
                hits = search_places(session, "Lagos", limit=8, allow_external=True)
                self.assertTrue(any(h["source"] == "mapbox" for h in hits), hits)

    def test_fetch_external_skips_empty_cache_respects_ttl_and_falls_back_to_nominatim(self) -> None:
        with Session(self.engine) as session:
            with (
                patch("app.services.geocoder.get_settings", return_value=_settings_for("photon")),
                patch("app.services.geocoder._query_photon", return_value=[]),
                patch("app.services.geocoder._query_nominatim", return_value=[]),
            ):
                empty = _fetch_external_places(session, "Unmapped Street, Lagos", limit=5)
                self.assertEqual(empty, [])
                self.assertIsNone(
                    session.get(GeocodeCache, "photon:v3:all:5:unmapped street, lagos")
                )

            nom_hit = [
                {
                    "label": "Bourdillon Road, Ikoyi, Eti Osa, Lagos",
                    "name": "Bourdillon Road",
                    "level": "street",
                    "area": "Ikoyi",
                    "city": "Eti Osa",
                    "state": "Lagos",
                    "address": "Bourdillon Road",
                    "latitude": 6.453,
                    "longitude": 3.438,
                    "count": 0,
                    "source": "nominatim",
                }
            ]
            with (
                patch("app.services.geocoder.get_settings", return_value=_settings_for("photon")),
                patch("app.services.geocoder._query_photon", side_effect=RuntimeError("timeout")),
                patch("app.services.geocoder._query_nominatim", return_value=nom_hit),
            ):
                hits = _fetch_external_places(session, "Bourdillon Road, Ikoyi", limit=5)
                self.assertEqual(len(hits), 1)
                self.assertEqual(hits[0]["address"], "Bourdillon Road")
                cache_row = session.get(GeocodeCache, "photon:v3:all:5:bourdillon road, ikoyi")
                self.assertIsNotNone(cache_row)
                assert cache_row is not None

                # Expired cache entry (>7 days) refreshes on next call
                cache_row.created_at = datetime.utcnow() - timedelta(days=10)
                session.add(cache_row)
                session.commit()

            refreshed_hit = [{**nom_hit[0], "name": "Bourdillon Road Refreshed"}]
            with (
                patch("app.services.geocoder.get_settings", return_value=_settings_for("photon")),
                patch("app.services.geocoder._query_photon", return_value=refreshed_hit),
            ):
                hits2 = _fetch_external_places(session, "Bourdillon Road, Ikoyi", limit=5)
                self.assertEqual(hits2[0]["name"], "Bourdillon Road Refreshed")

    def test_reverse_geocode_enriches_from_nominatim_and_falls_back_locally(self) -> None:
        with Session(self.engine) as session:
            photon_partial = {
                "features": [
                    {
                        "properties": {
                            "name": "Lagos",
                            "city": "Lagos",
                            "state": "Lagos",
                            "country": "Nigeria",
                            "countrycode": "NG",
                        }
                    }
                ]
            }
            nom_full = {
                "label": "Bourdillon Road, Old Ikoyi, Eti Osa, Lagos",
                "state": "Lagos",
                "city": "Eti Osa",
                "area": "Old Ikoyi",
                "address": "Bourdillon Road",
                "latitude": 6.4549,
                "longitude": 3.4346,
                "source": "nominatim",
            }
            with (
                patch("app.services.geocoder.get_settings", return_value=_settings_for("photon")),
                patch("app.services.geocoder._fetch_json", return_value=photon_partial),
                patch("app.services.geocoder._reverse_nominatim", return_value=nom_full),
            ):
                place = reverse_geocode_coords(session, 6.4549, 3.4346)
                self.assertIsNotNone(place)
                assert place is not None
                self.assertEqual(place["state"], "Lagos")
                self.assertEqual(place["area"], "Old Ikoyi")
                self.assertEqual(place["address"], "Bourdillon Road")
                self.assertEqual(place["city"], "Lagos")

            # Complete external failure still resolves via local Location DB
            with (
                patch("app.services.geocoder.get_settings", return_value=_settings_for("photon")),
                patch("app.services.geocoder._fetch_json", side_effect=RuntimeError("offline")),
                patch("app.services.geocoder._reverse_nominatim", side_effect=RuntimeError("offline")),
            ):
                fallback = reverse_geocode_coords(session, 6.4549, 3.4346)
                self.assertIsNotNone(fallback)
                assert fallback is not None
                self.assertEqual(fallback["state"], "Lagos")
                self.assertEqual(fallback["source"], "local")
                self.assertTrue(bool(fallback["area"]))

    def test_db_backed_nearest_and_suggest_cover_all_states(self) -> None:
        with Session(self.engine) as session:
            db_locations = session.exec(select(Location)).all()
            # Uyo, Akwa Ibom (outside the legacy 7 hardcoded states)
            nearest = find_nearest_area(5.0377, 7.9128, db_locations=db_locations)
            self.assertIsNotNone(nearest)
            assert nearest is not None
            self.assertEqual(nearest["state"], "Akwa Ibom")

            suggestions = suggest_closest_areas("Calabar", limit=5, db_locations=db_locations)
            self.assertTrue(any(s["state"] == "Cross River" for s in suggestions), suggestions)

    def test_lagos_lga_area_mappings_are_accurate_and_auto_repair_on_seed(self) -> None:
        from app.services.nigeria_locations import build_live_catalog_payload

        with Session(self.engine) as session:
            ikeja_gra = session.exec(
                select(Location).where(Location.level == "area", Location.name == "Ikeja GRA")
            ).first()
            self.assertIsNotNone(ikeja_gra)
            assert ikeja_gra is not None
            self.assertEqual(ikeja_gra.city, "Ikeja")

            # Simulate legacy mis-seeded city and verify re-seeding repairs it
            ikeja_gra.city = "Lagos Mainland"
            session.add(ikeja_gra)
            session.commit()
            self.assertGreaterEqual(seed_locations_if_needed(session), 1)
            session.refresh(ikeja_gra)
            self.assertEqual(ikeja_gra.city, "Ikeja")

            # Verify catalog payload maps Ikeja GRA under Ikeja, Ikoyi under Eti-Osa,
            # and does not duplicate LGAs into their own sub-area list
            db_locations = session.exec(select(Location)).all()
            payload = build_live_catalog_payload([], db_locations=db_locations)
            lagos = next(s for s in payload["locations"] if s["state"] == "Lagos")
            city_areas = {c["city"]: c["areas"] for c in lagos["cities"]}
            self.assertIn("Ikeja GRA", city_areas["Ikeja"])
            self.assertNotIn("Ikeja GRA", city_areas["Lagos Mainland"])
            self.assertIn("Yaba", city_areas["Lagos Mainland"])
            self.assertIn("Ikoyi", city_areas["Eti-Osa"])
            self.assertNotIn("Lagos Island & Eti-Osa", city_areas)
            self.assertNotIn("Agege", city_areas["Agege"])
