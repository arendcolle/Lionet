"""POST /mcp: the connector for an assistant elsewhere, behind the app's host and origin checks and a key of its own."""
import base64
import hmac
import json

from fastapi import APIRouter, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response

from lionet.connector import BAD_VERSION, INVALID_REQUEST, META, MODERN, NO_METHOD, PARSE_ERROR, Connector, failure

HEADER_MISMATCH = -32020
STATUS = {PARSE_ERROR: 400, INVALID_REQUEST: 400, HEADER_MISMATCH: 400, BAD_VERSION: 400, NO_METHOD: 404}
B64 = "=?base64?"


def has_key(request: Request, key: str) -> bool:
    """Whether the request holds the key, as a bearer token or in X-API-Key, compared in constant time."""
    bearer = request.headers.get("authorization", "")
    given = bearer[7:] if bearer[:7].lower() == "bearer " else request.headers.get("x-api-key", "")
    return hmac.compare_digest(given.strip().encode(), key.encode())


def decoded(value: str | None) -> str | None:
    if value is None or not value.startswith(B64):
        return value
    try:
        return base64.b64decode(value.removeprefix(B64).removesuffix("?="), validate=True).decode()
    except ValueError:
        return None


def mismatch(request: Request, message: object) -> str | None:
    """What is wrong with the headers that repeat the body of a request in the newest version, else None."""
    if not isinstance(message, dict) or "id" not in message:
        return None
    params = message.get("params") if isinstance(message.get("params"), dict) else {}
    meta = params.get("_meta") if isinstance(params.get("_meta"), dict) else {}
    version, sent = meta.get(META + "protocolVersion"), request.headers.get("mcp-protocol-version")
    if version is None and sent != MODERN:
        return None
    wanted = {"MCP-Protocol-Version": version, "Mcp-Method": message.get("method")}
    if message.get("method") == "tools/call":
        wanted["Mcp-Name"] = params.get("name")
    wrong = [name for name, value in wanted.items() if value is None or decoded(request.headers.get(name)) != value]
    return f"Header mismatch: {', '.join(wrong)} must be there and match the body" if wrong else None


def router_for(connector: Connector, key: str) -> APIRouter:
    """The /mcp route for this key; the app leaves it out when no key is set."""
    router = APIRouter()

    def answer(message: object) -> dict | None:
        try:
            return connector.reply(message)
        finally:
            connector.store.close()

    @router.post("/mcp")
    async def mcp(request: Request) -> Response:
        if not has_key(request, key):
            return JSONResponse(failure(INVALID_REQUEST, "Give the Lionet key as a bearer token or in X-API-Key"), 401,
                                {"WWW-Authenticate": "Bearer"})
        try:
            message = json.loads(await request.body())
        except ValueError:
            return JSONResponse(failure(PARSE_ERROR, "Not JSON"), 400)
        if wrong := mismatch(request, message):
            return JSONResponse(failure(HEADER_MISMATCH, wrong, message["id"]), 400)
        found = await run_in_threadpool(answer, message)
        if found is None:
            return Response(status_code=202)
        return JSONResponse(found, STATUS.get(found["error"]["code"], 200) if "error" in found else 200)

    return router
