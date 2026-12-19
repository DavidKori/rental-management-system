import { useCallback, useEffect, useMemo, useState } from "react";
import DashboardShell from "../../components/DashboardShell.jsx";
import DataTable from "../../components/DataTable.jsx";
import SearchBar from "../../components/SearchBar.jsx";
import Modal from "../../components/Modal.jsx";
import Icon from "../../components/Icon.jsx";
import Notification from "../../components/Notification.jsx";
import StatusBadge from "../../components/StatusBadge.jsx";
import LoadingIndicator from "../../components/LoadingIndicator.jsx";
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

const FILTERS = [
  "SUBMITTED",
  "IN_PROGRESS",
  "COMPLETED",
  "REJECTED",
  "LOW",
  "MEDIUM",
  "HIGH",
];

export default function MaintenanceRequests() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");

  const [assignTarget, setAssignTarget] = useState(null);
  const [completeTarget, setCompleteTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const flash = (msg, type = "info") => {
    setNotice({ msg, type });
    window.setTimeout(() => setNotice(""), 4000);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get(E.maintenance);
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

  /* ---------------- Actions ---------------- */
  const submitAssign = async (event) => {
    event.preventDefault();
    if (!assignTarget) return;
    const fd = new FormData(event.currentTarget);
    const assignedTo = Number(fd.get("assignedTo"));
    if (!Number.isInteger(assignedTo) || assignedTo <= 0) {
      flash("assignedTo must be a valid landlord user id", "error");
      return;
    }
    setSubmitting(true);
    try {
      await api.patch(E.assignMaintenance(assignTarget.maintenanceId), {
        assignedTo,
      });
      setAssignTarget(null);
      flash("Request assigned and moved to in progress.", "success");
      await load();
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const submitComplete = async (event) => {
    event.preventDefault();
    if (!completeTarget) return;
    const fd = new FormData(event.currentTarget);
    const resolutionNotes =
      fd.get("resolutionNotes")?.toString().trim() || null;
    setSubmitting(true);
    try {
      await api.patch(E.completeMaintenance(completeTarget.maintenanceId), {
        resolutionNotes,
      });
      setCompleteTarget(null);
      flash("Request marked as completed.", "success");
      await load();
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const submitReject = async (event) => {
    event.preventDefault();
    if (!rejectTarget) return;
    const fd = new FormData(event.currentTarget);
    const reason = fd.get("reason")?.toString().trim() || null;
    setSubmitting(true);
    try {
      await api.patch(E.rejectMaintenance(rejectTarget.maintenanceId), {
        reason,
      });
      setRejectTarget(null);
      flash("Request rejected.", "success");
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
        r.title,
        r.description,
        r.tenantName,
        r.propertyName,
        r.unitNumber,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase());

      let filterMatch = true;
      if (filter !== "All") {
        if (["LOW", "MEDIUM", "HIGH"].includes(filter)) {
          filterMatch = r.priority === filter;
        } else {
          filterMatch = r.status === filter;
        }
      }
      return searchMatch && filterMatch;
    });
  }, [rows, query, filter]);

  /* ---------------- Columns ---------------- */
  const columns = [
    { key: "maintenanceId", label: "#" },
    { key: "tenantName", label: "Tenant" },
    {
      key: "propertyName",
      label: "Property / Unit",
      render: (r) => `${r.propertyName} · ${r.unitNumber}`,
    },
    {
      key: "title",
      label: "Issue",
      render: (r) => (
        <div>
          <strong>{r.title}</strong>
          {r.description && (
            <div style={{ fontSize: 12, color: "#6b7280" }}>
              {r.description.length > 70
                ? `${r.description.slice(0, 70)}…`
                : r.description}
            </div>
          )}
        </div>
      ),
    },
    {
      key: "priority",
      label: "Priority",
      render: (r) => <StatusBadge status={r.priority} />,
    },
    {
      key: "submittedAt",
      label: "Submitted",
      render: (r) => fmtDate(r.submittedAt),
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
          {r.status === "SUBMITTED" && (
            <>
              <button
                className="button button--quiet"
                onClick={() => setAssignTarget(r)}
              >
                Assign
              </button>
              <button
                className="button button--danger"
                onClick={() => setRejectTarget(r)}
              >
                Reject
              </button>
            </>
          )}
          {r.status === "IN_PROGRESS" && (
            <>
              <button className="button" onClick={() => setCompleteTarget(r)}>
                Complete
              </button>
              <button
                className="button button--danger"
                onClick={() => setRejectTarget(r)}
              >
                Reject
              </button>
            </>
          )}
          {(r.status === "COMPLETED" || r.status === "REJECTED") && (
            <span style={{ color: "#6b7280", fontSize: 12 }}>
              {fmtDate(r.completedAt)}
            </span>
          )}
        </div>
      ),
    },
  ];

  return (
    <DashboardShell title="Maintenance Requests">
      <div className="page-intro">
        <div>
          <h2>Maintenance Requests</h2>
          <p>Review reported issues and monitor their progress.</p>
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
            placeholder="Search requests..."
          />
          <label className="select-filter">
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option>All</option>
              {FILTERS.map((f) => (
                <option key={f}>{f}</option>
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
          <p className="empty-state">
            No maintenance requests match your filters.
          </p>
        )}
      </section>

      {/* ---------- Assign ---------- */}
      <Modal
        open={!!assignTarget}
        title="Assign maintenance request"
        onClose={() => setAssignTarget(null)}
      >
        {assignTarget && (
          <form className="modal-form" onSubmit={submitAssign}>
            <p>
              <strong>{assignTarget.title}</strong> —{" "}
              {assignTarget.propertyName} · {assignTarget.unitNumber}
            </p>
            <label>
              <span>Assign to (landlord user id)</span>
              <input
                name="assignedTo"
                type="number"
                min="1"
                required
                placeholder="e.g. 2"
              />
            </label>
            <p className="form-note">
              Backend validates that the assignee is a LANDLORD. Moving to
              IN_PROGRESS.
            </p>
            <div className="modal__actions">
              <button
                type="button"
                className="button button--quiet"
                onClick={() => setAssignTarget(null)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button className="button" type="submit" disabled={submitting}>
                {submitting ? "Assigning..." : "Assign"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* ---------- Complete ---------- */}
      <Modal
        open={!!completeTarget}
        title="Complete maintenance request"
        onClose={() => setCompleteTarget(null)}
      >
        {completeTarget && (
          <form className="modal-form" onSubmit={submitComplete}>
            <p>
              Mark <strong>{completeTarget.title}</strong> as completed?
            </p>
            <label>
              <span>Resolution notes (optional)</span>
              <textarea name="resolutionNotes" rows="4" />
            </label>
            <div className="modal__actions">
              <button
                type="button"
                className="button button--quiet"
                onClick={() => setCompleteTarget(null)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button className="button" type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Mark completed"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* ---------- Reject ---------- */}
      <Modal
        open={!!rejectTarget}
        title="Reject maintenance request"
        onClose={() => setRejectTarget(null)}
      >
        {rejectTarget && (
          <form className="modal-form" onSubmit={submitReject}>
            <p>
              Reject <strong>{rejectTarget.title}</strong>? Tenant will be
              notified.
            </p>
            <label>
              <span>Reason (optional)</span>
              <textarea name="reason" rows="3" />
            </label>
            <div className="modal__actions">
              <button
                type="button"
                className="button button--quiet"
                onClick={() => setRejectTarget(null)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button
                className="button button--danger"
                type="submit"
                disabled={submitting}
              >
                {submitting ? "Rejecting..." : "Reject"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </DashboardShell>
  );
}
