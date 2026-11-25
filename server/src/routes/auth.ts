import { Router } from "express";
import { z } from "zod";
import { endSession, hashPassword, publicUser, requireUser, startSession, verifyPassword, currentUser, type UserRow } from "../auth.js";
import { one, run } from "../db.js";
import { HttpError, parse } from "../http.js";

export const authRouter = Router();

const signupBody = z.object({
  name: z.string().trim().min(2, "Tell us your name").max(60),
  email: z.email("That email doesn't look right").trim().toLowerCase(),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\- ]{7,15}$/, "Phone number looks off")
    .optional()
    .or(z.literal("")),
  password: z.string().min(8, "Use at least 8 characters").max(100),
});

authRouter.post("/signup", async (req, res) => {
  const body = parse(signupBody, req.body);
  if (one("SELECT 1 FROM users WHERE email = ?", body.email)) {
    throw new HttpError(409, "There's already an account with that email.");
  }
  const { id } = run(
    "INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, 'customer')",
    body.name,
    body.email,
    body.phone ?? "",
    await hashPassword(body.password),
  );
  await startSession(res, id);
  res.status(201).json({ user: publicUser(one<UserRow>("SELECT * FROM users WHERE id = ?", id)!) });
});

const loginBody = z.object({ email: z.string().trim().toLowerCase(), password: z.string() });

authRouter.post("/login", async (req, res) => {
  const body = parse(loginBody, req.body);
  const user = one<UserRow>("SELECT * FROM users WHERE email = ?", body.email);
  if (!user || !(await verifyPassword(body.password, user.password_hash))) {
    throw new HttpError(401, "Email or password is incorrect.");
  }
  await startSession(res, user.id);
  res.json({ user: publicUser(user) });
});

authRouter.post("/logout", (_req, res) => {
  endSession(res);
  res.status(204).end();
});

authRouter.get("/me", (req, res) => {
  res.json({ user: req.user ? publicUser(req.user) : null });
});

const profileBody = z.object({
  name: z.string().trim().min(2).max(60),
  phone: z.string().trim().max(15),
});

authRouter.patch("/me", requireUser(), (req, res) => {
  const user = currentUser(req);
  const body = parse(profileBody, req.body);
  run("UPDATE users SET name = ?, phone = ? WHERE id = ?", body.name, body.phone, user.id);
  res.json({ user: publicUser(one<UserRow>("SELECT * FROM users WHERE id = ?", user.id)!) });
});

const passwordBody = z.object({ current: z.string(), next: z.string().min(8, "Use at least 8 characters").max(100) });

authRouter.post("/password", requireUser(), async (req, res) => {
  const user = currentUser(req);
  const body = parse(passwordBody, req.body);
  if (!(await verifyPassword(body.current, user.password_hash))) throw new HttpError(400, "Current password is wrong.");
  run("UPDATE users SET password_hash = ? WHERE id = ?", await hashPassword(body.next), user.id);
  res.status(204).end();
});
