import { getStoredSkillGraph } from '../../infrastructure/data/skillGraphStore';
import { createHash, randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import { prisma } from '../../infrastructure/database/prisma';
import { signedPalnetExchange } from './palnetTransport';
import { LessonCatalog } from './lessonCatalog';
import { trustedPythonFeedback } from './pythonModelEvidence';

export const PALNET_MODEL_VERSION = 'python70-r02-s20261102-advisory-v1';
export const PALNET_POLICY_VERSION = 'palnet-correctness-order/1.0';
export const PALNET_CHECKPOINT_SHA256 = 'db460b5c17a155e0bdd68d8c6a7c19eb23707c6d68957dad6ddcee03540af20a';
export interface PalnetAdvice {
  probabilities: Record<string, number>; modelVersion: string | null;
  checkpointSha256: string | null; inputSha256: string | null; cutoff: string;
  historyCount: number; fallback: string | null;
}
export const noPalnetAdvice = (reason: string, cutoff = new Date().toISOString()): PalnetAdvice => ({
  probabilities:{},modelVersion:null,checkpointSha256:null,inputSha256:null,cutoff,
  historyCount:0,fallback:reason,
});

/** Any incomplete, stale or unavailable signal follows the existing rules.
 * Only Python has a roadmap model; other languages use the rules without a network call. */
export async function getPalnetAdvice(userId: string, catalog: Pick<LessonCatalog, 'language' | 'goalId' | 'graphVersion' | 'lessons'>): Promise<PalnetAdvice> {
  let cutoff = new Date();
  const fallback = (reason: string) => noPalnetAdvice(reason,cutoff.toISOString());
  if (catalog.language !== 'PYTHON') return fallback('NO_MODEL_FOR_LANGUAGE');
  if ((process.env.PALNET_RUNTIME_ENABLED ?? 'true').toLowerCase() !== 'true') return fallback('MODEL_DISABLED');
  try {
    const graphSha = getStoredSkillGraph('PYTHON')?.sha256;
    if (!graphSha) return fallback('GRAPH_UNAVAILABLE');
    const exercises = await prisma.codingExercise.findMany({
      where:{lessonId:{in:catalog.lessons.map(l => l.contentId)}},include:{testCases:true},
    });
    const events = await prisma.learningInteraction.findMany({
      where:{userId,sourceType:'COURSE_SUBMISSION',language:'PYTHON',dataOrigin:'REAL',
        itemId:{in:exercises.map(e => e.id)},submittedAt:{lt:cutoff}},
      orderBy:[{submittedAt:'asc'},{id:'asc'}],take:2001,
    });
    if (events.length > 2000) return fallback('HISTORY_LIMIT_REQUIRES_REVIEW');
    const submissions = await prisma.submission.findMany({
      where:{userId,language:'PYTHON',id:{in:events.map(e => e.sourceRecordId)}},
      select:{id:true,userId:true,exerciseId:true,language:true,code:true,status:true,submittedAt:true},
    });
    // All selected rows are committed and visible before the recorded decision cutoff.
    cutoff = new Date();
    const history = trustedPythonFeedback(events,submissions,exercises,
      new Map(catalog.lessons.map(l => [l.contentId,l.primarySkillId])),cutoff);
    if (!history.length) return fallback('NO_VERIFIED_CODE_HISTORY');
    const targets = [...new Set(catalog.lessons.map(l => l.primarySkillId))];
    const requestId = randomUUID();
    const body = JSON.stringify({
      schema_version:'palnet-advisory-request/1.0',request_id:requestId,user_id:userId,
      language:'PYTHON',goal_id:catalog.goalId,graph_version:catalog.graphVersion,
      graph_sha256:graphSha,cutoff:cutoff.toISOString(),target_skill_ids:targets,history,
    });
    const exchange = await signedPalnetExchange(body,1500);
    if(exchange.fallback)return fallback(exchange.fallback);
    const inputSha=exchange.inputSha256,result=exchange.result;
    if (result.status !== 'READY' || result.request_id !== requestId || result.user_id !== userId
      || result.input_sha256 !== inputSha || result.model_version !== PALNET_MODEL_VERSION
      || result.feature_version !== 'python70-causal-feedback/1.0'
      || result.policy_version !== PALNET_POLICY_VERSION || result.graph_sha256 !== graphSha
      || result.evaluation_status !== 'SYNTHETIC_EXPLORATORY'
      || result.checkpoint_sha256 !== PALNET_CHECKPOINT_SHA256
      || new Date(result.cutoff).getTime() !== cutoff.getTime()
      || !Number.isInteger(result.history_count) || result.history_count<1 || result.history_count>history.length
      || !result.probabilities || typeof result.probabilities!=='object'
      || Object.keys(result.probabilities).length!==targets.length
      || !targets.every(k => typeof result.probabilities[k]==='number'
        && Number.isFinite(result.probabilities[k]) && result.probabilities[k]>=0 && result.probabilities[k]<=1)) {
      return fallback('MODEL_RESPONSE_CONTRACT_INVALID');
    }
    return {probabilities:result.probabilities,modelVersion:result.model_version,
      checkpointSha256:result.checkpoint_sha256,inputSha256:inputSha,cutoff:cutoff.toISOString(),
      historyCount:result.history_count,fallback:null};
  } catch {
    // No grades or authentication tokens are included in diagnostic output.
    return fallback('MODEL_OR_HISTORY_UNAVAILABLE');
  }
}

