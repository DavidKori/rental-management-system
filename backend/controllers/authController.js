// controllers/authController.js
import { query } from "../config/db.js";
import asyncHandler from "../utils/asyncHandler.js";
import AppError from "../utils/AppError.js";
import { hashPassword, comparePassword } from "../utils/hash.js";
import { signAccess, signRefresh, verifyRefresh } from "../utils/jwt.js";
import { log } from "../services/auditService.js";
import { acceptInvite as acceptInviteSvc } from "../services/inviteService.js";

/* ================================================================ */
/* POST /api/v1/auth/register     — LANDLORD ONLY (public)          */
/* ================================================================ */
export const register = asyncHandler(async (req, res) => {
  const { fullName, email, password, phone = null, role } = req.body;

  // Hard guard: public registration is landlord-only
  if (role !== "LANDLORD") {
    throw new AppError(
      403,
      "Public registration is for landlords only. Tenants are invited by their landlord.",
      "TENANT_SELF_REGISTER_FORBIDDEN",
    );
  }
  if (!fullName || fullName.trim()?.length < 2) {
    throw new AppError(400, "fullName must be at least 2 characters");
  }
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    throw new AppError(400, "A valid email is required");
  }
  if (!password || password?.length < 6) {
    throw new AppError(400, "password must be at least 6 characters");
  }
  if (phone !== null && !/^\+?\d{9,15}$/.test(String(phone))) {
    throw new AppError(400, "phone must be 9–15 digits, optional leading +");
  }

  const normalizedEmail = email.toLowerCase().trim();
  const [existing] = await query(`SELECT user_id FROM users WHERE email = ?`, [
    normalizedEmail,
  ]);
  if (existing?.length)
    throw new AppError(409, "Email already registered", "EMAIL_EXISTS");

  const passwordHash = await hashPassword(password);

  const [result] = await query(
    `INSERT INTO users (full_name, email, phone, password_hash, role, account_status)
     VALUES (?, ?, ?, ?, 'LANDLORD', 'ACTIVE')`,
    [fullName.trim(), normalizedEmail, phone, passwordHash],
  );

  const userId = result.insertId;
  const accessToken = signAccess({ sub: userId, role: "LANDLORD" });
  const refreshToken = signRefresh({ sub: userId, role: "LANDLORD" });

  await log(userId, "REGISTER_LANDLORD", "users", userId, null);

  res.status(201).json({
    data: {
      userId,
      fullName: fullName.trim(),
      email: normalizedEmail,
      phone,
      role: "LANDLORD",
      accountStatus: "ACTIVE",
    },
    accessToken,
    refreshToken,
  });
});

/* ================================================================ */
/* POST /api/v1/auth/login                                          */
/* ================================================================ */
export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password)
    throw new AppError(400, "email and password are required");

  const [rows] = await query(
    `SELECT user_id, full_name, email, phone, password_hash, role, account_status, landlord_id
       FROM users WHERE email = ? AND deleted_at IS NULL LIMIT 1`,
    [email.toLowerCase().trim()],
  );
  const user = rows[0];

  if (!user) throw new AppError(401, "Invalid email or password");

  if (user.account_status === "INVITED") {
    throw new AppError(
      403,
      "Account setup not completed. Check your email for the invitation link.",
      "ACCOUNT_INVITED",
    );
  }
  if (user.account_status !== "ACTIVE") {
    throw new AppError(403, "Account is inactive", "ACCOUNT_INACTIVE");
  }

  const ok = await comparePassword(password, user.password_hash);
  if (!ok) throw new AppError(401, "Invalid email or password");

  const accessToken = signAccess({ sub: user.user_id, role: user.role });
  const refreshToken = signRefresh({ sub: user.user_id, role: user.role });

  await log(user.user_id, "LOGIN", "users", user.user_id, null);

  res.json({
    data: {
      userId: user.user_id,
      fullName: user.full_name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      accountStatus: user.account_status,
      landlordId: user.landlord_id,
    },
    accessToken,
    refreshToken,
  });
});

/* ================================================================ */
/* POST /api/v1/auth/accept-invite      — PUBLIC                    */
/* body: { token, password }                                        */
/* ================================================================ */
export const acceptInvite = asyncHandler(async (req, res) => {
  const { token, password } = req.body;
  const user = await acceptInviteSvc(token, password);

  const accessToken = signAccess({ sub: user.user_id, role: user.role });
  const refreshToken = signRefresh({ sub: user.user_id, role: user.role });

  await log(user.user_id, "ACCEPT_INVITE", "users", user.user_id, null);

  res.json({
    data: {
      userId: user.user_id,
      fullName: user.full_name,
      email: user.email,
      role: user.role,
      accountStatus: "ACTIVE",
    },
    accessToken,
    refreshToken,
  });
});

/* ================================================================ */
/* POST /api/v1/auth/refresh                                        */
/* ================================================================ */
export const refresh = asyncHandler(async (req, res) => {
  const { refreshToken } = req.body;
  if (!refreshToken) throw new AppError(400, "refreshToken is required");

  let payload;
  try {
    payload = verifyRefresh(refreshToken);
  } catch {
    throw new AppError(401, "Invalid or expired refresh token");
  }

  const [rows] = await query(
    `SELECT user_id, role, account_status FROM users
      WHERE user_id = ? AND deleted_at IS NULL LIMIT 1`,
    [payload.sub],
  );
  const user = rows[0];

  if (!user || user.account_status !== "ACTIVE") {
    throw new AppError(401, "User no longer valid");
  }

  res.json({ accessToken: signAccess({ sub: user.user_id, role: user.role }) });
});

/* ================================================================ */
/* GET /api/v1/auth/me                                              */
/* ================================================================ */
// authController.me — add assignment join for TENANT
export const me = asyncHandler(async (req, res) => {
  const [rows] = await query(
    `SELECT u.user_id AS userId, u.full_name AS fullName, u.email, u.phone, u.role,
            u.account_status AS accountStatus, u.landlord_id AS landlordId,
            u.created_at AS createdAt,
            tua.assignment_id AS assignmentId,
            tua.unit_id AS assignedUnitId,
            un.unit_number AS assignedUnitNumber,
            un.unit_name AS assignedUnitName,
            pr.property_name AS assignedPropertyName
       FROM users u
       LEFT JOIN tenant_unit_assignments tua
              ON tua.tenant_id = u.user_id AND tua.is_active = 1
       LEFT JOIN units un ON un.unit_id = tua.unit_id
       LEFT JOIN properties pr ON pr.property_id = un.property_id
      WHERE u.user_id = ? AND u.deleted_at IS NULL LIMIT 1`,
    [req.user.userId],
  );
  const user = rows[0];
  if (!user) throw new AppError(404, "User not found");
  res.json({ data: user });
});
// export const me = asyncHandler(async (req, res) => {
//   const [rows] = await query(
//     `SELECT user_id AS userId, full_name AS fullName, email, phone, role,
//             account_status AS accountStatus, landlord_id AS landlordId,
//             created_at AS createdAt
//        FROM users WHERE user_id = ? AND deleted_at IS NULL LIMIT 1`,
//     [req.user.userId],
//   );
//   const user = rows[0];

//   if (!user) throw new AppError(404, "User not found");
//   res.json({ data: user });
// });

/* ================================================================ */
/* POST /api/v1/auth/logout                                         */
/* ================================================================ */
export const logout = asyncHandler(async (_req, res) => res.status(204).send());
