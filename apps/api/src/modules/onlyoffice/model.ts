import { t } from 'elysia';

export const OnlyOfficeSettingsResponse = t.Object({
  enabled: t.Boolean(),
  documentServerUrl: t.String(),
  jwtHeader: t.String(),
  callbackBaseUrl: t.String(),
  hasJwtSecret: t.Boolean(),
});

export const OnlyOfficeSettingsBody = t.Object({
  enabled: t.Optional(t.Boolean()),
  documentServerUrl: t.Optional(t.String()),
  jwtSecret: t.Optional(t.String()),
  jwtHeader: t.Optional(t.String()),
  callbackBaseUrl: t.Optional(t.String()),
});

export const OnlyOfficeOriginsResponse = t.Object({
  origins: t.Array(t.String()),
});

export const OnlyOfficeSessionResponse = t.Object({
  documentServerUrl: t.String(),
  apiScriptUrl: t.String(),
  config: t.Any(),
});

export const OnlyOfficeSessionBody = t.Object({
  mode: t.Optional(t.Union([t.Literal('edit'), t.Literal('view')])),
  // DocsAPI interface language (e.g. zh-CN). Empty or invalid → en.
  lang: t.Optional(t.String({ minLength: 2, maxLength: 16 })),
});

export const OnlyOfficeCallbackResponse = t.Object({
  error: t.Number(),
});
