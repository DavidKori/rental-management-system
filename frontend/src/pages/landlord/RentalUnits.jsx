import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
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

const STATUS_FILTERS = ["OCCUPIED", "UNOCCUPIED", "UNDER_MAINTENANCE"];
const UNIT_TYPES = [
  "Bedsitter",
  "Studio",
  "1 Bedroom",
  "2 Bedroom",
  "3 Bedroom",
  "Other",
];

export default function RentalUnits() {
  const [searchParams] = useSearchParams();
  const propertyIdFilter = searchParams.get("propertyId");

  const [rows, setRows] = useState([]);
  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");

  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [statusTarget, setStatusTarget] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const flash = (msg, type = "info") => {
    setNotice({ msg, type });
    window.setTimeout(() => setNotice(""), 4000);
  };

  /* ---------------- Load units + properties ---------------- */
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = propertyIdFilter ? `?propertyId=${propertyIdFilter}` : "";
      const [unitsRes, propsRes] = await Promise.all([
        api.get(`${E.units}${qs}`),
        api.get(`${E.properties}?page=1&limit=100`),
      ]);
      setRows(unitsRes.data || []);
      setProperties(propsRes.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [propertyIdFilter]);

  useEffect(() => {
    load();
  }, [load]);

  /* ---------------- Create ---------------- */
  const submitCreate = async (event) => {
    event.preventDefault();
    const fd = new FormData(event.currentTarget);
    const payload = {
      propertyId: Number(fd.get("propertyId")),
      unitNumber: fd.get("unitNumber")?.toString().trim(),
      unitName: fd.get("unitName")?.toString().trim() || null,
      unitType: fd.get("unitType")?.toString() || null,
      monthlyRent: Number(fd.get("monthlyRent")),
      description: fd.get("description")?.toString().trim() || null,
    };
    setSubmitting(true);
    try {
      await api.post(E.units, payload);
      setCreateOpen(false);
      flash("Unit created.", "success");
      await load();
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------------- Edit ---------------- */
  const submitEdit = async (event) => {
    event.preventDefault();
    if (!editTarget) return;
    const fd = new FormData(event.currentTarget);
    const payload = {
      unitNumber: fd.get("unitNumber")?.toString().trim(),
      unitName: fd.get("unitName")?.toString().trim() || null,
      unitType: fd.get("unitType")?.toString() || null,
      monthlyRent: Number(fd.get("monthlyRent")),
      description: fd.get("description")?.toString().trim() || null,
    };
    setSubmitting(true);
    try {
      await api.patch(E.unitById(editTarget.unitId), payload);
      setEditTarget(null);
      flash("Unit updated.", "success");
      await load();
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------------- Delete ---------------- */
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setSubmitting(true);
    try {
      await api.delete(E.unitById(deleteTarget.unitId));
      setDeleteTarget(null);
      flash("Unit deleted.", "success");
      await load();
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------------- Status flip (maintenance only) ---------------- */
  const submitStatus = async (event) => {
    event.preventDefault();
    if (!statusTarget) return;
    const fd = new FormData(event.currentTarget);
    const status = fd.get("status")?.toString();
    setSubmitting(true);
    try {
      await api.patch(E.unitStatus(statusTarget.unitId), { status });
      setStatusTarget(null);
      flash(`Unit status set to ${status}.`, "success");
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
      const searchMatch = [r.unitNumber, r.unitName, r.unitType, r.propertyName]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase());
      const filterMatch = filter === "All" || r.status === filter;
      return searchMatch && filterMatch;
    });
  }, [rows, query, filter]);

  /* ---------------- Columns ---------------- */
  const columns = [
    {
      key: "unitNumber",
      label: "Unit",
      render: (r) => (
        <div>
          <strong>{r.unitNumber}</strong>
          {r.unitName && (
            <div style={{ fontSize: 12, color: "#6b7280" }}>{r.unitName}</div>
          )}
        </div>
      ),
    },
    { key: "propertyName", label: "Property" },
    { key: "unitType", label: "Type", render: (r) => r.unitType || "—" },
    { key: "monthlyRent", label: "Rent", render: (r) => KES(r.monthlyRent) },
    {
      key: "status",
      label: "Occupancy",
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: "action",
      label: "Actions",
      render: (r) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button
            className="button button--quiet"
            onClick={() => setEditTarget(r)}
          >
            Edit
          </button>
          {r.status !== "OCCUPIED" && (
            <button
              className="button button--quiet"
              onClick={() => setStatusTarget(r)}
            >
              Status
            </button>
          )}
          {r.status !== "OCCUPIED" && (
            <button
              className="button button--danger"
              onClick={() => setDeleteTarget(r)}
            >
              Delete
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <DashboardShell title="Rental Units">
      <div className="page-intro">
        <div>
          <h2>Rental Units</h2>
          <p>Track unit details, monthly rent, and current occupancy.</p>
        </div>
        <button
          className="button"
          onClick={() => setCreateOpen(true)}
          disabled={!properties.length}
          title={!properties.length ? "Create a property first" : ""}
        >
          <Icon name="plus" size={18} /> Add unit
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
            placeholder="Search units..."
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
          <LoadingIndicator label="Loading units..." />
        ) : visible.length ? (
          <DataTable columns={columns} rows={visible} />
        ) : (
          <p className="empty-state">
            No units yet.{" "}
            {!properties.length
              ? "Create a property first."
              : 'Click "Add unit" to create one.'}
          </p>
        )}
      </section>

      {/* ---------- Create ---------- */}
      <Modal
        open={createOpen}
        title="Add a new unit"
        onClose={() => setCreateOpen(false)}
      >
        <form className="modal-form" onSubmit={submitCreate}>
          <label>
            <span>Property</span>
            <select
              name="propertyId"
              required
              defaultValue={propertyIdFilter || ""}
            >
              <option value="" disabled>
                Select a property
              </option>
              {properties.map((p) => (
                <option key={p.propertyId} value={p.propertyId}>
                  {p.propertyName}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Unit number</span>
            <input name="unitNumber" required minLength={1} placeholder="A1" />
          </label>
          <label>
            <span>Unit name (optional)</span>
            <input name="unitName" placeholder="Ocean View A1" />
          </label>
          <label>
            <span>Unit type</span>
            <select name="unitType" defaultValue="">
              <option value="">Select type</option>
              {UNIT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Monthly rent (KES)</span>
            <input name="monthlyRent" type="number" min="0" required />
          </label>
          <label>
            <span>Description (optional)</span>
            <textarea name="description" rows="3" />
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
              {submitting ? "Creating..." : "Create unit"}
            </button>
          </div>
        </form>
      </Modal>

      {/* ---------- Edit ---------- */}
      <Modal
        open={!!editTarget}
        title="Edit unit"
        onClose={() => setEditTarget(null)}
      >
        {editTarget && (
          <form className="modal-form" onSubmit={submitEdit}>
            <p style={{ marginBottom: 8 }}>
              {editTarget.propertyName} · Unit {editTarget.unitNumber}
            </p>
            <label>
              <span>Unit number</span>
              <input
                name="unitNumber"
                required
                minLength={1}
                defaultValue={editTarget.unitNumber}
              />
            </label>
            <label>
              <span>Unit name</span>
              <input name="unitName" defaultValue={editTarget.unitName || ""} />
            </label>
            <label>
              <span>Unit type</span>
              <select name="unitType" defaultValue={editTarget.unitType || ""}>
                <option value="">Select type</option>
                {UNIT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Monthly rent (KES)</span>
              <input
                name="monthlyRent"
                type="number"
                min="0"
                required
                defaultValue={editTarget.monthlyRent}
              />
            </label>
            <label>
              <span>Description</span>
              <textarea
                name="description"
                rows="3"
                defaultValue={editTarget.description || ""}
              />
            </label>
            <div className="modal__actions">
              <button
                type="button"
                className="button button--quiet"
                onClick={() => setEditTarget(null)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button className="button" type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Save changes"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* ---------- Status ---------- */}
      <Modal
        open={!!statusTarget}
        title="Change unit status"
        onClose={() => setStatusTarget(null)}
      >
        {statusTarget && (
          <form className="modal-form" onSubmit={submitStatus}>
            <p style={{ marginBottom: 8 }}>
              {statusTarget.propertyName} · Unit {statusTarget.unitNumber} ·
              current: <StatusBadge status={statusTarget.status} />
            </p>
            <label>
              <span>New status</span>
              <select name="status" required defaultValue="">
                <option value="" disabled>
                  Select new status
                </option>
                <option value="UNOCCUPIED">Unoccupied</option>
                <option value="UNDER_MAINTENANCE">Under maintenance</option>
              </select>
            </label>
            <p className="form-note">
              OCCUPIED status is set automatically by active leases — not
              manually.
            </p>
            <div className="modal__actions">
              <button
                type="button"
                className="button button--quiet"
                onClick={() => setStatusTarget(null)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button className="button" type="submit" disabled={submitting}>
                {submitting ? "Updating..." : "Update status"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* ---------- Delete ---------- */}
      <Modal
        open={!!deleteTarget}
        title="Delete unit"
        onClose={() => setDeleteTarget(null)}
      >
        {deleteTarget && (
          <div>
            <p>
              Delete <strong>Unit {deleteTarget.unitNumber}</strong> in{" "}
              {deleteTarget.propertyName}? This cannot be undone. Units with any
              lease history cannot be deleted.
            </p>
            <div className="modal__actions">
              <button
                className="button button--quiet"
                onClick={() => setDeleteTarget(null)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button
                className="button button--danger"
                onClick={confirmDelete}
                disabled={submitting}
              >
                {submitting ? "Deleting..." : "Delete unit"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </DashboardShell>
  );
}
