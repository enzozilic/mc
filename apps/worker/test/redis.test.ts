import { describe, expect, it } from 'vitest';
import { queuePrefix, redisConnection } from '../src/index';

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

describe('queuePrefix', () => {
  it('separa las colas por base de datos', () => {
    expect(queuePrefix('', 'postgresql://u:p@localhost:5433/atalaya')).toBe('bull:atalaya');
    expect(queuePrefix('', 'postgresql://u:p@localhost:5433/atalaya_e2e')).toBe('bull:atalaya_e2e');
    expect(queuePrefix('custom', 'postgresql://localhost/atalaya')).toBe('custom');
    expect(queuePrefix('', '')).toBe('bull');
  });
});
