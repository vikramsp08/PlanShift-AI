"""Offline checks for the optional hosted configuration."""
import os
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import HTTPException
from planshift_accounts import cloud


class HostedTests(unittest.TestCase):
    def setUp(self):
        self.host = "demo.onrender.com"
        self.origin = "https://" + self.host
        self.enterContext(patch.multiple(cloud, ACTIVE=True, HOST=self.host, ORIGIN=self.origin))
        self.enterContext(patch.dict(os.environ, {
            "PLANSHIFT_INVITE_CODE": "test-code-for-tests-only",
            "DATABASE_URL": "postgresql://dummy:dummy@demo.neon.tech/test",
        }))

    def test_requires_direct_database(self):
        cloud.validate()
        for dsn in ["", "postgresql://dummy:dummy@demo-pooler.neon.tech/test"]:
            with patch.dict(os.environ, DATABASE_URL=dsn), self.assertRaises(RuntimeError):
                cloud.validate()

    def test_invite(self):
        with self.assertRaises(HTTPException):
            cloud.require_invite("")
        cloud.require_invite(os.environ["PLANSHIFT_INVITE_CODE"])

    def test_host_origin_and_size(self):
        headers = {"host": self.host, "origin": self.origin, "content-length": "29"}
        request = SimpleNamespace(headers=headers, method="POST", url=SimpleNamespace(path="/queries"))
        self.assertIsNone(cloud.check_request(request))
        for key, value, status in [
            ("host", "wrong.example", 400),
            ("origin", "https://wrong.example", 403),
            ("content-length", "72000", 413),
        ]:
            with patch.dict(headers, {key: value}):
                self.assertEqual(cloud.check_request(request)[0], status)

    def test_connection_parameters(self):
        with patch.object(cloud.psycopg, "connect") as connect:
            cloud.connect()
            self.assertEqual(connect.call_args.kwargs["sslmode"], "verify-full")
            self.assertEqual(connect.call_args.kwargs["sslrootcert"], "system")
