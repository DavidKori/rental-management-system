import { useCallback, useEffect, useMemo, useState } from "react";
import DashboardShell from "../components/DashboardShell.jsx";
import DataTable from "../components/DataTable.jsx";
import SearchBar from "../components/SearchBar.jsx";
import Notification from "../components/Notification.jsx";
import LoadingIndicator from "../components/LoadingIndicator.jsx";
import Icon from "../components/Icon.jsx";
import { api, apiConfig } from "../services/api.js";

const E = apiConfig.endpoints;

const TYPE_FILTERS = [
  "MAINTENANCE",
  "PAYMENT",
  "LEASE",
  "TENANCY_REQUEST",
  "DEPOSIT",
  "SYSTEM",
];

const TYPE_ICONS = {
  MAINTENANCE: "tool",
  PAYMENT: "wallet",
  LEASE: "file",
  TENANCY_REQUEST: "file",
  DEPOSIT: "wallet",
  SYSTEM: "bell",
};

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

const fmtRelative = (v) => {
  if (!v) return "—";
  const d = new Date(String(v).replace(" ", "T"));
  if (isNaN(d)) return v;
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
  return d.toLocaleDateString("en-KE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

export default function Notifications() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState({ msg: "", type: "info" });
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("All");
  const [submitting, setSubmitting] = useState(false);

  const flash = (msg, type = "info") => {
    setNotice({ msg, type });
    window.setTimeout(() => setNotice({ msg: "", type: "info" }), 4000);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get(`${E.notifications}?page=1&limit=100`);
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

  const visible = useMemo(() => {
    return rows.filter((n) => {
      const searchMatch = [n.title, n.message]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase());
      const typeMatch = typeFilter === "All" || n.type === typeFilter;
      return searchMatch && typeMatch;
    });
  }, [rows, query, typeFilter]);

  const unreadCount = rows.filter((n) => !n.isRead).length;

  const markRead = async (notificationId) => {
    try {
      await api.patch(E.markNotificationRead(notificationId), {});
      await load();
    } catch (err) {
      flash(err.message, "error");
    }
  };

  const deleteOne = async (notificationId) => {
    setSubmitting(true);
    try {
      await api.delete(E.notificationById(notificationId));
      flash("Notification deleted.", "success");
      await load();
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const markAllRead = async () => {
    setSubmitting(true);
    try {
      await api.patch(E.markAllRead, {});
      flash("All notifications marked as read.", "success");
      await load();
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const clearRead = async () => {
    setSubmitting(true);
    try {
      await api.delete(E.clearRead);
      flash("Read notifications cleared.", "success");
      await load();
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const columns = [
    {
      key: "type",
      label: "Type",
      render: (r) => (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Icon name={TYPE_ICONS[r.type] || "bell"} size={16} />
          {r.type}
        </span>
      ),
    },
    {
      key: "title",
      label: "Notification",
      render: (r) => (
        <div>
          <strong style={{ opacity: r.isRead ? 0.7 : 1 }}>{r.title}</strong>
          <div style={{ fontSize: 12, color: "#6b7280" }}>{r.message}</div>
        </div>
      ),
    },
    {
      key: "createdAt",
      label: "Received",
      render: (r) => fmtDateTime(r.createdAt),
    },
    {
      key: "status",
      label: "Status",
      render: (r) => (r.isRead ? "Read" : "Unread"),
    },
    {
      key: "action",
      label: "Actions",
      render: (r) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {!r.isRead && (
            <button
              type="button"
              className="button button--quiet"
              onClick={() => markRead(r.notificationId)}
              disabled={submitting}
            >
              Mark read
            </button>
          )}
          <button
            type="button"
            className="button button--danger"
            onClick={() => deleteOne(r.notificationId)}
            disabled={submitting}
          >
            Delete
          </button>
        </div>
      ),
    },
  ];

  return (
    <DashboardShell title="Notifications">
      <div className="page-intro">
        <div>
          <h2>Notifications</h2>
          <p>
            {unreadCount > 0
              ? `${unreadCount} unread notification${unreadCount === 1 ? "" : "s"}.`
              : "You're all caught up."}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="button button--quiet"
            onClick={markAllRead}
            disabled={submitting || unreadCount === 0}
          >
            Mark all read
          </button>
          <button
            type="button"
            className="button button--quiet"
            onClick={clearRead}
            disabled={submitting}
          >
            Clear read
          </button>
        </div>
      </div>

      <Notification type={notice.type} message={notice.msg} />
      {error && <div className="form-error">{error}</div>}

      <section className="data-card">
        <div className="data-card__toolbar">
          <SearchBar
            value={query}
            onChange={setQuery}
            placeholder="Search notifications..."
          />
          <label className="select-filter">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              <option value="All">All types</option>
              {TYPE_FILTERS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <span className="record-count">
            {visible.length} record{visible.length === 1 ? "" : "s"}
          </span>
        </div>

        {loading ? (
          <LoadingIndicator label="Loading notifications..." />
        ) : visible.length ? (
          <DataTable columns={columns} rows={visible} />
        ) : (
          <div className="empty">
            <strong>No notifications</strong>
            <p>
              Notifications will appear here when payments, leases, or
              maintenance events happen.
            </p>
          </div>
        )}
      </section>
    </DashboardShell>
  );
}
