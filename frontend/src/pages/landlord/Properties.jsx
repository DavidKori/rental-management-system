import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import DashboardShell from "../../components/DashboardShell.jsx";
import DataTable from "../../components/DataTable.jsx";
import SearchBar from "../../components/SearchBar.jsx";
import Modal from "../../components/Modal.jsx";
import Icon from "../../components/Icon.jsx";
import Notification from "../../components/Notification.jsx";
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

export default function Properties() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [detailTarget, setDetailTarget] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const flash = (msg, type = "info") => {
    setNotice({ msg, type });
    window.setTimeout(() => setNotice(""), 4000);
  };

  /* ---------------- Fetch list (keep full detail per row) ---------------- */
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get(`${E.properties}?page=1&limit=100`);
      const enriched = await Promise.all(
        (res.data || []).map(async (p) => {
          try {
            const detail = await api.get(E.propertyById(p.propertyId));
            return { ...p, ...detail.data, _detail: detail.data };
          } catch {
            return { ...p, _detail: null };
          }
        }),
      );
      setRows(enriched);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /* ---------------- Create ---------------- */
  const submitCreate = async (event) => {
    event.preventDefault();
    const fd = new FormData(event.currentTarget);
    const payload = {
      propertyName: fd.get("propertyName")?.toString().trim(),
      description: fd.get("description")?.toString().trim() || null,
    };
    setSubmitting(true);
    try {
      await api.post(E.properties, payload);
      setCreateOpen(false);
      flash("Property created successfully.", "success");
      await load();
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------------- Update ---------------- */
  const submitEdit = async (event) => {
    event.preventDefault();
    if (!editTarget) return;
    const fd = new FormData(event.currentTarget);
    const payload = {
      propertyName: fd.get("propertyName")?.toString().trim(),
      description: fd.get("description")?.toString().trim() || null,
    };
    setSubmitting(true);
    try {
      await api.patch(E.propertyById(editTarget.propertyId), payload);
      setEditTarget(null);
      flash("Property updated.", "success");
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
      await api.delete(E.propertyById(deleteTarget.propertyId));
      setDeleteTarget(null);
      flash("Property deleted.", "success");
      await load();
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------------- Open details modal ---------------- */
  const openDetail = (row) => {
    console.log("[Properties] openDetail called with:", row);
    setDetailTarget(row?._detail || row);
  };

  /* ---------------- Filter + columns ---------------- */
  const visible = useMemo(
    () =>
      rows.filter((r) =>
        `${r.propertyName} ${r.description || ""}`
          .toLowerCase()
          .includes(query.toLowerCase()),
      ),
    [rows, query],
  );

  const columns = [
    {
      key: "propertyName",
      label: "Property",
      render: (r) => (
        <div>
          <strong>{r.propertyName}</strong>
          {r.description && (
            <div style={{ fontSize: 12, color: "#6b7280" }}>
              {r.description.length > 60
                ? `${r.description.slice(0, 60)}…`
                : r.description}
            </div>
          )}
        </div>
      ),
    },
    {
      key: "unitCount",
      label: "Units",
      render: (r) => r.unitCount ?? r.unitStats?.total ?? 0,
    },
    {
      key: "occupancy",
      label: "Occupancy",
      render: (r) => {
        const stats = r.unitStats;
        if (!stats) return "—";
        const { total, byStatus } = stats;
        if (!total) return "0 / 0";
        return `${byStatus.OCCUPIED} / ${total} occupied`;
      },
    },
    {
      key: "action",
      label: "Actions",
      render: (r) => (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="button button--quiet"
            onClick={() => {
              openDetail(r);
              console.error("what");
            }}
          >
            View details
          </button>
          <Link
            className="button button--quiet"
            to={`/landlord/units?propertyId=${r.propertyId}`}
          >
            Units
          </Link>
          <button
            type="button"
            className="button button--quiet"
            onClick={() => setEditTarget(r)}
          >
            Edit
          </button>
          <button
            type="button"
            className="button button--danger"
            onClick={() => setDeleteTarget(r)}
          >
            Delete
          </button>
        </div>
      ),
    },
  ];

  const stats = detailTarget?.unitStats;
  const byStatus = stats?.byStatus || {};
  const total = stats?.total ?? 0;

  return (
    <DashboardShell title="My Properties">
      <div className="page-intro">
        <div>
          <h2>My Properties</h2>
          <p>Manage the properties registered to your landlord account.</p>
        </div>
        <button
          type="button"
          className="button"
          onClick={() => setCreateOpen(true)}
        >
          <Icon name="plus" size={18} /> Add property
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
            placeholder="Search properties..."
          />
          <span className="record-count">
            {visible.length} record{visible.length === 1 ? "" : "s"}
          </span>
        </div>

        {loading ? (
          <LoadingIndicator label="Loading properties..." />
        ) : visible.length ? (
          <DataTable columns={columns} rows={visible} />
        ) : (
          <p className="empty-state">
            No properties yet. Click "Add property" to create one.
          </p>
        )}
      </section>

      {/* ---------- Create modal ---------- */}
      <Modal
        open={createOpen}
        title="Add a new property"
        onClose={() => setCreateOpen(false)}
      >
        <form className="modal-form" onSubmit={submitCreate}>
          <label>
            <span>Property name</span>
            <input name="propertyName" required minLength={2} />
          </label>
          <label>
            <span>Description (optional)</span>
            <textarea name="description" rows="4" />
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
              {submitting ? "Creating..." : "Create property"}
            </button>
          </div>
        </form>
      </Modal>

      {/* ---------- View details modal ---------- */}
      <Modal
        open={!!detailTarget}
        title={detailTarget?.propertyName || "Property details"}
        onClose={() => setDetailTarget(null)}
      >
        {detailTarget && (
          <div className="modal-form">
            <div className="detail-card__hero">
              <span>
                <Icon name="building" size={30} />
              </span>
              <div>
                <small>Property</small>
                <h2>{detailTarget.propertyName}</h2>
                <p>{detailTarget.description || "No description provided."}</p>
              </div>
            </div>

            <dl className="detail-grid">
              <div>
                <dt>Property name</dt>
                <dd>{detailTarget.propertyName}</dd>
              </div>
              <div>
                <dt>Total units</dt>
                <dd>{total}</dd>
              </div>
              <div>
                <dt>Occupied</dt>
                <dd>{byStatus.OCCUPIED ?? 0}</dd>
              </div>
              <div>
                <dt>Unoccupied</dt>
                <dd>{byStatus.UNOCCUPIED ?? 0}</dd>
              </div>
              <div>
                <dt>Under maintenance</dt>
                <dd>{byStatus.UNDER_MAINTENANCE ?? 0}</dd>
              </div>
              <div>
                <dt>Occupancy rate</dt>
                <dd>
                  {total
                    ? `${Math.round(((byStatus.OCCUPIED ?? 0) / total) * 100)}%`
                    : "—"}
                </dd>
              </div>
              <div>
                <dt>Landlord</dt>
                <dd>{detailTarget.landlordName || "—"}</dd>
              </div>
              <div>
                <dt>Landlord email</dt>
                <dd>{detailTarget.landlordEmail || "—"}</dd>
              </div>
              <div>
                <dt>Landlord phone</dt>
                <dd>{detailTarget.landlordPhone || "—"}</dd>
              </div>
              <div>
                <dt>Created by</dt>
                <dd>{detailTarget.createdByName || "—"}</dd>
              </div>
              <div>
                <dt>Created</dt>
                <dd>{fmtDate(detailTarget.createdAt)}</dd>
              </div>
              <div>
                <dt>Property ID</dt>
                <dd>#{detailTarget.propertyId}</dd>
              </div>
            </dl>

            <div className="modal__actions">
              <Link
                className="button button--quiet"
                to={`/landlord/units?propertyId=${detailTarget.propertyId}`}
                onClick={() => setDetailTarget(null)}
              >
                View units
              </Link>
              <button
                type="button"
                className="button"
                onClick={() => setDetailTarget(null)}
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* ---------- Edit modal ---------- */}
      <Modal
        open={!!editTarget}
        title="Edit property"
        onClose={() => setEditTarget(null)}
      >
        {editTarget && (
          <form className="modal-form" onSubmit={submitEdit}>
            <label>
              <span>Property name</span>
              <input
                name="propertyName"
                required
                minLength={2}
                defaultValue={editTarget.propertyName}
              />
            </label>
            <label>
              <span>Description</span>
              <textarea
                name="description"
                rows="4"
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

      {/* ---------- Delete confirm ---------- */}
      <Modal
        open={!!deleteTarget}
        title="Delete property"
        onClose={() => setDeleteTarget(null)}
      >
        {deleteTarget && (
          <div>
            <p>
              Delete <strong>{deleteTarget.propertyName}</strong>? This cannot
              be undone. Properties with units cannot be deleted — remove units
              first.
            </p>
            <div className="modal__actions">
              <button
                type="button"
                className="button button--quiet"
                onClick={() => setDeleteTarget(null)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button button--danger"
                onClick={confirmDelete}
                disabled={submitting}
              >
                {submitting ? "Deleting..." : "Delete property"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </DashboardShell>
  );
}
