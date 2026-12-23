"""Run with python -m unittest test_server. Uses a temporary SQLite database."""

import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from wsgiref.simple_server import make_server, WSGIRequestHandler
from urllib.request import Request, build_opener, HTTPHandler, HTTPCookieProcessor, ProxyHandler
from urllib.error import HTTPError
from threading import Thread
import json
import server


class Quiet(WSGIRequestHandler):
    """Request handler that keeps the test output clean."""

    def log_message(self, *args):
        pass


class Drafts(unittest.TestCase):
    """Runs the real WSGI app on a random port with two separate cookie jars."""

    def setUp(self):
        self.tmp = TemporaryDirectory()
        server.DB = Path(self.tmp.name) / "testing.sqlite"
        server.ORIGIN = ""
        self.httpd = make_server("127.0.0.1", 0, server.application, handler_class=Quiet)
        self.url = "http://127.0.0.1:" + str(self.httpd.server_port)
        self.thread = Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()
        self.one, self.two = [
            build_opener(ProxyHandler({}), HTTPHandler, HTTPCookieProcessor()) for _ in range(2)
        ]

    def tearDown(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        self.tmp.cleanup()

    def call(self, client, method="GET", data=None, version=0, origin=None, expect=200):
        """Send an API request, check the status code and return the JSON body."""
        url = self.url + "/api/drafts" + ("/1-2-3" if method != "GET" else "")
        req = Request(
            url,
            method=method,
            data=json.dumps(data).encode() if data else None,
            headers={
                "Origin": origin or self.url,
                "X-Revision": str(version),
                "X-Folio": "1",
                "Content-Type": "application/json",
            },
        )
        try:
            res = client.open(req, timeout=3)
        except HTTPError as err:
            res = err
        with res:
            self.assertEqual(res.status, expect)
            return json.load(res)

    def test_storage(self):
        """Drafts are private per browser, versioned, and origin-checked."""
        with self.one.open(self.url + "/") as r:
            self.assertIn(b"function renderPaper()", r.read())
        self.assertEqual(self.call(self.one), [])
        self.assertEqual(self.call(self.two), [])
        doc = {"type": "resume", "id": "1-2-3", "name": "Renée", "about": ["Data analyst."]}
        self.assertEqual(self.call(self.one, "PUT", doc)["revision"], 1)
        self.assertEqual(self.call(self.one)[0]["doc"], doc)
        self.assertEqual(self.call(self.two), [])
        self.call(self.one, "PUT", doc, 0, expect=409)
        self.call(self.one, "PUT", doc, 1, origin="https://example.org", expect=403)
        doc["type"] = "cv"
        self.assertEqual(self.call(self.one, "PUT", doc, 1)["revision"], 2)
        self.assertEqual(self.call(self.one)[0]["doc"]["type"], "cv")
        self.call(self.two, "DELETE", version=2, expect=409)
        self.assertEqual(len(self.call(self.one)), 1)
        self.call(self.one, "DELETE", version=2)
        self.assertEqual(self.call(self.one), [])


if __name__ == "__main__":
    unittest.main()
