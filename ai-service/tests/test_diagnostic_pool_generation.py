"""Chế độ sinh bài cho kho chẩn đoán: backend chỉ định kỹ năng và độ khó, không hỏi học viên."""
import unittest
from tests.test_pipeline_v3 import Client, Sandbox
from app.agents.intent_router_agent import IntentRouterAgent
from app.orchestrator.adaptive_learning_orchestrator import AdaptiveLearningOrchestrator


class RouterMustNotBeCalled(Client):
    def json(self, stage, system, data):
        if stage == "IntentRouterAgent":
            raise AssertionError("Yêu cầu nạp kho không được gọi LLM router")
        return super().json(stage, system, data)


def pool_turn(concept, difficulty, language="python", client=RouterMustNotBeCalled):
    return AdaptiveLearningOrchestrator(client, Sandbox).process_turn(
        "diagnostic-pool", [{"sender": "USER", "content": f"Tạo 1 bài chẩn đoán về {concept}"}],
        language=language, target_concept_id=concept, trace_id="trace_pool_test",
        learner_context={"pool_generation": True, "pool_difficulty": difficulty, "language": language,
                         "states": {}, "sandbox_configured": True})


class DiagnosticPoolGenerationTests(unittest.TestCase):
    def test_pool_request_skips_router_and_prerequisites_and_keeps_difficulty(self):
        # PY-LIST-01 có tiên quyết; học viên "trống" sẽ bị hỏi override nếu không phải chế độ kho.
        for difficulty in ("EASY", "MEDIUM", "HARD"):
            with self.subTest(difficulty=difficulty):
                result = pool_turn("PY-LIST-01", difficulty)
                self.assertEqual(result["status"], "SUCCEEDED", result.get("error"))
                exercise = result["exercise"]
                self.assertEqual((exercise["concept_id"], exercise["difficulty"], exercise["qc_status"]),
                                 ("PY-LIST-01", difficulty, "VERIFIED"))
                router = next(t for t in result["agent_traces"] if t["agent"] == "IntentRouterAgent")
                self.assertEqual(router["method"], "VERIFIED_POOL_TARGET")
                gate = next(t for t in result["agent_traces"] if t["agent"] == "PublicationGate")
                self.assertTrue(gate["output"]["approved"])

    def test_without_pool_flag_the_same_learner_is_asked_about_prerequisites(self):
        result = AdaptiveLearningOrchestrator(Client, Sandbox).process_turn(
            "u", [{"sender": "USER", "content": "Tạo 1 bài thực hành về PY-LIST-01"}],
            language="python", target_concept_id="PY-LIST-01",
            learner_context={"language": "python", "states": {}, "sandbox_configured": True})
        self.assertNotEqual(result["status"], "SUCCEEDED")

    def test_unpublished_skill_or_bad_difficulty_is_rejected(self):
        router = IntentRouterAgent(RouterMustNotBeCalled())
        context = {"pool_generation": True, "pool_difficulty": "EASY"}
        with self.assertRaises(Exception):  # PY-OOP-04 chưa có học liệu: PLANNED, thiếu cờ pool_without_lesson
            router.verified_pool_target("x", context, "PY-OOP-04", "python", "t")
        self.assertIsNotNone(router.verified_pool_target("x", {**context, "pool_without_lesson": True}, "PY-OOP-04", "python", "t"))
        with self.assertRaises(Exception):
            router.verified_pool_target("x", {**context, "pool_difficulty": "CHALLENGE"}, "PY-LIST-01", "python", "t")
        self.assertIsNone(router.verified_pool_target("x", {}, "PY-LIST-01", "python", "t"))
        self.assertNotEqual(pool_turn("PY-OOP-04", "EASY")["status"], "SUCCEEDED")


    def test_skill_without_lessons_generates_only_with_backend_flag(self):
        result = AdaptiveLearningOrchestrator(RouterMustNotBeCalled, Sandbox).process_turn(
            "diagnostic-pool", [{"sender": "USER", "content": "Tạo 1 bài luyện tập về list comprehension"}],
            language="python", target_concept_id="PY-LIST-03", trace_id="trace_pool_planned",
            learner_context={"pool_generation": True, "pool_without_lesson": True, "pool_difficulty": "EASY",
                             "language": "python", "states": {}, "sandbox_configured": True})
        self.assertEqual(result["status"], "SUCCEEDED", result.get("error"))
        self.assertEqual((result["exercise"]["concept_id"], result["exercise"]["difficulty"]), ("PY-LIST-03", "EASY"))
        grounding = next(t for t in result["agent_traces"] if t["agent"] == "KnowledgeRetrievalService")
        self.assertTrue(grounding["status"] == "SUCCEEDED")
        self.assertNotEqual(pool_turn("PY-LIST-03", "EASY")["status"], "SUCCEEDED")


if __name__ == "__main__":
    unittest.main()
