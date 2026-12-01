import { describe, expect, it } from 'vitest';
import { redisConnection } from '../src/index';

describe('redisConnection', () => {
  it('respeta índice de base, credenciales y TLS', () => {
    expect(redisConnection('redis://localhost:6379/1')).toEqual(
      expect.objectContaining({ host: 'localhost', port: 6379, db: 1 }),
    );
    expect(redisConnection('rediss://user:p%40ss@cache.example.com:6380/2')).toEqual(
      expect.objectContaining({ username: 'user', password: 'p@ss', db: 2, tls: {}, port: 6380 }),
    );
    expect(redisConnection('redis://localhost').db).toBe(0);
  });
});
