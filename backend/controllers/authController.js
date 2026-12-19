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

  const [user] = await query(
    `SELECT user_id, full_name, email, phone, password_hash, role, account_status, landlord_id
       FROM users WHERE email = ? AND deleted_at IS NULL LIMIT 1`,
    [email.toLowerCase().trim()],
  );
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

  const [user] = await query(
    `SELECT user_id, role, account_status FROM users
      WHERE user_id = ? AND deleted_at IS NULL LIMIT 1`,
    [payload.sub],
  );
  if (!user || user.account_status !== "ACTIVE") {
    throw new AppError(401, "User no longer valid");
  }

  res.json({ accessToken: signAccess({ sub: user.user_id, role: user.role }) });
});

/* ================================================================ */
/* GET /api/v1/auth/me                                              */
/* ================================================================ */
export const me = asyncHandler(async (req, res) => {
  const [user] = await query(
    `SELECT user_id AS userId, full_name AS fullName, email, phone, role,
            account_status AS accountStatus, landlord_id AS landlordId,
            created_at AS createdAt
       FROM users WHERE user_id = ? AND deleted_at IS NULL LIMIT 1`,
    [req.user.userId],
  );
  if (!user) throw new AppError(404, "User not found");
  res.json({ data: user });
});

/* ================================================================ */
/* POST /api/v1/auth/logout                                         */
/* ================================================================ */
export const logout = asyncHandler(async (_req, res) => res.status(204).send());

// import { query } from "../config/db.js";
// import asyncHandler from "../utils/asyncHandler.js";
// import AppError from "../utils/AppError.js";
// import { hashPassword, comparePassword } from "../utils/hash.js";
// import { signAccess, signRefresh, verifyRefresh } from "../utils/jwt.js";
// import { log } from "../services/auditService.js";

// /* -------------------------------------------------------------- */
// /* Helper: Safely extract request body                             */
// /* -------------------------------------------------------------- */
// const getBody = (req) => {
//   if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
//     throw new AppError(400, "Request body must be a valid JSON object");
//   }

//   return req.body;
// };

// const normalizeEmail = (email) => {
//   return typeof email === "string" ? email.trim().toLowerCase() : "";
// };

// const validateEmail = (email) => {
//   return /^\S+@\S+\.\S+$/.test(email);
// };

// /* -------------------------------------------------------------- */
// /* POST /api/v1/auth/register                                      */
// /* -------------------------------------------------------------- */
// export const register = asyncHandler(async (req, res) => {
//   const body = getBody(req);

//   const fullName =
//     typeof body.fullName === "string" ? body.fullName.trim() : "";

//   const email = normalizeEmail(body.email);

//   const password = typeof body.password === "string" ? body.password : "";

//   const phone =
//     body.phone === undefined || body.phone === null || body.phone === ""
//       ? null
//       : String(body.phone).trim();

//   const role =
//     typeof body.role === "string" ? body.role.trim().toUpperCase() : "";

//   // Validate full name
//   if (fullName.length < 2) {
//     throw new AppError(400, "fullName must be at least 2 characters");
//   }

//   if (fullName.length > 150) {
//     throw new AppError(400, "fullName cannot exceed 150 characters");
//   }

//   // Validate email
//   if (!email || !validateEmail(email)) {
//     throw new AppError(400, "A valid email is required");
//   }

//   // Validate password
//   if (password.length < 6) {
//     throw new AppError(400, "password must be at least 6 characters");
//   }

//   // Validate role
//   if (!["TENANT", "LANDLORD"].includes(role)) {
//     throw new AppError(400, "role must be TENANT or LANDLORD");
//   }

//   // Validate phone
//   if (phone !== null && !/^\+?\d{9,15}$/.test(phone)) {
//     throw new AppError(400, "phone must be 9–15 digits, optional leading +");
//   }

//   // Check existing user
//   const [existing] = await query(
//     `SELECT user_id FROM users
//      WHERE email = ?
//      LIMIT 1`,
//     [email],
//   );

//   if (existing.length > 0) {
//     throw new AppError(409, "Email already registered", "EMAIL_EXISTS");
//   }

//   // Hash password
//   const passwordHash = await hashPassword(password);

//   // Create user
//   const [result] = await query(
//     `INSERT INTO users
//       (full_name, email, phone, password_hash, role, account_status)
//      VALUES (?, ?, ?, ?, ?, 'ACTIVE')`,
//     [fullName, email, phone, passwordHash, role],
//   );

//   const userId = result.insertId;

//   // Generate tokens
//   const accessToken = signAccess({
//     sub: userId,
//     role,
//   });

