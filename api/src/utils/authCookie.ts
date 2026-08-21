import type { Context } from "hono";
import { setCookie, deleteCookie } from "hono/cookie";
import { env } from "../config/env.ts";
import { expiresInToSeconds } from "./jwt.ts";

const COOKIE_NAME = "token";

export function setAuthCookie(c: Context, token: string): void {
  setCookie(c, COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: "Strict",
    maxAge: expiresInToSeconds(env.jwtExpiresIn),
    path: "/",
  });
}

export function clearAuthCookie(c: Context): void {
  deleteCookie(c, COOKIE_NAME, { path: "/" });
}

export { COOKIE_NAME };
