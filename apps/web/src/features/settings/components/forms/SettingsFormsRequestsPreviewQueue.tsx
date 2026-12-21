'use client';

import SettingsFormsRequestsPreviewDetails from './SettingsFormsRequestsPreviewDetails';
import SettingsFormsRequestsPreviewList from './SettingsFormsRequestsPreviewList';
import SettingsFormsRequestsPreviewRequest from './SettingsFormsRequestsPreviewRequest';

// The requests across projects with sample rows: the list, the first request open beside it as a
// conversation with its dock, and its details. Drawn only, under a preview's or a notice's cover.
export default function SettingsFormsRequestsPreviewQueue() {
  return (
    <div className="flex min-h-0 w-full flex-1">
      <SettingsFormsRequestsPreviewList />
      <SettingsFormsRequestsPreviewRequest />
      <SettingsFormsRequestsPreviewDetails />
    </div>
  );
}
