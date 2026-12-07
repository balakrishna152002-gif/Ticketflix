import { existsSync } from "node:fs";
import path from "node:path";
import express from "express";
import cookieParser from "cookie-parser";
import { loadUser } from "./auth.js";
import { config } from "./config.js";
import { errorHandler, notFound } from "./http.js";
import { seedIfEmpty } from "./seed.js";
import { accountRouter } from "./routes/account.js";
import { adminRouter } from "./routes/admin.js";
import { authRouter } from "./routes/auth.js";
import { bookingsRouter } from "./routes/bookings.js";
import { catalogRouter } from "./routes/catalog.js";
import { ownerRouter } from "./routes/owner.js";

/** Builds the Express app (API + static files). Seeds demo data on an empty database. */
export async function createApp() {
  await seedIfEmpty();

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());
  app.use(loadUser);

  app.use("/uploads", express.static(config.uploadsDir, { maxAge: "7d" }));

  const api = express.Router();
  api.use("/auth", authRouter);
  api.use("/bookings", bookingsRouter);
  api.use("/owner", ownerRouter);
  api.use("/admin", adminRouter);
  api.use("/", accountRouter);
  api.use("/", catalogRouter);
  api.use(() => {
    throw notFound("No such endpoint");
  });
  app.use("/api", api);

  // In production the API also serves the built React app.
  if (existsSync(config.webDist)) {
    app.use(express.static(config.webDist, { index: false, maxAge: "1h" }));
    app.get("/{*path}", (_req, res) => res.sendFile(path.join(config.webDist, "index.html")));
  }

  app.use(errorHandler);
  return app;
}
