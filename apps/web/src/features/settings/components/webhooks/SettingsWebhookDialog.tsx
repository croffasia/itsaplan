import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { Webhook } from '@/lib/api/endpoints/webhooks';
import Modal from '@/components/common/overlay/Modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { SettingsWebhookEvents } from './SettingsWebhookEvents';
import { SettingsWebhookSecret } from './SettingsWebhookSecret';

export interface WebhookFormValue {
  url: string;
  events: string[];
  isActive: boolean;
}

// Add/edit dialog for a webhook: the payload URL, the subscribed events and, on an existing
// one, its signing secret and whether it is active. A new webhook starts active, with a
// secret the server generates.
export function SettingsWebhookDialog({
  projectKey,
  initial,
  saving,
  onSave,
  onRotateSecret,
  onClose,
}: {
  projectKey: string;
  initial?: Webhook;
  saving: boolean;
  onSave: (value: WebhookFormValue) => Promise<void>;
  onRotateSecret: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('settings.webhooks');
  const tCommon = useTranslations('common');
  const [url, setUrl] = useState(initial?.url ?? '');
  const [events, setEvents] = useState<Set<string>>(new Set(initial?.events ?? []));
  const [isActive, setIsActive] = useState(initial?.isActive ?? true);
  const secret = initial?.secret;

  const valid = url.trim().length > 0 && events.size > 0;

  async function submit() {
    if (!valid) return;
    await onSave({ url: url.trim(), events: [...events], isActive });
  }

  const actionLabel = initial ? t('save') : t('create');
  const pendingLabel = initial ? tCommon('saving') : t('creating');

  return (
    <Modal
      title={t(initial ? 'dialogEdit' : 'dialogNew')}
      description={t('dialogHint')}
      scope={projectKey}
      onClose={onClose}
      wide="xl"
    >
      <form
        className="space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className={cn('grid gap-4', secret && 'sm:grid-cols-2')}>
          <div className="space-y-1.5">
            <Label htmlFor="webhook-url">{t('payloadUrl')}</Label>
            <Input
              id="webhook-url"
              dir="ltr"
              autoFocus
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com/webhook"
            />
          </div>
          {secret && (
            <div className="space-y-1.5">
              <span className="text-sm font-medium">{t('signingSecret')}</span>
              <div className="flex h-9 items-center gap-1 rounded-md border border-input ps-3 pe-1 dark:bg-input/30">
                <SettingsWebhookSecret secret={secret} className="flex-1 text-sm" />
                <Button type="button" variant="ghost" size="sm" onClick={onRotateSecret}>
                  {t('rotateSecret')}
                </Button>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <span id="webhook-events" className="text-sm font-medium">
            {t('events')}
          </span>
          <SettingsWebhookEvents
            projectKey={projectKey}
            kept={initial?.events ?? []}
            selected={events}
            onChange={setEvents}
            labelledBy="webhook-events"
          />
        </div>

        <div className="flex items-center gap-2 border-t border-border/50 pt-4">
          {initial && (
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
              <Switch checked={isActive} onCheckedChange={setIsActive} />
              {t('active')}
            </label>
          )}
          <span className="flex-1" />
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" disabled={!valid || saving}>
            {saving ? pendingLabel : actionLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
