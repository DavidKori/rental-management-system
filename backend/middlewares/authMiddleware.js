// middlewares/authMiddleware.js
import { verifyAccess } from "../utils/jwt.js";
import AppError from "../utils/AppError.js";

export function protect(req, _res, next) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    return next(new AppError(401, "Missing or invalid Authorization header"));
  }
  try {
    const payload = verifyAccess(header.slice(7));
    req.user = { userId: payload.sub, role: payload.role };
    next();
  } catch {
    next(new AppError(401, "Invalid or expired token"));
  }
}
