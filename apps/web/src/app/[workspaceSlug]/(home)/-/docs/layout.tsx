import type { ReactNode } from 'react';
import DocumentsWorkspacePage from '@/features/documents/DocumentsWorkspacePage';

export default function Layout({ children }: { children: ReactNode }) {
  return <DocumentsWorkspacePage>{children}</DocumentsWorkspacePage>;
}
