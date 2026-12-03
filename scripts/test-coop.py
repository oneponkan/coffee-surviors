"""Exercise the private lobby over real HTTP/WebSocket connections."""
import asyncio
import sys
import unittest
from pathlib import Path

from aiohttp import WSMsgType, WSServerHandshakeError, web
from aiohttp.test_utils import TestClient, TestServer

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from coop import install_coop, install_coop_only


class CoopTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        # Only authentication is substituted; all room traffic uses real sockets.
        def identity(token):
            if token in {f"test-{i}" for i in range(1, 7)}:
                return token, f"Player {token[-1]}"
            return None

        app = web.Application()
        install_coop(app, identity, ROOT)
        self.client = TestClient(TestServer(app))
        await self.client.start_server()
        self.origin = str(self.client.make_url("/")).rstrip("/")

    async def asyncTearDown(self):
        await self.client.close()

    async def connect(self, n):
        ws = await self.client.ws_connect("/ws-coop", origin=self.origin)
        await ws.send_json({"op": "hello", "token": f"test-{n}"})
        hello = await ws.receive_json(timeout=2)
        self.assertEqual(hello["type"], "welcome")
        self.assertEqual(hello["name"], f"Player {n}")
        return ws, hello["id"]

    async def room(self, ws):
        message = await ws.receive_json(timeout=2)
        self.assertEqual(message["type"], "room", message)
        return message["room"]

    async def create(self, ws):
        await ws.send_json({"op": "create"})
        room = await self.room(ws)
        self.assertEqual(len(room["members"]), 1)
        return room

    async def test_two_to_four_players_sync_and_capacity(self):
        sockets = []
        first, leader = await self.connect(1)
        sockets.append(first)
        room = await self.create(first)
        for i in range(2, 5):
            peer, _ = await self.connect(i)
            await peer.send_json({"op": "join", "code": room["code"]})
            for ws in sockets + [peer]:
                received = await self.room(ws)
                self.assertEqual(len(received["members"]), i)
                self.assertEqual(received["leader"], leader)
            sockets.append(peer)
        fifth, _ = await self.connect(5)
        await fifth.send_json({"op": "join", "code": room["code"]})
        self.assertEqual((await fifth.receive_json(timeout=2))["code"], "room_full")
        await sockets[1].send_json({"op": "ready", "ready": True})
        for ws in sockets:
            state = await self.room(ws)
            self.assertTrue(state["members"][1]["ready"])
        await sockets[1].send_json({"op": "move", "x": 321, "y": 456})
        for ws in sockets:
            state = await self.room(ws)
            self.assertEqual((state["members"][1]["x"], state["members"][1]["y"]), (321, 456))
            self.assertEqual(len(state["members"]), 4)

    async def test_private_membership_and_leader_transfer(self):
        a, aid = await self.connect(1)
        b, bid = await self.connect(2)
        c, _ = await self.connect(3)
        room = await self.create(a)
        other = await self.create(c)
        self.assertNotEqual(room["code"], other["code"])
        await b.send_json({"op": "join", "code": room["code"]})
        await self.room(a)
        await self.room(b)
        await a.send_json({"op": "move", "x": 99, "y": 123})
        await self.room(a)
        await self.room(b)
        with self.assertRaises(asyncio.TimeoutError):
            await c.receive(timeout=.15)
        await a.send_json({"op": "leave"})
        self.assertIsNone(await self.room(a))
        state = await self.room(b)
        self.assertEqual(state["leader"], bid)
        self.assertEqual(len(state["members"]), 1)
        await b.send_json({"op": "leave"})
        self.assertIsNone(await self.room(b))
        # Empty room is removed; a different participant cannot rejoin its code.
        await a.send_json({"op": "join", "code": room["code"]})
        reply = await a.receive_json(timeout=2)
        self.assertEqual(reply["code"], "room_missing")

    async def test_disconnect_cleans_membership(self):
        a, _ = await self.connect(1)
        b, bid = await self.connect(2)
        room = await self.create(a)
        await b.send_json({"op": "join", "code": room["code"]})
        await self.room(a)
        await self.room(b)
        await a.close()
        state = await self.room(b)
        self.assertEqual(state["leader"], bid)
        self.assertEqual(len(state["members"]), 1)
        # Reconnection is a new lobby connection; invitation still works.
        new_a, _ = await self.connect(1)
        await new_a.send_json({"op": "join", "code": room["code"]})
        self.assertEqual(len((await self.room(b))["members"]), 2)
        self.assertEqual(len((await self.room(new_a))["members"]), 2)

    async def test_auth_origin_and_bad_input(self):
        with self.assertRaises(WSServerHandshakeError) as caught:
            await self.client.ws_connect("/ws-coop", origin="https://untrusted.example")
        self.assertEqual(caught.exception.status, 403)
        bad = await self.client.ws_connect("/ws-coop", origin=self.origin)
        await bad.send_json({"op": "hello", "token": "invalid"})
        reply = await bad.receive(timeout=2)
        self.assertEqual(reply.type, WSMsgType.CLOSE)
        self.assertEqual(reply.data, 1008)
        a, _ = await self.connect(1)
        duplicate = await self.client.ws_connect("/ws-coop", origin=self.origin)
        await duplicate.send_json({"op": "hello", "token": "test-1"})
        self.assertEqual((await duplicate.receive_json(timeout=2))["code"], "already_connected")
        await a.send_json({"op": "move", "x": 0, "y": 1})
        self.assertEqual((await a.receive_json(timeout=2))["code"], "not_in_room")
        await self.create(a)
        for message in ({"op":"move","x":True,"y":1}, {"op":"move","x":1001,"y":0}, {"op":"ready","ready":1}, {"op":"other"}, ["invalid"]):
            await a.send_json(message)
            self.assertEqual((await a.receive_json(timeout=2))["type"], "error")
        await a.send_json({"op": "move", "x": 5, "y": 6})
        state = await self.room(a)
        self.assertEqual(state["members"][0]["x"], 5)

    async def test_lobby_page_and_script(self):
        response = await self.client.get("/coop")
        self.assertEqual(response.status, 200)
        self.assertIn("私人合作房間", await response.text())
        self.assertIn("no-store", response.headers["Cache-Control"])
        response = await self.client.get("/coop.js")
        self.assertEqual(response.status, 200)
        self.assertIn("/ws-coop", await response.text())


class IsolatedServiceTests(unittest.IsolatedAsyncioTestCase):
    async def test_only_lobby_and_limited_account_api(self):
        async def account_api(request):
            if request.match_info["action"] == "login":
                return web.json_response({"token": "fake", "doc": {"private": "not for lobby"}})
            return web.json_response({"ok": True})

        app = web.Application()
        install_coop_only(app, lambda _: None, ROOT, account_api)
        async with TestClient(TestServer(app)) as client:
            self.assertEqual((await client.get("/coop")).status, 200)
            reply = await client.post("/api/login", json={})
            self.assertEqual(await reply.json(), {"token": "fake"})
            self.assertEqual(await (await client.post("/api/logout", json={})).json(), {"ok": True})
            for path in ("/", "/build/main-BhDiOjbR.js", "/api/save", "/api/register", "/ws", "/ws-run"):
                for method in ("GET", "POST", "PUT"):
                    response = await client.request(method, path)
                    self.assertIn(response.status, (404, 405), (method, path))


if __name__ == "__main__":
    unittest.main(verbosity=2)
