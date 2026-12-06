"""Requirement: The API accepts only a token it can verify - finding the keys.

A local HTTP server plays the broker: it serves a discovery document and a key
set, and counts what it is asked for. The key lookup itself is real here; the
other unit tests substitute it.
"""

import json
import threading
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from http.server import BaseHTTPRequestHandler, HTTPServer
from typing import Any

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa

from app.core import security
from app.core.config import Mode, Settings
from app.core.exceptions import UnauthenticatedError
from app.core.security import verify_token

AUDIENCE = "bmapp"
KEY_ID = "test-key"
KEYS_PATH = "/protocol/openid-connect/certs"
_PRIVATE_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


def _key_set() -> dict[str, Any]:
    jwk = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(_PRIVATE_KEY.public_key()))
    return {"keys": [{**jwk, "kid": KEY_ID, "use": "sig", "alg": "RS256"}]}


class Broker:
    """A fake broker: what it serves can be changed, and every request is counted."""

    def __init__(self) -> None:
        self.requests: list[str] = []
        self.discovery_status = 200
        self.discovery_document: dict[str, Any] | None = None
        broker = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self) -> None:
                broker.requests.append(self.path)
                if self.path.endswith("/.well-known/openid-configuration"):
                    document = broker.discovery_document
                    if broker.discovery_status != 200 or document is None:
                        self.send_error(broker.discovery_status)
                        return
                    body = json.dumps(document).encode()
                elif self.path.endswith(KEYS_PATH):
                    body = json.dumps(_key_set()).encode()
                else:
                    self.send_error(404)
                    return
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, format: str, *args: Any) -> None:
                pass

        self.server = HTTPServer(("127.0.0.1", 0), Handler)
        self.issuer = f"http://127.0.0.1:{self.server.server_port}/realms/test"
        self.keys_url = f"{self.issuer}{KEYS_PATH}"
        self.discovery_document = {"issuer": self.issuer, "jwks_uri": self.keys_url}
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def discovery_requests(self) -> int:
        return sum(path.endswith("/.well-known/openid-configuration") for path in self.requests)

    def token(self) -> str:
        now = datetime.now(UTC)
        claims = {
            "iss": self.issuer,
            "aud": AUDIENCE,
            "email": "jan.kowalski@example.com",
            "iat": now,
            "exp": now + timedelta(minutes=30),
        }
        return jwt.encode(claims, _PRIVATE_KEY, algorithm="RS256", headers={"kid": KEY_ID})

    def settings(self, **overrides: Any) -> Settings:
        return Settings(
            mode=Mode.BROKER, oidc_issuer=self.issuer, oidc_client_id=AUDIENCE, **overrides
        )


@pytest.fixture
def broker() -> Iterator[Broker]:
    security._discovered_jwks_uri.cache_clear()
    security._jwk_client.cache_clear()
    fake = Broker()
    yield fake
    fake.server.shutdown()
    fake.server.server_close()
    security._discovered_jwks_uri.cache_clear()
    security._jwk_client.cache_clear()


def test_the_keys_are_found_through_discovery(broker: Broker) -> None:
    person = verify_token(broker.token(), broker.settings())
    assert person.email == "jan.kowalski@example.com"


def test_a_configured_key_set_address_replaces_discovery(broker: Broker) -> None:
    broker.discovery_status = 500
    person = verify_token(broker.token(), broker.settings(oidc_jwks_url=broker.keys_url))
    assert person.email == "jan.kowalski@example.com"
    assert broker.discovery_requests() == 0


def test_the_discovery_document_cannot_be_fetched(broker: Broker) -> None:
    broker.discovery_status = 500
    with pytest.raises(UnauthenticatedError) as refusal:
        verify_token(broker.token(), broker.settings())
    assert refusal.value.code == "auth.token_invalid"
    assert "discovery" not in refusal.value.message.lower()


def test_the_discovery_document_names_no_key_set(broker: Broker) -> None:
    broker.discovery_document = {"issuer": broker.issuer}
    with pytest.raises(UnauthenticatedError) as refusal:
        verify_token(broker.token(), broker.settings())
    assert refusal.value.code == "auth.token_invalid"


def test_a_failed_lookup_is_retried(broker: Broker) -> None:
    broker.discovery_status = 500
    with pytest.raises(UnauthenticatedError):
        verify_token(broker.token(), broker.settings())
    broker.discovery_status = 200
    person = verify_token(broker.token(), broker.settings())
    assert person.email == "jan.kowalski@example.com"


def test_the_address_is_resolved_once(broker: Broker) -> None:
    verify_token(broker.token(), broker.settings())
    verify_token(broker.token(), broker.settings())
    assert broker.discovery_requests() == 1
