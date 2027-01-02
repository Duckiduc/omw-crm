import type { Context } from "hono";
import { setCookie, deleteCookie } from "hono/cookie";
import { env } from "../config/env.ts";
import { expiresInToSeconds } from "./jwt.ts";

const COOKIE_NAME = "token";

export function setAuthCookie(c: Context, token: string): void {
  setCookie(c, COOKIE_NAME, token, {
    httpOnly: true,
    // Browsers drop secure cookies on a plain http:// address, such as a server on the office network.
    secure: env.isProduction && !env.appUrl?.startsWith("http://"),
    sameSite: "Strict",
    maxAge: expiresInToSeconds(env.jwtExpiresIn),
    path: "/",
  });
}

export function clearAuthCookie(c: Context): void {
  deleteCookie(c, COOKIE_NAME, { path: "/" });
}

export { COOKIE_NAME };
