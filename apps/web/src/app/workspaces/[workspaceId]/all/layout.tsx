import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import Shell from '@/components/layout/Shell';

// The All projects pages of a scope an edition adds per workspace. The core has no such
// scope, so the Shell answers 404 here until one claims the route. The sidebar state is
// read from its cookie, as in the project layout.
export default async function AllProjectsLayout({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  const defaultSidebarOpen = cookieStore.get('sidebar_state')?.value !== 'false';
  return (
    <Shell defaultSidebarOpen={defaultSidebarOpen} scoped>
      {children}
    </Shell>
  );
}
