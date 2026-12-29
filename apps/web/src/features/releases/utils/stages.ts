import { releaseStages, type ReleaseDetail, type ReleaseStage } from '@/lib/api/endpoints/releases';

export function laterStages(stage: ReleaseStage) {
  return releaseStages.slice(releaseStages.indexOf(stage) + 1);
}

export function stageBlocked(release: Pick<ReleaseDetail, 'steps' | 'stage'>) {
  const next = laterStages(release.stage)[0];
  return release.steps.some(
    (step) =>
      !step.done &&
      step.requiredBefore &&
      releaseStages.indexOf(step.requiredBefore) <= releaseStages.indexOf(next),
  );
}
