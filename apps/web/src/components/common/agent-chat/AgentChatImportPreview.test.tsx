import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { TooltipProvider } from '@/components/ui/tooltip';
import { loadMessages } from '@/i18n/messages';
import { AgentChatImportPreview } from './AgentChatImportPreview';

describe('import preview', () => {
  it("names the fields and the reason a row is skipped in the reader's language", async () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="ru" timeZone="UTC" messages={await loadMessages('ru')}>
        <TooltipProvider>
          <AgentChatImportPreview
            columns={[
              { field: 'title', header: 'Task' },
              { field: 'dueDate', header: 'Deadline' },
            ]}
            rows={[
              { cells: ['First', 'someday'], skip: { code: 'invalidDate', value: 'someday' } },
              { cells: ['First', ''], skip: { code: 'duplicateTitle', value: 'First' } },
              { cells: ['', ''], skip: { code: 'emptyTitle', value: '' } },
            ]}
          />
        </TooltipProvider>
      </NextIntlClientProvider>,
    );
    for (const text of [
      'Название</span>',
      'Дедлайн</span>',
      '«someday» не похоже на дату',
      'Задача с таким названием уже есть',
      'Название пустое',
    ]) {
      assert.ok(html.includes(text), text);
    }
  });
});
