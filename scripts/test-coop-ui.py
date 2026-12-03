"""Optional browser acceptance (Playwright + Chromium); no production account."""
import asyncio
import os
from pathlib import Path
import sys

from aiohttp import web
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from coop import install_coop_only


async def main():
    users = {"qaAlice": "sample-A", "qaBob": "sample-B"}

    def identity(token):
        return (name, name) if (name := next((n for n, t in users.items() if token == t), None)) else None

    async def login(request):
        body = await request.json()
        if body.get("name") in users and body.get("password") == "test-only!":
            return web.json_response({"token": users[body["name"]]})
        return web.json_response({"error": "credentials"}, status=401)

    async def logout(request):
        return web.json_response({"ok": True})

    app = web.Application()
    async def account_api(request):
        return await (login(request) if request.match_info["action"] == "login" else logout(request))

    install_coop_only(app, identity, ROOT, account_api)
    runner = web.AppRunner(app, handler_cancellation=True)
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", 0)
    await site.start()
    port = runner.addresses[0][1]
    try:
        async with async_playwright() as p:
            executable = os.environ.get("COOP_CHROMIUM")
            browser = await p.chromium.launch(executable_path=executable, headless=True)
            try:
                a = await browser.new_page()
                b = await browser.new_page()
                errors = []
                for page, name in ((a, "qaAlice"), (b, "qaBob")):
                    page.on("pageerror", lambda error: errors.append(str(error)))
                    await page.goto(f"http://127.0.0.1:{port}/coop")
                    await page.locator("#name").fill(name)
                    await page.locator("#password").fill("test-only!")
                    await page.locator("#login-button").click()
                    await page.locator("#create").wait_for()
                await a.locator("#create").click()
                await a.locator("#invite").wait_for()
                code = await a.locator("#invite").inner_text()
                await b.locator("#code").fill(code)
                await b.locator("#join").click()
                for page in (a, b):
                    await page.locator("#members li").filter(has_text="qaAlice").wait_for()
                    await page.locator("#members li").filter(has_text="qaBob").wait_for()
                await b.locator("#ready").click()
                for page in (a, b):
                    await page.locator("#members li").filter(has_text="qaBob").filter(has_text="已準備").wait_for()
                await b.locator("#board").click(position={"x": 100, "y": 100})
                for page in (a, b):
                    await page.wait_for_function("room.members.find(p => p.name === 'qaBob').x !== 500")
                assert await a.evaluate("room.members.find(p => p.name === 'qaBob').x") == await b.evaluate("room.members.find(p => p.name === 'qaBob').x")
                # Browser disconnect, not an explicit leave.
                await a.close()
                await b.locator("#members li").filter(has_text="qaBob").filter(has_text="隊長").wait_for()
                assert await b.locator("#members li").count() == 1
                await b.locator("#logout").click()
                await b.locator("#sign-in").wait_for()
                assert not errors, errors
                print("PASS two independent Chromium pages: login, create/join, ready, position sync, disconnect/leader, logout")
            finally:
                await browser.close()
    finally:
        await runner.cleanup()


if __name__ == "__main__":
    asyncio.run(main())
