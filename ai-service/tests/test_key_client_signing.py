"""The backend key routes require an HMAC signature; every key-client call must send one."""
import hashlib
import hmac
from unittest.mock import patch

from app.llm.key_pool_manager import AIKeyPoolManager


class _Response:
    status_code = 200

    def json(self):
        return {}


def _check(call, secret="test-secret"):
    kwargs = call.kwargs
    headers = kwargs["headers"]
    body = kwargs.get("data", b"")
    expected = hmac.new(secret.encode(), headers["X-Adaptive-Time"].encode() + b"." + body, hashlib.sha256).hexdigest()
    assert headers["X-Adaptive-Signature"] == expected


def test_every_key_route_call_is_signed(monkeypatch):
    monkeypatch.setenv("ADAPTIVE_INTERNAL_SECRET", "test-secret")
    pool = AIKeyPoolManager()
    with patch("app.llm.key_admin_client.requests.get", return_value=_Response()) as get, \
         patch("app.llm.key_admin_client.requests.post") as post:
        pool._fetch_keys_from_backend()
        pool.report_key_success("fake-key")
        pool.mark_key_temporarily_unavailable("fake-key", "GROQ", 1, "lỗi quota")
        pool.log_call(provider="GROQ", model="m", api_key="fake-key", status="SUCCESS", prompt_sample="xin chào")
    assert get.call_count == 1 and post.call_count == 3
    for call in [*get.call_args_list, *post.call_args_list]:
        _check(call)
