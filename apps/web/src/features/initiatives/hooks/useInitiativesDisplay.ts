import { useEffect, useState } from 'react';
import {
  DEFAULT_INITIATIVES_DISPLAY,
  readInitiativesDisplay,
  rememberInitiativesDisplay,
  type InitiativesDisplay,
} from '../utils/initiativesDisplay';

// The display of a list of initiatives in `place`. The stored one is read after the first
// render, so the server markup matches; `ready` tells the list not to load the default
// groups first.
export function useInitiativesDisplay(place: string) {
  const [state, setState] = useState({ place: '', display: DEFAULT_INITIATIVES_DISPLAY });

  useEffect(() => {
    setState({ place, display: readInitiativesDisplay(place) });
  }, [place]);

  const change = (patch: Partial<InitiativesDisplay>) => {
    const display = { ...state.display, ...patch };
    setState({ place, display });
    rememberInitiativesDisplay(place, display);
  };

  return { display: state.display, ready: state.place === place, change };
}
