import { describe, expect, it } from 'bun:test';
import {
  discordPayload,
  messageOf,
  pushPayload,
  quoteOf,
  slackPayload,
  telegramPayload,
} from '../../messages';

const url = 'https://plan.test/acme/WEB/issue/42';
const mention = {
  actor: 'Maria <Lopez>',
  ref: 'WEB-42',
  title: 'Fix *login* & co',
  project: 'Website',
  comment: 'Check <it>\non Safari',
};
const approved = { actor: 'Maria', agent: 'Bot', title: 'Delete an issue - WEB-17 Old' };

describe('a message about a comment', () => {
  const message = messageOf('commentMentioned', 'en', mention, url);

  it('says what happened, on what, the words and what to do, in Telegram', () => {
    expect(telegramPayload(message)).toEqual({
      text: '💬 Maria <Lopez> mentioned you in a comment\nWEB-42 Fix *login* & co\nWebsite\n\nCheck <it>\non Safari',
      html:
        '💬 <b>Maria &lt;Lopez&gt; mentioned you in a comment</b>\n\n' +
        `<a href="${url}">WEB-42 Fix *login* &amp; co</a>\nWebsite\n` +
        '<blockquote>Check &lt;it&gt;\non Safari</blockquote>\n\n' +
        `<b><a href="${url}">Reply →</a></b>`,
      url,
      button: {
        label: 'Reply',
        text:
          '💬 <b>Maria &lt;Lopez&gt; mentioned you in a comment</b>\n\n' +
          `<a href="${url}">WEB-42 Fix *login* &amp; co</a>\nWebsite\n` +
          '<blockquote>Check &lt;it&gt;\non Safari</blockquote>',
      },
    });
  });

  it('says the same in Slack and Discord', () => {
    expect(slackPayload(message).mrkdwn).toBe(
      '💬 *Maria &lt;Lopez&gt; mentioned you in a comment*\n' +
        `<${url}|WEB-42 Fix *login* &amp; co>\nWebsite\n` +
        `>Check &lt;it&gt;\n>on Safari\n\n*<${url}|Reply →>*`,
    );
    expect(discordPayload(message).markdown).toBe(
      '💬 **Maria \\<Lopez\\> mentioned you in a comment**\n' +
        `[WEB\\-42 Fix \\*login\\* & co](${url})\nWebsite\n` +
        `> Check \\<it\\>\n> on Safari\n\n**[Reply →](${url})**`,
    );
    expect(discordPayload(message).button).toEqual({
      label: 'Reply',
      text: expect.stringMatching(/> on Safari$/),
    });
    // A click on a button in Slack shows a warning beside it.
    expect(slackPayload(message).button).toBeUndefined();
  });

  it('splits a web address in the link of a Discord message', () => {
    const vars = { ...mention, title: 'Fix https://a.test' };
    const { markdown } = discordPayload(messageOf('commentMentioned', 'en', vars, url));
    expect(markdown).toContain(`[WEB\\-42 Fix https:\u200B//a.test](${url})`);
  });

  it('does not link a handle to an account of Telegram', () => {
    const vars = { ...mention, comment: '@maria.l (@bo) a@b.test https://a.test/@bo' };
    const { html, button } = telegramPayload(messageOf('commentMentioned', 'en', vars, url));
    expect(html).toContain('>@\u200Bmaria.l (@\u200Bbo) a@b.test https://a.test/@bo<');
    expect(button!.text).toContain('>@\u200Bmaria.l (');
  });

  it('is short in a push', () => {
    expect(pushPayload(message, 'inbox-1')).toEqual({
      title: 'Maria <Lopez> mentioned you in a comment',
      text: 'WEB-42 Fix *login* & co\nCheck <it>\non Safari',
      url,
      tag: 'inbox-1',
    });
  });

  it('points the arrow the way the language reads', () => {
    const arabic = messageOf('commentMentioned', 'ar', mention, url);
    expect(telegramPayload(arabic).html).toEndWith(`<b><a href="${url}">رد ←</a></b>`);
  });
});

describe('a message with nothing left to do', () => {
  it('says so, opens what it is about, and leaves out an empty quote', () => {
    const message = messageOf('approvalApproved', 'en', { ...approved, comment: '' }, url);
    expect(slackPayload(message).mrkdwn).toBe(
      '✅ *Maria approved a request from Bot*\n' +
        `<${url}|Delete an issue - WEB-17 Old>\n\nYou no longer need to decide.\n\n` +
        `*<${url}|Open the request →>*`,
    );
    expect(telegramPayload(message).button).toEqual({
      label: 'Open the request',
      text:
        '✅ <b>Maria approved a request from Bot</b>\n\n' +
        `<a href="${url}">Delete an issue - WEB-17 Old</a>\n\nYou no longer need to decide.`,
    });
  });
});

describe('a quote', () => {
  it('is cut to what each channel takes', () => {
    const comment = quoteOf(` ${'a'.repeat(2001)}`);
    expect(comment).toBe(`${'a'.repeat(2000)}…`);
    const message = messageOf('commented', 'en', { ...mention, comment }, url);
    expect(telegramPayload(message).html).toContain(`>${'a'.repeat(300)}…<`);
    expect(pushPayload(message, 't').text).toEndWith(`\n${'a'.repeat(150)}…`);
  });

  it('is the words of a Markdown text', () => {
    const body =
      '## Result\n**Done** in `api`, see [the log](https://a.test) and *this*:\n' +
      '![shot.png](/attachments/1/raw)\n```ts\nuser_id = 2 * 3 * 4\n```\n> - ~~old~~ new';
    expect(quoteOf(body)).toBe(
      'Result\nDone in api, see the log and this:\nshot.png\nuser_id = 2 * 3 * 4\n- old new',
    );
  });

  it('is not cut inside an emoji', () => {
    expect(quoteOf(`${'a'.repeat(1999)}🎉🎉`)).toBe(`${'a'.repeat(1999)}🎉…`);
  });

  it('is left out of a Discord message it would make too long', () => {
    const title = '-'.repeat(300);
    const vars = { ...mention, actor: '-'.repeat(300), title, comment: '_\n'.repeat(150) };
    const { markdown } = discordPayload(messageOf('commented', 'en', vars, url));
    expect(markdown).toContain('\\-'.repeat(290));
    expect(markdown).not.toContain('\\_');
  });

  it('keeps its web addresses whole in Discord', () => {
    const comment = 'a_b https://a.test/foo_bar-baz [x](https://b.test/_c)](https://d.test)';
    const { markdown } = discordPayload(messageOf('commented', 'en', { ...mention, comment }, url));
    expect(markdown).toContain(
      '> a\\_b https://a.test/foo_bar-baz \\[x\\]\\(https://b.test/_c\\)\\]\\(https://d.test\\)',
    );
  });
});

describe('a long title or name', () => {
  it('is cut, so that no channel refuses the message', () => {
    const long = 't'.repeat(5000);
    const vars = { ...mention, actor: long, title: long, project: long };
    const message = messageOf('commentMentioned', 'en', vars, url);
    expect(message.object).toBe(`WEB-42 ${'t'.repeat(293)}…`);
    expect(discordPayload(message).markdown!.length).toBeLessThan(2000);
    expect(telegramPayload(message).html!.length).toBeLessThan(4096);
  });
});
