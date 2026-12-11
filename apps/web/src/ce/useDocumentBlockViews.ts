'use client';

import type { DocumentBlockViews } from '@/utils/documentExtensions';

const NONE: DocumentBlockViews = {};

// A self-hosted instance draws no extension's block: a page shows each as unavailable and keeps
// it. The hosted build can return the component of each kind it adds.
export default function useDocumentBlockViews(): DocumentBlockViews {
  return NONE;
}
