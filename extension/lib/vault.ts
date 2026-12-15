import { argon2id } from "hash-wasm";
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { concat, fromHex, le, toHex, utf8 } from "@bombyx/sdk";
import { recover, deriveSigner, recoveryWords } from "@bombyx/sdk/signing";

const cost = { alg: "argon2id", v: 19, m_kib: 262144, t: 3, p: 1 };
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
function aad(salt: Uint8Array) {
  return concat(utf8("bombyx-keystore/v1"), le(2, 4), le(cost.m_kib, 4), le(cost.t, 4), le(cost.p, 4), salt);
}
async function key(password: string, salt: Uint8Array) {
  if (!password) throw Error("password");
  const bytes = utf8(password);
  try {
    return await argon2id({
      password: bytes,
      salt,
      parallelism: cost.p,
      iterations: cost.t,
      memorySize: cost.m_kib,
      hashLength: 32,
      outputType: "binary",
    });
  } finally {
    bytes.fill(0);
  }
}
export async function seal(words: string, password: string) {
  if (password.length < 12) throw Error("weak");
  const { entropy, seed } = await recover(words);
  const salt = random(16),
    nonce = random(24);
  const plain = concat(entropy, seed);
  entropy.fill(0);
  seed.fill(0);
  try {
    const k = await key(password, salt);
    try {
      const ct = toHex(xchacha20poly1305(k, nonce, aad(salt)).encrypt(plain));
      return {
        format: "bombyx-keystore",
        version: 1,
        net: "dev",
        kdf: { ...cost, salt: toHex(salt) },
        cipher: { alg: "xchacha20poly1305", nonce: toHex(nonce), ct },
        next_index: 1,
      };
    } finally {
      k.fill(0);
    }
  } finally {
    plain.fill(0);
  }
}
export type Vault = Awaited<ReturnType<typeof seal>>;
function exact(obj: object, keys: string) {
  if (Object.keys(obj).sort().join(" ") !== keys) throw Error("vault");
}
export async function open(v: Vault, password: string) {
  exact(v, "cipher format kdf net next_index version");
  exact(v.kdf, "alg m_kib p salt t v");
  exact(v.cipher, "alg ct nonce");
  if (
    v.format !== "bombyx-keystore" ||
    v.version !== 1 ||
    v.net !== "dev" ||
    v.cipher.alg !== "xchacha20poly1305" ||
    Object.entries(cost).some(([field, value]) => v.kdf[field as keyof typeof cost] !== value) ||
    !Number.isInteger(v.next_index) ||
    v.next_index < 0 ||
    v.next_index > 0xffffffff
  )
    throw Error("vault");
  const salt = fromHex(v.kdf.salt, 16),
    nonce = fromHex(v.cipher.nonce, 24),
    ct = fromHex(v.cipher.ct, 112);
  const k = await key(password, salt);
  try {
    const plain = xchacha20poly1305(k, nonce, aad(salt)).decrypt(ct);
    try {
      const words = recoveryWords(plain.subarray(0, 32));
      const { entropy, seed } = await recover(words);
      const valid = seed.every((b, i) => b === plain[32 + i]);
      seed.fill(0);
      entropy.fill(0);
      if (!valid) throw Error("vault");
      return plain;
    } catch (e) {
      plain.fill(0);
      throw e;
    }
  } finally {
    k.fill(0);
  }
}
export async function unlockSeed(v: Vault, password: string) {
  const plain = await open(v, password);
  try {
    return plain.slice(32);
  } finally {
    plain.fill(0);
  }
}
export async function reveal(v: Vault, password: string) {
  const plain = await open(v, password);
  try {
    return recoveryWords(plain.subarray(0, 32));
  } finally {
    plain.fill(0);
  }
}
export async function reseal(v: Vault, password: string, next: string) {
  const words = await reveal(v, password);
  return { ...(await seal(words, next)), next_index: v.next_index };
}
export function signer(seed: Uint8Array, index: number) {
  return deriveSigner(seed, "dev", 0, index);
}
export type Signer = ReturnType<typeof signer>;
