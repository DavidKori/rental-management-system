import { Link } from "react-router-dom";
import DashboardShell from "../../components/DashboardShell.jsx";
import StatisticsCard from "../../components/StatisticsCard.jsx";
import DataTable from "../../components/DataTable.jsx";
import StatusBadge from "../../components/StatusBadge.jsx";
import LoadingIndicator from "../../components/LoadingIndicator.jsx";
import { useDashboard } from "../../context/DashboardContext.jsx";

const KES = (n) =>
  `KES ${Number(n || 0).toLocaleString("en-KE", { maximumFractionDigits: 0 })}`;

const fmtDate = (v) => {
  if (!v) return "—";
  const d = new Date(v.replace(" ", "T"));
  return isNaN(d)
    ? v
    : d.toLocaleDateString("en-KE", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
};

export default function LandlordDashboard() {
  const { data, loading, error, refresh } = useDashboard();

  const stats = data
    ? [
        {
          label: "Occupancy",
          value: `${data.occupancyRate}%`,
          detail: `${data.units.OCCUPIED} of ${data.units.total} units occupied`,
          icon: "home",
        },
        {
          label: "Collected this month",
          value: KES(data.money.collectedThisMonth),
          detail: "Rent received",
          icon: "wallet",
        },
        {
          label: "Outstanding",
          value: KES(data.money.outstanding),
          detail: "Unpaid balance on active leases",
          icon: "file",
        },
        {
          label: "Pending requests",
          value: data.people.pendingRequests,
          detail: "Awaiting your review",
          icon: "users",
        },
        {
          label: "Open maintenance",
          value: data.maintenance.open,
          detail: "Submitted or in progress",
          icon: "tool",
        },
        {
          label: "Deposit shortfall",
          value: KES(data.deposits.shortfall),
          detail: "Required vs received",
          icon: "wallet",
        },
      ]
    : [];

  const paymentColumns = [
    { key: "tenantName", label: "Tenant" },
    { key: "unitNumber", label: "Unit" },
    { key: "amount", label: "Amount" },
    { key: "method", label: "Method" },
    { key: "paidAt", label: "Date", render: (r) => fmtDate(r.paidAt) },
  ];

  const paymentRows = (data?.recent?.payments || []).map((p) => ({
    ...p,
    amount: KES(p.amount),
  }));

  const maintenancePreview =
    (data?.maintenance && [
      {
        key: "SUBMITTED",
        label: "Submitted",
        count: data.maintenance.SUBMITTED,
        className: "medium",
      },
      {
        key: "IN_PROGRESS",
        label: "In progress",
        count: data.maintenance.IN_PROGRESS,
        className: "high",
      },
      {
        key: "COMPLETED",
        label: "Completed",
        count: data.maintenance.COMPLETED,
        className: "low",
      },
    ]) ||
    [];

  const pendingRequests = data?.recent?.tenancyRequests || [];

  return (
    <DashboardShell title="Dashboard">
      <div className="page-intro">
        <div>
          <h2>Dashboard overview</h2>
          <p>
            Monitor your rental properties and manage your rental activities.
          </p>
        </div>
        <div>
          <span className="date-chip">
            {new Date().toLocaleDateString("en-KE", {
              month: "long",
              year: "numeric",
            })}
          </span>
          <button
            className="button"
            onClick={refresh}
            disabled={loading}
            style={{ marginLeft: 8 }}
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}

      {loading && !data && <LoadingIndicator label="Loading dashboard..." />}

      {data && (
        <>
          <div className="stats-grid">
            {stats.map((stat) => (
              <StatisticsCard key={stat.label} {...stat} />
            ))}
          </div>

          <div className="dashboard-panels">
            <section className="panel panel--wide">
              <header>
                <div>
                  <h3>Recent rent payments</h3>
                  <p>Latest activity across your properties</p>
                </div>
                <Link to="/landlord/payments">View all</Link>
              </header>
              {paymentRows.length ? (
                <DataTable columns={paymentColumns} rows={paymentRows} />
              ) : (
                <p className="empty-state">No payments recorded yet.</p>
              )}
            </section>

            <section className="panel">
              <header>
                <div>
                  <h3>Maintenance queue</h3>
                  <p>Requests needing attention</p>
                </div>
                <Link to="/landlord/maintenance">View all</Link>
              </header>
              <div className="request-list">
                {maintenancePreview.map((item) => (
                  <article key={item.key}>
                    <span
                      className={`priority-dot priority-dot--${item.className}`}
                    />
                    <div>
                      <strong>{item.label}</strong>
                      <small>
                        {item.count} request{item.count === 1 ? "" : "s"}
                      </small>
                    </div>
                    <StatusBadge status={item.key} />
                  </article>
                ))}
              </div>
            </section>
          </div>

          <section className="panel" style={{ marginTop: 24 }}>
            <header>
              <div>
                <h3>Pending tenancy requests</h3>
                <p>Tenants waiting for your decision</p>
              </div>
              <Link to="/landlord/tenants">Manage tenants</Link>
            </header>
            {pendingRequests.length ? (
              <div className="request-list">
                {pendingRequests.map((r) => (
                  <article key={r.requestId}>
                    <div>
                      <strong>{r.tenantName}</strong>
                      <small>
                        Unit {r.unitNumber} · requested{" "}
                        {fmtDate(r.requestedStart)}
                      </small>
                    </div>
                    <StatusBadge status={r.status} />
                  </article>
                ))}
              </div>
            ) : (
              <p className="empty-state">No pending requests.</p>
            )}
          </section>
        </>
      )}
    </DashboardShell>
  );
}
