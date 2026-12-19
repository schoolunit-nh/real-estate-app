import io
import json
from pathlib import Path
import tempfile
import unittest

from alembic.config import Config
from sqlmodel import Session, create_engine, select

import passenger_wsgi
from app import database as app_database
from app import deploy_tasks
from app.models.amenity import Amenity
from app.models.location import Location


class DeployEntryTests(unittest.TestCase):
    def test_passenger_wsgi_serves_health_endpoint(self) -> None:
        self.assertTrue(callable(passenger_wsgi.application))

        captured: dict = {}

        def start_response(status: str, headers: list, exc_info=None) -> None:
            captured["status"] = status
            captured["headers"] = headers

        environ = {
            "REQUEST_METHOD": "GET",
            "SCRIPT_NAME": "",
            "PATH_INFO": "/api/health",
            "QUERY_STRING": "",
            "SERVER_NAME": "api.jajarent.com",
            "SERVER_PORT": "443",
            "SERVER_PROTOCOL": "HTTP/1.1",
            "wsgi.version": (1, 0),
            "wsgi.url_scheme": "https",
            "wsgi.input": io.BytesIO(b""),
            "wsgi.errors": io.StringIO(),
            "wsgi.multithread": True,
            "wsgi.multiprocess": False,
            "wsgi.run_once": False,
        }

        body_chunks = list(passenger_wsgi.application(environ, start_response))
        payload = json.loads(b"".join(body_chunks).decode("utf-8"))

        self.assertTrue(captured.get("status", "").startswith("200"))
        self.assertEqual(payload.get("status"), "ok")

    def test_deploy_tasks_init_and_seed_are_idempotent(self) -> None:
        tmp_dir = tempfile.TemporaryDirectory()
        db_path = Path(tmp_dir.name) / "deploy_test.db"
        temp_engine = create_engine(
            f"sqlite:///{db_path}",
            connect_args={"check_same_thread": False},
        )
        orig_db_engine = app_database.engine
        orig_tasks_engine = deploy_tasks.engine

        try:
            app_database.engine = temp_engine
            deploy_tasks.engine = temp_engine

            deploy_tasks.init_tables()
            deploy_tasks.seed_reference()

            with Session(temp_engine) as session:
                loc_count_first = len(session.exec(select(Location)).all())
                amenity_count_first = len(session.exec(select(Amenity)).all())

            # Running a second time must be idempotent and not duplicate rows
            deploy_tasks.init_tables()
            deploy_tasks.seed_reference()

            with Session(temp_engine) as session:
                loc_count_second = len(session.exec(select(Location)).all())
                amenity_count_second = len(session.exec(select(Amenity)).all())

            self.assertGreater(loc_count_first, 0)
            self.assertGreater(amenity_count_first, 0)
            self.assertEqual(loc_count_first, loc_count_second)
            self.assertEqual(amenity_count_first, amenity_count_second)
        finally:
            app_database.engine = orig_db_engine
            deploy_tasks.engine = orig_tasks_engine
            temp_engine.dispose()
            tmp_dir.cleanup()

    def test_alembic_url_percent_escaping(self) -> None:
        raw_url = "postgresql+psycopg://jajarent_user:p%40ss%23word@localhost:5432/jajarent_db"
        cfg = Config()
        cfg.set_main_option("sqlalchemy.url", raw_url.replace("%", "%%"))
        self.assertEqual(cfg.get_main_option("sqlalchemy.url"), raw_url)


if __name__ == "__main__":
    unittest.main()
