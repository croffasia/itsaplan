import type { IntegrationOption } from '@/lib/api/endpoints/integrations';

const EMAIL_INTEGRATION_KEYS = ['email', 'outlook'] as const;

export function isEmailIntegrationOption(
  option: Pick<IntegrationOption, 'integrationKey'>,
): boolean {
  return (EMAIL_INTEGRATION_KEYS as readonly string[]).includes(option.integrationKey);
}

export function emailProviderKey(
  integrationKey: string | null | undefined,
): 'emailProviders.outlook' | 'emailProviders.email' {
  return integrationKey === 'outlook' ? 'emailProviders.outlook' : 'emailProviders.email';
}
