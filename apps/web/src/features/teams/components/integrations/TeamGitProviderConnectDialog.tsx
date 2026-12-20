import { useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { GitConnectionProvider, GitProviderConnection } from '@/lib/api/endpoints/git';
import GitHostPicker from '@/components/common/git/GitHostPicker';
import GitTokenLabel from '@/components/common/git/GitTokenLabel';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { useConnectGithubApp, useConnectGitProvider } from '@/services/gitConnections.service';
import {
  BITBUCKET_API_TOKEN_SCOPES,
  GIT_CONNECTION_PROVIDERS,
  GIT_PROVIDER_CONFIG,
} from '@/utils/gitProviderConfig';
import TeamGitHubAppFields, { type GithubAppFieldsValue } from './TeamGitHubAppFields';

const AUTH_METHODS: GitProviderConnection['authType'][] = ['token', 'github_app'];
const EMPTY_APP: GithubAppFieldsValue = { appId: '', installationId: '', privateKey: '' };

export default function TeamGitProviderConnectDialog({
  teamId,
  open,
  onOpenChange,
}: {
  teamId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('settings.git');
  const connect = useConnectGitProvider(teamId);
  const connectApp = useConnectGithubApp(teamId);
  const [provider, setProvider] = useState<GitConnectionProvider>('github');
  const [baseUrl, setBaseUrl] = useState(GIT_PROVIDER_CONFIG.github.defaultBaseUrl);
  const [token, setToken] = useState('');
  const [workspace, setWorkspace] = useState('');
  const [authMethod, setAuthMethod] = useState<GitProviderConnection['authType']>('token');
  const [app, setApp] = useState(EMPTY_APP);
  const githubApp = provider === 'github' && authMethod === 'github_app';
  const pending = connect.isPending || connectApp.isPending;

  useEffect(() => {
    setProvider('github');
    setBaseUrl(GIT_PROVIDER_CONFIG.github.defaultBaseUrl);
    setToken('');
    setWorkspace('');
    setAuthMethod('token');
    setApp(EMPTY_APP);
  }, [open]);

  function pick(next: GitConnectionProvider) {
    if (next === provider) return;
    setProvider(next);
    setBaseUrl(GIT_PROVIDER_CONFIG[next].defaultBaseUrl);
    setAuthMethod('token');
    setApp(EMPTY_APP);
  }

  function chooseAuthMethod(method: GitProviderConnection['authType']) {
    if (method === authMethod) return;
    setAuthMethod(method);
    setApp(EMPTY_APP);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      if (githubApp) {
        await connectApp.mutateAsync({
          baseUrl,
          appId: app.appId.trim(),
          installationId: app.installationId.trim(),
          privateKey: app.privateKey,
        });
        toast.success(t('nativeConnected', { provider: t('nativeGithubApp') }));
      } else {
        await connect.mutateAsync({
          provider,
          baseUrl,
          token,
          ...(provider === 'bitbucket' && workspace.trim() ? { workspace: workspace.trim() } : {}),
        });
        toast.success(t('nativeConnected', { provider: GIT_PROVIDER_CONFIG[provider].label }));
      }
      onOpenChange(false);
    } catch {
      // The failure already surfaced through the global mutation error toast.
    }
  }

  const ready = githubApp
    ? Boolean(app.appId.trim() && app.installationId.trim() && app.privateKey.trim())
    : Boolean(token.trim());

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <form onSubmit={(event) => void submit(event)} className="space-y-5">
          <DialogHeader>
            <DialogTitle>{t('nativeConnectHostTitle')}</DialogTitle>
            <DialogDescription>
              {githubApp ? t('nativeGithubAppHint') : t('nativeConnectHostHint')}
            </DialogDescription>
          </DialogHeader>
          <GitHostPicker
            id="git-provider-host"
            hosts={GIT_CONNECTION_PROVIDERS}
            value={provider}
            onChange={pick}
          />
          {provider === 'github' && (
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
              {AUTH_METHODS.map((method) => (
                <button
                  key={method}
                  type="button"
                  aria-pressed={authMethod === method}
                  onClick={() => chooseAuthMethod(method)}
                  className={cn(
                    'flex h-8 items-center justify-center rounded-md px-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                    authMethod === method
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {t(method === 'token' ? 'nativeAccessToken' : 'nativeGithubApp')}
                </button>
              ))}
            </div>
          )}
          {/* The API accepts Bitbucket Cloud only, so its address is fixed. */}
          {provider !== 'bitbucket' && (
            <div className="space-y-2">
              <Label htmlFor="git-provider-url">{t('accountAddress')}</Label>
              <Input
                id="git-provider-url"
                type="url"
                dir="ltr"
                value={baseUrl}
                placeholder={GIT_PROVIDER_CONFIG[provider].placeholder}
                onChange={(event) => setBaseUrl(event.target.value)}
                required
              />
            </div>
          )}
          {githubApp ? (
            <TeamGitHubAppFields value={app} onChange={setApp} />
          ) : (
            <div className="space-y-2">
              <GitTokenLabel htmlFor="git-provider-token" provider={provider} baseUrl={baseUrl} />
              <Input
                id="git-provider-token"
                type="password"
                autoComplete="off"
                value={token}
                onChange={(event) => setToken(event.target.value)}
                required
              />
              <p className="text-xs text-muted-foreground">
                {t(`nativeTokenHint.${provider}`, {
                  scopes: BITBUCKET_API_TOKEN_SCOPES.join(', '),
                })}{' '}
                {t('nativeTokenStored')}
              </p>
            </div>
          )}
          {provider === 'bitbucket' && (
            <div className="space-y-2">
              <Label htmlFor="git-provider-workspace">{t('bitbucketWorkspace')}</Label>
              <Input
                id="git-provider-workspace"
                dir="ltr"
                autoComplete="off"
                value={workspace}
                placeholder="acme"
                onChange={(event) => setWorkspace(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">{t('bitbucketWorkspaceHint')}</p>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('nativeCancel')}
            </Button>
            <Button type="submit" disabled={pending || !ready}>
              {pending ? t('nativeConnecting') : t('nativeConnect')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
