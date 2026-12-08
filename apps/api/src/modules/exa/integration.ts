import { z } from 'zod';
import {
  lockedListing,
  type CredentialCheck,
  type Integration,
  type ToolConfig,
} from '@repo/agent-tools';

// Exa, built on the listing the core keeps for it, so the names, descriptions and the
// credential form stay the core's. Every call sends the key in x-api-key and a JSON body.
const EXA_BASE = 'https://api.exa.ai';

async function exaPost(credential: ToolConfig, path: string, body: object, what: string) {
  const res = await fetch(`${EXA_BASE}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': String(credential.apiKey) },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`${what} failed (${res.status})${text ? `: ${text.slice(0, 300)}` : ''}`);
  }
  return res.json();
}

const contentFields = {
  text: z.boolean().default(false).describe("Return each page's text."),
  highlightsQuery: z
    .string()
    .optional()
    .describe('Return the passages of each page that answer this question.'),
  summaryQuery: z.string().optional().describe('Return a summary of each page that answers this.'),
};

// Exa's contents options for the fields above; none asked returns no content.
function contents(input: Record<string, unknown>) {
  return {
    ...(input.text === true ? { text: { maxCharacters: 5000 } } : {}),
    ...(input.highlightsQuery ? { highlights: { query: String(input.highlightsQuery) } } : {}),
    ...(input.summaryQuery ? { summary: { query: String(input.summaryQuery) } } : {}),
  };
}

const search = {
  inputSchema: z.object({
    query: z.string().min(1).describe('What to search for.'),
    type: z.enum(['auto', 'fast', 'deep']).default('auto').describe('deep searches longer.'),
    numResults: z.number().int().positive().max(25).default(5),
    category: z
      .enum([
        'company',
        'research paper',
        'news',
        'pdf',
        'github',
        'personal site',
        'financial report',
      ])
      .optional(),
    includeDomains: z.array(z.string()).optional(),
    excludeDomains: z.array(z.string()).optional(),
    startPublishedDate: z.string().optional().describe('ISO date; only pages published after it.'),
    endPublishedDate: z.string().optional().describe('ISO date; only pages published before it.'),
    ...contentFields,
  }),
  execute: async (credential: ToolConfig, input: Record<string, unknown>) => {
    const { text: _t, highlightsQuery: _h, summaryQuery: _s, ...query } = input;
    return exaPost(credential, 'search', { ...query, contents: contents(input) }, 'Exa search');
  },
};

const readContents = {
  inputSchema: z.object({
    urls: z.array(z.string().url()).min(1).max(10).describe('The pages to read.'),
    ...contentFields,
    text: z.boolean().default(true).describe("Return each page's text."),
  }),
  execute: async (credential: ToolConfig, input: Record<string, unknown>) =>
    exaPost(credential, 'contents', { urls: input.urls, ...contents(input) }, 'Exa contents'),
};

const answer = {
  inputSchema: z.object({ query: z.string().min(1).describe('The question to answer.') }),
  execute: async (credential: ToolConfig, input: Record<string, unknown>) =>
    exaPost(credential, 'answer', { query: String(input.query) }, 'Exa answer'),
};

const RUNS = { exa_search: search, exa_contents: readContents, exa_answer: answer };

// A one-result search costs a fraction of a cent; Exa has no free call to check a key.
async function verifyExa(credential: ToolConfig, signal: AbortSignal): Promise<CredentialCheck> {
  const res = await fetch(`${EXA_BASE}/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': String(credential.apiKey ?? '') },
    body: JSON.stringify({ query: 'exa', numResults: 1, type: 'fast' }),
    signal,
  });
  if (res.ok) return 'valid';
  return res.status === 401 || res.status === 403 ? 'rejected' : 'unavailable';
}

export function exaIntegration(): Integration {
  const listing = lockedListing('exa');
  return {
    ...listing,
    verify: verifyExa,
    tools: listing.tools.map((tool) => {
      const run = RUNS[tool.key as keyof typeof RUNS];
      if (!run) throw new Error(`Exa has no tool "${tool.key}"`);
      return { ...tool, ...run };
    }),
  };
}
