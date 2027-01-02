import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { loadMessages } from '@/i18n/messages';
import IssueTimelineBar from './IssueTimelineBar';

describe('timeline bar', () => {
  it("ends the stretch the issue is still in with now, in the reader's language", async () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="es-ES" timeZone="UTC" messages={await loadMessages('es-ES')}>
        <IssueTimelineBar
          issueId={1}
          status="Doing"
          color="#3b82f6"
          imageByUserId={new Map()}
          bar={{
            segment: {
              status: 'Doing',
              from: '2026-03-04T10:00:00.000Z',
              to: null,
              durationMs: 3_600_000,
            },
            leftPct: 0,
            widthPct: 100,
            fixed: false,
          }}
        />
      </NextIntlClientProvider>,
    );
    const title = html.match(/title="([^"]*)"/)?.[1] ?? '';
    assert.ok(title.endsWith('→ ahora'), title);
  });
});
