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

const fmtDateTime = (v) => {
  if (!v) return "—";
  const d = new Date(String(v).replace(" ", "T"));
  return isNaN(d)
    ? v
    : d.toLocaleString("en-KE", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
};

const METHODS = ["CASH", "MPESA", "BANK", "OTHER"];
const STATUSES = ["CONFIRMED", "PENDING", "REVERSED"];

export default function RentPayments() {
  const [rows, setRows] = useState([]);
  const [leases, setLeases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [methodFilter, setMethodFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");

  const [createOpen, setCreateOpen] = useState(false);
  const [detailId, setDetailId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [allocateTarget, setAllocateTarget] = useState(null);
  const [reverseTarget, setReverseTarget] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const flash = (msg, type = "info") => {
    setNotice({ msg, type });
    window.setTimeout(() => setNotice(""), 4000);
  };

  /* ---------------- Load payments + leases ---------------- */
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [payRes, leaseRes] = await Promise.all([
        api.get(E.payments),
        api.get(`${E.leases}?status=ACTIVE`),
      ]);
      setRows(payRes.data || []);
      setLeases(leaseRes.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /* ---------------- Detail ---------------- */
  const openDetail = async (paymentId) => {
    setDetailId(paymentId);
    setDetail(null);
    setDetailLoading(true);
    try {
      const res = await api.get(E.paymentById(paymentId));
      setDetail(res.data);
    } catch (err) {
      flash(err.message, "error");
      setDetailId(null);
    } finally {
      setDetailLoading(false);
    }
  };

  /* ---------------- Record payment ---------------- */
  const submitCreate = async (event) => {
    event.preventDefault();
    const fd = new FormData(event.currentTarget);
    const payload = {
      leaseId: Number(fd.get("leaseId")),
      amount: Number(fd.get("amount")),
      paymentMethod: fd.get("paymentMethod")?.toString(),
      transactionReference:
        fd.get("transactionReference")?.toString().trim() || null,
      paymentDate: fd.get("paymentDate")?.toString() || null,
      notes: fd.get("notes")?.toString().trim() || null,
      autoAllocate: fd.get("autoAllocate") === "on",
    };
    setSubmitting(true);
    try {
      const res = await api.post(E.payments, payload);
      setCreateOpen(false);
      const alloc = res.data.allocatedAmount ?? 0;
      const unalloc = res.data.unallocatedAmount ?? 0;
      flash(
        `Payment recorded. Allocated ${KES(alloc)}${unalloc > 0 ? `, unallocated ${KES(unalloc)}` : ""}.`,
        "success",
      );
      await load();
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------------- Allocate ---------------- */
  const submitAllocate = async (event) => {
    event.preventDefault();
    if (!allocateTarget) return;
    const fd = new FormData(event.currentTarget);
    const chargeId = Number(fd.get("chargeId"));
    const amount = Number(fd.get("amount"));
    if (!Number.isInteger(chargeId) || chargeId <= 0) {
      flash("chargeId must be a valid positive integer", "error");
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      flash("amount must be a positive number", "error");
      return;
    }
    setSubmitting(true);
    try {
      await api.post(E.allocatePayment(allocateTarget.paymentId), {
        allocations: [{ chargeId, amount }],
      });
      setAllocateTarget(null);
      flash("Allocation created.", "success");
      await load();
      if (detailId) await openDetail(detailId);
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------------- Reverse ---------------- */
  const submitReverse = async (event) => {
    event.preventDefault();
    if (!reverseTarget) return;
    const fd = new FormData(event.currentTarget);
    const reason = fd.get("reason")?.toString().trim() || null;
    setSubmitting(true);
    try {
      await api.post(E.reversePayment(reverseTarget.paymentId), { reason });
      setReverseTarget(null);
      if (detailId === reverseTarget.paymentId) setDetailId(null);
      flash("Payment reversed.", "success");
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
        r.transactionReference,
        String(r.paymentId),
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase());
      const methodMatch =
        methodFilter === "All" || r.paymentMethod === methodFilter;
      const statusMatch = statusFilter === "All" || r.status === statusFilter;
      return searchMatch && methodMatch && statusMatch;
    });
  }, [rows, query, methodFilter, statusFilter]);

  /* ---------------- Columns ---------------- */
  const columns = [
    { key: "paymentId", label: "#" },
    { key: "tenantName", label: "Tenant" },
    {
      key: "propertyName",
      label: "Property / Unit",
      render: (r) => `${r.propertyName} · ${r.unitNumber}`,
    },
    {
      key: "amount",
      label: "Amount",
      render: (r) => KES(r.amount),
    },
    {
      key: "allocatedAmount",
      label: "Allocated",
      render: (r) => {
        const unalloc = Number(r.unallocatedAmount || 0);
        return (
          <div>
            {KES(r.allocatedAmount)}
            {unalloc > 0 && (
              <div style={{ fontSize: 11, color: "#b45309" }}>
                {KES(unalloc)} unallocated
              </div>
            )}
          </div>
        );
      },
    },
    { key: "paymentMethod", label: "Method" },
    {
      key: "transactionReference",
      label: "Reference",
      render: (r) => r.transactionReference || "—",
    },
    {
      key: "paymentDate",
      label: "Date",
      render: (r) => fmtDateTime(r.paymentDate),
    },
    {
      key: "status",
      label: "Status",
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: "action",
      label: "Actions",
      render: (r) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button
            className="button button--quiet"
            onClick={() => openDetail(r.paymentId)}
          >
            View
          </button>
          {r.status === "CONFIRMED" && Number(r.unallocatedAmount || 0) > 0 && (
            <button className="button" onClick={() => setAllocateTarget(r)}>
              Allocate
            </button>
          )}
          {r.status === "CONFIRMED" && (
            <button
              className="button button--danger"
              onClick={() => setReverseTarget(r)}
            >
              Reverse
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <DashboardShell title="Rent Payments">
      <div className="page-intro">
        <div>
          <h2>Rent Payments</h2>
          <p>Record and monitor monthly rent across your properties.</p>
        </div>
        <button
          className="button"
          onClick={() => setCreateOpen(true)}
          disabled={!leases.length}
          title={!leases.length ? "No active leases" : ""}
        >
          <Icon name="plus" size={18} /> Record payment
        </button>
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
            placeholder="Search payments..."
          />
          <label className="select-filter">
            <select
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value)}
            >
              <option value="All">All methods</option>
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          <label className="select-filter">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="All">All statuses</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <span className="record-count">
            {visible.length} record{visible.length === 1 ? "" : "s"}
          </span>
        </div>

        {loading ? (
          <LoadingIndicator label="Loading payments..." />
        ) : visible.length ? (
          <DataTable columns={columns} rows={visible} />
        ) : (
          <p className="empty-state">
            No payments yet.{" "}
            {!leases.length
              ? "Create a lease first."
              : 'Click "Record payment" to add one.'}
          </p>
        )}
      </section>

      {/* ---------- Record payment ---------- */}
      <Modal
        open={createOpen}
        title="Record a payment"
        onClose={() => setCreateOpen(false)}
      >
        <form className="modal-form" onSubmit={submitCreate}>
          <label>
            <span>Active lease</span>
            <select name="leaseId" required defaultValue="">
              <option value="" disabled>
                Select a lease
              </option>
              {leases.map((l) => (
                <option key={l.leaseId} value={l.leaseId}>
                  #{l.leaseId} — {l.tenantName} · {l.propertyName} ·{" "}
                  {l.unitNumber}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Amount (KES)</span>
            <input name="amount" type="number" min="1" required />
          </label>
          <label>
            <span>Payment method</span>
            <select name="paymentMethod" required defaultValue="MPESA">
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Transaction reference (optional)</span>
            <input
              name="transactionReference"
              placeholder="MPESA code / bank ref"
            />
          </label>
          <label>
            <span>Payment date (defaults to now)</span>
            <input name="paymentDate" type="datetime-local" />
          </label>
          <label>
            <span>Notes (optional)</span>
            <textarea name="notes" rows="2" />
          </label>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="checkbox" name="autoAllocate" defaultChecked />
            <span>Auto-allocate against oldest outstanding charges</span>
          </label>
          <div className="modal__actions">
            <button
              type="button"
              className="button button--quiet"
              onClick={() => setCreateOpen(false)}
              disabled={submitting}
            >
              Cancel
            </button>
            <button className="button" type="submit" disabled={submitting}>
              {submitting ? "Recording..." : "Record payment"}
            </button>
          </div>
        </form>
      </Modal>

      {/* ---------- Payment detail ---------- */}
      <Modal
        open={!!detailId}
        title={`Payment #${detailId ?? ""}`}
        onClose={() => {
          setDetailId(null);
          setDetail(null);
        }}
      >
        {detailLoading && <LoadingIndicator label="Loading payment..." />}
        {detail && (
          <div className="modal-form">
            <p>
              <strong>{detail.tenantName}</strong> — {detail.propertyName} ·{" "}
              {detail.unitNumber}
            </p>
            <p>
              {KES(detail.amount)} · {detail.paymentMethod} ·{" "}
              <StatusBadge status={detail.status} />
            </p>
            <p>
              Recorded by {detail.recordedByName} on{" "}
              {fmtDateTime(detail.paymentDate)}
              {detail.transactionReference
                ? ` · Ref: ${detail.transactionReference}`
                : ""}
            </p>
            <p>
              Allocated {KES(detail.allocatedAmount)} · Unallocated{" "}
              <strong>{KES(detail.unallocatedAmount)}</strong>
            </p>
            {detail.notes && (
              <p style={{ fontSize: 13, color: "#6b7280" }}>{detail.notes}</p>
            )}
            {detail.allocations?.length > 0 && (
              <div>
                <h4 style={{ marginTop: 12 }}>Allocations</h4>
                <ul style={{ paddingLeft: 18 }}>
                  {detail.allocations.map((a) => (
                    <li key={a.allocationId}>
                      Charge #{a.chargeId} ({a.periodStart} → {a.periodEnd}) —{" "}
                      {KES(a.amountAllocated)}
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

      {/* ---------- Allocate ---------- */}
      <Modal
        open={!!allocateTarget}
        title="Allocate payment"
        onClose={() => setAllocateTarget(null)}
      >
        {allocateTarget && (
          <form className="modal-form" onSubmit={submitAllocate}>
            <p style={{ marginBottom: 8 }}>
              Payment #{allocateTarget.paymentId} —{" "}
              <strong>{KES(allocateTarget.unallocatedAmount)}</strong> still
              unallocated.
            </p>
            <label>
              <span>Charge ID</span>
              <input name="chargeId" type="number" min="1" required />
            </label>
            <label>
              <span>Amount to allocate (KES)</span>
              <input
                name="amount"
                type="number"
                min="1"
                max={allocateTarget.unallocatedAmount}
                required
              />
            </label>
            <p className="form-note">
              Find charge IDs on the rent charges endpoint or in lease detail.
            </p>
            <div className="modal__actions">
              <button
                type="button"
                className="button button--quiet"
                onClick={() => setAllocateTarget(null)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button className="button" type="submit" disabled={submitting}>
                {submitting ? "Allocating..." : "Allocate"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* ---------- Reverse ---------- */}
      <Modal
        open={!!reverseTarget}
        title="Reverse payment"
        onClose={() => setReverseTarget(null)}
      >
        {reverseTarget && (
          <form className="modal-form" onSubmit={submitReverse}>
            <p>
              Reverse payment <strong>#{reverseTarget.paymentId}</strong> of{" "}
              {KES(reverseTarget.amount)}? All allocations will be freed and the
              charge balances will increase again.
            </p>
            <label>
              <span>Reason (optional)</span>
              <textarea name="reason" rows="3" />
            </label>
            <div className="modal__actions">
              <button
                type="button"
                className="button button--quiet"
                onClick={() => setReverseTarget(null)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button
                className="button button--danger"
                type="submit"
                disabled={submitting}
              >
                {submitting ? "Reversing..." : "Reverse payment"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </DashboardShell>
  );
}
