import type { DbExecutor } from '@repo/db';
import type { PermissionResource } from '#shared/permissions';
import type { SubjectSource } from './subjects';

// What an extension of the api adds to approvals: channels of its own in a project, beside the
// Agents channel every team has, and what follows a change of a request. A self-hosted instance
// has none, so every request goes to the Agents channel.

export interface ChannelChoice {
  id: number;
  name: string;
  description: string | null;
}

export interface ApprovalRoute {
  // The channel the request goes to with its project, null for the Agents one, and who decides
  // there. With no person the Agents channel's rule picks one.
  channelId: number | null;
  projectId: number | null;
  assigneeUserId: string | null;
  // The project's channels the agent picks one of instead.
  choices: ChannelChoice[];
}

export interface ApprovalEvent {
  type: 'created' | 'approved' | 'rejected' | 'assigned' | 'canceled';
  approvalIds: number[];
  // Who made the change: the agent's bot user for a new request.
  actorUserId: string | null;
}

export interface ApprovalExtension {
  // The extension's permissions that open work items: a request for their actions is closed to a
  // person who reads none.
  workItemResources: PermissionResource[];
  route: (call: {
    // The project the call is about, or every one the agent's work reaches when it names none.
    projectIds: number[];
    action: string;
    // The issues the call is about, or the one the agent's run is on.
    issueIds: number[];
    requestedByUserId: string | null;
  }) => Promise<ApprovalRoute>;
  channelNames: (ids: number[]) => Promise<Map<number, string>>;
  changed: (event: ApprovalEvent) => Promise<void>;
  // The extension's routes that do what an action does and are no tool, as `SIDE_ROUTES`.
  sideRoutes: Record<string, string>;
  // How the extension's own objects are read for the card of a request, by their place in an
  // address of its api.
  subjects: Record<string, SubjectSource>;
  // The run that goes on with a run whose requests were decided, before it can start.
  continued: (runId: number, nextRunId: number, tx: DbExecutor) => Promise<void>;
}

let extension: Partial<ApprovalExtension> = {};

export function setApprovalExtension(next: Partial<ApprovalExtension> = {}): void {
  extension = next;
}

export function approvalExtension(): Partial<ApprovalExtension> {
  return extension;
}
