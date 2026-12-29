import { useSyncExternalStore } from 'react';
import { returnPath } from '@/utils/returnPath';

const subscribe = () => () => {};

// The page of the app shell a page outside it leads back to. The server has no session
// storage, so its markup links the start page.
export function useReturnPath(): string {
  return useSyncExternalStore(subscribe, returnPath, () => '/');
}
