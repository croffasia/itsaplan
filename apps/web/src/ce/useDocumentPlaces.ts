'use client';

import type { DocumentPlaces, DocumentScope } from '@/utils/documentExtensions';

// A self-hosted instance adds no places to the Docs rail. The hosted build can return its own
// for the Docs of a project or of the workspace.
export default function useDocumentPlaces(_scope: DocumentScope): DocumentPlaces {
  return { places: [], pending: false };
}
