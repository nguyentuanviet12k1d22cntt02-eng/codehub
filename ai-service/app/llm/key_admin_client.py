import json
import os
import time
import requests
from typing import List, Dict


def _signed(payload=None):
    """Body and HMAC headers; the backend rejects unsigned calls to its key routes."""
    from app.pipeline.runtime import signed_headers
    body = "" if payload is None else json.dumps(payload)
    kwargs = {"headers": signed_headers(body)}
    if body:
        kwargs["data"] = body.encode()
    return kwargs


class KeyAdminClientMixin:

    def _fetch_keys_from_backend(self) -> Dict[str, List[str]]:
        now = time.time()
        if (now - self._last_fetch_time < self._cache_ttl) and any(self._provider_pools.values()):
            return self._provider_pools

        try:
            res = requests.get(f"{self._backend_internal_url}/active", timeout=2.5, **_signed())
            if res.status_code == 200:
                data = res.json()
                self._provider_pools["GEMINI"] = data.get("geminiKeys", [])
                self._provider_pools["GROQ"] = data.get("groqKeys", [])
                self._provider_pools["OPENROUTER"] = data.get("openrouterKeys", [])
                self._provider_pools["INCEPTION"] = data.get("inceptionKeys", [])
                self._provider_pools["OPENAI"] = data.get("openaiKeys", [])
                self._last_fetch_time = now
                return self._provider_pools
        except Exception:
            pass

        # Chỉ dùng khoá trong hồ chứa (DB). Không lấy được danh sách thì giữ danh sách lần trước
        # (cũng từ DB); không bao giờ lấy khoá từ biến môi trường. Không ghi _last_fetch_time
        # để lần gọi sau thử lấy lại ngay.
        return self._provider_pools

    def mark_key_temporarily_unavailable(self, api_key: str, provider: str, cooldown_seconds: float = 60.0, error_msg: str = "provider error"):
        """Temporarily isolate one key and report the real provider failure."""
        with self._lock:
            self._cooldown_map[api_key] = time.time() + cooldown_seconds
        print(f"[AIKeyPool] [{provider}] Key ...{api_key[-6:]} tạm ngưng ({error_msg}). {cooldown_seconds}s.")

        try:
            requests.post(
                f"{self._backend_internal_url}/report",
                timeout=1.0,
                **_signed({"apiKey": api_key, "success": False, "errorMessage": f"[{provider}] {error_msg}"})
            )
        except Exception:
            pass

    def report_key_success(self, api_key: str):
        """Ghi nhận lượt gọi thành công của key"""
        try:
            requests.post(
                f"{self._backend_internal_url}/report",
                timeout=1.0,
                **_signed({"apiKey": api_key, "success": True})
            )
        except Exception:
            pass

    def log_call(self, provider: str, model: str, api_key: str, status: str, status_code: int = 200, latency_ms: int = 0, prompt_sample: str = None, response_sample: str = None, error_message: str = None, update_key_stats: bool = True):
        """Báo cáo log chi tiết về Backend để hiển thị trên Admin Dashboard"""
        try:
            requests.post(
                f"{self._backend_internal_url}/log",
                timeout=1.5,
                **_signed({
                    "provider": provider,
                    "model": model,
                    "apiKey": api_key,
                    "status": status,
                    "statusCode": status_code,
                    "latencyMs": latency_ms,
                    "promptSample": prompt_sample[:300] if prompt_sample else None,
                    "responseSample": response_sample[:400] if response_sample else None,
                    "errorMessage": error_message[:300] if error_message else None,
                    "updateKeyStats": update_key_stats,
                })
            )
        except Exception:
            pass
