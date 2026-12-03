"""Independent, private WebSocket lobby; no game simulation or reward writes."""
import asyncio
from collections import deque
from dataclasses import dataclass, field
import json
import secrets
import time

from aiohttp import WSMsgType, web

CAPACITY = 4
MAX_CONNECTIONS = 24
PAGE_HEADERS = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self' ws: wss:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
}


@dataclass
class Peer:
    account: str
    name: str
    ws: web.WebSocketResponse
    id: str = field(default_factory=lambda: secrets.token_urlsafe(12))
    room: str | None = None
    ready: bool = False
    x: int = 500
    y: int = 500
    timestamps: deque = field(default_factory=deque)

    def public(self):
        return {"id": self.id, "name": self.name, "ready": self.ready, "x": self.x, "y": self.y}


@dataclass
class Room:
    code: str
    members: dict = field(default_factory=dict)
    revision: int = 0

    def snapshot(self):
        return {"code": self.code, "leader": next(iter(self.members)), "revision": self.revision,
                "members": [peer.public() for peer in self.members.values()]}


class CoopLobby:
    def __init__(self, identity):
        self.identity = identity
        self.peers = {}
        self.rooms = {}
        self.transports = {}
        self.cleanups = set()
        # All membership mutations and snapshot sends are ordered. For a
        # private four-player room, bounded sends are simpler than a broker.
        self.lock = asyncio.Lock()

    async def send(self, ws, body):
        if ws.closed:
            return
        try:
            async with asyncio.timeout(1):
                await ws.send_json(body)
        except (ConnectionError, RuntimeError, asyncio.TimeoutError):
            # A slow/disconnected client must not block the other members.
            transport = self.transports.get(ws)
            if transport is not None:
                transport.close()

    async def error(self, ws, code):
        await self.send(ws, {"type": "error", "code": code})

    async def publish(self, room):
        room.revision += 1
        body = {"type": "room", "room": room.snapshot()}
        await asyncio.gather(*(self.send(peer.ws, body) for peer in room.members.values()))

    async def leave(self, peer, notify=True):
        if peer.room is not None:
            room = self.rooms[peer.room]
            room.members.pop(peer.id)
            peer.room = None
            peer.ready = False
            peer.x = peer.y = 500
            if room.members:
                await self.publish(room)
            else:
                del self.rooms[room.code]
        if notify:
            await self.send(peer.ws, {"type": "room", "room": None})

    async def dispatch(self, peer, body):
        ws = peer.ws
        if not isinstance(body, dict):
            return await self.error(ws, "bad_message")
        op = body.get("op")
        if op == "create" or op == "join":
            if peer.room is not None:
                return await self.error(ws, "already_in_room")
            if op == "create":
                code = secrets.token_hex(8).upper()
                while code in self.rooms:
                    code = secrets.token_hex(8).upper()
                room = self.rooms[code] = Room(code)
            else:
                code = body.get("code")
                if not isinstance(code, str) or len(code) != 16:
                    return await self.error(ws, "room_missing")
                room = self.rooms.get(code.upper())
                if room is None:
                    return await self.error(ws, "room_missing")
                if len(room.members) >= CAPACITY:
                    return await self.error(ws, "room_full")
            room.members[peer.id] = peer
            peer.room = room.code
            await self.publish(room)
        elif op == "leave":
            await self.leave(peer)
        elif op == "ready" or op == "move":
            if peer.room is None:
                return await self.error(ws, "not_in_room")
            if op == "ready":
                ready = body.get("ready")
                if type(ready) is not bool:
                    return await self.error(ws, "bad_message")
                peer.ready = ready
            else:
                x, y = body.get("x"), body.get("y")
                if type(x) is not int or type(y) is not int or not (0 <= x <= 1000 and 0 <= y <= 1000):
                    return await self.error(ws, "bad_message")
                peer.x, peer.y = x, y
            await self.publish(self.rooms[peer.room])
        else:
            await self.error(ws, "bad_message")

    async def websocket(self, request):
        # Same-origin browser clients only; never accept tokens in URLs.
        if request.headers.get("Origin") != f"{request.scheme}://{request.host}":
            raise web.HTTPForbidden()
        if len(self.transports) >= MAX_CONNECTIONS:
            raise web.HTTPServiceUnavailable()
        ws = web.WebSocketResponse(max_msg_size=4096, heartbeat=20)
        self.transports[ws] = request.transport
        peer = None
        try:
            await ws.prepare(request)
            try:
                message = await ws.receive(timeout=10)
                hello = json.loads(message.data) if message.type == WSMsgType.TEXT else None
                token = hello.get("token") if isinstance(hello, dict) and hello.get("op") == "hello" else None
                if not isinstance(token, str) or not 1 <= len(token) <= 256:
                    await ws.close(code=1008)
                    return ws
                identity = await asyncio.wait_for(asyncio.to_thread(self.identity, token), timeout=5)
            except (ValueError, asyncio.TimeoutError):
                await ws.close(code=1008)
                return ws
            except Exception:
                # Database/authentication failure; never echo credentials.
                await ws.close(code=1011)
                return ws
            if not identity:
                await ws.close(code=1008)
                return ws
            account, name = identity
            account = str(account)
            async with self.lock:
                if account not in self.peers:
                    peer = self.peers[account] = Peer(account, name, ws)
                    await self.send(ws, {"type": "welcome", "id": peer.id, "name": peer.name})
            # The close handshake can wait on an unresponsive client. Never
            # hold the membership lock while waiting for it.
            if peer is None:
                await self.error(ws, "already_connected")
                await ws.close(code=1008)
                return ws
            async for message in ws:
                if message.type != WSMsgType.TEXT:
                    if message.type in (WSMsgType.CLOSE, WSMsgType.ERROR):
                        break
                    await ws.close(code=1003)
                    break
                now = time.monotonic()
                while peer.timestamps and peer.timestamps[0] <= now - 1:
                    peer.timestamps.popleft()
                if len(peer.timestamps) >= 40:
                    await ws.close(code=1008)
                    break
                peer.timestamps.append(now)
                try:
                    body = json.loads(message.data)
                except ValueError:
                    await self.error(ws, "bad_message")
                    continue
                async with self.lock:
                    await self.dispatch(peer, body)
        finally:
            # aiohttp may cancel the disconnected request handler during its
            # final await; room cleanup belongs to the lobby, not that request.
            cleanup = asyncio.create_task(self.cleanup(peer, ws))
            self.cleanups.add(cleanup)
            cleanup.add_done_callback(self.cleanups.discard)
            await asyncio.shield(cleanup)
        return ws

    async def cleanup(self, peer, ws):
        if peer is not None:
            async with self.lock:
                await self.leave(peer, notify=False)
                self.peers.pop(peer.account, None)
        self.transports.pop(ws, None)

    async def shutdown(self, app):
        await asyncio.gather(*(ws.close(code=1001) for ws in list(self.transports) if ws.prepared),
                             return_exceptions=True)
        await asyncio.gather(*list(self.cleanups), return_exceptions=True)


def install_coop(app, identity, root):
    lobby = CoopLobby(identity)

    async def page(request):
        return web.FileResponse(root / "coop-lobby.html", headers=PAGE_HEADERS)

    async def script(request):
        return web.FileResponse(root / "coop-lobby.js", headers=PAGE_HEADERS)

    app.router.add_get("/coop", page)
    app.router.add_get("/coop.js", script)
    app.router.add_get("/ws-coop", lobby.websocket)
    app.on_shutdown.append(lobby.shutdown)


def install_coop_only(app, identity, root, account_api):
    """Expose the lobby and existing login/logout only, never the game client."""
    async def login_logout(request):
        reply = await account_api(request)
        if reply.status == 200 and request.match_info["action"] == "login":
            # Existing account login also returns the save document. The
            # connection test has no use for that private data.
            token = json.loads(reply.body).get("token")
            if not isinstance(token, str):
                return web.json_response({"error": "server"}, status=500,
                                         headers={"Cache-Control": "no-store"})
            return web.json_response({"token": token}, headers={"Cache-Control": "no-store"})
        return reply

    app.router.add_post("/api/{action:login|logout}", login_logout)
    install_coop(app, identity, root)
