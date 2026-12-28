import { getSchemaValidator, t } from 'elysia';
import { orderedIdsField } from '#shared/reorder';
import { updateIssueBody } from '#modules/issues/model';

const actionEffect = t.Pick(
  updateIssueBody,
  ['columnId', 'assigneeUserId', 'priority', 'typeId', 'startDate', 'dueDate', 'labelIds'],
  { additionalProperties: false },
);

export const actionEffectValidator = getSchemaValidator(actionEffect);
export type ActionEffect = (typeof actionEffect)['static'];

const actionBlocks = t.Record(t.String(), t.Any(), {
  description:
    "The blocks the instance's extensions keep on the action, under each extension's key, run " +
    'on the issue after the effect. A key no extension takes is refused.',
});

export const applyActionBody = t.Object({
  effect: actionEffect,
  extensions: t.Optional(
    t.Record(t.String(), t.Any(), {
      description: "The action's extensions as the person confirming it saw them.",
    }),
  ),
  inputs: t.Optional(
    t.Record(t.String(), t.Any(), {
      description:
        'What the person gave an extension of the action as they applied it, under its key.',
    }),
  ),
});

export const ActionResponse = t.Object({
  id: t.Number(),
  projectId: t.Number(),
  name: t.String(),
  icon: t.String(),
  condition: t.Any(),
  effect: t.Any(),
  extensions: t.Record(t.String(), t.Any()),
  position: t.Number(),
  createdAt: t.String(),
});

export const ActionListResponse = t.Array(ActionResponse);

export const actionParams = t.Object({ actionId: t.Numeric() });

export const createActionBody = t.Object({
  name: t.String({ minLength: 1 }),
  icon: t.Optional(t.String()),
  condition: t.Optional(t.Any()),
  effect: t.Optional(t.Any()),
  extensions: t.Optional(actionBlocks),
});

export const updateActionBody = t.Partial(createActionBody);

export const reorderActionsBody = t.Object({
  orderedIds: orderedIdsField,
});
