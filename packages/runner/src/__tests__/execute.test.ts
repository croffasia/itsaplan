import { describe, it, expect } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig, type RunnerConfig } from '../config';
import { execute } from '../execute';

describe('command timeout environment', () => {
  it('passes the resolved timeout to each command, including per-agent overrides', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'itsaplan-timeout-'));
    try {
      const path = join(dir, 'runner.json');
      await writeFile(
        path,
        JSON.stringify({
          url: 'http://localhost:3000',
          command: 'printf \'%s\' "$ITSAPLAN_TIMEOUT_MS"',
          timeoutMs: 10800000,
          env: { ITSAPLAN_TIMEOUT_MS: '1500000' },
          agents: [{ apiKey: 'first' }, { apiKey: 'second', timeoutMs: 60000 }],
        }),
      );
      const configs = await loadConfig(path);
      for (const config of configs) {
        let output = '';
        const result = await execute(
          config,
          { prompt: '', systemPrompt: '', env: { ITSAPLAN_TIMEOUT_MS: '1' } },
          { onData: (chunk) => (output += chunk) },
        );
        expect(result).toEqual({ status: 'success' });
        expect(output).toBe(String(config.timeoutMs));
      }
      expect(configs.map((config) => config.timeoutMs)).toEqual([10800000, 60000]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('command error', () => {
  it('keeps the end of stderr within the 2000 characters the server takes', async () => {
    const config: RunnerConfig = {
      name: '',
      url: 'http://plan.test',
      apiKey: 'test',
      command:
        "{ printf 'start'; head -c 5000 /dev/zero | tr '\\000' x; printf 'end'; } >&2; exit 1",
      args: [],
      env: {},
      concurrency: 1,
      pollIntervalMs: 1000,
      timeoutMs: 5000,
      outputFormat: 'text',
    };
    const result = await execute(config, { prompt: '', systemPrompt: '', env: {} });
    expect(result.status).toBe('failed');
    expect(result.error!.length).toBe(2000);
    expect(result.error!.startsWith('…')).toBe(true);
    expect(result.error!.endsWith('end')).toBe(true);
  });
});
