import { DOCUMENT_COVER_GRADIENTS } from '@repo/editor';
import type { ProjectDocumentPatch } from '@/lib/api/endpoints/documents';

export type DocumentCoverPatch = Pick<ProjectDocumentPatch, 'cover' | 'coverPosition'>;

const vivid = (from: number, to: number) =>
  `linear-gradient(135deg, var(--chart-${from}), var(--chart-${to}))`;
const soft = (from: number, to: number) =>
  `linear-gradient(135deg, color-mix(in oklab, var(--chart-${from}) 40%, var(--background)), color-mix(in oklab, var(--chart-${to}) 40%, var(--background)))`;

// Drawn from the palette's chart colours, so a gallery cover follows the theme and mode.
const GRADIENTS: Record<string, string> = {
  'gradient-1': vivid(1, 4),
  'gradient-2': vivid(2, 1),
  'gradient-3': vivid(3, 5),
  'gradient-4': vivid(5, 4),
  'gradient-5': soft(1, 2),
  'gradient-6': soft(3, 2),
  'gradient-7': soft(4, 5),
  'gradient-8': soft(1, 3),
};

export function coverGradient(cover: string): string | undefined {
  return GRADIENTS[cover];
}

export function randomCoverGradient(): string {
  return DOCUMENT_COVER_GRADIENTS[Math.floor(Math.random() * DOCUMENT_COVER_GRADIENTS.length)];
}
