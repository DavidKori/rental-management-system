import { useCallback, useEffect, useState } from "react";
import DashboardShell from "../../components/DashboardShell.jsx";
import ProfileCard from "../../components/ProfileCard.jsx";
import Modal from "../../components/Modal.jsx";
import Notification from "../../components/Notification.jsx";
import LoadingIndicator from "../../components/LoadingIndicator.jsx";
import Icon from "../../components/Icon.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { api, apiConfig } from "../../services/api.js";

const E = apiConfig.endpoints;

export default function LandlordProfile() {
  const { user, login } = useAuth(); // `login` reuses state update helper if present; else we update manually below
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const flash = (msg, type = "info") => {
    setNotice({ msg, type });
    window.setTimeout(() => setNotice(""), 4000);
  };

  /* ---------------- Fetch current user ---------------- */
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get(E.me);
      setProfile(res.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /* ---------------- Update ---------------- */
  const submitEdit = async (event) => {
    event.preventDefault();
    if (!profile) return;
    const fd = new FormData(event.currentTarget);
    const fullName = fd.get("fullName")?.toString().trim();
    const phoneRaw = fd.get("phone")?.toString().trim();
    const phone = phoneRaw ? phoneRaw : null;

    setSubmitting(true);
    try {
      const res = await api.patch(E.userById(profile.userId), {
        fullName,
        phone,
      });
      setProfile(res.data);
      // Keep localStorage in sync so header / sidebar show new name immediately
      try {
        const stored = JSON.parse(localStorage.getItem("kcrpms_user") || "{}");
        const updated = { ...stored, ...res.data };
        localStorage.setItem("kcrpms_user", JSON.stringify(updated));
      } catch {
        /* ignore */
      }
      setOpen(false);
      flash("Profile updated.", "success");
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardShell title="Profile">
      <div className="page-intro">
        <div>
          <h2>My profile</h2>
          <p>Review your KCRPMS account and contact information.</p>
        </div>
        <button
          className="button"
          onClick={() => setOpen(true)}
          disabled={!profile}
        >
          <Icon name="edit" size={16} /> Edit profile
        </button>
      </div>

      <Notification
        type={notice.type || "info"}
        message={notice.msg || notice}
      />
      {error && <div className="form-error">{error}</div>}

      {loading && !profile && <LoadingIndicator label="Loading profile..." />}

      {profile && (
        <ProfileCard
          user={{
            name: profile.fullName,
            email: profile.email,
            phone: profile.phone,
            role: profile.role,
            status: profile.accountStatus === "ACTIVE" ? "Active" : "Inactive",
          }}
          onEdit={() => setOpen(true)}
        />
      )}

      <Modal open={open} title="Edit profile" onClose={() => setOpen(false)}>
        {profile && (
          <form className="modal-form" onSubmit={submitEdit}>
            <label>
              <span>Full name</span>
              <input
                name="fullName"
                required
                minLength={2}
                defaultValue={profile.fullName}
              />
            </label>
            <label>
              <span>Email (not editable)</span>
              <input value={profile.email} readOnly disabled />
            </label>
            <label>
              <span>Phone</span>
              <input
                name="phone"
                type="tel"
                defaultValue={profile.phone || ""}
                placeholder="+2547XXXXXXXX"
              />
            </label>
            <div className="modal__actions">
              <button
                type="button"
                className="button button--quiet"
                onClick={() => setOpen(false)}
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
    </DashboardShell>
  );
}
