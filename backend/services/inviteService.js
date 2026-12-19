// services/inviteService.js
import crypto from "node:crypto";
import { query } from "../config/db.js";
import { hashPassword } from "../utils/hash.js";
import { sendMail } from "./emailService.js";
import { tenantInvite } from "./emailTemplates.js";
import AppError from "../utils/AppError.js";

const INVITE_TTL_HOURS = 72;

async function getLandlordName(landlordId) {
  const [rows] = await query(`SELECT full_name FROM users WHERE user_id = ?`, [
    landlordId,
  ]);
  return rows[0]?.full_name || "Your landlord";
}

export async function inviteTenant(
  landlordId,
  { email, fullName, phone = null },
) {
  const normalizedEmail = String(email).toLowerCase().trim();

  const [existingRows] = await query(
    `SELECT user_id, account_status, deleted_at
       FROM users WHERE email = ?`,
    [normalizedEmail],
  );
  const existing = existingRows[0]; // ← index explicitly; undefined if none

  if (existing) {
    // Active or inactive non-invited user → real conflict
    if (existing.account_status !== "INVITED" && existing.deleted_at === null) {
      throw new AppError(409, "Email already registered", "EMAIL_EXISTS");
    }

    // Revive soft-deleted OR regenerate token for existing INVITED
    const placeholderPw = crypto.randomBytes(24).toString("hex");
    const passwordHash = await hashPassword(placeholderPw);
    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + INVITE_TTL_HOURS * 3600_000);

    await query(
      `UPDATE users
          SET full_name = ?,
              phone = ?,
              password_hash = ?,
              role = 'TENANT',
              account_status = 'INVITED',
              landlord_id = ?,
              invite_token = ?,
              invite_expires_at = ?,
              must_change_password = 1,
              deleted_at = NULL
        WHERE user_id = ?`,
      [
        fullName,
        phone,
        passwordHash,
        landlordId,
        token,
        expiresAt,
        existing.user_id,
      ],
    );

    const frontendBase = process.env.FRONTEND_URL || "http://localhost:3000";
    const inviteUrl = `${frontendBase}/accept-invite?token=${token}`;
    const landlordName = await getLandlordName(landlordId);
    const tpl = tenantInvite({
      name: fullName,
      landlordName,
      inviteUrl,
      expiresAt,
    });
    await sendMail({ to: normalizedEmail, ...tpl });

    return {
      userId: existing.user_id,
      email: normalizedEmail,
      fullName,
      accountStatus: "INVITED",
      expiresAt,
      revived: true,
    };
  }

  // No existing row — fresh insert
  const placeholderPw = crypto.randomBytes(24).toString("hex");
  const passwordHash = await hashPassword(placeholderPw);

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + INVITE_TTL_HOURS * 3600_000);

  const [insRes] = await query(
    `INSERT INTO users
       (full_name, email, phone, password_hash, role, account_status,
        landlord_id, invite_token, invite_expires_at, must_change_password)
     VALUES (?, ?, ?, ?, 'TENANT', 'INVITED', ?, ?, ?, 1)`,
    [
      fullName,
      normalizedEmail,
      phone,
      passwordHash,
      landlordId,
      token,
      expiresAt,
    ],
  );

  const frontendBase = process.env.FRONTEND_URL || "http://localhost:3000";
  const inviteUrl = `${frontendBase}/accept-invite?token=${token}`;
  const landlordName = await getLandlordName(landlordId);
  const tpl = tenantInvite({
    name: fullName,
    landlordName,
    inviteUrl,
    expiresAt,
  });
  await sendMail({ to: normalizedEmail, ...tpl });

  return {
    userId: insRes.insertId,
    email: normalizedEmail,
    fullName,
    accountStatus: "INVITED",
    expiresAt,
    revived: false,
  };
}

export async function resendInvite(landlordId, tenantId) {
  const [rows] = await query(
    `SELECT user_id, full_name, email, account_status, landlord_id
       FROM users WHERE user_id = ?`,
    [tenantId],
  );
  const user = rows[0];
  if (!user) throw new AppError(404, "Tenant not found");
  if (user.landlord_id !== landlordId) throw new AppError(403, "Forbidden");
  if (user.account_status !== "INVITED") {
    throw new AppError(409, "User is not in invited state");
  }

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + INVITE_TTL_HOURS * 3600_000);

  await query(
    `UPDATE users SET invite_token = ?, invite_expires_at = ? WHERE user_id = ?`,
    [token, expiresAt, tenantId],
  );

  const inviteUrl = `${process.env.FRONTEND_URL || "http://localhost:3000"}/accept-invite?token=${token}`;
  const landlordName = await getLandlordName(landlordId);
  const tpl = tenantInvite({
    name: user.full_name,
    landlordName,
    inviteUrl,
    expiresAt,
  });
  await sendMail({ to: user.email, ...tpl });

  return { userId: tenantId, expiresAt };
}

export async function acceptInvite(token, newPassword) {
  if (!token || typeof token !== "string")
    throw new AppError(400, "token is required");
  if (!newPassword || newPassword.length < 6)
    throw new AppError(400, "password must be at least 6 characters");

  const [rows] = await query(
    `SELECT user_id, full_name, email, role, account_status,
            invite_expires_at, landlord_id
       FROM users WHERE invite_token = ?`,
    [token],
  );
  const user = rows[0];
  if (!user)
    throw new AppError(404, "Invalid or already-used invitation token");
  if (user.account_status !== "INVITED")
    throw new AppError(409, "Invitation already accepted", "ALREADY_ACCEPTED");
  if (new Date(user.invite_expires_at) < new Date())
    throw new AppError(
      410,
      "Invitation has expired — ask your landlord to resend",
      "INVITE_EXPIRED",
    );

  const passwordHash = await hashPassword(newPassword);

  await query(
    `UPDATE users
        SET password_hash = ?,
            account_status = 'ACTIVE',
            invite_token = NULL,
            invite_expires_at = NULL,
            must_change_password = 0
      WHERE user_id = ?`,
    [passwordHash, user.user_id],
  );

  return user;
}
