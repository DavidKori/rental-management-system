// services/emailService.js
import FormData from "form-data";
import Mailgun from "mailgun.js";

let mgClient = null;
let clientReady = false;

function getClient() {
  if (clientReady) return mgClient;
  clientReady = true;

  const key = process.env.MAILGUN_API_KEY;
  const domain = process.env.MAILGUN_DOMAIN;
  const region = (process.env.MAILGUN_REGION || "us").toLowerCase();

  if (!key || !domain) {
    console.warn(
      "[email] MAILGUN_API_KEY / MAILGUN_DOMAIN not set — emails will be logged to console only",
    );
    mgClient = null;
    return null;
  }

  try {
    const mailgun = new Mailgun(FormData);
    const url =
      region === "eu"
        ? "https://api.eu.mailgun.net"
        : "https://api.mailgun.net";

    mgClient = mailgun.client({
      username: "api",
      key,
      url,
    });

    console.log(
      `[email] Mailgun client ready (region=${region}, domain=${domain})`,
    );
    return mgClient;
  } catch (err) {
    console.error("[email] failed to init Mailgun client:", err.message);
    mgClient = null;
    return null;
  }
}

export async function sendMail({ to, subject, html, text }) {
  if (!to || !subject) {
    console.warn("[email] skipped — missing to/subject");
    return { ok: false, reason: "missing_fields" };
  }

  const client = getClient();

  if (!client) {
    console.log("──────────────────────────────────────────");
    console.log(`[EMAIL:DEV] To: ${Array.isArray(to) ? to.join(", ") : to}`);
    console.log(`[EMAIL:DEV] Subject: ${subject}`);
    console.log(`[EMAIL:DEV] Text:\n${text || "(html only)"}`);
    console.log("──────────────────────────────────────────");
    return { ok: true, dev: true };
  }

  const domain = process.env.MAILGUN_DOMAIN;
  const from = process.env.MAIL_FROM || `no-reply@${domain}`;

  try {
    const result = await client.messages.create(domain, {
      from,
      to: Array.isArray(to) ? to : [to],
      subject,
      text: text || undefined,
      html: html || undefined,
    });
    console.log(`[email] sent to ${to} — id=${result?.id || "unknown"}`);
    return { ok: true, id: result?.id };
  } catch (err) {
    console.error(`[email] send failed to ${to}:`, err.message);
    console.error("  → status:", err.status);
    console.error("  → details:", err.details || err);
    return { ok: false, reason: err.message, status: err.status };
  }
}
