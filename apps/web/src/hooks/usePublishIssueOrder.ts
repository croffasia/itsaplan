import { useContext, useEffect } from 'react';
import { IssueOrderCtx } from '@/context/issueOrderContext';

// Tells the Shell the order a layout shows its issues in, after each render; leaving the
// layout clears it.
export function usePublishIssueOrder(ids: readonly number[]) {
  const publish = useContext(IssueOrderCtx);
  useEffect(() => {
    publish?.(ids);
  });
  useEffect(() => () => publish?.([]), [publish]);
}
