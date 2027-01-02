import { Elysia, t } from 'elysia';
import { authContext } from '#shared/auth-context';
import { guards, entityGuard, assertMcpAllowed, requiresPermission } from '#shared/guards';
import { assertPermission, requireUser } from '#shared/access';
import { HttpError } from '#shared/lib';
import { accessErrors, commonErrors, errors } from '#shared/responses';
import {
  ImportJobLogResponse,
  ImportJobResponse,
  TestConnectionResponse,
  PlanePreviewResponse,
  LinearTestConnectionResponse,
  LinearPreviewResponse,
  TrelloTestConnectionResponse,
  TrelloPreviewResponse,
  ProjectExportResponse,
  createImportJobBody,
  importJobParams,
  testConnectionBody,
  planePreviewBody,
  linearConnectionBody,
  linearPreviewBody,
  trelloConnectionBody,
  trelloPreviewBody,
} from './model';
import {
  cancelImportJob,
  createImportJob,
  getImportJobDto,
  getImportJobLog,
  getImportJobProjectId,
  listImportJobs,
  pauseImportJob,
  resumeImportJob,
  testPlaneConnection,
  testPlaneStatesPreview,
} from './service';
import { readsInternalComments } from '#modules/issues/internal-comments';
import { exportProject } from './export';
import { previewLinearStates, testLinearConnection } from './linear';
import { previewTrelloBoard, testTrelloConnection } from './trello';

// Import jobs bring issues from an external tracker into a project. Creating one
// stores an encrypted credential and leaves it 'pending' for the worker
// (apps/worker/src/import-worker.ts) to drive through its phases; this module never
// touches the worker's queue directly, only the import_job/import_record rows it reads
// and writes too.

