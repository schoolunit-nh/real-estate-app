from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from sqlmodel import SQLModel, Session, create_engine

from app.models.location import GeocodeCache, Location
from app.services.geocoder import (
    _fetch_external_places,
    _parse_nominatim_address,
    _parse_photon_properties,
    reverse_geocode_coords,
    search_places,
)
from app.services.nigeria_dataset import seed_locations_if_needed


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

    def test_tokenized_local_search_places(self) -> None:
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

    def test_fetch_external_skips_empty_cache_and_falls_back_to_nominatim(self) -> None:
        with Session(self.engine) as session:
            with (
                patch("app.services.geocoder._query_photon", return_value=[]),
                patch("app.services.geocoder._query_nominatim", return_value=[]),
            ):
                empty = _fetch_external_places(session, "Unmapped Street, Lagos", limit=5)
                self.assertEqual(empty, [])
                self.assertIsNone(
                    session.get(GeocodeCache, "photon:v2:unmapped street, lagos")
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
                patch("app.services.geocoder._query_photon", side_effect=RuntimeError("timeout")),
                patch("app.services.geocoder._query_nominatim", return_value=nom_hit),
            ):
                hits = _fetch_external_places(session, "Bourdillon Road, Ikoyi", limit=5)
                self.assertEqual(len(hits), 1)
                self.assertEqual(hits[0]["address"], "Bourdillon Road")
                self.assertIsNotNone(
                    session.get(GeocodeCache, "photon:v2:bourdillon road, ikoyi")
                )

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
                patch("app.services.geocoder._fetch_json", side_effect=RuntimeError("offline")),
                patch("app.services.geocoder._reverse_nominatim", side_effect=RuntimeError("offline")),
            ):
                fallback = reverse_geocode_coords(session, 6.4549, 3.4346)
                self.assertIsNotNone(fallback)
                assert fallback is not None
                self.assertEqual(fallback["state"], "Lagos")
                self.assertEqual(fallback["source"], "local")
                self.assertTrue(bool(fallback["area"]))
