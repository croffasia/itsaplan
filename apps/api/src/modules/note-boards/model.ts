import { t } from 'elysia';
import { pageQueryFields, pageResponse } from '#shared/pagination';
import { projectIdsQuery } from '#modules/projects/model';

const visibility = t.Union([t.Literal('public'), t.Literal('private'), t.Literal('restricted')]);

export const noteBoardParams = t.Object({ projectKey: t.String(), boardId: t.Numeric() });

// A note board DTO (NoteBoardRow from the service). canvas is a jsonb blob owned by
// the UI (React Flow nodes/edges) and returned verbatim, so it is typed t.Any().
export const NoteBoardResponse = t.Object({
  id: t.Number(),
  projectId: t.Number(),
  ownerUserId: t.Nullable(t.String()),
  createdByUserId: t.Nullable(t.String()),
  visibility,
  memberIds: t.Array(t.String()),
  name: t.String(),
  canvas: t.Any(),
  createdAt: t.String(),
  updatedAt: t.String(),
});

// What a project's MCP list returns (NoteBoardSummary from the service).
export const NoteBoardSummaryListResponse = t.Array(
  t.Omit(NoteBoardResponse, ['canvas', 'memberIds']),
);

const NoteBoardPerson = t.Object({
  id: t.String(),
  name: t.String(),
  image: t.Nullable(t.String()),
});

// A row of a Notes list: what its table shows, and what the caller may do with the board.
export const NoteBoardListPageResponse = pageResponse(
  t.Object({
    id: t.Number(),
    projectId: t.Number(),
    name: t.String(),
    visibility,
    creator: t.Nullable(NoteBoardPerson),
    updatedAt: t.String(),
    canEdit: t.Boolean(),
    canDelete: t.Boolean(),
  }),
);

const VISIBILITIES = 'public|private|restricted';

export const noteBoardListQuery = t.Object({
  ...projectIdsQuery.properties,
  search: t.Optional(t.String({ description: 'Matches the name.' })),
  visibility: t.Optional(
    t.String({
      pattern: `^(${VISIBILITIES})(,(${VISIBILITIES}))*$`,
      description: 'Comma-separated: public, private, restricted. Omit for all.',
    }),
  ),
  createdBy: t.Optional(
    t.String({ description: 'Comma-separated ids of the people who created the boards.' }),
  ),
  sort: t.Optional(
    t.Union(
      [
        t.Literal('name'),
        t.Literal('team'),
        t.Literal('project'),
        t.Literal('createdBy'),
        t.Literal('updated'),
      ],
      { description: 'Default updated.' },
    ),
  ),
  dir: t.Optional(
    t.Union([t.Literal('asc'), t.Literal('desc')], {
      description: 'Default desc for updated, asc for the others.',
    }),
  ),
  ...pageQueryFields,
});

export const NoteBoardCreatorOptionsResponse = t.Array(NoteBoardPerson);

export const NoteBoardProjectOptionsResponse = t.Array(t.Number());

export const NoteBoardAccessCandidateListResponse = t.Array(
  t.Object({
    userId: t.String(),
    name: t.String(),
    image: t.Nullable(t.String()),
    kind: t.Union([t.Literal('member'), t.Literal('agent')]),
    canAccess: t.Boolean(),
  }),
);

export const listNoteBoardsQuery = t.Object({
  q: t.Optional(t.String({ description: 'Filters by name.' })),
});

// A board is created public or private; it turns restricted by granting members,
// which only the update route does.
export const createNoteBoardBody = t.Object({
  name: t.String({ minLength: 1 }),
  visibility: t.Optional(t.Union([t.Literal('public'), t.Literal('private')])),
  canvas: t.Optional(t.Any()),
});

export const updateNoteBoardBody = t.Object({
  name: t.Optional(t.String({ minLength: 1 })),
  canvas: t.Optional(t.Any()),
  visibility: t.Optional(visibility),
  memberIds: t.Optional(t.Array(t.String())),
});
