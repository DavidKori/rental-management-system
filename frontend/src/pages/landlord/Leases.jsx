import { useCallback, useEffect, useMemo, useState } from "react";
import DashboardShell from "../../components/DashboardShell.jsx";
import DataTable from "../../components/DataTable.jsx";
import SearchBar from "../../components/SearchBar.jsx";
import Modal from "../../components/Modal.jsx";
import Notification from "../../components/Notification.jsx";
import StatusBadge from "../../components/StatusBadge.jsx";
import LoadingIndicator from "../../components/LoadingIndicator.jsx";
import Icon from "../../components/Icon.jsx";
import { api, apiConfig } from "../../services/api.js";

const E = apiConfig.endpoints;

const KES = (n) =>
  `KES ${Number(n || 0).toLocaleString("en-KE", { maximumFractionDigits: 0 })}`;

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

const STATUS_FILTERS = ["ACTIVE", "PENDING", "COMPLETED", "TERMINATED"];

export default function Leases() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");

  const [detailId, setDetailId] = useState(null); // leaseId
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [terminateTarget, setTerminateTarget] = useState(null);
  const [renewTarget, setRenewTarget] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const flash = (msg, type = "info") => {
    setNotice({ msg, type });
    window.setTimeout(() => setNotice(""), 4000);
  };

  /* ---------------- Fetch list ---------------- */
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get(E.leases);
      setRows(res.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /* ---------------- Fetch detail ---------------- */
  const openDetail = async (leaseId) => {
    setDetailId(leaseId);
    setDetail(null);
    setDetailLoading(true);
    try {
      const res = await api.get(E.leaseById(leaseId));
      setDetail(res.data);
    } catch (err) {
      flash(err.message, "error");
      setDetailId(null);
    } finally {
      setDetailLoading(false);
    }
  };

  /* ---------------- Terminate ---------------- */
  const submitTerminate = async (event) => {
    event.preventDefault();
    if (!terminateTarget) return;
    const fd = new FormData(event.currentTarget);
    const reason = fd.get("reason")?.toString().trim() || null;
    setSubmitting(true);
    try {
      await api.patch(E.terminateLease(terminateTarget.leaseId), { reason });
      setTerminateTarget(null);
      if (detailId === terminateTarget.leaseId) setDetailId(null);
      flash("Lease terminated.", "success");
      await load();
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------------- Renew ---------------- */
  const submitRenew = async (event) => {
    event.preventDefault();
    if (!renewTarget) return;
    const fd = new FormData(event.currentTarget);
    const endDate = fd.get("endDate")?.toString();
    const startDateRaw = fd.get("startDate")?.toString();
    const startDate = startDateRaw || undefined; // backend defaults to old.end_date
    const monthlyRentRaw = fd.get("monthlyRent")?.toString();
    const monthlyRent = monthlyRentRaw ? Number(monthlyRentRaw) : undefined;

    if (!endDate) {
      flash("endDate is required", "error");
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post(E.renewLease(renewTarget.leaseId), {
        startDate,
        endDate,
        monthlyRent,
      });
      setRenewTarget(null);
      flash(
        `Lease renewed. New lease #${res.data.newLeaseId} created.`,
        "success",
      );
      await load();
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------------- Filter ---------------- */
  const visible = useMemo(() => {
    return rows.filter((r) => {
      const searchMatch = [
        r.tenantName,
        r.propertyName,
        r.unitNumber,
        r.leaseId,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase());
      const filterMatch = filter === "All" || r.leaseStatus === filter;
      return searchMatch && filterMatch;
    });
  }, [rows, query, filter]);

  /* ---------------- Columns ---------------- */
  const columns = [
    { key: "leaseId", label: "#" },
    { key: "tenantName", label: "Tenant" },
    {
      key: "propertyName",
      label: "Property / Unit",
      render: (r) => `${r.propertyName} · ${r.unitNumber}`,
    },
    { key: "startDate", label: "Start", render: (r) => fmtDate(r.startDate) },
    { key: "endDate", label: "End", render: (r) => fmtDate(r.endDate) },
    { key: "monthlyRent", label: "Rent", render: (r) => KES(r.monthlyRent) },
    {
      key: "securityDepositAmount",
      label: "Deposit",
      render: (r) => KES(r.securityDepositAmount),
    },
    {
      key: "leaseStatus",
      label: "Status",
      render: (r) => <StatusBadge status={r.leaseStatus} />,
    },
    {
      key: "action",
      label: "Actions",
      render: (r) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button
            className="button button--quiet"
            onClick={() => openDetail(r.leaseId)}
          >
            View
          </button>
          {(r.leaseStatus === "ACTIVE" || r.leaseStatus === "PENDING") && (
            <button
              className="button button--danger"
              onClick={() => setTerminateTarget(r)}
            >
              Terminate
            </button>
          )}
          {(r.leaseStatus === "ACTIVE" || r.leaseStatus === "COMPLETED") && (
            <button className="button" onClick={() => setRenewTarget(r)}>
              Renew
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <DashboardShell title="Leases">
      <div className="page-intro">
        <div>
          <h2>Leases</h2>
          <p>Review tenancy agreements, dates, deposits, and status.</p>
        </div>
      </div>

      <Notification
        type={notice.type || "info"}
        message={notice.msg || notice}
      />
      {error && <div className="form-error">{error}</div>}

      <section className="data-card">
        <div className="data-card__toolbar">
          <SearchBar
            value={query}
            onChange={setQuery}
            placeholder="Search leases..."
          />
          <label className="select-filter">
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option>All</option>
              {STATUS_FILTERS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <span className="record-count">
            {visible.length} record{visible.length === 1 ? "" : "s"}
          </span>
        </div>

        {loading ? (
          <LoadingIndicator label="Loading leases..." />
        ) : visible.length ? (
          <DataTable columns={columns} rows={visible} />
        ) : (
          <p className="empty-state">No leases yet.</p>
        )}
      </section>

      {/* ---------- Lease detail ---------- */}
      <Modal
        open={!!detailId}
        title={`Lease #${detailId ?? ""}`}
        onClose={() => {
          setDetailId(null);
          setDetail(null);
        }}
      >
        {detailLoading && <LoadingIndicator label="Loading lease..." />}
        {detail && (
          <div className="modal-form">
            <p>
              <strong>{detail.tenantName}</strong> — {detail.propertyName} ·{" "}
              {detail.unitNumber}
            </p>
            <p>
              Term: {fmtDate(detail.startDate)} → {fmtDate(detail.endDate)} ·{" "}
              <StatusBadge status={detail.leaseStatus} />
            </p>
            <p>Monthly rent: {KES(detail.monthlyRent)}</p>
            {detail.balance && (
              <p>
                Charged {KES(detail.balance.charged)} · Paid{" "}
                {KES(detail.balance.paid)} ·{" "}
                <strong>Outstanding {KES(detail.balance.outstanding)}</strong>
              </p>
            )}
            {detail.deposit && (
              <p>
                Deposit: required {KES(detail.deposit.required)} · received{" "}
                {KES(detail.deposit.received)} · shortfall{" "}
                <strong>{KES(detail.deposit.shortfall)}</strong>
              </p>
            )}
            {detail.recentPayments?.length > 0 && (
              <div>
                <h4 style={{ marginTop: 12 }}>Recent payments</h4>
                <ul style={{ paddingLeft: 18 }}>
                  {detail.recentPayments.map((p) => (
                    <li key={p.paymentId}>
                      {fmtDate(p.paidAt)} — {KES(p.amount)} ({p.method})
                      {p.reference ? ` · ${p.reference}` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="modal__actions">
              <button
                className="button"
                onClick={() => {
                  setDetailId(null);
                  setDetail(null);
                }}
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* ---------- Terminate ---------- */}
      <Modal
        open={!!terminateTarget}
        title="Terminate lease"
        onClose={() => setTerminateTarget(null)}
      >
        {terminateTarget && (
          <form className="modal-form" onSubmit={submitTerminate}>
            <p>
              Terminate lease <strong>#{terminateTarget.leaseId}</strong> for{" "}
              {terminateTarget.tenantName}? This ends the lease today. Refund
              the deposit separately via the deposit module.
            </p>
            <label>
              <span>Reason (optional)</span>
              <textarea name="reason" rows="3" />
            </label>
            <div className="modal__actions">
              <button
                type="button"
                className="button button--quiet"
                onClick={() => setTerminateTarget(null)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button
                className="button button--danger"
                type="submit"
                disabled={submitting}
              >
                {submitting ? "Terminating..." : "Terminate lease"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* ---------- Renew ---------- */}
      <Modal
        open={!!renewTarget}
        title="Renew lease"
        onClose={() => setRenewTarget(null)}
      >
        {renewTarget && (
          <form className="modal-form" onSubmit={submitRenew}>
            <p>
              Create a new lease for <strong>{renewTarget.tenantName}</strong>{" "}
              on {renewTarget.propertyName} · {renewTarget.unitNumber}.
            </p>
            <label>
              <span>Start date (defaults to current end date)</span>
              <input
                type="date"
                name="startDate"
                defaultValue={renewTarget.endDate}
              />
            </label>
            <label>
              <span>End date</span>
              <input type="date" name="endDate" required />
            </label>
            <label>
              <span>
                Monthly rent (leave blank to keep {KES(renewTarget.monthlyRent)}
                )
              </span>
              <input
                type="number"
                name="monthlyRent"
                min="0"
                placeholder={String(renewTarget.monthlyRent)}
              />
            </label>
            <div className="modal__actions">
              <button
                type="button"
                className="button button--quiet"
                onClick={() => setRenewTarget(null)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button className="button" type="submit" disabled={submitting}>
                {submitting ? "Renewing..." : "Create renewal"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </DashboardShell>
  );
}
