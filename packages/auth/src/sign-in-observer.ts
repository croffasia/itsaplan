import type { BetterAuthPlugin } from 'better-auth';
import { createAuthMiddleware, isAPIError } from 'better-auth/api';

// What a sign-in attempt tells an observer: the account on success, the address tried on a
// failure, which may be no account at all.
export type SignInAttempt =
  | { ok: true; userId: string; method: string; request: Request | undefined }
  | {
      ok: false;
      email: string | null;
      method: string;
      reason: string;
      request: Request | undefined;
    };

const SIGN_IN_PATHS = new Set([
  '/sign-in/email',
  '/sign-in/username',
  '/magic-link/verify',
  '/passkey/verify-authentication',
  '/callback/:id',
  '/oauth2/callback/:providerId',
]);

function methodOf(path: string, params: Record<string, unknown> | undefined): string {
  if (path === '/callback/:id') return String(params?.id ?? 'oauth');
  if (path === '/oauth2/callback/:providerId') return String(params?.providerId ?? 'oauth');
  if (path.startsWith('/sign-in/')) return path.slice('/sign-in/'.length);
  return path.split('/')[1]!;
}

// A plugin for extendAuth that reports every sign-in and failed sign-in. The observer's
// failure is logged and never fails the sign-in.
export function signInObserver(
  observe: (attempt: SignInAttempt) => Promise<void>,
): BetterAuthPlugin {
  return {
    id: 'sign-in-observer',
    hooks: {
      after: [
        {
          matcher: (ctx) => SIGN_IN_PATHS.has(ctx.path ?? ''),
          handler: createAuthMiddleware(async (ctx) => {
            const method = methodOf(ctx.path, ctx.params);
            const session = ctx.context.newSession;
            const returned = ctx.context.returned;
            try {
              if (session) {
                await observe({ ok: true, userId: session.user.id, method, request: ctx.request });
              } else if (isAPIError(returned)) {
                const email = ctx.body?.email;
                await observe({
                  ok: false,
                  email: typeof email === 'string' ? email.slice(0, 254) : null,
                  method,
                  reason: String(returned.body?.code ?? returned.status),
                  request: ctx.request,
                });
              }
            } catch (error) {
              console.error('[auth] the sign-in observer failed:', error);
            }
          }),
        },
      ],
    },
  };
}
