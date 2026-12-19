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

export default function Properties() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null); // { propertyId, propertyName, description }
  const [deleteTarget, setDeleteTarget] = useState(null);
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
      const res = await api.get(`${E.properties}?page=1&limit=100`);
      // Enrich each property with unit stats in parallel
      const enriched = await Promise.all(
        (res.data || []).map(async (p) => {
          try {
            const detail = await api.get(E.propertyById(p.propertyId));
            return { ...p, unitStats: detail.data.unitStats };
          } catch {
            return { ...p, unitStats: null };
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
          <Link
            className="button button--quiet"
            to={`/landlord/units?propertyId=${r.propertyId}`}
          >
            Units
          </Link>
          <button
            className="button button--quiet"
            onClick={() => setEditTarget(r)}
          >
            Edit
          </button>
          <button
            className="button button--danger"
            onClick={() => setDeleteTarget(r)}
          >
            Delete
          </button>
        </div>
      ),
    },
  ];

  return (
    <DashboardShell title="My Properties">
      <div className="page-intro">
        <div>
          <h2>My Properties</h2>
          <p>Manage the properties registered to your landlord account.</p>
        </div>
        <button className="button" onClick={() => setCreateOpen(true)}>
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
                {submitting ? "Deleting..." : "Delete property"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </DashboardShell>
  );
}
