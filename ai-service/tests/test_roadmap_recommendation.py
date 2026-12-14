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
            "most items missing": broken(lambda r: r.update(items=r["items"][:1])),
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

    def test_out_of_order_items_keep_ai_reasons_and_follow_prerequisites(self):
        """AI đặt bài/luyện tập trước tiên quyết: giữ đề xuất, chỉ dời mục đó ra sau tiên quyết."""
        for name, change in {"reversed": lambda r: r["items"].reverse(),
                             "practice first": lambda r: r["items"].insert(0, r["items"].pop())}.items():
            with self.subTest(name):
                reply = copy.deepcopy(GOOD); change(reply)
                result = validate_roadmap_recommendation(reply, REQUEST)
                self.assertEqual([item.get("lesson_id") or item.get("skill_id") for item in result["items"]], ["L1", "L2", "PY-LIST-03"])
                self.assertEqual({item["reason"] for item in result["items"]}, {item["reason"] for item in GOOD["items"]})

    def test_extra_invented_or_duplicate_items_are_dropped_when_all_real_items_are_there(self):
        reply = copy.deepcopy(GOOD)
        reply["items"].insert(1, copy.deepcopy(reply["items"][0]))
        reply["items"].append({"kind": "PRACTICE", "skill_id": "PY-XYZ-09", "reason": "Mục bịa ra."})
        reply["items"].append({"kind": "LESSON", "lesson_id": "L9", "reason": "Bài bịa ra."})
        result = validate_roadmap_recommendation(reply, REQUEST)
        self.assertEqual([item.get("lesson_id") or item.get("skill_id") for item in result["items"]], ["L1", "L2", "PY-LIST-03"])

    def test_redo_wording_is_rewritten_for_lessons_not_studied_yet(self):
        reply = copy.deepcopy(GOOD)
        reply["items"][1]["reason"] = "List đang yếu, cần học lại cách duyệt và làm lại bài tập."
        reply["summary"] = "Học lại phần list."
        result = validate_roadmap_recommendation(reply, REQUEST)
        self.assertEqual(result["items"][1]["reason"], "List đang yếu, cần học cách duyệt và luyện tập bài tập.")
        self.assertEqual(result["summary"], "Học phần list.")

    def test_a_few_missing_items_are_filled_with_status_reasons(self):
        """Inception mercury-2 bỏ sót vài bài trong lộ trình 52 mục; chèn lại thay vì bỏ cả đề xuất."""
        lessons = [{"lesson_id": f"L{i}", "title": f"Bài {i}", "skill_id": "PY-LIST-01" if i % 2 else "PY-BASICS-01",
                    "skill_name": "List" if i % 2 else "Biến", "prerequisite_lesson_ids": [f"L{i - 1}"] if i else []} for i in range(10)]
        request = RoadmapRecommendationRequest.model_validate({**REQUEST.model_dump(), "lessons": lessons})
        reply = {"summary": "Tóm tắt.", "items": [
            {"kind": "LESSON", "lesson_id": f"L{i}", "reason": f"Lý do AI {i}."} for i in range(10) if i not in (3, 7)]}
        result = validate_roadmap_recommendation(reply, request)
        ids = [item.get("lesson_id") or item.get("skill_id") for item in result["items"]]
        # Mục luyện tập PY-LIST-03 (after_lesson_ids = L2) cũng bị bỏ sót: chèn ngay sau L2.
        self.assertEqual(ids, ["L0", "L1", "L2", "PY-LIST-03"] + [f"L{i}" for i in range(3, 10)])
        reasons = {item.get("lesson_id"): item["reason"] for item in result["items"]}
        self.assertIn("«List» đang yếu", reasons["L3"])        # PY-LIST-01 = WEAK
        self.assertEqual(reasons["L4"], "Lý do AI 4.")           # lý do của AI giữ nguyên
        self.assertEqual(result["filled_items"], 3)

    def test_reorder_moves_only_what_breaks_prerequisites(self):
        request = RoadmapRecommendationRequest.model_validate({**REQUEST.model_dump(), "lessons": [
            {"lesson_id": "A", "title": "A", "skill_id": "PY-BASICS-01"},
            {"lesson_id": "B", "title": "B", "skill_id": "PY-BASICS-01", "prerequisite_lesson_ids": ["A"]},
            {"lesson_id": "C", "title": "C", "skill_id": "PY-LIST-01"},
            {"lesson_id": "D", "title": "D", "skill_id": "PY-LIST-01", "prerequisite_lesson_ids": ["C"]}],
            "practice": []})
        reply = {"summary": "Tóm tắt.", "items": [{"kind": "LESSON", "lesson_id": x, "reason": "Lý do bài " + x} for x in "DCBA"]}
        result = validate_roadmap_recommendation(reply, request)
        self.assertEqual([item["lesson_id"] for item in result["items"]], ["C", "D", "A", "B"])

    def test_output_budget_fits_the_largest_goal(self):
        """GOAL_JS_FULL có 74 mục; trần 3000 token từng làm câu trả lời bị cắt (PROVIDER_OUTPUT_TRUNCATED)."""
        from app.llm.pipeline.budget import stage_output_limit
        self.assertGreaterEqual(stage_output_limit("RoadmapAdvisorAgent"), 74 * 100)
        self.assertLessEqual(stage_output_limit("GeneralChatAgent"), 4000)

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
