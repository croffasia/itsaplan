import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import HomeShell from './HomeShell';

// The home page runs in the planner Shell with no project. The sidebar state cookie is
// read here for the same reason as in the project layout: no flicker on first paint.
export default async function HomeLayout({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  const defaultSidebarOpen = cookieStore.get('sidebar_state')?.value !== 'false';
  return <HomeShell defaultSidebarOpen={defaultSidebarOpen}>{children}</HomeShell>;
}
