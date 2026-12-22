import crypto from 'node:crypto';
import { config } from './config.js';

// Layout of stored bytes: 12-byte nonce | 16-byte auth tag | ciphertext.
// `aad` binds a ciphertext to its row and owner, so it can't be copied to another row or user.
export function encryptJson(value: unknown, aad: string): Buffer {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', config.dataKey, iv);
  cipher.setAAD(Buffer.from(aad));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
}

export function decryptJson<T>(data: Buffer, aad: string): T {
  const decipher = crypto.createDecipheriv('aes-256-gcm', config.dataKey, data.subarray(0, 12));
  decipher.setAAD(Buffer.from(aad));
  decipher.setAuthTag(data.subarray(12, 28));
  const plain = Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]);
  return JSON.parse(plain.toString('utf8')) as T;
}
