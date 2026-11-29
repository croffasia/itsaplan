import { useTranslations } from 'next-intl';
import type { DiscordApp } from '@/lib/api/endpoints/discord';
import type { DiscordAppForm } from '@/hooks/useDiscordAppForm';
import CopyableValue from '@/components/common/page/CopyableValue';
import SecretInput from '@/components/common/inputs/SecretInput';
import { Label } from '@/components/ui/label';

// The parts of a Discord application: the bot token that sends, the client secret that runs
// the Discord sign-in, and the redirect URL the application lists. Secrets are sent only
// when typed.
export default function DiscordAppFields({ app, form }: { app: DiscordApp; form: DiscordAppForm }) {
  const t = useTranslations('common.discordApp');
  const tCommon = useTranslations('common');
  return (
    <div className="space-y-6">
      <p className="text-xs text-muted-foreground">{t('setup')}</p>
      <div className="space-y-1.5 sm:max-w-md">
        <Label htmlFor="discord-bot-token">{t('botToken')}</Label>
        <SecretInput
          id="discord-bot-token"
          value={form.botToken}
          onChange={form.setBotToken}
          hasStored={app.hasBotToken}
        />
        <p className="text-xs text-muted-foreground">{t('botTokenHint')}</p>
      </div>
      <div className="space-y-1.5 sm:max-w-md">
        <Label htmlFor="discord-client-secret">{t('clientSecret')}</Label>
        <SecretInput
          id="discord-client-secret"
          value={form.clientSecret}
          onChange={form.setClientSecret}
          hasStored={app.hasClientSecret}
        />
        <p className="text-xs text-muted-foreground">{t('clientSecretHint')}</p>
      </div>
      <CopyableValue
        title={t('redirectUrl')}
        value={app.redirectUrl}
        hint={t('redirectUrlHint')}
        copyLabel={tCommon('copy')}
      />
      {app.applicationName && (
        <div className="space-y-1 border-t border-border/60 pt-4">
          <div className="text-sm font-medium">{t('application')}</div>
          <p className="text-sm" dir="auto">
            {app.applicationName}
          </p>
          <p className="text-xs text-muted-foreground">{t('applicationHint')}</p>
        </div>
      )}
    </div>
  );
}
