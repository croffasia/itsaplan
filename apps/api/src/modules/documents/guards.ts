import { Elysia } from 'elysia';
import { authContext } from '#shared/auth-context';
import { requireUser } from '#shared/access';
import { documentVisibleTo } from './access';
import { spaceGuard, teamSpaceOf, visibleDocumentSpace, workspaceSpaceOf } from './space';

// The macros of the routes that address Docs by a page, a team or a workspace. Each puts what the
// caller may do there into the handler as `docs`.
export const documentGuards = new Elysia({ name: 'document-guards' }).use(authContext).macro({
  document: spaceGuard('Document not found', (params, user) =>
    visibleDocumentSpace(Number(params.documentId), documentVisibleTo(requireUser(user).id)),
  ),
  teamDocuments: spaceGuard('Team not found', (params) => teamSpaceOf(Number(params.teamId)), {
    projectSpace: false,
  }),
  workspaceDocuments: spaceGuard(
    'Workspace not found',
    (params) => workspaceSpaceOf(Number(params.workspaceId)),
    { projectSpace: false },
  ),
});
