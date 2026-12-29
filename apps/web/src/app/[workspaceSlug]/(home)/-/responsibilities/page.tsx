import HomeWorkItemsGate from '@/components/common/page/HomeWorkItemsGate';
import ResponsibilitiesPage from '@/features/responsibilities/ResponsibilitiesPage';

export default function Page() {
  return (
    <HomeWorkItemsGate>
      <ResponsibilitiesPage />
    </HomeWorkItemsGate>
  );
}
