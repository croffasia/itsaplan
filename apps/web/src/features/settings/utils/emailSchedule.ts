import type { IntegrationOption } from '@/lib/api/endpoints/integrations';
import { isEmailIntegrationKey } from '@/utils/integrationLabels';

export function isEmailIntegrationOption(
  option: Pick<IntegrationOption, 'integrationKey'>,
): boolean {
  return isEmailIntegrationKey(option.integrationKey);
}

export function emailProviderKey(
  integrationKey: string | null | undefined,
): 'emailProviders.outlook' | 'emailProviders.email' {
  return integrationKey === 'outlook' ? 'emailProviders.outlook' : 'emailProviders.email';
}
