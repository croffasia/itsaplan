export const PROJECT_NAME_MAX = 60;

// The suggested name of a copy. `label` puts the word for a copy before or after the name,
// by language, so only the name itself is shortened.
export function copyProjectName(name: string, label: (name: string) => string): string {
  const full = label(name);
  if (full.length <= PROJECT_NAME_MAX) return full;
  const room = PROJECT_NAME_MAX - label('…').length;
  // The cut can fall inside an emoji, and half of one is not valid text.
  const start = name.slice(0, room).replace(/[\uD800-\uDBFF]$/, '');
  return label(`${start.trimEnd()}…`);
}
