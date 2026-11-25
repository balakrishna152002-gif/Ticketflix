import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.resolve(process.env.DATA_DIR ?? path.join(serverRoot, "data"));
mkdirSync(dataDir, { recursive: true });

// A secret is generated once per install so nobody has to configure one for local runs.
function loadSecret(): string {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const file = path.join(dataDir, ".jwt-secret");
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  const secret = randomBytes(32).toString("hex");
  writeFileSync(file, secret);
  return secret;
}

export const config = {
  // PORT is honoured only in production (hosting platforms set it); in dev it usually belongs to the web server.
  port: Number(process.env.API_PORT ?? (process.env.NODE_ENV === "production" ? process.env.PORT : undefined) ?? 4000),
  isProd: process.env.NODE_ENV === "production",
  serverRoot,
  dataDir,
  dbFile: path.join(dataDir, "ticketflix.db"),
  uploadsDir: path.join(dataDir, "uploads"),
  webDist: path.resolve(serverRoot, "../web/dist"),
  jwtSecret: loadSecret(),
};
