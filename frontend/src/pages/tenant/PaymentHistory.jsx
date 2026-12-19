import { useCallback, useEffect, useState } from "react";
import ManagementPage from "../ManagementPage.jsx";
import LoadingIndicator from "../../components/LoadingIndicator.jsx";
import DashboardShell from "../../components/DashboardShell.jsx";
import { api, apiConfig } from "../../services/api.js";

const E = apiConfig.endpoints;

const fmtDate = (v) => {
  if (!v) return "—";
  const d = new Date(String(v).replace(" ", "T"));
  return isNaN(d)
    ? v
    : d.toLocaleDateString("en-KE", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
};

const fmtKES = (v) =>
  `KES ${Number(v || 0).toLocaleString("en-KE", {
    maximumFractionDigits: 0,
  })}`;

const statusLabel = (s) =>
  s === "CONFIRMED" ? "Paid" : s === "REVERSED" ? "Reversed" : s || "—";

export default function PaymentHistory() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get(E.payments);
      const mapped = (res.data || []).map((p) => ({
        id: p.paymentId,
        reference: p.transactionReference || `#${p.paymentId}`,
        period: fmtDate(p.paymentDate), // backend has no "period" — use payment date
        amount: fmtKES(p.amount),
        date: fmtDate(p.paymentDate),
        method: p.paymentMethod,
        status: statusLabel(p.status),
        // keep raw for debugging / future columns
        raw: p,
      }));
      setRows(mapped);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const columns = [
    { key: "reference", label: "Reference" },
    { key: "period", label: "Payment period" },
    { key: "amount", label: "Amount paid" },
    { key: "date", label: "Payment date" },
    { key: "method", label: "Method" },
    { key: "status", label: "Status" },
  ];

  if (loading) {
    return (
      <DashboardShell title="Payment History">
        <div className="page-intro">
          <div>
            <h2>Payment history</h2>
            <p>Search and review payments recorded against your tenancy.</p>
          </div>
        </div>
        <LoadingIndicator label="Loading payments..." />
      </DashboardShell>
    );
  }

  if (error) {
    return (
      <DashboardShell title="Payment History">
        <div className="page-intro">
          <div>
            <h2>Payment history</h2>
            <p>Search and review payments recorded against your tenancy.</p>
          </div>
        </div>
        <div className="form-error">{error}</div>
      </DashboardShell>
    );
  }

  return (
    <ManagementPage
      title="Payment History"
      description="Search and review payments recorded against your tenancy."
      rows={rows}
      filters={["Paid", "Reversed"]}
      columns={columns}
    />
  );
}
