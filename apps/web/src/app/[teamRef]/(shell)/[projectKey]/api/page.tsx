import { redirect } from 'next/navigation';
import { apiDocsPath } from '@/utils/paths';

// The API reference is at /home/api; a saved project link lands there.
export default function Page() {
  redirect(apiDocsPath);
}
