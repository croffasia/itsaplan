import type { Cycle, OwnedCycle } from '@/lib/api/endpoints/cycles';

// A cycle read under Home, which names whose cycle it is.
export const isOwnedCycle = (cycle: Cycle): cycle is OwnedCycle => 'teamName' in cycle;

// Whose cycle it is, as Home shows it: the team, then the project for a project's own cycles.
export const ownerPath = (owner: Pick<OwnedCycle, 'teamName' | 'projectName'>): string[] =>
  owner.projectName ? [owner.teamName, owner.projectName] : [owner.teamName];

// Whether two cycles belong to one owner, whose cycles may not overlap.
export const sameOwner = (a: Cycle, b: Pick<Cycle, 'projectId' | 'teamId'>) =>
  a.teamId != null ? a.teamId === b.teamId : a.projectId === b.projectId;
