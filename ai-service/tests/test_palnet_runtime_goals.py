import unittest
from datetime import datetime, timezone

from pydantic import ValidationError

from app.api.palnet_runtime import PredictionRequest


def request(goal_id):
    return {
        "schema_version": "palnet-advisory-request/1.0",
        "request_id": "r1",
        "user_id": "u1",
        "language": "PYTHON",
        "goal_id": goal_id,
        "graph_version": "2.1",
        "graph_sha256": "a" * 64,
        "cutoff": datetime(2026, 12, 13, tzinfo=timezone.utc).isoformat(),
        "target_skill_ids": ["PY-BASICS-01"],
        "history": [],
    }


class PalnetRuntimeGoalTests(unittest.TestCase):
    def test_every_python_goal_is_accepted(self):
        for goal_id in ("GOAL_PY_BASICS", "GOAL_PY_DATA", "GOAL_PY_FOUNDATION", "GOAL_PY_FULL"):
            self.assertEqual(PredictionRequest.model_validate(request(goal_id)).goal_id, goal_id)

    def test_other_language_goals_are_rejected(self):
        for goal_id in ("GOAL_JS_BASICS", "GOAL_CPP_BASICS", "GOAL_UNKNOWN"):
            with self.assertRaises(ValidationError):
                PredictionRequest.model_validate(request(goal_id))


if __name__ == "__main__":
    unittest.main()
