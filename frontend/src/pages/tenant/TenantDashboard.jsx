import { useCallback, useEffect, useMemo, useState } from "react";
import DashboardShell from "../../components/DashboardShell.jsx";
import StatisticsCard from "../../components/StatisticsCard.jsx";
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
        month: "short",
        year: "numeric",
      });
};

const fmtKES = (v) =>
  `KES ${Number(v || 0).toLocaleString("en-KE", {
    maximumFractionDigits: 0,
  })}`;

const fmtMonth = (v) => {
  if (!v) return "—";
  const d = new Date(String(v).replace(" ", "T"));
  return isNaN(d)
    ? v
    : d.toLocaleDateString("en-KE", { month: "long", year: "numeric" });
};

export default function TenantDashboard() {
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

  const stats = useMemo(() => {
    if (!dashboard) return [];
    const lease = dashboard.lease;
    const outstanding = Number(dashboard.balance?.outstanding || 0);
    const nextCharge = dashboard.balance?.charges?.[0] || null;

    if (!lease) {
      return [
        {
          icon: "building",
          label: "Current property",
          value: "—",
          note: "No active lease",
        },
        {
          icon: "home",
          label: "Rental unit",
          value: "—",
          note: "—",
          tone: "blue",
        },
        {
          icon: "wallet",
          label: "Monthly rent",
          value: "—",
          note: "—",
          tone: "purple",
        },
        {
          icon: "calendar",
          label: "Next rent due",
          value: "—",
          note: "—",
          tone: "amber",
        },
        {
          icon: "check",
          label: "Payment status",
          value: "—",
          note: "—",
        },
        {
          icon: "file",
          label: "Lease status",
          value: "—",
          note: "—",
          tone: "blue",
        },
      ];
    }

    return [
      {
        icon: "building",
        label: "Current property",
        value: lease.propertyName,
        note: lease.unitName || "—",
      },
      {
        icon: "home",
        label: "Rental unit",
        value: lease.unitNumber,
        note: lease.unitName || "—",
        tone: "blue",
      },
      {
        icon: "wallet",
        label: "Monthly rent",
        value: fmtKES(lease.monthlyRent),
        note: "Due monthly",
        tone: "purple",
      },
      {
        icon: "calendar",
        label: "Next rent due",
        value: nextCharge ? fmtDate(nextCharge.dueDate) : "—",
        note: nextCharge
          ? `Outstanding ${fmtKES(outstanding)}`
          : "No outstanding rent",
        tone: "amber",
      },
      {
        icon: "check",
        label: "Payment status",
        value: outstanding > 0 ? "Outstanding" : "Up to date",
        note: `Paid this month ${fmtKES(dashboard.payments?.paidThisMonth)}`,
      },
      {
        icon: "file",
        label: "Lease status",
        value: lease.leaseStatus,
        note: `Ends ${fmtDate(lease.endDate)}`,
        tone: "blue",
      },
    ];
  }, [dashboard]);

  const activity = useMemo(() => {
    if (!dashboard) return [];
    const items = [];
    const lp = dashboard.payments?.lastPayment;
    if (lp) {
      items.push({
        icon: "check",
        title: "Rent payment confirmed",
        detail: `${fmtKES(lp.amount)} · ${fmtMonth(lp.paidAt)}`,
      });
    }
    (dashboard.maintenance?.items || []).slice(0, 2).forEach((m) => {
      items.push({
        icon: "tool",
        title: m.title,
        detail: `#${m.maintenanceId} · ${m.status.replaceAll("_", " ")}`,
      });
    });
    return items;
  }, [dashboard]);

  const lease = dashboard?.lease;
  const outstanding = Number(dashboard?.balance?.outstanding || 0);
  const nextCharge = dashboard?.balance?.charges?.[0] || null;

  return (
    <DashboardShell title="Dashboard">
      <div className="page-intro">
        <div>
          <h2>Tenant dashboard</h2>
          <p>
            View your tenancy details, monitor rent payments, and manage
            maintenance requests.
          </p>
        </div>
      </div>

      {error && <div className="form-error">{error}</div>}

      {loading ? (
        <LoadingIndicator label="Loading dashboard..." />
      ) : !dashboard ? (
        <div className="empty">
          <strong>No dashboard data</strong>
          <p>We couldn't load your dashboard. Try again shortly.</p>
        </div>
      ) : (
        <>
          <div className="stats-grid">
            {stats.map((stat) => (
              <StatisticsCard key={stat.label} {...stat} />
            ))}
          </div>

          <div className="dashboard-panels">
            <section className="panel">
              <header>
                <div>
                  <h3>Current tenancy</h3>
                  <p>Your rental at a glance</p>
                </div>
                <a href="/tenant/tenancy">View details</a>
              </header>

              {lease ? (
                <div className="tenancy-summary">
                  <span className="tenancy-summary__icon">
                    <Icon name="building" size={28} />
                  </span>
                  <div>
                    <h4>{lease.propertyName}</h4>
                    <p>
                      Unit {lease.unitNumber}
                      {lease.unitName ? ` · ${lease.unitName}` : ""}
                    </p>
                    <dl>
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
                    </dl>
                  </div>
                </div>
              ) : (
                <div className="empty">
                  <strong>No active lease</strong>
                  <p>
                    {dashboard.message || "You don't have an active lease yet."}
                  </p>
                </div>
              )}
            </section>

            <section className="panel">
              <header>
                <div>
                  <h3>Latest activity</h3>
                  <p>Payment and maintenance updates</p>
                </div>
              </header>
              {activity.length ? (
                <div className="activity-list">
                  {activity.map((a, i) => (
                    <div key={i}>
                      <span>
                        <Icon name={a.icon} />
                      </span>
                      <p>
                        <strong>{a.title}</strong>
                        <small>{a.detail}</small>
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty">
                  <strong>No recent activity</strong>
                  <p>Payments and maintenance updates will appear here.</p>
                </div>
              )}
            </section>
          </div>

          {outstanding > 0 && (
            <section className="panel" style={{ marginTop: 18 }}>
              <header>
                <div>
                  <h3>Outstanding rent</h3>
                  <p>
                    {fmtKES(outstanding)} due across{" "}
                    {dashboard.balance.charges.length} charge
                    {dashboard.balance.charges.length === 1 ? "" : "s"}
                  </p>
                </div>
                <a href="/tenant/payments">View payments</a>
              </header>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Period</th>
                      <th>Due date</th>
                      <th>Amount</th>
                      <th>Paid</th>
                      <th>Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dashboard.balance.charges.map((c) => (
                      <tr key={c.chargeId}>
                        <td>
                          {fmtDate(c.periodStart)} – {fmtDate(c.periodEnd)}
                        </td>
                        <td>{fmtDate(c.dueDate)}</td>
                        <td>{fmtKES(c.amount)}</td>
                        <td>{fmtKES(c.allocated)}</td>
                        <td>
                          <StatusBadge
                            status={
                              nextCharge && c.chargeId === nextCharge.chargeId
                                ? "Overdue"
                                : "Pending"
                            }
                          />
                          <span style={{ marginLeft: 8 }}>
                            {fmtKES(c.balance)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </DashboardShell>
  );
}
