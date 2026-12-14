"""AI nhận xét lộ trình (spec lộ trình mục 6, A6): thứ tự do backend xếp; mô hình chỉ viết tóm tắt và lý do."""
import copy
import hashlib
import hmac
import json
import os
import time
import unittest

from app.pipeline.roadmap_commentary import (
    RoadmapCommentaryRequest, generate_roadmap_commentary, validate_roadmap_commentary)

REQUEST = RoadmapCommentaryRequest.model_validate({
    "language": "PYTHON", "goal_title": "Dữ liệu", "diagnostic_score": 42,
    "units": [
        {"skill_id": "PY-LIST-01", "skill_name": "List", "status": "WEAK", "error_categories": {"RUNTIME": 1}, "lessons": ["List 1", "List 2"]},
        {"skill_id": "PY-BASICS-01", "skill_name": "Biến", "status": "PARTIAL", "demonstrated_level": "EASY", "lessons": ["Biến"]},
        {"skill_id": "PY-LIST-03", "skill_name": "List comprehension", "status": "NOT_MEASURED", "practice": True},
    ],
})
GOOD = {"summary": "Điểm 42%: bạn nắm biến ở mức Dễ nhưng list đang yếu.", "reasons": [
    {"skill_id": "PY-LIST-01", "reason": "List đang yếu, bài chẩn đoán bị lỗi khi chạy."},
    {"skill_id": "PY-BASICS-01", "reason": "Bạn làm đúng bài mức Dễ về biến; học tiếp để vững hơn."},
    {"skill_id": "PY-LIST-03", "reason": "Chưa có bài học nên luyện tập trực tiếp sau list."}]}


class Client:
    def __init__(self, reply): self.reply = reply
    def json(self, stage, system, data, validate_response=None):
        assert stage == "RoadmapCommentaryAgent"
        self.data = data
        return validate_response(copy.deepcopy(self.reply))


class RoadmapCommentaryTests(unittest.TestCase):
    def test_valid_commentary_keeps_unit_order(self):
        client = Client({**GOOD, "reasons": list(reversed(GOOD["reasons"]))})
        result = generate_roadmap_commentary(REQUEST, client)
        self.assertEqual([r["skill_id"] for r in result["reasons"]], ["PY-LIST-01", "PY-BASICS-01", "PY-LIST-03"])
        self.assertEqual(result["summary"], GOOD["summary"])
        # Mô hình nhận đúng units theo thứ tự lộ trình, không có đề hay code.
        self.assertEqual([u["skill_id"] for u in client.data["units"]], ["PY-LIST-01", "PY-BASICS-01", "PY-LIST-03"])

    def test_bad_reasons_are_dropped_not_invented(self):
        reply = copy.deepcopy(GOOD)
        reply["reasons"][2]["reason"] = "Kỹ năng PY-LIST-03 ở trạng thái NOT_MEASURED."
        reply["reasons"].append({"skill_id": "PY-OOP-01", "reason": "Bịa kỹ năng."})
        reply["reasons"].append({"skill_id": "PY-LIST-01", "reason": "Trùng."})
        result = validate_roadmap_commentary(reply, REQUEST)
        self.assertEqual([r["skill_id"] for r in result["reasons"]], ["PY-LIST-01", "PY-BASICS-01"])
        self.assertEqual(result["reasons"][0]["reason"], GOOD["reasons"][0]["reason"])

    def test_reasons_contradicting_the_graded_status_are_dropped(self):
        partial_called_weak = copy.deepcopy(GOOD)
        partial_called_weak["reasons"][1]["reason"] = "Kỹ năng biến đang yếu, cần củng cố."
        self.assertEqual([r["skill_id"] for r in validate_roadmap_commentary(partial_called_weak, REQUEST)["reasons"]],
                         ["PY-LIST-01", "PY-LIST-03"])
        unmeasured_judged = copy.deepcopy(GOOD)
        unmeasured_judged["reasons"][2]["reason"] = "List comprehension đã vững, chỉ cần ôn."
        self.assertEqual([r["skill_id"] for r in validate_roadmap_commentary(unmeasured_judged, REQUEST)["reasons"]],
                         ["PY-LIST-01", "PY-BASICS-01"])

    def test_unusable_replies_are_rejected(self):
        for reply in (None, {"summary": "x"}, {**GOOD, "summary": ""}, {**GOOD, "summary": "Bạn WEAK ở list."},
                      {**GOOD, "reasons": GOOD["reasons"][:1]}):
            with self.assertRaises(ValueError):
                validate_roadmap_commentary(copy.deepcopy(reply), REQUEST)

    def test_redo_wording_is_rewritten(self):
        reply = copy.deepcopy(GOOD)
        reply["reasons"][0]["reason"] = "Nên học lại list vì đang yếu."
        self.assertEqual(validate_roadmap_commentary(reply, REQUEST)["reasons"][0]["reason"], "Nên học list vì đang yếu.")

    def test_budget_registered(self):
        from app.llm.pipeline.budget import stage_output_limit, stage_call_timeout
        self.assertGreaterEqual(stage_output_limit("RoadmapCommentaryAgent"), 26 * 80)
        self.assertEqual(stage_call_timeout("RoadmapCommentaryAgent"), 35)

    def test_endpoint_requires_signature(self):
        from fastapi import FastAPI
        from fastapi.testclient import TestClient
        from app.api import adaptive
        app = FastAPI(); app.include_router(adaptive.router)
        body = json.dumps(REQUEST.model_dump()).encode()
        self.assertEqual(TestClient(app).post("/pal-net/roadmap-commentary", content=body).status_code, 401)
        old = os.environ.get("ADAPTIVE_INTERNAL_SECRET")
        os.environ["ADAPTIVE_INTERNAL_SECRET"] = "test-secret"
        original = adaptive.generate_roadmap_commentary
        adaptive.generate_roadmap_commentary = lambda payload: generate_roadmap_commentary(payload, Client(GOOD))
        try:
            stamp = str(int(time.time()))
            signature = hmac.new(b"test-secret", (stamp + ".").encode() + body, hashlib.sha256).hexdigest()
            response = TestClient(app).post("/pal-net/roadmap-commentary", content=body,
                headers={"X-Adaptive-Time": stamp, "X-Adaptive-Signature": signature, "Content-Type": "application/json"})
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(len(response.json()["commentary"]["reasons"]), 3)
        finally:
            adaptive.generate_roadmap_commentary = original
            if old is None:
                os.environ.pop("ADAPTIVE_INTERNAL_SECRET", None)
            else:
                os.environ["ADAPTIVE_INTERNAL_SECRET"] = old


if __name__ == "__main__":
    unittest.main()
