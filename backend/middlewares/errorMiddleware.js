// middlewares/errorMiddleware.js
import AppError from "../utils/AppError.js";

export function errorHandler(err, req, res, _next) {
  // Known operational error
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: err.code || "ERROR",
      message: err.message,
    });
  }

  // MySQL duplicate-key / constraint errors
  if (err && err.code === "ER_DUP_ENTRY") {
    return res
      .status(409)
      .json({ error: "DUPLICATE", message: "Resource already exists" });
  }
  if (
    err &&
    (err.code === "ER_ROW_IS_REFERENCED_2" ||
      err.code === "ER_NO_REFERENCED_ROW_2")
  ) {
    return res.status(409).json({
      error: "FK_CONSTRAINT",
      message: "Related record constraint failed",
    });
  }

  // Unknown / programmer error
  console.error("[UNHANDLED]", req.method, req.originalUrl, err);
  res.status(500).json({ error: "INTERNAL", message: "Something went wrong" });
}
