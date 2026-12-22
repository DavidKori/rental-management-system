import { useCallback, useEffect, useMemo, useState } from "react";
import DashboardShell from "../../components/DashboardShell.jsx";
import DataTable from "../../components/DataTable.jsx";
import SearchBar from "../../components/SearchBar.jsx";
import Modal from "../../components/Modal.jsx";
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

const fmtKES = (v) =>
  `KES ${Number(v || 0).toLocaleString("en-KE", { maximumFractionDigits: 0 })}`;

const todayISO = () => new Date().toISOString().slice(0, 10);

export default function AvailableUnits() {
  const [units, setUnits] = useState([]);
  const [requests, setRequests] = useState([]);
  const [me, setMe] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState({ msg: "", type: "info" });
  const [query, setQuery] = useState("");
  const [requestTarget, setRequestTarget] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const flash = (msg, type = "info") => {
    setNotice({ msg, type });
    window.setTimeout(() => setNotice({ msg: "", type: "info" }), 4500);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [unitsRes, requestsRes, meRes] = await Promise.all([
        api.get(E.availableUnits),
        api.get(E.tenancyRequests),
        api.get(E.me),
      ]);
      setUnits(unitsRes.data || []);
      setRequests(requestsRes.data || []);
      setMe(meRes.data || null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const assignedUnitId = me?.assignedUnitId || null;

  const pendingRequestUnitIds = useMemo(
    () =>
      new Set(
        requests
          .filter((r) => r.requestStatus === "PENDING")
          .map((r) => r.unitId),
      ),
    [requests],
  );

  const visibleUnits = useMemo(() => {
    return units.filter((u) => {
      const searchMatch = [u.unitNumber, u.unitName, u.propertyName]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase());
      return searchMatch;
    });
  }, [units, query]);

  const submitRequest = async (event) => {
    event.preventDefault();
    if (!requestTarget) return;
    const fd = new FormData(event.currentTarget);
    const requestedStartDate = fd.get("requestedStartDate")?.toString();
    if (!requestedStartDate) {
      flash("Requested start date is required.", "error");
      return;
    }
    setSubmitting(true);
    try {
      await api.post(E.tenancyRequests, {
        unitId: requestTarget.unitId,
        requestedStartDate,
      });
      setRequestTarget(null);
      flash(
        "Tenancy request submitted. Your landlord will review it.",
        "success",
      );
      await load();
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const unitColumns = [
    {
      key: "unitNumber",
      label: "Unit",
      render: (u) => (
        <div>
          <strong>{u.unitNumber}</strong>
          {u.unitId === assignedUnitId && (
            <div style={{ fontSize: 11, color: "#15803d", fontWeight: 700 }}>
              Suggested by your landlord
            </div>
          )}
          {u.unitName && (
            <div style={{ fontSize: 12, color: "#6b7280" }}>{u.unitName}</div>
          )}
        </div>
      ),
    },
    { key: "propertyName", label: "Property" },
    { key: "unitType", label: "Type", render: (u) => u.unitType || "—" },
    {
      key: "monthlyRent",
      label: "Monthly rent",
      render: (u) => fmtKES(u.monthlyRent),
    },
    {
      key: "action",
      label: "Action",
      render: (u) =>
        pendingRequestUnitIds.has(u.unitId) ? (
          <span className="status status--pending">Request pending</span>
        ) : (
          <button
            type="button"
            className="button"
            onClick={() => setRequestTarget(u)}
          >
            Request this unit
          </button>
        ),
    },
  ];

  const requestColumns = [
    { key: "requestId", label: "#" },
    {
      key: "unitNumber",
      label: "Unit",
      render: (r) => `${r.propertyName} · ${r.unitNumber}`,
    },
    {
      key: "requestedStartDate",
      label: "Requested start",
      render: (r) => fmtDate(r.requestedStartDate),
    },
    {
      key: "requestStatus",
      label: "Status",
      render: (r) => <StatusBadge status={r.requestStatus} />,
    },
    {
      key: "createdAt",
      label: "Submitted",
      render: (r) => fmtDate(r.createdAt),
    },
    {
      key: "rejectionReason",
      label: "Reason",
      render: (r) => r.rejectionReason || "—",
    },
  ];

  return (
    <DashboardShell title="Available Units">
      <div className="page-intro">
        <div>
          <h2>Available units</h2>
          <p>
            Browse unoccupied units from your landlord and request the one you
            want to rent.
          </p>
        </div>
      </div>

      <Notification type={notice.type} message={notice.msg} />
      {error && <div className="form-error">{error}</div>}

      {loading ? (
        <LoadingIndicator label="Loading available units..." />
      ) : (
        <>
          <section className="data-card">
            <div className="data-card__toolbar">
              <SearchBar
                value={query}
                onChange={setQuery}
                placeholder="Search available units..."
              />
              <span className="record-count">
                {visibleUnits.length} unit
                {visibleUnits.length === 1 ? "" : "s"}
              </span>
            </div>
            {visibleUnits.length ? (
              <DataTable columns={unitColumns} rows={visibleUnits} />
            ) : (
              <div className="empty">
                <strong>No available units</strong>
                <p>
                  Your landlord has no unoccupied units right now. Check back
                  later or contact them directly.
                </p>
              </div>
            )}
          </section>

          <section className="data-card" style={{ marginTop: 20 }}>
            <header className="panel__header" style={{ padding: "16px 20px" }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>My tenancy requests</h3>
              <p style={{ margin: "4px 0 0", fontSize: 12, color: "#6b7280" }}>
                Track the status of requests you've submitted.
              </p>
            </header>
            {requests.length ? (
              <DataTable columns={requestColumns} rows={requests} />
            ) : (
              <div className="empty">
                <strong>No requests yet</strong>
                <p>Request a unit above to get started.</p>
              </div>
            )}
          </section>
        </>
      )}

      {/* ---------- Request unit modal ---------- */}
      <Modal
        open={!!requestTarget}
        title="Request this unit"
        onClose={() => setRequestTarget(null)}
      >
        {requestTarget && (
          <form className="modal-form" onSubmit={submitRequest}>
            <p>
              Request{" "}
              <strong>
                {requestTarget.propertyName} · {requestTarget.unitNumber}
              </strong>
              ?
            </p>
            <p style={{ fontSize: 13, color: "#6b7280" }}>
              Monthly rent: {fmtKES(requestTarget.monthlyRent)}. Your landlord
              will review the request and set the lease end date upon approval.
            </p>
            <label>
              <span>Requested start date</span>
              <input
                name="requestedStartDate"
                type="date"
                min={todayISO()}
                defaultValue={todayISO()}
                required
              />
            </label>
            <div className="modal__actions">
              <button
                type="button"
                className="button button--quiet"
                onClick={() => setRequestTarget(null)}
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
