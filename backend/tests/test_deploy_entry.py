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

    def test_create_or_promote_admin_creates_and_promotes_securely(self) -> None:
        from app.models.user import User
        from app.security import verify_password

        tmp_dir = tempfile.TemporaryDirectory()
        db_path = Path(tmp_dir.name) / "admin_test.db"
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

            with self.assertRaises(ValueError):
                deploy_tasks.create_or_promote_admin(
                    email="bad-email", name="Admin", password="StrongPassword123!"
                )
            with self.assertRaises(ValueError):
                deploy_tasks.create_or_promote_admin(
                    email="boss@jajarent.com", name="Admin", password="short"
                )

            action, created = deploy_tasks.create_or_promote_admin(
                email="Boss@JajaRent.com",
                name="Super Admin",
                password="StrongPassword123!",
                phone="+2348012345678",
            )
            self.assertEqual(action, "created")
            self.assertEqual(created.email, "boss@jajarent.com")
            self.assertEqual(created.role, "admin")
            self.assertTrue(verify_password("StrongPassword123!", created.password_hash))

            # Re-running updates/promotes without duplicating the user
            action2, updated = deploy_tasks.create_or_promote_admin(
                email="boss@jajarent.com",
                name="Updated Admin",
                password="NewStrongPassword456!",
            )
            self.assertEqual(action2, "updated")
            self.assertEqual(updated.id, created.id)
            self.assertTrue(verify_password("NewStrongPassword456!", updated.password_hash))

            with Session(temp_engine) as session:
                all_users = session.exec(select(User)).all()
                self.assertEqual(len(all_users), 1)
        finally:
            app_database.engine = orig_db_engine
            deploy_tasks.engine = orig_tasks_engine
            temp_engine.dispose()
            tmp_dir.cleanup()


if __name__ == "__main__":
    unittest.main()
