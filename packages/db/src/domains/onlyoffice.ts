import { readSecret } from '../secrets';

// The instance OnlyOffice Document Server, stored encrypted in app_secret under
// 'onlyoffice'. The api owns the write; the web CSP proxy and attachment edit
// routes read it.

export const ONLYOFFICE_SECRET_KEY = 'onlyoffice';

export interface OnlyOfficeConfig {
  enabled: boolean;
  // Document Server origin, no trailing slash.
  documentServerUrl: string;
  jwtSecret: string;
  // HTTP header Document Server sends JWT in. Empty means Authorization (Bearer).
  jwtHeader: string;
  // Absolute api origin for file download and the save callback. Empty means API_URL.
  callbackBaseUrl: string;
}

export function defaultOnlyOfficeConfig(): OnlyOfficeConfig {
  return {
    enabled: false,
    documentServerUrl: '',
    jwtSecret: '',
    jwtHeader: '',
    callbackBaseUrl: '',
  };
}

export async function getOnlyOfficeConfig(): Promise<OnlyOfficeConfig> {
  const stored = await readSecret<OnlyOfficeConfig>(ONLYOFFICE_SECRET_KEY);
  return { ...defaultOnlyOfficeConfig(), ...stored };
}

export function isOnlyOfficeUsable(config: OnlyOfficeConfig): boolean {
  return (
    config.enabled &&
    config.documentServerUrl.length > 0 &&
    config.jwtSecret.length > 0
  );
}
