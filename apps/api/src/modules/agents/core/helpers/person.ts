import { requireBrowserSession, requireUser, type AuthUser } from '#shared/access';
import { HttpError } from '#shared/lib';
import { isAgentUser } from '../service';

// Only a person signed in to the app decides: a client with someone's API key may be an agent.
export async function requirePerson(user: AuthUser | null, request: Request): Promise<string> {
  const message = 'Only a person signed in to the app can do this';
  requireBrowserSession(request, message);
  const { id } = requireUser(user);
  if (await isAgentUser(id)) throw new HttpError(403, message);
  return id;
}
