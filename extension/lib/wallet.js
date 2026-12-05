// Solana address check: base58 that decodes to exactly 32 bytes (an ed25519 public key).

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function isSolanaAddress(value) {
  if (typeof value !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)) return false;
  let n = 0n;
  for (const ch of value) n = n * 58n + BigInt(ALPHABET.indexOf(ch));
  let bytes = 0;
  while (n > 0n) {
    n >>= 8n;
    bytes++;
  }
  for (const ch of value) {
    if (ch !== '1') break;
    bytes++; // each leading "1" is a leading zero byte
  }
  return bytes === 32;
}
