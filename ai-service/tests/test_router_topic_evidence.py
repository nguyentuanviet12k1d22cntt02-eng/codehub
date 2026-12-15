"""Dẫn chứng chủ đề có chữ chung chung ở đầu ("câu lệnh", "viết", "bài tập về") vẫn phải khớp học liệu.

Lỗi tìm thấy khi chạy thử AI thật trên Production (2026-11-17): yêu cầu "Cho tôi 1 bài tập Python mức trung bình
về câu lệnh if-elif-else" bị IntentRouterAgent từ chối (ROUTING_TARGET_UNSUPPORTED) rồi chuyển thành câu hỏi
"Mình chưa chắc đã hiểu đúng yêu cầu", kể cả khi học viên trả lời lại rõ ràng.
"""

import unittest

from app.agents.intent_router_agent import IntentRouterAgent, _evidence_core
from app.pipeline.llm_client import PipelineError
from app.services.knowledge_graph.aliases import _fold_topic


def decision(topic, evidence, requested):
    return {
        "intent": "REQUEST_ADAPTIVE_EXERCISE", "language": "python", "topic": topic, "topic_match": "matched",
        "requested_topic": requested, "topic_evidence": evidence, "difficulty_request": "auto",
        "required_constructs": [], "forbidden_constructs": [], "ordered_output": False,
        "confirm_prerequisite_override": False,
    }


class FixedClient:
    def __init__(self, value):
        self.value = value

    def json(self, stage, system, payload):
        return self.value


