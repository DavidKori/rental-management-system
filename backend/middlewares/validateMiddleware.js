// middlewares/validateMiddleware.js
import AppError from "../utils/AppError.js";

/**
 * validate({
 *   body: (b) => errors array | null,
 *   query: (q) => errors array | null,
 *   params: (p) => errors array | null,
 * })
 * Returns a middleware that 400s if any schema returns a non-empty error array.
 */
export function validate(schemas) {
  return (req, _res, next) => {
    const errors = [];
    for (const source of ["body", "query", "params"]) {
      const fn = schemas[source];
      if (!fn) continue;
      const result = fn(req[source] || {});
      if (Array.isArray(result) && result.length) {
        errors.push(...result.map((m) => `${source}: ${m}`));
      }
    }
    if (errors.length) return next(new AppError(400, errors.join("; ")));
    next();
  };
}
