import { t } from 'elysia';
import { PG_INT_MAX } from '#shared/lib';
import { isoDate } from '#shared/schemas';

export const stages = ['planning', 'qa', 'ready', 'rolling_out', 'released'] as const;
const stage = t.UnionEnum([...stages], { default: undefined });
const id = t.Integer({ minimum: 1, maximum: PG_INT_MAX });
const pathId = t.Numeric({ minimum: 1, maximum: PG_INT_MAX, multipleOf: 1 });
const name = t.String({ minLength: 1, maxLength: 120 });
const person = t.Nullable(t.String({ minLength: 1, maxLength: 255 }));
const day = t.Nullable(isoDate());
const reason = t.Optional(t.String({ maxLength: 500 }));
const stepFields = {
  title: t.String({ minLength: 1, maxLength: 240 }),
  ownerUserId: person,
  dueDate: day,
  requiredBefore: t.Nullable(stage),
};

export const teamParams = t.Object({ teamId: pathId });
export const releaseParams = t.Object({ teamId: pathId, releaseId: pathId });
export const candidateQuery = t.Object({
  q: t.Optional(t.String({ maxLength: 200 })),
  releaseId: t.Optional(pathId),
});
export const createReleaseBody = t.Object({
  name,
  targetDate: t.Optional(day),
  leadUserId: t.Optional(person),
  templateId: t.Optional(id),
});

export const changeReleaseBody = t.Union([
  t.Object({ version: id, action: t.Literal('edit'), name, targetDate: day, leadUserId: person }),
  t.Object({ version: id, action: t.Literal('stage'), stage }),
  t.Object({
    version: id,
    action: t.Literal('add'),
    issueId: id,
    components: t.Array(t.String({ minLength: 1, maxLength: 60 }), { maxItems: 20 }),
    reason,
  }),
  t.Object({ version: id, action: t.Literal('remove'), issueId: id, reason }),
  t.Object({ version: id, action: t.Literal('step'), ...stepFields }),
  t.Object({ version: id, action: t.Literal('check'), stepId: id, done: t.Boolean() }),
  t.Object({ version: id, action: t.Literal('deleteStep'), stepId: id }),
]);

export const ReleaseSummary = t.Object({
  id,
  name,
  targetDate: day,
  leadUserId: person,
  stage,
  version: id,
});

export const ReleaseList = t.Object({
  canManage: t.Boolean(),
  releases: t.Array(ReleaseSummary),
  members: t.Array(t.Object({ id: t.String(), name: t.String() })),
});

export const ReleaseIssues = t.Array(
  t.Object({
    id,
    identifier: t.String(),
    title: t.String(),
    projectId: id,
    projectName: t.String(),
    projectRef: t.String(),
    status: t.String(),
    done: t.Boolean(),
    canceled: t.Boolean(),
    cycleId: t.Nullable(id),
    cycleName: t.Nullable(t.String()),
    components: t.Array(t.String()),
  }),
);

export const ReleaseDetail = t.Object({
  ...ReleaseSummary.properties,
  boardRevs: t.Record(t.String(), t.String()),
  issues: ReleaseIssues,
  steps: t.Array(t.Object({ id, ...stepFields, done: t.Boolean() })),
  changes: t.Array(
    t.Object({
      issueId: id,
      identifier: t.String(),
      action: t.UnionEnum(['add', 'remove']),
      reason: t.String(),
      createdAt: t.String(),
    }),
  ),
});
