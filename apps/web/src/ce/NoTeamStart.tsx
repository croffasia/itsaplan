'use client';

import JoinStart from '@/features/join/JoinStart';

// The start page of an account with no team and no workspace it owns, which happens while
// personal workspaces are off: it accepts its invitations or asks a workspace to add it.
export default function NoTeamStart() {
  return <JoinStart />;
}
