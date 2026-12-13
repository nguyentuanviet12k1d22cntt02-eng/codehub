const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('ts-node/register/transpile-only');
const { getLanguageGraphConfig, GRAPH_VERSIONS, GOAL_DEFINITIONS, SUPPORTED_LANGUAGES } = require('../src/modules/onboarding/onboardingConfig');
const { evaluatePretestBank } = require('../src/modules/onboarding/pretestBankGate');

const GRAPH_FILES = { PYTHON: 'pythonSkillGraph.json', JAVASCRIPT: 'javascriptSkillGraph.json', CPP: 'cppSkillGraph.json' };

function bundledGraph(language) {
  const file = path.resolve(__dirname, '../src/infrastructure/data', GRAPH_FILES[language]);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// A graph bump without a matching GRAPH_VERSIONS change made the survey fail
// for every learner who picked that language (JavaScript, 3.1.0 -> 3.2.0).
for (const language of SUPPORTED_LANGUAGES) {
  test(`${language} graph version matches the pinned onboarding version`, () => {
    assert.equal(bundledGraph(language).version, GRAPH_VERSIONS[language]);
  });

  test(`${language} onboarding config loads and every goal skill count matches the graph`, () => {
    const config = getLanguageGraphConfig(language);
    assert.equal(config.graphVersion, GRAPH_VERSIONS[language]);
    assert.equal(config.goals.length, GOAL_DEFINITIONS[language].length);
    assert.ok(config.goals.length > 0);
    for (const goal of config.goals) {
      const actual = config.skills.filter(skill => goal.moduleIds.includes(skill.moduleId)).length;
      assert.equal(actual, goal.skillCount, goal.goalId);
    }
  });

  test(`${language} goals report readiness without throwing`, () => {
    for (const goal of GOAL_DEFINITIONS[language]) {
      const readiness = evaluatePretestBank(language, goal.goalId, []);
      assert.equal(readiness.attemptCreationAvailable, false, goal.goalId);
      assert.equal(readiness.requiredQuestions, goal.estimatedPretestQuestions, goal.goalId);
    }
  });
}
