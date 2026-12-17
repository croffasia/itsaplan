import type { ReactNode, RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { useExitOnClickOutside } from '@/hooks/useExitOnClickOutside';

// An open run to the side of the side panel, over the page. A click on the page closes it; one in
// the side panel, where the list is, does not.
export default function RunnerQueuePanelBeside({
  panelRef,
  width,
  onClose,
  children,
}: {
  panelRef: RefObject<HTMLElement | null>;
  width: number;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useTranslations('issue.agentRuns');
  useExitOnClickOutside(panelRef, onClose, { capture: true });

  return (
    <section
      aria-label={t('facts.run')}
      className="absolute inset-y-0 end-[calc(100%+1px)] -z-10 flex flex-col bg-background shadow-[var(--side-panel-shadow)] motion-safe:animate-in motion-safe:duration-250 motion-safe:slide-in-from-end-5 motion-safe:fade-in"
      style={{ width }}
    >
      {children}
    </section>
  );
}
