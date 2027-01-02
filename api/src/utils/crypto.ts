import { env } from "../config/env.ts";

const encoder = new TextEncoder();
const toHex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

export function randomToken(bytes = 32): string {
  return toHex(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function sha256(value: string): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
}

export function sameText(a: string, b: string): boolean {
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  let diff = left.length ^ right.length;
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ (right[i] ?? 0);
  return diff === 0;
}

async function encryptionKey(): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest("SHA-256", encoder.encode(`encrypt:${env.jwtSecret}`));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** For secrets the app must read back: the mail password and two-step keys. */
export async function encrypt(value: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await encryptionKey(), encoder.encode(value));
  return btoa(String.fromCharCode(...iv, ...new Uint8Array(data)));
}

/** Null when it can't be read, for example after the sign-in secret changed. */
export async function decrypt(value: string): Promise<string | null> {
  try {
    const bytes = Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
    const data = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes.slice(0, 12) },
      await encryptionKey(),
      bytes.slice(12),
    );
    return new TextDecoder().decode(data);
  } catch {
    return null;
  }
}

// ------------------------------------------------- two-step codes (RFC 6238)
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function newTotpSecret(): string {
  return [...crypto.getRandomValues(new Uint8Array(32))].map((b) => BASE32[b % 32]).join("");
}

function base32Decode(text: string): Uint8Array<ArrayBuffer> {
  let bits = "";
  for (const char of text) bits += BASE32.indexOf(char).toString(2).padStart(5, "0");
  return new Uint8Array((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
}

export async function totpCode(secret: string, step: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", base32Decode(secret), { name: "HMAC", hash: "SHA-1" }, false, [
    "sign",
  ]);
  const counter = new DataView(new ArrayBuffer(8));
  counter.setBigUint64(0, BigInt(step));
  const mac = new DataView(await crypto.subtle.sign("HMAC", key, counter.buffer));
  const offset = mac.getUint8(19) & 15;
  return String((mac.getUint32(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

export const currentStep = () => Math.floor(Date.now() / 30_000);

/** Returns the matching time step, which the caller stores so a code works only once. */
export async function matchTotp(secret: string, code: string, lastStep: number): Promise<number | null> {
  for (const step of [currentStep(), currentStep() - 1, currentStep() + 1]) {
    if (step > lastStep && sameText(await totpCode(secret, step), code)) return step;
  }
  return null;
}
