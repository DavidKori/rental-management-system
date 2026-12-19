// server.js
import "dotenv/config";
import app from "./app.js";
import { pool } from "./config/db.js";
import { startJobs, stopJobs } from "./jobs/index.js";

const PORT = process.env.PORT || 5000;

try {
  await pool.query("SELECT 1");
  const server = app.listen(PORT, () => {
    console.log(`API running on http://localhost:${PORT}`);
    startJobs();
  });

  const shutdown = async (sig) => {
    console.log(`${sig} received — shutting down`);
    stopJobs();
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
} catch (err) {
  console.error("Startup failed:", err.message);
  process.exit(1);
}
