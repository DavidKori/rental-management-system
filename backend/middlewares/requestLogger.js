const requestLogger = (req, res, next) => {
  const startTime = Date.now();

  // Capture response details when the request finishes
  res.on("finish", () => {
    const duration = Date.now() - startTime;

    const log = {
      method: req.method,
      route: req.originalUrl,
      statusCode: res.statusCode,
      ip: req.ip,
      timestamp: new Date().toISOString(),
      duration: `${duration}ms`,
    };

    console.log("[API REQUEST]", JSON.stringify(log, null, 2));
  });

  next();
};

export default requestLogger;
