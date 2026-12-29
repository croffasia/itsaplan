import { describe, expect, it } from 'bun:test';
import { isPrivateRawAttachmentPath } from '../../storage';

describe('isPrivateRawAttachmentPath', () => {
  it('matches a private raw route with or without a trailing slash', () => {
    for (const path of ['/attachments/id/raw', '/documents/1/assets/id/raw']) {
      expect(isPrivateRawAttachmentPath(path)).toBe(true);
      expect(isPrivateRawAttachmentPath(`${path}/`)).toBe(true);
    }
    expect(isPrivateRawAttachmentPath('/avatars/id/raw/')).toBe(false);
  });
});
