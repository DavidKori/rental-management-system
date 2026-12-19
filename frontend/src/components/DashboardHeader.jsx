import { useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import Icon from "./Icon.jsx";

export default function DashboardHeader({ title, onMenu }) {
  const { user } = useAuth();
  const [profileOpen, setProfileOpen] = useState(false);
  const initials = user.name
    ?.split(" ")
    .map((name) => name[0])
    .join("");
  return (
    <header className="dash-header">
      <div>
        <button
          className="dash-header__menu icon-button"
          onClick={onMenu}
          aria-label="Open navigation"
        >
          <Icon name="menu" />
        </button>
        <div>
          <span className="dash-header__eyebrow">
            KCRPMS / {user.role === "LANDLORD" ? "Landlord" : "Tenant"}
          </span>
          <h1>{title}</h1>
        </div>
      </div>
      <div className="dash-header__actions">
        <button
          className="icon-button notification-button"
          aria-label="Notifications"
        >
          <Icon name="bell" />
          <i />
        </button>
        <button
          className="profile-trigger"
          onClick={() => setProfileOpen(!profileOpen)}
          aria-expanded={profileOpen}
        >
          <span className="avatar">{initials}</span>
          <span>
            <strong>{user.name}</strong>
            <small>{user.role.toLowerCase()}</small>
          </span>
          <span>⌄</span>
        </button>
        {profileOpen && (
          <div className="profile-menu">
            <strong>{user.name}</strong>
            <span>{user.email}</span>
            <a
              href={
                user.role === "LANDLORD"
                  ? "/landlord/profile"
                  : "/tenant/profile"
              }
            >
              View profile
            </a>
          </div>
        )}
      </div>
    </header>
  );
}
