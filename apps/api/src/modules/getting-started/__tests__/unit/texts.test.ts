import { describe, expect, it } from 'bun:test';
import { LOCALES } from '@repo/mailer';
import { GUIDE_TEXTS } from '../../texts';
import type { GuideIssue, GuideLinks, GuidePage } from '../../texts/types';

const links: GuideLinks = {
  workspaceSettings: '/link/workspace',
  teamSettings: '/link/team',
  teamProjects: '/link/projects',
  teamMembers: '/link/members',
  projectRoles: '/link/roles',
  integrations: '/link/integrations',
  agents: '/link/agents',
  agentTools: '/link/tools',
  agentSkills: '/link/skills',
  agentRuns: '/link/runs',
  agentUsage: '/link/usage',
  authentication: '/link/authentication',
  authProvider: '/link/auth-provider',
  emailProvider: '/link/email',
  users: '/link/users',
  systemRoles: '/link/system-roles',
  storage: '/link/storage',
  instanceGeneral: '/link/general',
  initiative: '/link/initiative',
  cycle: '/link/cycle',
};

const linksIn = (markdown: string) =>
  [...markdown.matchAll(/\]\((.*?)\)/g)].map(([, to]) => to!).sort();

// What every language has to share: the links of each issue, the number of its steps and the pages
// it names.
function issuesShape(locale: (typeof LOCALES)[number]) {
  const issues = GUIDE_TEXTS[locale].issues(links);
  const pages = GUIDE_TEXTS[locale].pages(links);
  return Object.fromEntries(
    (Object.keys(issues) as GuideIssue[]).map((key) => {
      const { description, steps } = issues[key];
      const text = description.join('\n\n');
      return [
        key,
        {
          paragraphs: description.length,
          links: linksIn(text),
          steps: steps.length,
          pages: (Object.keys(pages) as GuidePage[]).filter((page) =>
            text.includes(`**${pages[page].title}**`),
          ),
        },
      ];
    }),
  );
}

// The same for the pages: the kind of each block, its lines and the cells of its table rows.
function pagesShape(locale: (typeof LOCALES)[number]) {
  const pages = GUIDE_TEXTS[locale].pages(links);
  return Object.fromEntries(
    (Object.keys(pages) as GuidePage[]).map((key) => [
      key,
      pages[key].content.map((block) => ({
        links: linksIn([block].flat().join('\n')),
        lines: [block].flat().map((line) => ({
          kind: /^(## |- |\d\. |\|)/.exec(line)?.[0] ?? 'text',
          cells: line.split('|').length,
        })),
      })),
    ]),
  );
}

describe('the texts of the guide project', () => {
  it.each(LOCALES.filter((locale) => locale !== 'en'))('match the English ones in %s', (locale) => {
    expect(issuesShape(locale)).toEqual(issuesShape('en'));
    expect(pagesShape(locale)).toEqual(pagesShape('en'));
  });

  it('use every link', () => {
    const used = [
      ...Object.values(issuesShape('en')).flatMap((issue) => issue.links),
      ...Object.values(pagesShape('en')).flatMap((blocks) => blocks.flatMap((one) => one.links)),
    ];
    expect(used).toEqual(expect.arrayContaining(Object.values(links)));
  });

  it.each([...LOCALES])(
    'name the sample initiative and cycle as they are called in %s',
    (locale) => {
      const { initiative, cycle, issues } = GUIDE_TEXTS[locale];
      const { initiatives, cycles } = issues(links);
      expect(initiatives.description.join()).toContain(
        `[${initiative.title}](${links.initiative})`,
      );
      expect(cycles.description.join()).toContain(`[${cycle.name}](${links.cycle})`);
    },
  );
});
