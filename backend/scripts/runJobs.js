// scripts/runJobs.js
import "dotenv/config";
import { pool } from "../config/db.js";
import { generateRentCharges } from "../jobs/generateRentCharges.job.js";
import { expireLeases } from "../jobs/expireLeases.job.js";
import { sendOverdueReminders } from "../jobs/overdueRentReminders.job.js";

const jobMap = {
  "rent-charges": generateRentCharges,
  "expire-leases": expireLeases,
  "overdue-reminders": sendOverdueReminders,
};

const name = process.argv[2];
if (!name || !jobMap[name]) {
  console.log("Usage: node scripts/runJobs.js <job>");
  console.log("Jobs:", Object.keys(jobMap).join(", "));
  process.exit(1);
}

try {
  await pool.query("SELECT 1");
  const result = await jobMap[name]();
  console.log("Result:", result);
} catch (err) {
  console.error("Failed:", err.message);
  process.exit(1);
} finally {
  await pool.end();
}
