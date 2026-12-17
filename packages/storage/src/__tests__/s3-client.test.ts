import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { createS3Client } from '../index';

describe('createS3Client', () => {
  const saved = { ...process.env };

  beforeEach(() => {
    process.env.S3_ENDPOINT = 'https://s3.us-east-1.amazonaws.com';
    process.env.S3_BUCKET = 'attachments';
    delete process.env.S3_ACCESS_KEY_ID;
    delete process.env.S3_SECRET_ACCESS_KEY;
    process.env.AWS_ACCESS_KEY_ID = 'AKIA_FROM_CHAIN';
    process.env.AWS_SECRET_ACCESS_KEY = 'secret-from-chain';
    delete process.env.AWS_SESSION_TOKEN;
  });

  afterEach(() => {
    process.env = { ...saved };
  });

  test('signs with S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY when both are set', async () => {
    process.env.S3_ACCESS_KEY_ID = 'static-key';
    process.env.S3_SECRET_ACCESS_KEY = 'static-secret';
    const { client, bucket } = createS3Client();
    expect(bucket).toBe('attachments');
    const credentials = await client.config.credentials();
    expect(credentials.accessKeyId).toBe('static-key');
    expect(credentials.secretAccessKey).toBe('static-secret');
  });

  test('uses the AWS default credential chain when both keys are empty', async () => {
    process.env.S3_ACCESS_KEY_ID = '';
    process.env.S3_SECRET_ACCESS_KEY = '';
    const credentials = await createS3Client().client.config.credentials();
    expect(credentials.accessKeyId).toBe('AKIA_FROM_CHAIN');
    expect(credentials.secretAccessKey).toBe('secret-from-chain');
  });

  test('uses the AWS default credential chain when both keys are unset', async () => {
    const credentials = await createS3Client().client.config.credentials();
    expect(credentials.accessKeyId).toBe('AKIA_FROM_CHAIN');
  });

  test('rejects only one of the two keys', () => {
    process.env.S3_ACCESS_KEY_ID = 'static-key';
    expect(() => createS3Client()).toThrow(
      'set both S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY, or neither',
    );
    delete process.env.S3_ACCESS_KEY_ID;
    process.env.S3_SECRET_ACCESS_KEY = 'static-secret';
    expect(() => createS3Client()).toThrow(
      'set both S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY, or neither',
    );
  });

  test('still requires S3_ENDPOINT and S3_BUCKET', () => {
    delete process.env.S3_ENDPOINT;
    expect(() => createS3Client()).toThrow('set S3_ENDPOINT and S3_BUCKET');
    process.env.S3_ENDPOINT = 'https://s3.us-east-1.amazonaws.com';
    delete process.env.S3_BUCKET;
    expect(() => createS3Client()).toThrow('set S3_ENDPOINT and S3_BUCKET');
  });
});
