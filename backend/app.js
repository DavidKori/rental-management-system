// app.js
import express from "express";
import cors from "cors";
import { errorHandler } from "./middlewares/errorMiddleware.js";
import { notFound } from "./middlewares/notFoundMiddleware.js";
import { protect } from "./middlewares/authMiddleware.js";
import requestLogger from "./middlewares/requestLogger.js";
const app = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(requestLogger);
import authRoutes from "./routes/authRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import leaseRoutes from "./routes/leaseRoutes.js";

import dashboardRoutes from "./routes/dashboardRoutes.js";
import depositRoutes from "./routes/depositRoutes.js";
import maintenanceRoutes from "./routes/maintenanceRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import paymentRoutes from "./routes/paymentRoutes.js";
import propertyRoutes from "./routes/propertyRoutes.js";
import unitRoutes from "./routes/unitRoutes.js";
import tenancyRequestRoutes from "./routes/tenancyRequestRoutes.js";
import rentChargeRoutes from "./routes/rentChargeRoutes.js";
import auditRoutes from "./routes/auditRoutes.js";
import tenantRoutes from "./routes/tenantRoutes.js";
import mpesaRoutes from "./routes/mpesaRoutes.js";

app.use("/api/v1/tenants", protect, tenantRoutes);
app.use("/api/v1/audit-logs", protect, auditRoutes);
app.use("/api/v1/rent-charges", protect, rentChargeRoutes);
app.use("/api/v1/tenancy-requests", protect, tenancyRequestRoutes);
app.use("/api/v1/units", protect, unitRoutes);
app.use("/api/v1/properties", protect, propertyRoutes);
app.use("/api/v1/leases", protect, leaseRoutes);
app.use("/api/v1/maintenance", protect, maintenanceRoutes);
app.use("/api/v1/notifications", protect, notificationRoutes);

app.use("/api/v1/payments", protect, paymentRoutes);
app.use("/api/v1/deposits", protect, depositRoutes);
app.use("/api/v1/dashboard", protect, dashboardRoutes);
app.use("/api/v1/auth", authRoutes); // public (me is protected internally)
app.use("/api/v1/users", protect, userRoutes);
app.use("/api/v1/mpesa", mpesaRoutes);

app.get("/", (_req, res) => res.json({ ok: true }));
app.get("/health", (_req, res) => res.json({ ok: true }));
app.use(notFound);
app.use(errorHandler);

export default app;
