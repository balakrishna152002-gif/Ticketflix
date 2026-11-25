import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { NextFunction, Request, Response } from "express";
import { SignJWT, jwtVerify } from "jose";
import { config } from "./config.js";
import { one } from "./db.js";
import { HttpError, isoDate } from "./http.js";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, saltHex, keyHex] = stored.split("$");
  if (algo !== "scrypt" || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = await scrypt(password, Buffer.from(saltHex, "hex"), expected.length);
  return timingSafeEqual(actual, expected);
}

export type Role = "customer" | "owner" | "admin";

export interface UserRow {
  id: number;
  name: string;
  email: string;
  phone: string;
  password_hash: string;
  role: Role;
  plus_until: string | null;
  created_at: string;
}

export function isPlus(user: Pick<UserRow, "plus_until"> | null | undefined): boolean {
  return !!user?.plus_until && user.plus_until >= isoDate(new Date());
}

export function publicUser(u: UserRow) {
  return { id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, plus: isPlus(u), plusUntil: u.plus_until };
}

const COOKIE = "tf_session";
const key = new TextEncoder().encode(config.jwtSecret);

export async function startSession(res: Response, userId: number) {
  const token = await new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(String(userId)).setIssuedAt().setExpirationTime("14d").sign(key);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: config.isProd, maxAge: 14 * 864e5, path: "/" });
}

export function endSession(res: Response) {
  res.clearCookie(COOKIE, { path: "/" });
}

declare global {
  namespace Express {
    interface Request {
      user?: UserRow;
    }
  }
}

/** Attaches req.user when a valid session cookie is present. Never rejects. */
export async function loadUser(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  if (token) {
    try {
      const { payload } = await jwtVerify(token, key);
      req.user = one<UserRow>("SELECT * FROM users WHERE id = ?", Number(payload.sub));
    } catch {
      // expired or tampered cookie: treat as signed out
    }
  }
  next();
}

export function requireUser(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw new HttpError(401, "Please sign in first.");
    if (roles.length && !roles.includes(req.user.role)) throw new HttpError(403, "You don't have access to this.");
    next();
  };
}

export function currentUser(req: Request): UserRow {
  if (!req.user) throw new HttpError(401, "Please sign in first.");
  return req.user;
}
