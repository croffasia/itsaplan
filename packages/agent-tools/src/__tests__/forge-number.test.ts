import { expect, it } from 'bun:test';
import { forgeNumber } from '../forge-number';

const target = {
  label: 'Gitea issue',
  baseUrl: 'https://git.example.org:8443/forge/',
  path: ['acme', 'widgets'],
  kinds: ['issues'],
};

it('reads the number in the repository path, ignoring numbers in the query and fragment', () => {
  const url = target.baseUrl + 'Acme/wid%67ets/issues/7?next=/issues/42#comment-13';
  expect(forgeNumber(url, target)).toBe(7);
});

it('checks the entire origin, installation path and repository segments', () => {
  for (const url of [
    'https://git.example.org/forge/acme/widgets/issues/7',
    'http://git.example.org:8443/forge/acme/widgets/issues/7',
    'https://git.example.org:8443/forge2/acme/widgets/issues/7',
    target.baseUrl + 'acme/widgets-old/issues/7',
    target.baseUrl + 'acme%2Fwidgets/issues/7',
    target.baseUrl + 'other/widgets/issues/7?next=/acme/widgets/issues/7',
  ]) {
    expect(() => forgeNumber(url, target)).toThrow(/does not match/);
  }
});

it('rejects ambiguous references instead of extracting a partial or rounded number', () => {
  for (const ref of [
    'acme/widgets/issues/7',
    'https://person@git.example.org:8443/forge/acme/widgets/issues/7',
    target.baseUrl + 'acme/%zz/issues/7',
    target.baseUrl + 'acme/widgets/?target=/issues/7',
    target.baseUrl + 'acme/widgets/issues/7abc',
    target.baseUrl + 'acme/widgets/issues/9007199254740993',
    '9007199254740993',
  ]) {
    expect(() => forgeNumber(ref, target)).toThrow();
  }
});
