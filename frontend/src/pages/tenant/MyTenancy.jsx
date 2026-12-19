import { useCallback, useEffect, useState } from "react";
import DashboardShell from "../../components/DashboardShell.jsx";
import StatusBadge from "../../components/StatusBadge.jsx";
import LoadingIndicator from "../../components/LoadingIndicator.jsx";
import Icon from "../../components/Icon.jsx";
import { api, apiConfig } from "../../services/api.js";

const E = apiConfig.endpoints;

const fmtKES = (v) =>
  `KES ${Number(v || 0).toLocaleString("en-KE", {
    maximumFractionDigits: 0,
  })}`;

export default function MyTenancy() {
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get(E.dashboard);
      setDashboard(res.data || null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const lease = dashboard?.lease;

  return (
    <DashboardShell title="My Tenancy">
      <div className="page-intro">
        <div>
          <h2>My tenancy</h2>
          <p>Information about your current rental home.</p>
        </div>
      </div>

      {error && <div className="form-error">{error}</div>}

      {loading ? (
        <LoadingIndicator label="Loading tenancy..." />
      ) : !lease ? (
        <section className="detail-card">
          <div className="empty">
            <strong>No active lease</strong>
            <p>
              {dashboard?.message ||
                "You don't have an active lease yet. Once your landlord approves your tenancy request, your lease details will appear here."}
            </p>
          </div>
        </section>
      ) : (
        <section className="detail-card">
          <div className="detail-card__hero">
            <span>
              <Icon name="building" size={30} />
            </span>
            <div>
              <small>Current property</small>
              <h2>{lease.propertyName}</h2>
              <p>{lease.unitName || "—"}</p>
            </div>
            <StatusBadge status={lease.leaseStatus} />
          </div>
          <dl className="detail-grid">
            <div>
              <dt>Property name</dt>
              <dd>{lease.propertyName}</dd>
            </div>
            <div>
              <dt>Unit number</dt>
              <dd>{lease.unitNumber}</dd>
            </div>
            <div>
              <dt>Unit type</dt>
              <dd>{lease.unitName || "—"}</dd>
            </div>
            <div>
              <dt>Monthly rent</dt>
              <dd>{fmtKES(lease.monthlyRent)}</dd>
            </div>
            <div>
              <dt>Tenancy status</dt>
              <dd>
                <StatusBadge status={lease.leaseStatus} />
              </dd>
            </div>
            <div>
              <dt>Managed by</dt>
              <dd>{lease.landlordName || "—"}</dd>
            </div>
          </dl>
        </section>
      )}
    </DashboardShell>
  );
}
