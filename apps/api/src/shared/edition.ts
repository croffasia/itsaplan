import { setExtraIntegrations } from '@repo/agent-tools';
import { setPersonalWorkspaces } from '@repo/auth';
import { extendAuth } from '@repo/auth/extensions';
import { signInObserver } from '@repo/auth/sign-in-observer';
import { installEventSchedules } from '#modules/event-schedules/install';
import { agentBotById, installAgentBots } from '#modules/mattermost/agent-bots';
import { installAgentChat } from '#modules/mattermost/agent-chat';
import { startAgentListener } from '#modules/mattermost/agent-listener';
import { installMattermostPosts } from '#modules/mattermost/post';
import { pruneAuditEvents } from '#modules/audit-log/service';
import { auditTracker, recordSignIn } from '#modules/audit-log/record';
import { budgetRefusal } from '#modules/agent-budgets/service';
import { installWorkflowTriggers, startWorkflowSchedules } from '#modules/agent-workflows/triggers';
import { setRunRefusal } from '#modules/agents/core/run-refusal';
import { setScopeKinds } from '#modules/sync/service';
import { exaIntegration } from '#modules/exa/integration';
import { httpServiceIntegration } from '#modules/http-tools/request';
import { httpToolSource } from '#modules/http-tools/service';
import { setToolSource } from '#modules/agents/tools/extension';
import { setRequestTracker } from './request-tracker';
import { setOwnedWorkspaceLimit } from './limits';

// EDITION=pro turns on this fork's edition. Unset, the api runs as the core does.
export function editionOn(): boolean {
  return process.env.EDITION === 'pro';
}

// Installs the edition's limits. Called once from index.ts, so a test that imports the app
// runs with the core's.
export function applyEdition(): void {
  if (!editionOn()) return;
  setOwnedWorkspaceLimit(0);
  // Lets god mode give everyone a workspace of their own (personalWorkspaces).
  setPersonalWorkspaces();
  setExtraIntegrations([exaIntegration(), httpServiceIntegration()]);
  setToolSource(httpToolSource);
  setRunRefusal(budgetRefusal);
  installWorkflowTriggers();
  installMattermostPosts();
  installAgentBots();
  installAgentChat(agentBotById);
  installEventSchedules();
  setRequestTracker(auditTracker);
  extendAuth({ plugins: [signInObserver(recordSignIn)] });
  // Moved by the triggers of migration 0222 on the workflow tables.
  setScopeKinds({
    workflows: { key: (projectId) => `workflows:${projectId}`, resource: 'agent_schedules' },
  });
}

// Started by index.ts with the core's background jobs, so importing the app starts nothing.
export function startEditionJobs(): void {
  if (!editionOn()) return;
  startWorkflowSchedules();
  startAgentListener();
  // Hourly is enough: retention is set in days.
  setInterval(() => {
    pruneAuditEvents().catch((error: unknown) =>
      console.error('[audit-log] could not delete old entries:', error),
    );
  }, 3_600_000);
}
