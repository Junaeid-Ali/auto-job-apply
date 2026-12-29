// AES-GCM encryption of the whole app state with a passphrase (PBKDF2-derived key).
// Everything stays in the user's browser; the passphrase is never stored.

const enc = new TextEncoder();
const dec = new TextDecoder();

function toB64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 250_000, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export interface Vault {
  v: 1;
  salt: string;
  iv: string;
  data: string;
}

// Deriving the key is deliberately slow, so remember it for the current passphrase.
let cache: { pass: string; salt: Uint8Array<ArrayBuffer>; key: CryptoKey } | null = null;

async function keyFor(passphrase: string, salt?: Uint8Array<ArrayBuffer>) {
  if (cache && cache.pass === passphrase && (!salt || toB64(salt) === toB64(cache.salt))) return cache;
  const s = salt ?? crypto.getRandomValues(new Uint8Array(16));
  cache = { pass: passphrase, salt: s, key: await deriveKey(passphrase, s) };
  return cache;
}

export async function encryptJson(value: unknown, passphrase: string): Promise<Vault> {
  const { salt, key } = await keyFor(passphrase);
  const iv = crypto.getRandomValues(new Uint8Array(12)); // fresh IV for every save
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(value)));
  return { v: 1, salt: toB64(salt), iv: toB64(iv), data: toB64(data) };
}

export async function decryptJson<T>(vault: Vault, passphrase: string): Promise<T> {
  const { key } = await keyFor(passphrase, fromB64(vault.salt));
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(vault.iv) }, key, fromB64(vault.data));
  return JSON.parse(dec.decode(plain)) as T;
}

/** Forget the cached key (when the app is locked). */
export function clearKeyCache() {
  cache = null;
}
