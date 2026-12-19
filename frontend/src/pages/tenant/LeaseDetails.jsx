import { useCallback, useEffect, useState } from "react";
import DashboardShell from "../../components/DashboardShell.jsx";
import StatusBadge from "../../components/StatusBadge.jsx";
import LoadingIndicator from "../../components/LoadingIndicator.jsx";
import Icon from "../../components/Icon.jsx";
import { api, apiConfig } from "../../services/api.js";

const E = apiConfig.endpoints;

const fmtDate = (v) => {
  if (!v) return "—";
  const d = new Date(String(v).replace(" ", "T"));
  return isNaN(d)
    ? v
    : d.toLocaleDateString("en-KE", {
        day: "2-digit",
        month: "long",
        year: "numeric",
      });
};

const fmtKES = (v) =>
  `KES ${Number(v || 0).toLocaleString("en-KE", {
    maximumFractionDigits: 0,
  })}`;

export default function LeaseDetails() {
  const [lease, setLease] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      // 1. Which active lease does this tenant have?
      const dash = await api.get(E.dashboard);
      const activeLeaseId = dash.data?.lease?.leaseId;
      if (!activeLeaseId) {
        setLease(null);
        return;
      }
      // 2. Full lease record (adds securityDepositAmount, balance, deposit, recentPayments)
      const detail = await api.get(E.leaseById(activeLeaseId));
      setLease(detail.data || null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <DashboardShell title="Lease Details">
      <div className="page-intro">
        <div>
          <h2>Lease details</h2>
          <p>Review the key terms and dates for your active agreement.</p>
        </div>
      </div>

      {error && <div className="form-error">{error}</div>}

      {loading ? (
        <LoadingIndicator label="Loading lease..." />
      ) : !lease ? (
        <section className="detail-card">
          <div className="empty">
            <strong>No active lease</strong>
            <p>
              You don't have an active lease yet. Once your landlord approves
              your tenancy request, your lease details will appear here.
            </p>
          </div>
        </section>
      ) : (
        <section className="detail-card">
          <div className="detail-card__hero">
            <span>
              <Icon name="file" size={30} />
            </span>
            <div>
              <small>Lease reference</small>
              <h2>Lease #{lease.leaseId}</h2>
              <p>
                {lease.propertyName} · Unit {lease.unitNumber}
              </p>
            </div>
            <StatusBadge status={lease.leaseStatus} />
          </div>
          <dl className="detail-grid">
            <div>
              <dt>Property</dt>
              <dd>{lease.propertyName}</dd>
            </div>
            <div>
              <dt>Rental unit</dt>
              <dd>{lease.unitNumber}</dd>
            </div>
            <div>
              <dt>Lease start date</dt>
              <dd>{fmtDate(lease.startDate)}</dd>
            </div>
            <div>
              <dt>Lease end date</dt>
              <dd>{fmtDate(lease.endDate)}</dd>
            </div>
            <div>
              <dt>Monthly rent</dt>
              <dd>{fmtKES(lease.monthlyRent)}</dd>
            </div>
            <div>
              <dt>Deposit amount</dt>
              <dd>
                {lease.securityDepositAmount != null
                  ? fmtKES(lease.securityDepositAmount)
                  : lease.deposit?.required != null
                    ? fmtKES(lease.deposit.required)
                    : "—"}
              </dd>
            </div>
          </dl>
        </section>
      )}
    </DashboardShell>
  );
}
