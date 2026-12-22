import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import Icon from "./Icon.jsx";
import { api, apiConfig } from "../services/api.js";

const E = apiConfig.endpoints;

const TYPE_ICONS = {
  MAINTENANCE: "tool",
  PAYMENT: "wallet",
  LEASE: "file",
  TENANCY_REQUEST: "file",
  DEPOSIT: "wallet",
  SYSTEM: "bell",
};

const fmtRelative = (v) => {
  if (!v) return "";
  const d = new Date(String(v).replace(" ", "T"));
  if (isNaN(d)) return "";
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
  return d.toLocaleDateString("en-KE", { day: "2-digit", month: "short" });
};

export default function DashboardHeader({ title, onMenu }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  /* ---------------- Profile menu ---------------- */
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);

  /* ---------------- Notifications bell ---------------- */
  const [bellOpen, setBellOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [recent, setRecent] = useState([]);
  const [bellLoading, setBellLoading] = useState(false);
  const bellRef = useRef(null);
  const closeTimer = useRef(null);
  const isDesktopHover = useRef(false);

  const notifPath =
    user?.role === "LANDLORD"
      ? "/landlord/notifications"
      : "/tenant/notifications";

  /* Detect desktop hover (touch devices don't have hover) once on mount */
  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia) {
      isDesktopHover.current = window.matchMedia("(hover: hover)").matches;
    }
  }, []);

  /* Fetch unread count on mount + every 60s */
  const loadUnread = useCallback(async () => {
    try {
      const res = await api.get(E.unreadCount);
      setUnread(Number(res.data?.unread || 0));
    } catch {
      /* silent — a failed badge poll shouldn't show an error */
    }
  }, []);

  useEffect(() => {
    loadUnread();
    const t = setInterval(loadUnread, 60000);
    return () => clearInterval(t);
  }, [loadUnread]);

  /* Fetch recent (latest 3) when the dropdown opens */
  const loadRecent = useCallback(async () => {
    setBellLoading(true);
    try {
      const res = await api.get(`${E.notifications}?page=1&limit=3`);
      setRecent(res.data || []);
    } catch {
      setRecent([]);
    } finally {
      setBellLoading(false);
    }
  }, []);

  useEffect(() => {
    if (bellOpen) loadRecent();
  }, [bellOpen, loadRecent]);

  /* Close open menus on outside click / Escape */
  useEffect(() => {
    const handleClick = (event) => {
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setProfileOpen(false);
      }
      if (bellRef.current && !bellRef.current.contains(event.target)) {
        setBellOpen(false);
      }
    };
    const handleKey = (event) => {
      if (event.key === "Escape") {
        setProfileOpen(false);
        setBellOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  /* Hover-open (desktop only) — with close delay so moving into the dropdown
     doesn't close it */
  const handleBellEnter = () => {
    if (!isDesktopHover.current) return;
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setBellOpen(true);
  };
  const handleBellLeave = () => {
    if (!isDesktopHover.current) return;
    closeTimer.current = setTimeout(() => setBellOpen(false), 150);
  };

  const displayName = user?.fullName || user?.name || "Account";
  const roleLabel = user?.role ? user.role.toLowerCase() : "user";
  const initials =
    displayName
      .split(" ")
      .filter(Boolean)
      .map((p) => p[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "?";

  const handleLogout = () => {
    setProfileOpen(false);
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <header className="dash-header">
      <div>
        <button
          type="button"
          className="dash-header__menu icon-button"
          onClick={onMenu}
          aria-label="Open navigation"
        >
          <Icon name="menu" />
        </button>
        <div>
          <span className="dash-header__eyebrow">
            KCRPMS / {user?.role === "LANDLORD" ? "Landlord" : "Tenant"}
          </span>
          <h1>{title}</h1>
        </div>
      </div>

      <div className="dash-header__actions">
        {/* ---------- Notifications bell ---------- */}
        <div
          className="notif-bell"
          ref={bellRef}
          onMouseEnter={handleBellEnter}
          onMouseLeave={handleBellLeave}
        >
          <button
            type="button"
            className="icon-button notification-button"
            aria-label={`Notifications${unread > 0 ? ` (${unread} unread)` : ""}`}
            aria-haspopup="menu"
            aria-expanded={bellOpen}
            onClick={() => setBellOpen((o) => !o)}
          >
            <Icon name="bell" />
            {unread > 0 && <i />}
          </button>

          {bellOpen && (
            <div className="notif-dropdown" role="menu">
              <div className="notif-dropdown__header">
                <strong>Notifications</strong>
                {unread > 0 && (
                  <span className="notif-dropdown__count">{unread} unread</span>
                )}
              </div>
              {bellLoading ? (
                <div className="notif-dropdown__empty">Loading…</div>
              ) : recent.length === 0 ? (
                <div className="notif-dropdown__empty">
                  No notifications yet.
                </div>
              ) : (
                <ul className="notif-dropdown__list">
                  {recent.map((n) => (
                    <li
                      key={n.notificationId}
                      className={`notif-dropdown__item ${n.isRead ? "" : "is-unread"}`}
                    >
                      <span className="notif-dropdown__icon">
                        <Icon name={TYPE_ICONS[n.type] || "bell"} size={16} />
                      </span>
                      <div>
                        <strong>{n.title}</strong>
                        <p>{n.message}</p>
                        <small>{fmtRelative(n.createdAt)}</small>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <div className="notif-dropdown__footer">
                <Link to={notifPath} onClick={() => setBellOpen(false)}>
                  View all notifications
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* ---------- Profile menu ---------- */}
        <div ref={profileRef} style={{ position: "relative" }}>
          <button
            type="button"
            className="profile-trigger"
            onClick={() => setProfileOpen((o) => !o)}
            aria-expanded={profileOpen}
            aria-haspopup="menu"
          >
            <span className="avatar">{initials}</span>
            <span>
              <strong>{displayName}</strong>
              <small>{roleLabel}</small>
            </span>
            <span aria-hidden="true">⌄</span>
          </button>
          {profileOpen && (
            <div className="profile-menu" role="menu">
              <strong>{displayName}</strong>
              <span>{user?.email || "—"}</span>
              <Link
                to={
                  user?.role === "LANDLORD"
                    ? "/landlord/profile"
                    : "/tenant/profile"
                }
                onClick={() => setProfileOpen(false)}
              >
                View profile
              </Link>
              <button
                type="button"
                className="profile-menu__logout"
                onClick={handleLogout}
              >
                <Icon name="logout" size={16} /> Log out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
