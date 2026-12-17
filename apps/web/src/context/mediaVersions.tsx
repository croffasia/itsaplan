'use client';

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

// A replaced attachment keeps its URL, so an image already showing it is never
// requested again. Each URL replaced on this page gets a version in its query, which
// asks the browser, and the image optimizer, for the new bytes.
interface MediaVersions {
  versioned: (url: string) => string;
  markReplaced: (url: string) => void;
}

const MediaVersionsContext = createContext<MediaVersions>({
  versioned: (url) => url,
  markReplaced: () => {},
});

export function MediaVersionsProvider({ children }: { children: ReactNode }) {
  const [stamps, setStamps] = useState<Record<string, number>>({});
  const value = useMemo<MediaVersions>(
    () => ({
      versioned: (url) => (stamps[url] ? `${url}?v=${stamps[url]}` : url),
      markReplaced: (url) => setStamps((prev) => ({ ...prev, [url]: Date.now() })),
    }),
    [stamps],
  );
  return <MediaVersionsContext.Provider value={value}>{children}</MediaVersionsContext.Provider>;
}

export const useMediaVersions = () => useContext(MediaVersionsContext);
