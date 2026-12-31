import { DEFAULT_LOCALE } from '@/i18n/locales';
import { runtimeEnv } from './runtimeEnv';

// The product name. Screens show the instance's (`useBrand`), which is this one unless a
// build gives its own. It is defined once, so a rebrand is one edit.
export const APP_NAME = "It's a Plan";

// The product site. The product mark on the public share pages links to it.
export const APP_SITE_URL = 'https://itsaplan.dev/';

// The product documentation in the reader's language. `page` is a page of it, with an anchor where
// one page covers several screens; without it, the start page.
export function docsUrl(locale: string, page?: string): string {
  const language = locale === DEFAULT_LOCALE ? '' : `${locale}/`;
  return `${APP_SITE_URL}${language}docs${page ? `/${page}` : ''}`;
}

// The part of the install guide on putting an instance behind HTTPS.
export const HTTPS_GUIDE_URL = 'https://itsaplan.dev/deploy/docker#proxy';

// The gallery of project templates that workspaces publish.
export const TEMPLATE_GALLERY_URL = 'https://itsaplan.dev/templates';

// The rules a template published to the gallery at itsaplan.dev must follow.
export const TEMPLATE_GALLERY_RULES_URL = 'https://itsaplan.dev/terms#template-gallery';

// The account on the product site, where a company asks to be listed as a user.
export const SHOWCASE_URL = 'https://itsaplan.dev/account/showcase';

// The places that link to the Pro page. The site keeps its own list of these values, so a
// new one goes there too.
export type ProFeature =
  | 'agent-actions'
  | 'agent-analytics'
  | 'agent-budgets'
  | 'agent-tools'
  | 'asana-import'
  | 'audit-log'
  | 'dashboard-widgets'
  | 'document-blocks'
  | 'document-templates'
  | 'email-domains'
  | 'forms'
  | 'http-tools'
  | 'jira-import'
  | 'portal'
  | 'schedules'
  | 'scim'
  | 'sidebar'
  | 'sso'
  | 'workflows'
  | 'workspace-dashboard'
  | 'workspaces';

// A plan of It's a Plan Pro. It's a Plan Cloud has what Team has on every plan, and what Pro has
// on Business.
export type ProPlan = 'team' | 'pro';

// The lowest plan that has each, which a preview names. A place that shows a part of a feature on
// a higher plan than the rest of it names that plan itself.
export const PRO_FEATURE_PLAN: Record<ProFeature, ProPlan> = {
  'agent-actions': 'team',
  'agent-analytics': 'team',
  'agent-budgets': 'team',
  'agent-tools': 'team',
  'asana-import': 'team',
  'audit-log': 'pro',
  'dashboard-widgets': 'team',
  'document-blocks': 'pro',
  'document-templates': 'team',
  'email-domains': 'pro',
  forms: 'team',
  'http-tools': 'team',
  'jira-import': 'team',
  portal: 'pro',
  schedules: 'team',
  scim: 'pro',
  sidebar: 'team',
  sso: 'pro',
  workflows: 'team',
  'workspace-dashboard': 'team',
  workspaces: 'team',
};

// The page about the other editions, linked wherever the app names what they add. The UTM
// tags tell the site which place in the app the visitor came from.
export function proUrl(feature: ProFeature): string {
  const tags = new URLSearchParams({
    utm_source: 'app',
    utm_medium: 'pro_link',
    utm_campaign: feature,
  });
  return `https://itsaplan.dev/pro?${tags}`;
}

// The legal document URLs, linked from the logged-out screens: Google requires the
// privacy policy and terms registered for the OAuth client to be reachable before
// consent is given. Each instance points these at its own documents through its
// environment (see runtimeEnv); when unset, the legal notice is hidden.
export const PRIVACY_POLICY_URL = runtimeEnv().privacyUrl;
export const TERMS_URL = runtimeEnv().termsUrl;
