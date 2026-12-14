"""AI đề xuất lộ trình (spec lộ trình mục 6, A6): kiểm tra đầu ra của mô hình và endpoint có ký."""
import copy
import json
import os
import time
import hmac
import hashlib
import unittest

from app.pipeline.roadmap_recommendation import (
    RoadmapRecommendationRequest, generate_roadmap_recommendation, validate_roadmap_recommendation)

REQUEST = RoadmapRecommendationRequest.model_validate({
    "language": "PYTHON", "goal_id": "GOAL_PY_DATA", "goal_title": "Dữ liệu",
    "skills": [{"skill_id": "PY-LIST-01", "skill_name": "List", "status": "WEAK", "error_categories": {"RUNTIME": 1}},
               {"skill_id": "PY-BASICS-01", "skill_name": "Biến", "status": "STRONG", "demonstrated_level": "MEDIUM"}],
    "not_measured_skill_ids": ["PY-LIST-03"],
    "lessons": [{"lesson_id": "L1", "title": "Biến", "skill_id": "PY-BASICS-01"},
                {"lesson_id": "L2", "title": "List", "skill_id": "PY-LIST-01", "prerequisite_lesson_ids": ["L1"]}],
    "practice": [{"skill_id": "PY-LIST-03", "skill_name": "List comprehension", "after_lesson_ids": ["L2"]}],
})
GOOD = {"summary": "Bạn vững biến nhưng còn yếu list.", "items": [
    {"kind": "LESSON", "lesson_id": "L1", "reason": "Nền tảng cho bài list."},
    {"kind": "LESSON", "lesson_id": "L2", "reason": "List đang yếu, hay lỗi khi chạy."},
    {"kind": "PRACTICE", "skill_id": "PY-LIST-03", "reason": "Chưa có bài học nên luyện tập trực tiếp."}]}


class Client:
    def __init__(self, reply): self.reply = reply
    def json(self, stage, system, data, validate_response=None):
        assert stage == "RoadmapAdvisorAgent"
        return validate_response(copy.deepcopy(self.reply))


class RoadmapRecommendationTests(unittest.TestCase):
    def test_valid_recommendation_passes(self):
        result = generate_roadmap_recommendation(REQUEST, Client(GOOD))
        self.assertEqual([item.get("lesson_id") or item.get("skill_id") for item in result["items"]], ["L1", "L2", "PY-LIST-03"])
        self.assertEqual(result["source"], "AI")

    def test_invented_duplicate_missing_or_out_of_order_items_are_rejected(self):
        def broken(change):
            reply = copy.deepcopy(GOOD); change(reply); return reply
        cases = {
            "invented": broken(lambda r: r["items"].append({"kind": "LESSON", "lesson_id": "L9", "reason": "x"})),
            "duplicate": broken(lambda r: r["items"].append(copy.deepcopy(r["items"][0]))),
            "missing practice": broken(lambda r: r["items"].pop()),
            "prerequisite order": broken(lambda r: r["items"].reverse()),
            "practice before its lessons": broken(lambda r: r["items"].insert(0, r["items"].pop())),
            "empty reason": broken(lambda r: r["items"][0].update(reason="")),
            "markdown": broken(lambda r: r.update(summary="```x```")),
            "bad kind": broken(lambda r: r["items"][0].update(kind="QUIZ")),
            "skill id in reason": broken(lambda r: r["items"][0].update(reason="Kỹ năng PY-BASICS-01 cần củng cố.")),
            "status code in reason": broken(lambda r: r["items"][1].update(reason="List đang WEAK.")),
            "error code in summary": broken(lambda r: r.update(summary="Hay lỗi WRONG_OUTPUT.")),
        }
        for name, reply in cases.items():
            with self.subTest(name):
                with self.assertRaises(ValueError):
                    validate_roadmap_recommendation(reply, REQUEST)

    def test_endpoint_requires_signature(self):
        from fastapi.testclient import TestClient
        from fastapi import FastAPI
        from app.api import adaptive
        app = FastAPI(); app.include_router(adaptive.router)
        body = json.dumps(REQUEST.model_dump()).encode()
        self.assertEqual(TestClient(app).post("/pal-net/roadmap-recommendation", content=body).status_code, 401)
        secret = "test-secret"
        old = {key: os.environ.get(key) for key in ("ADAPTIVE_INTERNAL_SECRET",)}
        os.environ["ADAPTIVE_INTERNAL_SECRET"] = secret
        try:
            stamp = str(int(time.time()))
            signature = hmac.new(secret.encode(), (stamp + ".").encode() + body, hashlib.sha256).hexdigest()
            original = adaptive.generate_roadmap_recommendation
            adaptive.generate_roadmap_recommendation = lambda payload: generate_roadmap_recommendation(payload, Client(GOOD))
            try:
                response = TestClient(app).post("/pal-net/roadmap-recommendation", content=body,
                    headers={"X-Adaptive-Time": stamp, "X-Adaptive-Signature": signature, "Content-Type": "application/json"})
            finally:
                adaptive.generate_roadmap_recommendation = original
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(len(response.json()["recommendation"]["items"]), 3)
        finally:
            for key, value in old.items():
                if value is None: os.environ.pop(key, None)
                else: os.environ[key] = value


if __name__ == "__main__":
    unittest.main()
