// services/emailTemplates.js

const BRAND = "Kilifi Rentals";
const SUPPORT_EMAIL = process.env.MAIL_FROM || "support@kilifi-rentals.app";

/* ---------------------------------------------------------------- */
/* Shared layout — inline styles for email-client compatibility      */
/* ---------------------------------------------------------------- */
function layout({ title, bodyHtml }) {
  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#f3f4f6;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#111827;">
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 0;">
      <tr>
        <td align="center">
          <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.06);">
            <tr>
              <td style="background:#0f172a;padding:20px 32px;">
                <span style="color:#ffffff;font-size:18px;font-weight:600;letter-spacing:0.3px;">${BRAND}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:32px;">
                <h1 style="font-size:22px;margin:0 0 16px;color:#0f172a;">${title}</h1>
                ${bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:20px 32px;background:#f9fafb;color:#6b7280;font-size:12px;border-top:1px solid #e5e7eb;">
                Questions? Reply to ${SUPPORT_EMAIL}.
                <br/>You are receiving this because of activity on your ${BRAND} account.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

const fmtKES = (n) =>
  `KES ${Number(n || 0).toLocaleString("en-KE", { maximumFractionDigits: 0 })}`;

const fmtDate = (v) => {
  if (!v) return "—";
  const d = new Date(String(v).replace(" ", "T"));
  return isNaN(d)
    ? String(v)
    : d.toLocaleDateString("en-KE", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
};

/* ---------------------------------------------------------------- */
/* 1. Landlord welcome (post-registration)                           */
/* ---------------------------------------------------------------- */
export function welcomeLandlord({ name }) {
  const subject = `Welcome to ${BRAND}`;
  const text =
    `Hi ${name},\n\n` +
    `Your ${BRAND} landlord account is ready.\n\n` +
    `Next steps:\n` +
    `  • Create your first property\n` +
    `  • Add units under that property\n` +
    `  • Invite tenants — they'll get a link to set their password\n\n` +
    `Sign in: ${process.env.FRONTEND_URL || "http://localhost:3000"}/login\n\n` +
    `— The ${BRAND} team`;
  const html = layout({
    title: `Welcome, ${name}`,
    bodyHtml: `
      <p style="margin:0 0 16px;">Your <strong>${BRAND}</strong> landlord account is ready.</p>
      <p style="margin:0 0 8px;font-weight:600;">Next steps</p>
      <ul style="margin:0 0 24px 18px;padding:0;">
        <li style="margin-bottom:6px;">Create your first property</li>
        <li style="margin-bottom:6px;">Add units under that property</li>
        <li style="margin-bottom:6px;">Invite tenants — they'll get a link to set their password</li>
      </ul>
      <a href="${process.env.FRONTEND_URL || "http://localhost:3000"}/login"
         style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600;">
        Sign in
      </a>
    `,
  });
  return { subject, html, text };
}

/* ---------------------------------------------------------------- */
/* 2. Tenant welcome (post accept-invite)                            */
/* ---------------------------------------------------------------- */
export function welcomeTenant({ name, landlordName }) {
  const subject = `Welcome to ${BRAND}`;
  const text =
    `Hi ${name},\n\n` +
    `Your tenant account with ${landlordName || "your landlord"} on ${BRAND} is active.\n\n` +
    `You can now:\n` +
    `  • View your lease and payment history\n` +
    `  • See your outstanding balance\n` +
    `  • Submit maintenance requests\n` +
    `  • Receive in-app notifications\n\n` +
    `Sign in: ${process.env.FRONTEND_URL || "http://localhost:3000"}/login\n\n` +
    `— The ${BRAND} team`;
  const html = layout({
    title: `Welcome, ${name}`,
    bodyHtml: `
      <p style="margin:0 0 16px;">Your tenant account with <strong>${landlordName || "your landlord"}</strong> is active.</p>
      <p style="margin:0 0 8px;font-weight:600;">You can now</p>
      <ul style="margin:0 0 24px 18px;padding:0;">
        <li style="margin-bottom:6px;">View your lease and payment history</li>
        <li style="margin-bottom:6px;">See your outstanding balance</li>
        <li style="margin-bottom:6px;">Submit maintenance requests</li>
        <li style="margin-bottom:6px;">Receive in-app notifications</li>
      </ul>
      <a href="${process.env.FRONTEND_URL || "http://localhost:3000"}/login"
         style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600;">
        Sign in
      </a>
    `,
  });
  return { subject, html, text };
}

/* ---------------------------------------------------------------- */
/* 3. Tenant invitation                                              */
/* ---------------------------------------------------------------- */
export function tenantInvite({ name, landlordName, inviteUrl, expiresAt }) {
  const expiresTxt = expiresAt ? fmtDate(expiresAt) : "in 72 hours";
  const subject = `You have been invited to ${BRAND}`;
  const text =
    `Hi ${name},\n\n` +
    `${landlordName || "Your landlord"} has invited you to ${BRAND}.\n\n` +
    `Set up your account here (expires ${expiresTxt}):\n${inviteUrl}\n\n` +
    `If you didn't expect this email, you can ignore it.\n\n` +
    `— The ${BRAND} team`;
  const html = layout({
    title: `You're invited to ${BRAND}`,
    bodyHtml: `
      <p style="margin:0 0 16px;">
        <strong>${landlordName || "Your landlord"}</strong> has invited you to ${BRAND}.
      </p>
      <p style="margin:0 0 24px;">
        Click the button below to set your password and activate your account.
        This link expires <strong>${expiresTxt}</strong>.
      </p>
      <a href="${inviteUrl}"
         style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600;">
        Set up my account
      </a>
      <p style="margin:24px 0 0;font-size:13px;color:#6b7280;">
        If the button doesn't work, copy this URL into your browser:<br/>
        <span style="word-break:break-all;color:#2563eb;">${inviteUrl}</span>
      </p>
      <p style="margin:16px 0 0;font-size:13px;color:#6b7280;">
        Didn't expect this email? You can ignore it — no account will be created.
      </p>
    `,
  });
  return { subject, html, text };
}

/* ---------------------------------------------------------------- */
/* 4. Payment recorded (receipt to tenant)                           */
/* ---------------------------------------------------------------- */
export function paymentRecorded({
  name,
  amount,
  method,
  reference,
  paidAt,
  allocatedAmount,
  unallocatedAmount,
  outstandingBalance,
}) {
  const subject = `Payment received — ${fmtKES(amount)}`;
  const text =
    `Hi ${name},\n\n` +
    `We received your payment of ${fmtKES(amount)} on ${fmtDate(paidAt)}.\n\n` +
    `Method: ${method}\n` +
    (reference ? `Reference: ${reference}\n` : "") +
    `Applied to charges: ${fmtKES(allocatedAmount)}\n` +
    (unallocatedAmount > 0
      ? `Unallocated balance: ${fmtKES(unallocatedAmount)} (will apply to future charges)\n`
      : "") +
    (outstandingBalance !== undefined
      ? `Outstanding balance: ${fmtKES(outstandingBalance)}\n`
      : "") +
    `\nThank you.\n— The ${BRAND} team`;
  const html = layout({
    title: "Payment received",
    bodyHtml: `
      <p style="margin:0 0 16px;">
        Hi ${name}, we received your payment of
        <strong>${fmtKES(amount)}</strong> on ${fmtDate(paidAt)}.
      </p>
      <table cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:16px;">
        <tr><td style="padding:8px 0;color:#6b7280;">Method</td><td style="padding:8px 0;text-align:right;">${method}</td></tr>
        ${reference ? `<tr><td style="padding:8px 0;color:#6b7280;">Reference</td><td style="padding:8px 0;text-align:right;">${reference}</td></tr>` : ""}
        <tr><td style="padding:8px 0;color:#6b7280;">Applied to charges</td><td style="padding:8px 0;text-align:right;">${fmtKES(allocatedAmount)}</td></tr>
        ${unallocatedAmount > 0 ? `<tr><td style="padding:8px 0;color:#6b7280;">Unallocated</td><td style="padding:8px 0;text-align:right;">${fmtKES(unallocatedAmount)}</td></tr>` : ""}
        ${outstandingBalance !== undefined ? `<tr><td style="padding:8px 0;color:#6b7280;font-weight:600;">Outstanding balance</td><td style="padding:8px 0;text-align:right;font-weight:600;">${fmtKES(outstandingBalance)}</td></tr>` : ""}
      </table>
      <p style="margin:0;">Thank you.</p>
    `,
  });
  return { subject, html, text };
}

/* ---------------------------------------------------------------- */
/* 5. Rent due (bill)                                                */
/* ---------------------------------------------------------------- */
export function rentDue({
  name,
  amount,
  periodStart,
  periodEnd,
  dueDate,
  description,
  propertyName,
  unitNumber,
}) {
  const subject = `Rent due — ${fmtKES(amount)} by ${fmtDate(dueDate)}`;
  const text =
    `Hi ${name},\n\n` +
    `Your rent for ${propertyName || ""}${unitNumber ? " · Unit " + unitNumber : ""} is now due.\n\n` +
    `Amount: ${fmtKES(amount)}\n` +
    `Period: ${fmtDate(periodStart)} — ${fmtDate(periodEnd)}\n` +
    `Due: ${fmtDate(dueDate)}\n` +
    (description ? `Note: ${description}\n` : "") +
    `\nPay through the app or contact your landlord.\n— The ${BRAND} team`;
  const html = layout({
    title: "Rent is due",
    bodyHtml: `
      <p style="margin:0 0 16px;">
        Hi ${name}, your rent for
        <strong>${propertyName || ""}${unitNumber ? " · Unit " + unitNumber : ""}</strong>
        is now due.
      </p>
      <table cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:16px;">
        <tr><td style="padding:8px 0;color:#6b7280;">Amount</td><td style="padding:8px 0;text-align:right;font-weight:600;">${fmtKES(amount)}</td></tr>
        <tr><td style="padding:8px 0;color:#6b7280;">Period</td><td style="padding:8px 0;text-align:right;">${fmtDate(periodStart)} — ${fmtDate(periodEnd)}</td></tr>
        <tr><td style="padding:8px 0;color:#6b7280;">Due date</td><td style="padding:8px 0;text-align:right;font-weight:600;">${fmtDate(dueDate)}</td></tr>
        ${description ? `<tr><td style="padding:8px 0;color:#6b7280;">Note</td><td style="padding:8px 0;text-align:right;">${description}</td></tr>` : ""}
      </table>
      <p style="margin:0;">Pay through the app or contact your landlord.</p>
    `,
  });
  return { subject, html, text };
}

/* ---------------------------------------------------------------- */
/* 6. Overdue rent reminder                                          */
/* ---------------------------------------------------------------- */
export function rentOverdue({
  name,
  amount,
  dueDate,
  daysOverdue,
  propertyName,
  unitNumber,
  chargeId,
}) {
  const subject = `Rent overdue — ${fmtKES(amount)}`;
  const text =
    `Hi ${name},\n\n` +
    `Your rent charge #${chargeId} of ${fmtKES(amount)} was due on ${fmtDate(dueDate)}` +
    (daysOverdue
      ? ` (${daysOverdue} day${daysOverdue === 1 ? "" : "s"} overdue)`
      : "") +
    `.\n\n` +
    (propertyName
      ? `Property: ${propertyName}${unitNumber ? " · Unit " + unitNumber : ""}\n\n`
      : "") +
    `Please settle it as soon as possible.\n— The ${BRAND} team`;
  const html = layout({
    title: "Rent overdue",
    bodyHtml: `
      <p style="margin:0 0 16px;">
        Hi ${name}, your rent charge
        <strong>#${chargeId}</strong> of <strong>${fmtKES(amount)}</strong>
        was due on <strong>${fmtDate(dueDate)}</strong>${daysOverdue ? ` (${daysOverdue} day${daysOverdue === 1 ? "" : "s"} overdue)` : ""}.
      </p>
      ${propertyName ? `<p style="margin:0 0 16px;color:#6b7280;">${propertyName}${unitNumber ? " · Unit " + unitNumber : ""}</p>` : ""}
      <p style="margin:0;">Please settle it as soon as possible.</p>
    `,
  });
  return { subject, html, text };
}