class RouterTopicEvidenceTests(unittest.TestCase):
    def test_filler_words_at_start_are_removed_only_at_start(self):
        fold = lambda text: _evidence_core(_fold_topic(text))
        self.assertEqual(fold("câu lệnh if-elif-else"), "if elif else")
        self.assertEqual(fold("viết hàm"), "ham")
        self.assertEqual(fold("bài tập về list"), "list")
        self.assertEqual(fold("vòng lặp for"), "vong lap for")
        self.assertEqual(fold("câu lệnh"), "")
        self.assertEqual(fold("về"), "")
        self.assertEqual(fold("lập trình hướng đối tượng"), "huong doi tuong")

    def test_initialise_variable_evidence_routes_to_variables(self):
        """Lỗi production 2026-12-15: "tôi muốn học khởi tạo biến" (sau "học lập trình trong python") bị từ chối
        ROUTING_TARGET_UNSUPPORTED dù mô hình chọn đúng PY-BASICS-01 hai lần."""
        fold = lambda text: _evidence_core(_fold_topic(text))
        self.assertEqual(fold("khởi tạo biến"), "bien")
        self.assertEqual(fold("khai báo biến"), "bien")
        request = "tôi muốn học lập trình trong python\nNgười học bổ sung: tôi muốn học khởi tạo biến"
        route = IntentRouterAgent(FixedClient(decision("PY-BASICS-01", ["khởi tạo biến"], None))).route(
            request, {"language": "python", "language_source": "previous", "pending_confirmation": {
                "type": "ROUTING_CLARIFICATION", "language": "python", "original_intent": "CLARIFY_LEARNING_MODE",
                "requested_topic": None, "original_user_request": "tôi muốn học lập trình trong python"}})
        self.assertEqual(route.topic, "PY-BASICS-01")
        self.assertEqual(route.language, "python")

    def test_initialise_does_not_route_to_an_unrelated_topic(self):
        with self.assertRaises(PipelineError):
            IntentRouterAgent(FixedClient(decision("PY-FLOW-01", ["khởi tạo biến"], None))).route(
                "Tôi muốn học khởi tạo biến trong python")

    def test_if_elif_else_request_routes_to_conditionals(self):
        request = "Cho tôi 1 bài tập Python mức trung bình về câu lệnh if-elif-else"
        route = IntentRouterAgent(FixedClient(decision("PY-FLOW-01", ["câu lệnh if-elif-else"], "câu lệnh if-elif-else"))).route(request)
        self.assertEqual(route.topic, "PY-FLOW-01")

    def test_write_function_request_routes_to_functions(self):
        request = "Cho tôi 1 bài tập Python mức trung bình về viết hàm"
        route = IntentRouterAgent(FixedClient(decision("PY-FUNC-01", ["viết hàm"], "viết hàm"))).route(request)
        self.assertEqual(route.topic, "PY-FUNC-01")

    def test_oop_request_with_parenthesised_keyword_routes_to_classes(self):
        request = "Cho tôi 1 bài tập Python về lập trình hướng đối tượng (class)"
        for evidence in (["lập trình hướng đối tượng (class)"], ["lập trình hướng đối tượng"]):
            route = IntentRouterAgent(FixedClient(decision("PY-OOP-01", evidence, "lập trình hướng đối tượng"))).route(request)
            self.assertEqual(route.topic, "PY-OOP-01", evidence)

    def test_english_plural_topics_route(self):
        for topic, word in (("PY-LIST-01", "lists"), ("PY-DICT-01", "dictionaries"), ("PY-FUNC-01", "functions")):
            request = f"Give me a Python exercise about {word}"
            route = IntentRouterAgent(FixedClient(decision(topic, [word], word))).route(request)
            self.assertEqual(route.topic, topic, word)

    def test_plural_does_not_route_to_an_unrelated_topic(self):
        with self.assertRaises(PipelineError):
            IntentRouterAgent(FixedClient(decision("PY-FLOW-01", ["lists"], "lists"))).route("Give me a Python exercise about lists")

    def test_parenthesised_parts_cannot_route_to_an_unrelated_topic(self):
        request = "Cho tôi 1 bài tập Python về vòng lặp (for)"
        with self.assertRaises(PipelineError):
            IntentRouterAgent(FixedClient(decision("PY-OOP-01", ["vòng lặp (for)"], "vòng lặp"))).route(request)

    def test_stripping_filler_does_not_allow_a_wrong_topic(self):
        # "câu lệnh for" không được gán vào chủ đề if-elif-else chỉ vì đã bỏ chữ "câu lệnh".
        request = "Cho tôi 1 bài tập Python về câu lệnh for"
        with self.assertRaises(PipelineError) as raised:
            IntentRouterAgent(FixedClient(decision("PY-FLOW-01", ["câu lệnh for"], "câu lệnh for"))).route(request)
        self.assertEqual(raised.exception.code, "ROUTING_TARGET_UNSUPPORTED")

    def test_evidence_made_only_of_filler_is_rejected(self):
        request = "Cho tôi 1 bài tập Python về câu lệnh"
        with self.assertRaises(PipelineError):
            IntentRouterAgent(FixedClient(decision("PY-FLOW-01", ["câu lệnh"], "câu lệnh"))).route(request)

    def test_unmeaningful_evidence_is_rejected_with_a_topic_suggestion(self):
        request = "tôi muốn học lập trình trong python\nNgười học bổ sung: tôi muốn học khởi tạo"
        with self.assertRaises(PipelineError) as raised:
            IntentRouterAgent(FixedClient(decision("PY-BASICS-01", ["khởi tạo"], None))).route(request)
        suggestion = raised.exception.details["suggested_topic"]
        self.assertEqual((suggestion["id"], suggestion["language"]), ("PY-BASICS-01", "python"))

    def test_unlisted_phrasing_is_accepted_when_it_names_no_other_topic(self):
        request = "tôi muốn học cách tạo biến trong python"
        route = IntentRouterAgent(FixedClient(decision("PY-BASICS-01", ["cách tạo biến"], None))).route(request)
        self.assertEqual(route.topic, "PY-BASICS-01")

    def test_clarification_asks_whether_the_suggested_topic_is_meant(self):
        from app.agents.clarification_agent import ClarificationAgent
        out = ClarificationAgent().ask("x", "topic_suggestion", None, {"suggested_topic": {
            "language": "python", "id": "PY-BASICS-01", "name": "Biến, Quy tắc đặt tên & Kiểu nguyên thủy"}})
        self.assertIn("Ý bạn là chủ đề **Biến", out["question"])
        self.assertIn("Python", out["question"])
        self.assertEqual(out["suggested_options"], ["Biến, Quy tắc đặt tên & Kiểu nguyên thủy"])


if __name__ == "__main__":
    unittest.main()
