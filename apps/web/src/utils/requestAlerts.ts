// A request that waits for the person, as a desktop notification tells of it.
export interface RequestAlert {
  // Unique among the notifications of the app.
  tag: string;
  createdAt: string;
  title: string;
  body: string;
  // Null when the page it opens on is not known.
  path: string | null;
}

// The newest requests of one source that wait for the person, newest first.
export interface RequestAlerts {
  // Undefined until they are read.
  items: RequestAlert[] | undefined;
  hasMore: boolean;
  // When they were read, in milliseconds.
  readAt: number;
}
