import { rmSync } from "node:fs";
import { config } from "./config.js";

for (const f of [config.dbFile, `${config.dbFile}-wal`, `${config.dbFile}-shm`]) rmSync(f, { force: true });
rmSync(config.uploadsDir, { recursive: true, force: true });
console.log("Database removed. It will be re-seeded the next time the server starts.");
