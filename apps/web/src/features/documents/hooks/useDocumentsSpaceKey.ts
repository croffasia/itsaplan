import { useDocumentSpace } from '../context/documentSpace';

// The Docs of the open screen, as a space key. Empty while the space loads.
export function useDocumentsSpaceKey(): string {
  return useDocumentSpace()?.key ?? '';
}
