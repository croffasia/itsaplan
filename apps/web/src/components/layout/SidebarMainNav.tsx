import SidebarAiTeamNav from '@/components/layout/SidebarAiTeamNav';
import SidebarConfigNav from '@/components/layout/SidebarConfigNav';
import SidebarHomeNav from '@/components/layout/SidebarHomeNav';
import SidebarWorkNav from '@/components/layout/SidebarWorkNav';

// The main sidebar body: the link to the home page, the work navigation, the AI Team
// group, then the Management group.
export default function SidebarMainNav({
  projectKey,
  projectId,
}: {
  projectKey: string | null;
  projectId: number | null;
}) {
  return (
    <>
      <SidebarHomeNav />
      <SidebarWorkNav projectKey={projectKey} projectId={projectId} />
      <SidebarAiTeamNav projectKey={projectKey} />
      <SidebarConfigNav projectKey={projectKey} />
    </>
  );
}
