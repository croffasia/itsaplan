import { redirect } from 'next/navigation';
import { apiDocsPath } from '@/utils/paths';

// The API reference is at /<ws>/-/api; a saved project link lands there.
export default async function Page({ params }: { params: Promise<{ workspaceSlug: string }> }) {
  redirect(apiDocsPath((await params).workspaceSlug));
}
