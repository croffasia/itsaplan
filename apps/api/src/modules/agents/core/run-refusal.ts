import { teamLockReason } from '#shared/workspace-locks';

// Whether an agent may do a piece of work at all, asked of an extension of the api before
// the work reaches the model: in the poller before a queued run starts, in prepareRun
// before a chat answer, and when an API task is queued. An external agent's run and chat
// answer are asked about as they are handed out, but only while the instance counts
// external work (countExternalAgents). A reason refuses it: the queued run or the answer
// fails with the reason and is not retried, the chat and the API answer with it. A locked
// workspace (shared/workspace-locks.ts) refuses everything; otherwise a self-hosted
// instance refuses nothing.

export interface AgentWork {
  agentId: number;
  teamId: number;
  // Null for a chat across several projects, from the home page.
  projectId: number | null;
  // The person the work is for: the member of a chat or the person a queued run is for.
  // Null for the project's own work, such as a schedule's run.
  userId: string | null;
}

type RunRefusal = (work: AgentWork) => Promise<string | null>;

// The projects of a chat across several projects an extension refuses, each with its reason,
// such as a spent budget of the project's own.
type ProjectRefusals = (work: AgentWork, projectIds: number[]) => Promise<Map<number, string>>;

const refuseNothing: RunRefusal = async () => null;
const refuseNoProject: ProjectRefusals = async () => new Map();

let refusal = refuseNothing;
let projectRefusals = refuseNoProject;

export function setRunRefusal(next = refuseNothing): void {
  refusal = next;
}

export function setProjectRefusals(next = refuseNoProject): void {
  projectRefusals = next;
}

export async function runRefusal(work: AgentWork): Promise<string | null> {
  return (await teamLockReason(work.teamId)) ?? refusal(work);
}

// The projects of a chat across several projects it still works in, which leaves out the
// ones refused, or the reason it is refused when none is left.
export async function openProjects(
  work: AgentWork,
  projectIds: number[],
): Promise<{ projectIds: number[]; refused: string | null }> {
  if (projectIds.length < 2) return { projectIds, refused: null };
  const refused = await projectRefusals(work, projectIds);
  const open = projectIds.filter((id) => !refused.has(id));
  return { projectIds: open, refused: open.length > 0 ? null : refused.get(projectIds[0]!)! };
}
