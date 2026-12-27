import unittest

from fastapi.testclient import TestClient
from pydantic import SecretStr

from lionet.connector import META, MODERN
from lionet.web.app import create_app
from tests.helpers import StubHttp, StubLLM, make_settings

KEY = "test-key-for-the-connector"
LIST = {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}
NEW = LIST | {"params": {"_meta": {META + "protocolVersion": MODERN}}}


class McpRouteTest(unittest.TestCase):
    def client(self, key: str | None = KEY) -> TestClient:
        settings = make_settings(self).model_copy(update={"mcp_key": SecretStr(key) if key else None})
        client = TestClient(create_app(settings, StubLLM(), StubHttp()), base_url="http://127.0.0.1")
        client.__enter__()
        self.addCleanup(client.__exit__, None, None, None)
        return client

    def test_the_route_is_absent_without_a_key_and_closed_without_the_right_one(self):
        """No key in the settings means no route. With one, a missing or wrong key gets 401 and nothing of the tools."""
        self.assertEqual(self.client(None).post("/mcp", json=LIST, headers={"X-API-Key": ""}).status_code, 404)
        client = self.client()
        for headers in ({}, {"X-API-Key": "wrong"}, {"Authorization": "Bearer "}, {"Authorization": f"Basic {KEY}"}, {"X-API-Key": "é"}):
            response = client.post("/mcp", json=LIST, headers={k: v.encode() for k, v in headers.items()})
            self.assertEqual((response.status_code, "look_up_person" in response.text), (401, False), headers)
        for headers in ({"X-API-Key": KEY}, {"Authorization": f"Bearer {KEY}"}):
            self.assertEqual(len(client.post("/mcp", json=LIST, headers=headers).json()["result"]["tools"]), 5)

    def test_the_key_does_not_lift_the_host_and_origin_checks(self):
        """A page of another site and a request for another host are refused with the right key too."""
        client = self.client()
        self.assertEqual(client.post("/mcp", json=LIST, headers={"X-API-Key": KEY, "Origin": "https://example.org"}).status_code, 403)
        self.assertEqual(client.post("/mcp", json=LIST, headers={"X-API-Key": KEY, "Host": "example.org"}).status_code, 400)

    def test_the_newest_version_needs_headers_that_match_the_body(self):
        """A request in the newest version repeats its method and version in headers; a mismatch is 400 with code -32020.

        An older client that sends no such headers is served.
        """
        client = self.client()
        right = {"X-API-Key": KEY, "MCP-Protocol-Version": MODERN, "Mcp-Method": "tools/list"}
        self.assertEqual(client.post("/mcp", json=NEW, headers=right).status_code, 200)
        for headers in (right | {"Mcp-Method": "ping"}, {"X-API-Key": KEY}):
            response = client.post("/mcp", json=NEW, headers=headers)
            self.assertEqual((response.status_code, response.json()["error"]["code"]), (400, -32020))
        call = {"jsonrpc": "2.0", "id": 2, "method": "tools/call",
                "params": NEW["params"] | {"name": "look_up_person", "arguments": {"name": "Nobody Atall"}}}
        for name in ("look_up_person", "=?base64?bG9va191cF9wZXJzb24=?="):
            response = client.post("/mcp", json=call, headers=right | {"Mcp-Method": "tools/call", "Mcp-Name": name})
            self.assertIn("no record", response.json()["result"]["content"][0]["text"])

    def test_notifications_bad_json_and_unknown_methods_get_their_status(self):
        """A notification gets 202 without a body, text that is not JSON 400 and an unknown method 404."""
        client, headers = self.client(), {"X-API-Key": KEY}
        note = client.post("/mcp", json={"jsonrpc": "2.0", "method": "notifications/initialized"}, headers=headers)
        self.assertEqual((note.status_code, note.content), (202, b""))
        self.assertEqual(client.post("/mcp", content="{", headers=headers).status_code, 400)
        self.assertEqual(client.post("/mcp", json=LIST | {"method": "resources/list"}, headers=headers).status_code, 404)
        self.assertEqual(client.get("/mcp", headers=headers).status_code, 405)


if __name__ == "__main__":
    unittest.main()
