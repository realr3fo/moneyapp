import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const accessCookie = "moneyapp_access";
export const accessDuration = 30 * 24 * 60 * 60;

export function sameSecret(first: string, second: string) {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(first), digest(second));
}

function sign(pin: string, expiry: string) {
  return createHmac("sha256", pin).update(`moneyapp:${expiry}`).digest("hex");
}

export function accessToken(pin: string) {
  const expiry = String(Math.floor(Date.now() / 1000) + accessDuration);
  return `${expiry}.${sign(pin, expiry)}`;
}

export function usablePassphrase(value: unknown): value is string {
  return typeof value === "string" && value.length >= 24 && value.length <= 128;
}

export function validAccess(token: string | undefined, pin: string | undefined) {
  if (!usablePassphrase(pin)) return false;
  const parts = token?.split(".");
  if (!parts || parts.length !== 2) return false;
  const [expiry, signature] = parts;
  return /^\d{10}$/.test(expiry) && Number(expiry) > Date.now() / 1000
    && sameSecret(signature, sign(pin, expiry));
}
