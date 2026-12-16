'use client';

import type { ComponentProps } from 'react';
import { DocumentSpaceProvider } from '../../context/documentSpace';
import { useDocumentsSpaceOf } from '../../hooks/useDocumentsSpaceOf';
import DocumentLoadingState from '../DocumentLoadingState';
import DocumentView from './DocumentView';

// A page in its editor on a screen outside Docs, such as the inbox beside a notification about
// it, with the space it is in. A project page waits for the Shell to load its project.
export default function DocumentSpaceView(props: ComponentProps<typeof DocumentView>) {
  const { space, ready } = useDocumentsSpaceOf(props.spaceKey);
  if (!ready) return <DocumentLoadingState />;
  return (
    <DocumentSpaceProvider space={space}>
      <DocumentView {...props} />
    </DocumentSpaceProvider>
  );
}
