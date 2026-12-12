import RequireFeature from '@/components/common/permissions/RequireFeature';
import NoteBoardPage from '@/features/notes/NoteBoardPage';

export default function Page() {
  return (
    <RequireFeature feature="notes">
      <NoteBoardPage />
    </RequireFeature>
  );
}
