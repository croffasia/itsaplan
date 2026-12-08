import { setExtraIntegrations } from '@repo/agent-tools';
import { setPersonalWorkspaces } from '@repo/auth';
import { budgetRefusal } from '#modules/agent-budgets/service';
import { setRunRefusal } from '#modules/agents/core/run-refusal';
import { exaIntegration } from '#modules/exa/integration';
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
  setExtraIntegrations([exaIntegration()]);
  setRunRefusal(budgetRefusal);
}
