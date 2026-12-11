import SidebarAiTeamNav from '@/components/layout/SidebarAiTeamNav';
import SidebarConfigNav from '@/components/layout/SidebarConfigNav';
import SidebarWorkNav from '@/components/layout/SidebarWorkNav';

// The way to the home page is in the project switcher above this body.
export default function SidebarMainNav({
  projectKey,
  projectId,
}: {
  projectKey: string | null;
  projectId: number | null;
}) {
  return (
    <>
      <SidebarWorkNav projectKey={projectKey} projectId={projectId} />
      <SidebarAiTeamNav projectKey={projectKey} />
      <SidebarConfigNav projectKey={projectKey} />
    </>
  );
}