//   const refreshToken = signRefresh({
//     sub: userId,
//     role,
//   });

//   // Audit log
//   await log(userId, "REGISTER", "users", userId, null);

//   return res.status(201).json({
//     message: "Registration successful",
//     data: {
//       userId,
//       fullName,
//       email,
//       phone,
//       role,
//       accountStatus: "ACTIVE",
//     },
//     accessToken,
//     refreshToken,
//   });
// });

// /* -------------------------------------------------------------- */
// /* POST /api/v1/auth/login                                         */
// /* -------------------------------------------------------------- */
// export const login = asyncHandler(async (req, res) => {
//   const body = getBody(req);

//   const email = normalizeEmail(body.email);

//   const password = typeof body.password === "string" ? body.password : "";

//   if (!email || !validateEmail(email)) {
//     throw new AppError(400, "A valid email is required");
//   }

//   if (!password) {
//     throw new AppError(400, "Password is required");
//   }

//   const [user] = await query(
//     `SELECT
//        user_id,
//        full_name,
//        email,
//        phone,
//        password_hash,
//        role,
//        account_status
//      FROM users
//      WHERE email = ?

//      LIMIT 1`,
//     [email],
//   );

//   if (!user) {
//     throw new AppError(401, "Invalid email or password");
//   }

//   const passwordMatch = await comparePassword(password, user.password_hash);

//   if (!passwordMatch) {
//     throw new AppError(401, "Invalid email or password");
//   }

//   if (user.account_status !== "ACTIVE") {
//     throw new AppError(403, "Account is inactive", "ACCOUNT_INACTIVE");
//   }

//   const accessToken = signAccess({
//     sub: user.user_id,
//     role: user.role,
//   });

//   const refreshToken = signRefresh({
//     sub: user.user_id,
//     role: user.role,
//   });

//   await log(user.user_id, "LOGIN", "users", user.user_id, null);

//   return res.status(200).json({
//     message: "Login successful",
//     data: {
//       userId: user.user_id,
//       fullName: user.full_name,
//       email: user.email,
//       phone: user.phone,
//       role: user.role,
//       accountStatus: user.account_status,
//     },
//     accessToken,
//     refreshToken,
//   });
// });

// /* -------------------------------------------------------------- */
// /* POST /api/v1/auth/refresh                                       */
// /* -------------------------------------------------------------- */
// export const refresh = asyncHandler(async (req, res) => {
//   const body = getBody(req);

//   const refreshToken =
//     typeof body.refreshToken === "string" ? body.refreshToken.trim() : "";

//   if (!refreshToken) {
//     throw new AppError(400, "refreshToken is required");
//   }

//   let payload;

//   try {
//     payload = verifyRefresh(refreshToken);
//   } catch {
//     throw new AppError(401, "Invalid or expired refresh token");
//   }

//   if (!payload?.sub) {
//     throw new AppError(401, "Invalid refresh token payload");
//   }

//   const [user] = await query(
//     `SELECT user_id, role, account_status
//      FROM users
//      WHERE user_id = ?
//        AND deleted_at IS NULL
//      LIMIT 1`,
//     [payload.sub],
//   );

//   if (!user || user.account_status !== "ACTIVE") {
//     throw new AppError(401, "User no longer valid");
//   }

//   const accessToken = signAccess({
//     sub: user.user_id,
//     role: user.role,
//   });

//   return res.status(200).json({
//     message: "Token refreshed successfully",
//     accessToken,
//   });
// });

// /* -------------------------------------------------------------- */
// /* GET /api/v1/auth/me                                             */
// /* -------------------------------------------------------------- */
// export const me = asyncHandler(async (req, res) => {
//   if (!req.user?.userId) {
//     throw new AppError(401, "Authentication required");
//   }

//   const [user] = await query(
//     `SELECT
//        user_id AS userId,
//        full_name AS fullName,
//        email,
//        phone,
//        role,
//        account_status AS accountStatus,
//        landlord_id AS landlordId,
//        created_at AS createdAt
//      FROM users
//      WHERE user_id = ?
//        AND deleted_at IS NULL
//      LIMIT 1`,
//     [req.user.userId],
//   );

//   if (!user) {
//     throw new AppError(404, "User not found");
//   }

//   return res.status(200).json({
//     data: user,
//   });
// });

// /* -------------------------------------------------------------- */
// /* POST /api/v1/auth/logout                                        */
// /* -------------------------------------------------------------- */
// export const logout = asyncHandler(async (_req, res) => {
//   return res.status(204).send();
// });
