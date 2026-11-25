import { Router } from "express";
import { currentUser, isPlus, publicUser, requireUser, type UserRow } from "../auth.js";
import { all, one, run } from "../db.js";
import { HttpError, isoDate } from "../http.js";

export const accountRouter = Router();

// Payments are simulated: subscribing just extends plus_until by 30 days.
accountRouter.post("/plus", requireUser("customer"), (req, res) => {
  const user = currentUser(req);
  const from = isPlus(user) ? new Date(`${user.plus_until}T00:00:00`) : new Date();
  from.setDate(from.getDate() + 30);
  run("UPDATE users SET plus_until = ? WHERE id = ?", isoDate(from), user.id);
  res.json({ user: publicUser(one<UserRow>("SELECT * FROM users WHERE id = ?", user.id)!) });
});

accountRouter.delete("/plus", requireUser("customer"), (req, res) => {
  const user = currentUser(req);
  if (!isPlus(user)) throw new HttpError(400, "You're not on Plus.");
  run("UPDATE users SET plus_until = NULL WHERE id = ?", user.id);
  res.json({ user: publicUser(one<UserRow>("SELECT * FROM users WHERE id = ?", user.id)!) });
});

accountRouter.get("/notices", (req, res) => {
  const audiences = ["everyone"];
  const u = req.user;
  if (u?.role === "customer") audiences.push("customers");
  if (u && isPlus(u)) audiences.push("plus");
  if (u?.role === "owner") audiences.push("owners");
  if (u?.role === "admin") audiences.push("customers", "plus", "owners");
  const rows = all<{ id: number; title: string; body: string; audience: string; created_at: string }>(
    `SELECT * FROM notices WHERE audience IN (${audiences.map(() => "?").join(",")}) ORDER BY created_at DESC, id DESC LIMIT 10`,
    ...audiences,
  );
  res.json({ notices: rows.map((n) => ({ id: n.id, title: n.title, body: n.body, audience: n.audience, createdAt: n.created_at })) });
});
