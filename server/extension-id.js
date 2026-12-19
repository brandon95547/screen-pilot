import { createHash } from 'node:crypto';

/** Chrome derives an extension's id from the public key in its manifest: the first 16 bytes of its hash, as a-p. */
export function extensionId(manifestKey) {
  const hash = createHash('sha256').update(Buffer.from(manifestKey, 'base64')).digest('hex').slice(0, 32);
  return [...hash].map((digit) => String.fromCharCode(97 + parseInt(digit, 16))).join('');
}
