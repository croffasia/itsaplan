import type { IntegrationMeta } from '@/lib/api/endpoints/integrations';

const EMAIL_INTEGRATION_KEYS = ['email', 'outlook'] as const;

export function isEmailIntegrationKey(key: string): boolean {
  return (EMAIL_INTEGRATION_KEYS as readonly string[]).includes(key);
}

// The integration a stored credential or tool names, for its name, icon and credential
// field labels. When the catalog does not know it (an integration the API dropped but a
// stored credential still names), a stand-in carries the key as its name and no fields.
export function integrationOf(
  catalog: IntegrationMeta[],
  key: string,
): Pick<IntegrationMeta, 'label' | 'kind' | 'icon' | 'locked'> &
  Partial<Pick<IntegrationMeta, 'credentialSchema'>> {
  return catalog.find((i) => i.key === key) ?? { label: key, kind: 'tool' };
}
