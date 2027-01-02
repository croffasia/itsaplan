// Whether a person may write comments for everyone who reads the issue, and internal ones.
export interface CommentRights {
  everyone: boolean;
  internal: boolean;
}

// What a new comment is before its author chooses, and whether they choose. An answer to an
// internal comment is internal, as is every comment of a person who may write only those.
export function commentVisibility(
  rights: CommentRights,
  answersInternal: boolean,
): { internal: boolean; choosable: boolean } {
  const internal = answersInternal || (rights.internal && !rights.everyone);
  return { internal, choosable: !internal && rights.internal };
}
