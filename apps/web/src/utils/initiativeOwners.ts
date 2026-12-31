import type { InitiativeOwner, InitiativeOwnerOption } from '@/lib/api/endpoints/initiatives';

type Person = Pick<InitiativeOwnerOption, 'userId' | 'name' | 'image'>;

// The people an initiative's owner is picked from: the active ones of its workspace. The owner
// it has stays named, also once deactivated or out of every team of the workspace.
export function ownerChoices(
  options: InitiativeOwnerOption[],
  owner: InitiativeOwner | null | undefined,
): Person[] {
  const active = options.filter((person) => person.active);
  if (!owner || active.some((person) => person.userId === owner.id)) return active;
  return [...active, { userId: owner.id, name: owner.name, image: owner.image }];
}