export const importExportRoutes = new Elysia({
  name: 'import-export',
  detail: { tags: ['Import/Export'] },
})
  .use(authContext)
  .use(guards)
  .macro({
    importJobEntity: entityGuard('import_export', 'Import job not found', (p) =>
      getImportJobProjectId(Number(p.id)),
    ),
  })

  .post(
    '/projects/:projectKey/import-jobs/test-connection',
    ({ body }) => testPlaneConnection(body.baseUrl, body.workspaceSlug, body.apiToken),
    {
      permission: ['import_export', 'create'],
      body: testConnectionBody,
      response: { 200: TestConnectionResponse, ...commonErrors, ...errors(502) },
      detail: {
        summary: 'Test a Plane connection',
        description:
          'Validate a base URL, workspace slug, and API token against the source live, without ' +
          'storing anything. Returns the projects of the workspace to pick a source project from.',
      },
    },
  )

  .post(
    '/projects/:projectKey/import-jobs/plane-preview',
    ({ body }) =>
      testPlaneStatesPreview(body.baseUrl, body.workspaceSlug, body.apiToken, body.planeProjectId),
    {
      permission: ['import_export', 'create'],
      body: planePreviewBody,
      response: { 200: PlanePreviewResponse, ...commonErrors, ...errors(502) },
      detail: {
        summary: 'Preview a Plane project before importing it',
        description:
          "Fetch the source project's states, each with the category itsaplan would " +
          'automatically map it to, for review before a job is created.',
      },
    },
  )

  .post(
    '/projects/:projectKey/import-jobs/linear-test-connection',
    ({ body }) => testLinearConnection(body.apiToken),
    {
      permission: ['import_export', 'create'],
      body: linearConnectionBody,
      response: { 200: LinearTestConnectionResponse, ...commonErrors, ...errors(502) },
      detail: {
        summary: 'Test a Linear API key',
        description:
          'Validate a Linear personal API key live, without storing anything. Returns the ' +
          'teams it can see, each with its projects, to pick what to import from.',
      },
    },
  )

  .post(
    '/projects/:projectKey/import-jobs/linear-preview',
    ({ body }) => previewLinearStates(body.apiToken, body.teamId),
    {
      permission: ['import_export', 'create'],
      body: linearPreviewBody,
      response: { 200: LinearPreviewResponse, ...commonErrors, ...errors(502) },
      detail: {
        summary: 'Preview a Linear team before importing from it',
        description:
          "Fetch the team's workflow states, each with the category itsaplan would " +
          'automatically map it to, for review before a job is created.',
      },
    },
  )

  .post(
    '/projects/:projectKey/import-jobs/trello-test-connection',
    ({ body }) => testTrelloConnection(body),
    {
      permission: ['import_export', 'create'],
      body: trelloConnectionBody,
      response: { 200: TrelloTestConnectionResponse, ...commonErrors, ...errors(502) },
      detail: {
        summary: 'Test a Trello API key and token',
        description:
          'Validate a Trello API key and token live, without storing anything. Returns the ' +
          'boards they can see, to pick one to import from.',
      },
    },
  )

  .post(
    '/projects/:projectKey/import-jobs/trello-preview',
    ({ body }) => previewTrelloBoard(body),
    {
      permission: ['import_export', 'create'],
      body: trelloPreviewBody,
      response: { 200: TrelloPreviewResponse, ...commonErrors, ...errors(502) },
      detail: {
        summary: 'Preview a Trello board before importing it',
        description:
          "Fetch the board's open lists, each with the category itsaplan would automatically " +
          'map it to, and its members, for review before a job is created.',
      },
    },
  )

  .get(
    '/projects/:projectKey/import-jobs/export',
    async ({ project, user }) =>
      exportProject(project.id, await readsInternalComments(project.id, user)),
    {
      permission: ['import_export', 'create'],
      response: { 200: ProjectExportResponse, ...accessErrors },
      detail: {
        summary: "Export a project's data",
        description:
          "Download the project's states, labels, cycles and issues as JSON. " +
          'Each issue includes comments, relations, time entries and total minutes logged. ' +
          'Internal comments are included for those who read them.',
      },
    },
  )

  .post(
    '/projects/:projectKey/import-jobs',
    async ({ project, body, user, set }) => {
      await assertPermission(project.id, user, 'work_items', 'create');
      set.status = 201;
      return createImportJob(project.id, requireUser(user).id, body);
    },
    {
      permission: ['import_export', 'create'],
      body: createImportJobBody,
      response: { 201: ImportJobResponse, ...commonErrors },
      detail: {
        summary: 'Create an import job',
        description:
          "Create a Plane job, a Linear one with source 'linear', or a Trello one with source " +
          "'trello'. Encrypt and store the submitted credential and leave the job 'pending' " +
          'for the worker. Also needs work_items create.',
      },
    },
  )

  .get('/projects/:projectKey/import-jobs', ({ project }) => listImportJobs(project.id), {
    permission: ['import_export', 'read'],
    response: { 200: t.Array(ImportJobResponse), ...accessErrors },
    detail: { summary: "List a project's import jobs" },
  })

  // Fetches the row itself and asserts on it, like GET /issues/:issueId — the entity
  // guard would resolve the project id with a second query this handler doesn't need.
  .get(
    '/import-jobs/:id',
    async ({ params, user, request }) => {
      const job = await getImportJobDto(params.id);
      if (!job) throw new HttpError(404, 'Import job not found');
      await assertPermission(job.projectId, user, 'import_export', 'read');
      await assertMcpAllowed(job.projectId, request.headers);
      return job;
    },
    {
      params: importJobParams,
      response: { 200: ImportJobResponse, ...commonErrors },
      detail: {
        summary: 'Get an import job',
        description: 'Get the status and per-entity progress counts of an import job.',
        ...requiresPermission(['import_export', 'read']),
      },
    },
  )

  .get('/import-jobs/:id/log', ({ params }) => getImportJobLog(params.id), {
    params: importJobParams,
    importJobEntity: 'read',
    response: { 200: ImportJobLogResponse, ...commonErrors },
    detail: {
      summary: "Read an import job's log",
      description:
        'What the job did and what it left out, oldest first: who created, paused, resumed or ' +
        'canceled it, each phase, what it found and created, and each warning and error. A ' +
        'line written again is counted (`count`). A job keeps at most 1,000 lines.',
    },
  })

  .post(
    '/import-jobs/:id/pause',
    ({ params, user }) => pauseImportJob(params.id, requireUser(user).id),
    {
      params: importJobParams,
      importJobEntity: 'edit',
      response: { 200: ImportJobResponse, ...accessErrors, ...errors(409) },
      detail: { summary: 'Pause an import job' },
    },
  )

  .post(
    '/import-jobs/:id/resume',
    ({ params, user }) => resumeImportJob(params.id, requireUser(user).id),
    {
      params: importJobParams,
      importJobEntity: 'edit',
      response: { 200: ImportJobResponse, ...accessErrors, ...errors(409) },
      detail: { summary: 'Resume a paused import job' },
    },
  )

  .post(
    '/import-jobs/:id/cancel',
    ({ params, user }) => cancelImportJob(params.id, requireUser(user).id),
    {
      params: importJobParams,
      importJobEntity: 'edit',
      response: { 200: ImportJobResponse, ...accessErrors, ...errors(409) },
      detail: { summary: 'Cancel an import job' },
    },
  );
