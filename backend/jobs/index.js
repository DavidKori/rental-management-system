// jobs/index.js
import cron from "node-cron";
import { generateRentCharges } from "./generateRentCharges.job.js";
import { expireLeases } from "./expireLeases.job.js";
import { sendOverdueReminders } from "./overdueRentReminders.job.js";

const tasks = [];

function safeRun(name, fn) {
  return async () => {
    try {
      const start = Date.now();
      await fn();
      console.log(`[cron:${name}] ok in ${Date.now() - start}ms`);
    } catch (err) {
      console.error(`[cron:${name}] FAILED:`, err.message);
    }
  };
}

export function startJobs() {
  // Monthly rent charges — 1st of every month at 00:05
  tasks.push(
    cron.schedule(
      "5 0 1 * *",
      safeRun("generate-rent-charges", generateRentCharges),
      {
        timezone: "Africa/Nairobi",
      },
    ),
  );

  // Lease expiry — daily at 00:10
  tasks.push(
    cron.schedule("10 0 * * *", safeRun("expire-leases", expireLeases), {
      timezone: "Africa/Nairobi",
    }),
  );

  // Overdue reminders — daily at 08:00
  tasks.push(
    cron.schedule(
      "0 8 * * *",
      safeRun("overdue-reminders", sendOverdueReminders),
      {
        timezone: "Africa/Nairobi",
      },
    ),
  );

  console.log(`[cron] ${tasks.length} jobs registered`);
}

export function stopJobs() {
  for (const t of tasks) t.stop();
  tasks.length = 0;
  console.log("[cron] all jobs stopped");
}
