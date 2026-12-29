import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';
import TeamGitEmptyArt from './TeamGitEmptyArt';

// What a connected account gives, for a team with none. `children` holds the button that connects
// one.
export default function TeamGitEmpty({ children }: { children: ReactNode }) {
  const t = useTranslations('settings.git');
  return (
    <EmptyState
      art={<TeamGitEmptyArt />}
      title={t('nativeEmptyTitle')}
      description={t('nativeEmpty')}
      docs="git"
    >
      {children}
    </EmptyState>
  );
}
