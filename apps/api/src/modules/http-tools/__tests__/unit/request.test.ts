import { describe, expect, it } from 'bun:test';
import { buildRequest } from '../../request';
import type { HttpToolParam } from '../../model';

const param = (name: string, place: HttpToolParam['in'], required = true): HttpToolParam => ({
  name,
  in: place,
  type: 'string',
  required,
  description: '',
});

describe('buildRequest', () => {
  it('fills path parameters, puts query ones after ? and body ones in JSON', () => {
    const built = buildRequest(
      'https://api.example.com/v1/',
      '/posts/{id}/comments',
      [param('id', 'path'), param('limit', 'query'), param('text', 'body')],
      { id: 'a b/c', limit: 5, text: 'Hi' },
    );
    expect(built).toEqual({
      url: 'https://api.example.com/v1/posts/a%20b%2Fc/comments?limit=5',
      body: JSON.stringify({ text: 'Hi' }),
    });
  });

  it('leaves out a parameter the model did not pass, and sends no empty body', () => {
    const built = buildRequest(
      'https://api.example.com',
      '/posts',
      [param('tag', 'query', false), param('text', 'body', false)],
      {},
    );
    expect(built).toEqual({ url: 'https://api.example.com/posts' });
  });

  it('refuses a dot segment, which would move the call off the tool path', () => {
    for (const id of ['.', '..']) {
      expect(() =>
        buildRequest('https://api.example.com', '/users/{id}/posts', [param('id', 'path')], { id }),
      ).toThrow('cannot be');
    }
  });
});
