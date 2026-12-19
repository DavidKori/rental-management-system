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

const STATUS_FILTERS = ["SUBMITTED", "IN_PROGRESS", "COMPLETED", "REJECTED"];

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

export default function TenantMaintenance() {
  const [rows, setRows] = useState([]);
  const [lease, setLease] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState({ msg: "", type: "info" });
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const flash = (msg, type = "info") => {
    setNotice({ msg, type });
    window.setTimeout(() => setNotice({ msg: "", type: "info" }), 4500);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [maintRes, dashRes] = await Promise.all([
        api.get(E.maintenance),
        api.get(E.dashboard),
      ]);
      setRows(maintRes.data || []);
      setLease(dashRes.data?.lease || null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const hasActiveLease = !!lease;

  const visible = useMemo(() => {
    return rows.filter((r) => {
      const searchMatch = [r.title, r.description, String(r.maintenanceId)]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase());
      const statusMatch = statusFilter === "All" || r.status === statusFilter;
      return searchMatch && statusMatch;
    });
  }, [rows, query, statusFilter]);

  const submitRequest = async (event) => {
    event.preventDefault();
    if (!hasActiveLease) {
      flash("You need an active lease to file a request.", "error");
      return;
    }
    const fd = new FormData(event.currentTarget);
    const payload = {
      title: fd.get("title")?.toString().trim(),
      description: fd.get("description")?.toString().trim(),
      priority: fd.get("priority")?.toString() || "MEDIUM",
      // unitId intentionally NOT sent — backend derives it from the active lease.
    };
    setSubmitting(true);
    try {
      await api.post(E.maintenance, payload);
      setCreateOpen(false);
      flash("Maintenance request submitted.", "success");
      await load();
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const columns = [
    { key: "maintenanceId", label: "Request ID" },
    {
      key: "title",
      label: "Issue",
      render: (r) => (
        <div>
          <strong>{r.title}</strong>
          <div style={{ fontSize: 12, color: "#6b7280" }}>{r.description}</div>
        </div>
      ),
    },
    {
      key: "unitNumber",
      label: "Unit",
      render: (r) =>
        r.unitNumber ? `${r.propertyName || "—"} · ${r.unitNumber}` : "—",
    },
    {
      key: "submittedAt",
      label: "Submitted",
      render: (r) => fmtDate(r.submittedAt),
    },
    {
      key: "priority",
      label: "Priority",
      render: (r) => <StatusBadge status={r.priority} />,
    },
    {
      key: "status",
      label: "Status",
      render: (r) => <StatusBadge status={r.status} />,
    },
  ];

  return (
    <DashboardShell title="Maintenance Requests">
      <div className="page-intro">
        <div>
          <h2>Maintenance requests</h2>
          <p>Report an issue in your unit and follow its progress.</p>
        </div>
        <button
          className="button"
          onClick={() => setCreateOpen(true)}
          disabled={!hasActiveLease}
          title={
            hasActiveLease
              ? undefined
              : "You need an active lease to file a maintenance request."
          }
        >
          <Icon name="plus" size={18} /> Submit request
        </button>
      </div>

      <Notification type={notice.type} message={notice.msg} />

      {error && <div className="form-error">{error}</div>}

      {!loading && !hasActiveLease && (
        <div className="notification notification--info">
          You don't have an active lease yet. Maintenance requests can only be
          filed against a leased unit — once your landlord approves your
          tenancy, this page unlocks.
        </div>
      )}

      <section className="data-card">
        <div className="data-card__toolbar">
          <SearchBar
            value={query}
            onChange={setQuery}
            placeholder="Search maintenance requests..."
          />
          <label className="select-filter">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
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
          <LoadingIndicator label="Loading requests..." />
        ) : visible.length ? (
          <DataTable columns={columns} rows={visible} />
        ) : (
          <div className="empty">
            <strong>No maintenance requests</strong>
            <p>
              {hasActiveLease
                ? 'Click "Submit request" to report an issue in your unit.'
                : "Maintenance requests will appear here once you have an active lease."}
            </p>
          </div>
        )}
      </section>

      <Modal
        open={createOpen}
        title="New maintenance request"
        onClose={() => setCreateOpen(false)}
      >
        {lease && (
          <form className="modal-form" onSubmit={submitRequest}>
            <p className="form-note">
              This request will be filed against{" "}
              <strong>
                {lease.propertyName} · Unit {lease.unitNumber}
                {lease.unitName ? ` (${lease.unitName})` : ""}
              </strong>
              . Your landlord will be notified.
            </p>
            <label>
              <span>Title</span>
              <input name="title" required minLength={3} />
            </label>
            <label>
              <span>Description</span>
              <textarea name="description" rows="4" required minLength={5} />
            </label>
            <label>
              <span>Priority</span>
              <select name="priority" defaultValue="MEDIUM">
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
              </select>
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
                {submitting ? "Submitting..." : "Submit request"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </DashboardShell>
  );
}
