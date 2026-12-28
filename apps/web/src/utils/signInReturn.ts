// The page a signed-out reader asked for, carried through the sign-in screen as ?next=.

export function signInPath(screen: string, asked: string): string {
  if (asked === '/') return screen;
  return `${screen}${screen.includes('?') ? '&' : '?'}next=${encodeURIComponent(asked)}`;
}

// The screens for signed-out people.
export function isSignInScreen(pathname: string): boolean {
  return /^\/(login|register)(\/|$)/.test(pathname);
}

// Where ?next= leads after a sign-in, or the start page. Anyone can write a link to the sign-in
// screen, so a value that leaves this origin is refused. So are the screens for signed-out
// people: /login?expired=1 would end the session that was just opened.
export function signInLanding(next: string | null): string {
  if (!next?.startsWith('/')) return '/';
  const origin = 'http://web.invalid';
  if (!URL.canParse(next, origin)) return '/';
  const url = new URL(next, origin);
  // `/.//host` stays on the origin here, yet its resolved path reads as another host.
  if (url.origin !== origin || url.pathname.startsWith('//')) return '/';
  if (isSignInScreen(url.pathname)) return '/';
  return `${url.pathname}${url.search}${url.hash}`;
}
