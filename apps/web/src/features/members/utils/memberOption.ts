import type { MemberCandidate } from '@/lib/api/endpoints/members';

// Someone the dialog is about to put in the project: a member of the team, or an
// address that gets an invite. `refusal` is why the API turned them down.
export type MemberOption = (
  { kind: 'member'; candidate: MemberCandidate } | { kind: 'invite'; email: string }
) & { refusal?: string };

export function optionKey(option: MemberOption): string {
  return option.kind === 'member' ? option.candidate.userId : option.email;
}

export function optionLabel(option: MemberOption): string {
  return option.kind === 'member' ? option.candidate.name || option.candidate.email : option.email;
}
