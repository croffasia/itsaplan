import { isInitiativesView, type InitiativesView } from '@/utils/paths';

// Which layout a list of initiatives opens in, remembered per project, or per workspace under
// Home. Client-only: localStorage is what the list path reads to pick a layout, and what
// switching the layout writes.

const storageKey = (place: string) => `initiatives-view:${place}`;

export function readInitiativesView(place: string): InitiativesView {
  try {
    const stored = localStorage.getItem(storageKey(place));
    return stored && isInitiativesView(stored) ? stored : 'table';
  } catch {
    return 'table';
  }
}

export function rememberInitiativesView(place: string, view: InitiativesView) {
  try {
    localStorage.setItem(storageKey(place), view);
  } catch {
    // The layout still switches when browser storage is unavailable.
  }
}
