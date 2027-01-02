'use client';

import { useTranslations } from 'next-intl';
import type { BackupInfo } from '@/lib/api/endpoints/updates';
import { formatDate } from '@/utils/dates';
import CodeBlock from '@/components/common/CodeBlock';

function formatSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

// Where the dump taken before this release's migrations is, and how to restore it.
export default function WhatsNewBackup({ backup }: { backup: BackupInfo }) {
  const t = useTranslations('whatsNew');
  // The one-shot migrate service owns the Compose volume. Read it without rerunning migrations.
  const path = `'${backup.path.replaceAll("'", "'\\''")}'`;
  const copy = (command: string) =>
    [
      'tmp=$(mktemp ./itsaplan-backup.XXXXXX) &&',
      `${command} ${path} > "$tmp" &&`,
      'mv "$tmp" ./itsaplan-backup.dump',
    ].join('\n');
  const compose = copy('docker compose run --rm --no-deps -T --entrypoint cat migrate');
  const helm = copy('kubectl exec "${API_POD:?}" -c api -- cat');
  // Copy and restore are separate actions. Read the database settings inside Postgres.
  const restore = `sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --single-transaction --clean --if-exists' < ./itsaplan-backup.dump`;

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          {t('backup.body', {
            size: formatSize(backup.sizeBytes),
            expires: formatDate(backup.expiresAt),
          })}
        </p>
        <p className="rounded-md bg-muted/60 px-3 py-2 font-mono text-xs break-all" dir="ltr">
          {backup.path}
        </p>
      </div>

      <div className="min-w-0 space-y-3">
        <p className="text-sm font-medium">Docker Compose</p>
        <CodeBlock code={compose} />
        <CodeBlock code={`docker compose exec -T postgres ${restore}`} />
        <p className="text-xs text-muted-foreground">{t('backup.credentialsHint')}</p>
        <p className="text-sm font-medium">Helm</p>
        <CodeBlock code={helm} />
        <CodeBlock code={'kubectl exec -i "${POSTGRES_POD:?}" -c postgresql -- ' + restore} />
      </div>
    </div>
  );
}
