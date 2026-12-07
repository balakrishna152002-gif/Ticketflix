import { config } from "./config.js";
import { createApp } from "./app.js";
import { sweepExpiredHolds } from "./seats.js";

const app = await createApp();
setInterval(sweepExpiredHolds, 15_000).unref();

app.listen(config.port, () => {
  console.log(`Ticketflix API on http://localhost:${config.port}`);
});
