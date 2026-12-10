import unittest

from sqlalchemy.pool import NullPool

from app.database import build_engine_options

SUPABASE_SESSION = "postgresql+psycopg://postgres.ref:pw@aws-0-us-east-1.pooler.supabase.com:5432/postgres"
SUPABASE_TXN = "postgresql+psycopg://postgres.ref:pw@aws-0-us-east-1.pooler.supabase.com:6543/postgres"


class EngineOptionsTests(unittest.TestCase):
    def test_sqlite_keeps_thread_flag_and_default_pool(self) -> None:
        connect_args, pool = build_engine_options("sqlite:///./x.db", serverless=True)
        self.assertEqual(connect_args, {"check_same_thread": False})
        self.assertEqual(pool, {})

    def test_serverless_postgres_uses_null_pool_and_ssl(self) -> None:
        connect_args, pool = build_engine_options(SUPABASE_SESSION, serverless=True)
        self.assertIs(pool["poolclass"], NullPool)
        self.assertEqual(connect_args["sslmode"], "require")
        self.assertNotIn("prepare_threshold", connect_args)

    def test_transaction_pooler_disables_prepared_statements(self) -> None:
        connect_args, _ = build_engine_options(SUPABASE_TXN, serverless=True)
        self.assertIn("prepare_threshold", connect_args)
        self.assertIsNone(connect_args["prepare_threshold"])

    def test_long_running_server_gets_small_checked_pool(self) -> None:
        _, pool = build_engine_options(SUPABASE_SESSION, serverless=False, pool_size=3, max_overflow=2)
        self.assertEqual((pool["pool_size"], pool["max_overflow"]), (3, 2))
        self.assertTrue(pool["pool_pre_ping"])

    def test_explicit_sslmode_and_localhost_are_respected(self) -> None:
        connect_args, _ = build_engine_options(SUPABASE_SESSION + "?sslmode=verify-full")
        self.assertNotIn("sslmode", connect_args)
        connect_args, _ = build_engine_options("postgresql+psycopg://u:p@localhost:5432/db")
        self.assertNotIn("sslmode", connect_args)


if __name__ == "__main__":
    unittest.main()
