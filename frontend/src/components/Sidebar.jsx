import { useEffect, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import Logo from "./Logo.jsx";
import Icon from "./Icon.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { api, apiConfig } from "../services/api.js";

const E = apiConfig.endpoints;

const landlordLinks = [
  ["Dashboard", "/landlord/dashboard", "grid"],
  ["My Properties", "/landlord/properties", "building"],
  ["Rental Units", "/landlord/units", "home"],
  ["Tenants", "/landlord/tenants", "users"],
  ["Leases", "/landlord/leases", "file"],
  ["Rent Payments", "/landlord/payments", "wallet"],
  ["Maintenance", "/landlord/maintenance", "tool"],
  ["Notifications", "/landlord/notifications", "bell"],
  ["Profile", "/landlord/profile", "user"],
];
const tenantLinks = [
  ["Dashboard", "/tenant/dashboard", "grid"],
  ["My Tenancy", "/tenant/tenancy", "home"],
  ["Lease Details", "/tenant/lease", "file"],
  ["Rent Payments", "/tenant/payments", "wallet"],
  ["Payment History", "/tenant/payment-history", "calendar"],
  ["Maintenance", "/tenant/maintenance", "tool"],
  ["Notifications", "/tenant/notifications", "bell"],
  ["Profile", "/tenant/profile", "user"],
  ["Available Units", "/tenant/available-units", "building"],
];

export default function Sidebar({ open, onClose }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const links = user.role === "LANDLORD" ? landlordLinks : tenantLinks;
  const [unread, setUnread] = useState(0);

  // Fetch unread count on mount + every 60s, refresh when sidebar opens (mobile)
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await api.get(E.unreadCount);
        if (!cancelled) setUnread(Number(res.data?.unread || 0));
      } catch {
        /* silent */
      }
    };
    load();
    const t = setInterval(load, 60000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    (async () => {
      try {
        const res = await api.get(E.unreadCount);
        setUnread(Number(res.data?.unread || 0));
      } catch {
        /* silent */
      }
    })();
  }, [open]);

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <>
      <aside className={`sidebar ${open ? "is-open" : ""}`}>
        <div className="sidebar__logo">
          <Logo light />
        </div>
        <p className="sidebar__label">Workspace</p>
        <nav>
          {links.map(([label, path, icon]) => (
            <NavLink key={path} to={path} onClick={onClose}>
              <Icon name={icon} size={19} />
              <span>{label}</span>
              {label === "Notifications" && unread > 0 && (
                <span className="sidebar__badge">{unread}</span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar__bottom">
          <button type="button" onClick={handleLogout}>
            <Icon name="logout" size={19} />
            Log out
          </button>
          <p>
            Secure rental management
            <br />
            KCRPMS v1.0
          </p>
        </div>
      </aside>
      {open && (
        <button
          type="button"
          className="sidebar-scrim"
          onClick={onClose}
          aria-label="Close navigation"
        />
      )}
    </>
  );
}
