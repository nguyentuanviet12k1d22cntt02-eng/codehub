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
    {"skill_id": "PY-BASICS-01", "reason": "Nền tảng cho bài list."},
    {"skill_id": "PY-LIST-01", "reason": "List đang yếu, hay lỗi khi chạy."},
    {"skill_id": "PY-LIST-03", "reason": "Chưa có bài học nên luyện tập trực tiếp."}]}


def ids(result):
    return [item.get("lesson_id") or item.get("skill_id") for item in result["items"]]


class Client:
    def __init__(self, reply): self.reply = reply
    def json(self, stage, system, data, validate_response=None):
        assert stage == "RoadmapAdvisorAgent"
        self.data = data
        return validate_response(copy.deepcopy(self.reply))


class RoadmapRecommendationTests(unittest.TestCase):
    def test_valid_recommendation_passes(self):
        result = generate_roadmap_recommendation(REQUEST, Client(GOOD))
        self.assertEqual(ids(result), ["L1", "L2", "PY-LIST-03"])
        self.assertEqual(result["source"], "AI")
        self.assertEqual(result["filled_items"], 0)

    def test_model_orders_skills_not_individual_lessons(self):
        """Lộ trình 59–74 bài: mô hình trả thiếu mục; giờ nó chỉ xếp một dòng cho mỗi kỹ năng."""
        client = Client(GOOD)
        generate_roadmap_recommendation(REQUEST, client)
        units = {row["skill_id"]: row for row in client.data["units"]}
        self.assertEqual(list(units), ["PY-BASICS-01", "PY-LIST-01", "PY-LIST-03"])
        self.assertEqual(units["PY-LIST-01"]["status"], "WEAK")
        self.assertEqual(units["PY-LIST-01"]["requires"], ["PY-BASICS-01"])
        self.assertEqual(units["PY-LIST-03"], {"skill_id": "PY-LIST-03", "skill_name": "List comprehension",
                                               "status": "NOT_MEASURED", "practice": True, "requires": ["PY-LIST-01"]})
        self.assertNotIn("lessons", client.data)

    def test_every_lesson_of_a_skill_follows_curriculum_and_gets_the_skill_reason(self):
        request = RoadmapRecommendationRequest.model_validate({**REQUEST.model_dump(), "practice": [], "lessons": [
            {"lesson_id": "A", "title": "A", "skill_id": "PY-BASICS-01"},
            {"lesson_id": "B", "title": "B", "skill_id": "PY-LIST-01", "prerequisite_lesson_ids": ["A"]},
            {"lesson_id": "C", "title": "C", "skill_id": "PY-LIST-01", "prerequisite_lesson_ids": ["B"]}]})
        reply = {"summary": "Tóm tắt.", "items": [{"skill_id": "PY-LIST-01", "reason": "List đang yếu."},
                                                 {"skill_id": "PY-BASICS-01", "reason": "Nền tảng."}]}
        result = validate_roadmap_recommendation(reply, request)
        self.assertEqual(ids(result), ["A", "B", "C"])
        self.assertEqual([item["reason"] for item in result["items"]], ["Nền tảng.", "List đang yếu.", "List đang yếu."])

    def test_unusable_replies_are_rejected(self):
        def broken(change):
            reply = copy.deepcopy(GOOD); change(reply); return reply
        cases = {
            "most skills missing": broken(lambda r: r.update(items=r["items"][:1])),
            "markdown": broken(lambda r: r.update(summary="```x```")),
            "error code in summary": broken(lambda r: r.update(summary="Hay lỗi WRONG_OUTPUT.")),
            "not a list": broken(lambda r: r.update(items="x")),
            "two bad reasons": broken(lambda r: (r["items"][0].update(reason=""), r["items"][1].update(reason="List đang WEAK."))),
        }
        for name, reply in cases.items():
            with self.subTest(name):
                with self.assertRaises(ValueError):
                    validate_roadmap_recommendation(reply, REQUEST)

    def test_one_bad_reason_is_replaced_by_the_skill_result(self):
        for bad in ("", "Kỹ năng PY-LIST-01 cần củng cố.", "List đang WEAK.", "x" * 300):
            with self.subTest(bad):
                reply = copy.deepcopy(GOOD); reply["items"][1]["reason"] = bad
                result = validate_roadmap_recommendation(reply, REQUEST)
                self.assertIn("«List» đang yếu", result["items"][1]["reason"])
                self.assertEqual(result["filled_items"], 1)

    def test_out_of_order_skills_keep_ai_reasons_and_follow_prerequisites(self):
        for name, change in {"reversed": lambda r: r["items"].reverse(),
                             "practice first": lambda r: r["items"].insert(0, r["items"].pop())}.items():
            with self.subTest(name):
                reply = copy.deepcopy(GOOD); change(reply)
                result = validate_roadmap_recommendation(reply, REQUEST)
                self.assertEqual(ids(result), ["L1", "L2", "PY-LIST-03"])
                self.assertEqual({item["reason"] for item in result["items"]}, {item["reason"] for item in GOOD["items"]})

    def test_invented_or_duplicate_skills_are_dropped(self):
        reply = copy.deepcopy(GOOD)
        reply["items"].insert(1, copy.deepcopy(reply["items"][0]))
        reply["items"].append({"skill_id": "PY-XYZ-09", "reason": "Kỹ năng bịa ra."})
        reply["items"].append({"lesson_id": "L1", "reason": "Không có skill_id."})
        result = validate_roadmap_recommendation(reply, REQUEST)
        self.assertEqual(ids(result), ["L1", "L2", "PY-LIST-03"])
        self.assertEqual(result["filled_items"], 0)

    def test_redo_wording_is_rewritten_for_lessons_not_studied_yet(self):
        reply = copy.deepcopy(GOOD)
        reply["items"][1]["reason"] = "List đang yếu, cần học lại cách duyệt và làm lại bài tập."
        reply["summary"] = "Học lại phần list."
        result = validate_roadmap_recommendation(reply, REQUEST)
        self.assertEqual(result["items"][1]["reason"], "List đang yếu, cần học cách duyệt và luyện tập bài tập.")
        self.assertEqual(result["summary"], "Học phần list.")

    def test_a_few_missing_skills_are_filled_with_status_reasons(self):
        lessons = [{"lesson_id": f"L{i}", "title": f"Bài {i}", "skill_id": f"SK-{i}", "skill_name": f"Kỹ năng {i}",
                    "prerequisite_lesson_ids": [f"L{i - 1}"] if i else []} for i in range(10)]
        request = RoadmapRecommendationRequest.model_validate({**REQUEST.model_dump(), "lessons": lessons,
            "skills": [{"skill_id": "SK-3", "skill_name": "Kỹ năng 3", "status": "WEAK"}]})
        reply = {"summary": "Tóm tắt.", "items": [{"skill_id": f"SK-{i}", "reason": f"Lý do AI {i}."} for i in range(10) if i not in (3, 7)]}
        result = validate_roadmap_recommendation(reply, request)
        # Mục luyện tập PY-LIST-03 cũng bị bỏ sót (3 trên 11 unit): chèn theo thứ tự chương trình.
        self.assertEqual(ids(result), [f"L{i}" for i in range(10)] + ["PY-LIST-03"])
        reasons = {item.get("lesson_id") or item.get("skill_id"): item["reason"] for item in result["items"]}
        self.assertIn("«Kỹ năng 3» đang yếu", reasons["L3"])
        self.assertIn("chưa được kiểm tra", reasons["L7"])
        self.assertEqual(reasons["L4"], "Lý do AI 4.")
        self.assertIn("chưa có bài học", reasons["PY-LIST-03"])
        self.assertEqual(result["filled_items"], 3)

    def test_reorder_moves_only_what_breaks_prerequisites(self):
        request = RoadmapRecommendationRequest.model_validate({**REQUEST.model_dump(), "lessons": [
            {"lesson_id": "A", "title": "A", "skill_id": "PY-BASICS-01"},
            {"lesson_id": "B", "title": "B", "skill_id": "PY-BASICS-01", "prerequisite_lesson_ids": ["A"]},
            {"lesson_id": "C", "title": "C", "skill_id": "PY-LIST-01"},
            {"lesson_id": "D", "title": "D", "skill_id": "PY-LIST-01", "prerequisite_lesson_ids": ["C"]}],
            "practice": []})
        reply = {"summary": "Tóm tắt.", "items": [{"skill_id": x, "reason": "Lý do của kỹ năng này."} for x in ("PY-LIST-01", "PY-BASICS-01")]}
        result = validate_roadmap_recommendation(reply, request)
        self.assertEqual(ids(result), ["C", "D", "A", "B"])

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
