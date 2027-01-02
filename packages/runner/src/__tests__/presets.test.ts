import { describe, it, expect } from 'bun:test';
import { PRESETS, presetArgv, presetPrompt, usableSession } from '../presets';

// The preset is what makes a session survive between messages, so the argument it builds
// for each CLI is pinned here: getting the resume spelling wrong is silent — the command
// runs, it just starts over every time.

describe('preset arguments', () => {
  it('starts Claude Code without a session and resumes the one it is given', () => {
    const fresh = presetArgv(PRESETS.claude, null, 'context', [], 'do it');
    expect(fresh).not.toContain('--resume');
    expect(fresh).toContain('--output-format');

    const resumed = presetArgv(PRESETS.claude, 'abc-123', 'context', [], 'do it');
    expect(resumed.slice(0, 3)).toEqual(['-p', '--resume', 'abc-123']);
    expect(resumed).toContain('--append-system-prompt');
  });

  it('puts the context in front of the task in a resumed session too', () => {
    const resumed = presetArgv(PRESETS.opencode, 'ses_1', 'context', [], 'do it');
    expect(resumed).toContain('ses_1');
    expect(resumed.at(-1)).toBe('context\n\ndo it');
  });

  it("puts Codex's resume in front, as the subcommand it is, and keeps the stdin marker last", () => {
    const fresh = presetArgv(PRESETS.codex, null, '', [], 'do it');
    expect(fresh[0]).toBe('exec');
    expect(fresh.at(-1)).toBe('-');

    const resumed = presetArgv(PRESETS.codex, '01a0', '', ['--model', 'gpt-5'], 'do it');
    expect(resumed.slice(0, 3)).toEqual(['exec', 'resume', '01a0']);
    expect(resumed.at(-1)).toBe('-');
    // The operator's own arguments sit before the marker, never after it.
    expect(resumed.indexOf('--model')).toBeLessThan(resumed.length - 1);
  });

  it('gives opencode the task as the last argument, behind --, after the session flag', () => {
    const argv = presetArgv(PRESETS.opencode, 'ses_1', '', [], 'do it');
    expect(argv).toContain('--session');
    expect(argv.slice(-2)).toEqual(['--', 'do it']);
  });

  it('resumes an Antigravity conversation and keeps the task behind -p', () => {
    const fresh = presetArgv(PRESETS.antigravity, null, '', [], 'do it');
    expect(fresh).not.toContain('--conversation');
    expect(fresh.at(-2)).toBe('-p');

    const resumed = presetArgv(PRESETS.antigravity, 'c3b6', '', [], 'do it');
    expect(resumed.slice(0, 2)).toEqual(['--conversation', 'c3b6']);
    expect(resumed.at(-1)).toBe('do it');
  });

  it('resumes a Copilot session by id, keeping the task behind -p', () => {
    const fresh = presetArgv(PRESETS.copilot, null, '', [], 'do it');
    expect(fresh).not.toContain('--session-id');
    expect(fresh.at(-2)).toBe('-p');

    const resumed = presetArgv(PRESETS.copilot, 'c66bf000', '', [], 'do it');
    expect(resumed.slice(-4)).toEqual(['--session-id', 'c66bf000', '-p', 'do it']);
  });

  it('prints through pi json mode and resumes by session id, task on stdin', () => {
    const fresh = presetArgv(PRESETS.pi, null, 'context', [], 'do it');
    expect(fresh.slice(0, 3)).toEqual(['-p', '--mode', 'json']);
    expect(fresh).not.toContain('--session-id');
    expect(fresh).toContain('--append-system-prompt');
    expect(fresh).not.toContain('do it');

    const resumed = presetArgv(PRESETS.pi, 'sess-9', '', [], 'do it');
    expect(resumed).toEqual(['-p', '--mode', 'json', '--session-id', 'sess-9']);
  });

  it('runs Mastra Code headless with the task on stdin and resumes a thread by id', () => {
    const fresh = presetArgv(PRESETS.mastracode, null, 'context', ['--model', 'x/y'], 'do it');
    expect(fresh).not.toContain('--thread');
    expect(fresh).not.toContain('do it');
    expect(fresh.slice(-2)).toEqual(['--prompt', '-']);

    const resumed = presetArgv(PRESETS.mastracode, 'ee394567', '', [], 'do it');
    expect(resumed).toEqual([
      '--output',
      'jsonl',
      '--permission-mode',
      'auto',
      '--thread',
      'ee394567',
      '--prompt',
      '-',
    ]);
  });

  it('prints through omp json mode unattended and resumes with --resume', () => {
    const fresh = presetArgv(PRESETS.omp, null, '', [], 'do it');
    expect(fresh).toContain('--auto-approve');
    expect(fresh).not.toContain('--resume');
    expect(fresh.slice(-2)).toEqual(['--', 'do it']);

    const resumed = presetArgv(PRESETS.omp, '01a0c317', 'context', [], 'do it');
    expect(resumed.slice(0, 6)).toEqual([
      '-p',
      '--mode',
      'json',
      '--auto-approve',
      '--resume',
      '01a0c317',
    ]);
    expect(resumed).toContain('--append-system-prompt');
    expect(resumed.slice(-2)).toEqual(['--', 'do it']);
  });

  // A member's message reaches the CLI on stdin or behind what keeps it from being read as
  // an option, so one beginning with a hyphen stays the task.
  it('never leaves a message where the CLI reads it as an option', () => {
    const message = '--version';
    for (const preset of Object.values(PRESETS)) {
      const argv = presetArgv(preset, 'sess', '', [], message);
      if (preset.promptVia === 'stdin') expect(argv).not.toContain(message);
      else expect(['--', '-p']).toContain(argv.at(-2) ?? '');
    }
  });

  it("appends the operator's arguments after the preset's, so a repeated flag wins", () => {
    const argv = presetArgv(PRESETS.claude, null, '', ['--permission-mode', 'plan'], 'do it');
    expect(argv.lastIndexOf('--permission-mode')).toBeGreaterThan(
      argv.indexOf('--permission-mode'),
    );
    expect(argv.at(-1)).toBe('plan');
  });

  it('passes the system prompt by flag where there is one and in front of the task otherwise', () => {
    const claude = presetArgv(PRESETS.claude, null, 'context', [], 'do it');
    expect(claude).toContain('--append-system-prompt');
    expect(claude).toContain('context');
    expect(presetPrompt(PRESETS.claude, 'context', 'do it')).toBe('do it');

    expect(presetPrompt(PRESETS.codex, 'context', 'do it')).toBe('context\n\ndo it');
    expect(presetArgv(PRESETS.opencode, null, 'context', [], 'do it').at(-1)).toBe(
      'context\n\ndo it',
    );
  });

  it('leaves the task alone and adds no flag for an empty context, as a resumed chat sends', () => {
    expect(presetPrompt(PRESETS.codex, '', 'do it')).toBe('do it');
    expect(presetArgv(PRESETS.claude, 'abc', '', [], 'do it')).not.toContain(
      '--append-system-prompt',
    );
  });
});

describe('usableSession', () => {
  it('keeps the session ids the formats name and drops one that reads as an option', () => {
    expect(usableSession('0199a213-81c0-7800-8aa1-bbab2a035a53')).toBe(
      '0199a213-81c0-7800-8aa1-bbab2a035a53',
    );
    expect(usableSession('ses_2b1c9f')).toBe('ses_2b1c9f');
    expect(usableSession('--dangerously-skip-permissions')).toBeNull();
    expect(usableSession('a b')).toBeNull();
    expect(usableSession(null)).toBeNull();
  });
});
