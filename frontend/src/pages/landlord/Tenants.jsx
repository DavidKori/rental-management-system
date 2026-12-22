import { useCallback, useEffect, useMemo, useState } from "react";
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

const TENANT_STATUS_FILTERS = ["ACTIVE", "INVITED", "INACTIVE"];
const REQUEST_STATUS_FILTERS = ["PENDING", "APPROVED", "REJECTED"];

export default function Tenants() {
  const [tab, setTab] = useState("tenants");
  const [notice, setNotice] = useState({ msg: "", type: "info" });
  const [error, setError] = useState("");

  /* ---------------- Tenants ---------------- */
  const [tenants, setTenants] = useState([]);
  const [tenantsLoading, setTenantsLoading] = useState(true);
  const [tenantQuery, setTenantQuery] = useState("");
  const [tenantStatusFilter, setTenantStatusFilter] = useState("All");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [resendTarget, setResendTarget] = useState(null);
  const [assignTarget, setAssignTarget] = useState(null);

  /* ---------------- Units (for selectors) ---------------- */
  const [availableUnits, setAvailableUnits] = useState([]);

  /* ---------------- Requests ---------------- */
  const [requests, setRequests] = useState([]);
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [requestQuery, setRequestQuery] = useState("");
  const [requestStatusFilter, setRequestStatusFilter] = useState("All");
  const [approveTarget, setApproveTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);

  const [submitting, setSubmitting] = useState(false);

  const flash = (msg, type = "info") => {
    setNotice({ msg, type });
    window.setTimeout(() => setNotice({ msg: "", type: "info" }), 4500);
  };

  /* ---------------- Loaders ---------------- */
  const loadTenants = useCallback(async () => {
    setTenantsLoading(true);
    setError("");
    try {
      const res = await api.get(E.tenants);
      setTenants(res.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setTenantsLoading(false);
    }
  }, []);

  const loadAvailableUnits = useCallback(async () => {
    try {
      const res = await api.get(`${E.units}?status=UNOCCUPIED&limit=100`);
      setAvailableUnits(res.data || []);
    } catch {
      setAvailableUnits([]);
    }
  }, []);

  const loadRequests = useCallback(async () => {
    setRequestsLoading(true);
    setError("");
    try {
      const res = await api.get(E.tenancyRequests);
      setRequests(res.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setRequestsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTenants();
    loadAvailableUnits();
  }, [loadTenants, loadAvailableUnits]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  /* ---------------- Invite ---------------- */
  const submitInvite = async (event) => {
    event.preventDefault();
    const fd = new FormData(event.currentTarget);
    const unitRaw = fd.get("unitId")?.toString();
    const payload = {
      fullName: fd.get("fullName")?.toString().trim(),
      email: fd.get("email")?.toString().trim(),
      phone: fd.get("phone")?.toString().trim() || null,
      unitId: unitRaw && unitRaw !== "" ? Number(unitRaw) : null,
    };
    setSubmitting(true);
    try {
      await api.post(E.inviteTenant, payload);
      setInviteOpen(false);
      flash(
        `Invitation sent to ${payload.email}${payload.unitId ? " with an assigned unit" : ""}.`,
        "success",
      );
      await Promise.all([loadTenants(), loadAvailableUnits()]);
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------------- Resend ---------------- */
  const confirmResend = async () => {
    if (!resendTarget) return;
    setSubmitting(true);
    try {
      await api.post(E.resendInvite(resendTarget.userId), {});
      setResendTarget(null);
      flash("Invitation resent.", "success");
      await loadTenants();
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------------- Reassign unit ---------------- */
  const submitAssign = async (event) => {
    event.preventDefault();
    if (!assignTarget) return;
    const fd = new FormData(event.currentTarget);
    const unitRaw = fd.get("unitId")?.toString();
    const unitId =
      unitRaw === "" || unitRaw === "none" ? null : Number(unitRaw);
    setSubmitting(true);
    try {
      await api.patch(E.assignTenantUnit(assignTarget.userId), { unitId });
      setAssignTarget(null);
      flash(unitId ? "Unit assigned." : "Unit assignment cleared.", "success");
      await Promise.all([loadTenants(), loadAvailableUnits()]);
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------------- Approve ---------------- */
  const submitApprove = async (event) => {
    event.preventDefault();
    if (!approveTarget) return;
    const fd = new FormData(event.currentTarget);
    const endDate = fd.get("endDate")?.toString();
    const depositRaw = fd.get("securityDepositAmount")?.toString();
    const securityDepositAmount =
      depositRaw && depositRaw.trim() !== "" ? Number(depositRaw) : undefined;

    if (!endDate) {
      flash("endDate is required", "error");
      return;
    }
    if (endDate < approveTarget.requestedStartDate) {
      flash("endDate must be on or after the requested start date", "error");
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.patch(E.approveRequest(approveTarget.requestId), {
        endDate,
        securityDepositAmount,
      });
      setApproveTarget(null);
      flash(
        `Request approved. Lease #${res.data.leaseId} created, unit now occupied.`,
        "success",
      );
      await Promise.all([loadTenants(), loadRequests(), loadAvailableUnits()]);
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------------- Reject ---------------- */
  const submitReject = async (event) => {
    event.preventDefault();
    if (!rejectTarget) return;
    const fd = new FormData(event.currentTarget);
    const reason = fd.get("reason")?.toString().trim() || null;
    setSubmitting(true);
    try {
      await api.patch(E.rejectRequest(rejectTarget.requestId), { reason });
      setRejectTarget(null);
      flash("Request rejected.", "success");
      await loadRequests();
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------------- Filter ---------------- */
  const visibleTenants = useMemo(() => {
    return tenants.filter((t) => {
      const searchMatch = [t.fullName, t.email, t.phone, String(t.userId)]
        .join(" ")
        .toLowerCase()
        .includes(tenantQuery.toLowerCase());
      const statusMatch =
        tenantStatusFilter === "All" || t.accountStatus === tenantStatusFilter;
      return searchMatch && statusMatch;
    });
  }, [tenants, tenantQuery, tenantStatusFilter]);

  const visibleRequests = useMemo(() => {
    return requests.filter((r) => {
      const searchMatch = [
        r.tenantName,
        r.unitNumber,
        r.propertyName,
        String(r.requestId),
      ]
        .join(" ")
        .toLowerCase()
        .includes(requestQuery.toLowerCase());
      const statusMatch =
        requestStatusFilter === "All" ||
        r.requestStatus === requestStatusFilter;
      return searchMatch && statusMatch;
    });
  }, [requests, requestQuery, requestStatusFilter]);

  const pendingRequestCount = requests.filter(
    (r) => r.requestStatus === "PENDING",
  ).length;

  /* ---------------- Columns ---------------- */
  const tenantColumns = [
    {
      key: "fullName",
      label: "Tenant",
      render: (r) => (
        <div>
          <strong>{r.fullName}</strong>
          <div style={{ fontSize: 12, color: "#6b7280" }}>#{r.userId}</div>
        </div>
      ),
    },
    { key: "email", label: "Email" },
    { key: "phone", label: "Phone", render: (r) => r.phone || "—" },
    {
      key: "assignedUnitId",
      label: "Assigned unit",
      render: (r) =>
        r.assignedUnitNumber
          ? `${r.assignedPropertyName || "—"} · ${r.assignedUnitNumber}`
          : "—",
    },
    {
      key: "accountStatus",
      label: "Status",
      render: (r) => <StatusBadge status={r.accountStatus} />,
    },
    {
      key: "activeLeaseCount",
      label: "Active leases",
      render: (r) => r.activeLeaseCount,
    },
    {
      key: "createdAt",
      label: "Added",
      render: (r) => fmtDate(r.createdAt),
    },
    {
      key: "action",
      label: "Actions",
      render: (r) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            className="button button--quiet"
            onClick={() => setAssignTarget(r)}
          >
            Assign unit
          </button>
          {r.accountStatus === "INVITED" && (
            <button
              type="button"
              className="button button--quiet"
              onClick={() => setResendTarget(r)}
            >
              Resend invite
            </button>
          )}
        </div>
      ),
    },
  ];

  const requestColumns = [
    { key: "requestId", label: "#" },
    { key: "tenantName", label: "Tenant" },
    {
      key: "propertyName",
      label: "Property / Unit",
      render: (r) => `${r.propertyName} · ${r.unitNumber}`,
    },
    {
      key: "monthlyRent",
      label: "Rent",
      render: (r) =>
        `KES ${Number(r.monthlyRent || 0).toLocaleString("en-KE")}`,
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
      key: "action",
      label: "Actions",
      render: (r) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {r.requestStatus === "PENDING" && (
            <>
              <button
                type="button"
                className="button"
                onClick={() => setApproveTarget(r)}
              >
                Approve
              </button>
              <button
                type="button"
                className="button button--danger"
                onClick={() => setRejectTarget(r)}
              >
                Reject
              </button>
            </>
          )}
          {r.requestStatus !== "PENDING" && (
            <span style={{ color: "#6b7280", fontSize: 12 }}>
              {fmtDate(r.reviewedAt)}
            </span>
          )}
        </div>
      ),
    },
  ];

  const unitOptions = (selectedUnitId) =>
    availableUnits
      .filter(
        (u) => !selectedUnitId || u.unitId === Number(selectedUnitId) || true,
      )
      .map((u) => (
        <option key={u.unitId} value={u.unitId}>
          {u.propertyName} · {u.unitNumber}
          {u.unitName ? ` — ${u.unitName}` : ""}
          {u.monthlyRent != null
            ? ` (KES ${Number(u.monthlyRent).toLocaleString("en-KE")})`
            : ""}
        </option>
      ));

  return (
    <DashboardShell title="Tenants">
      <div className="page-intro">
        <div>
          <h2>Tenants</h2>
          <p>Manage your tenants, invitations, and tenancy requests.</p>
        </div>
        <button
          type="button"
          className="button"
          onClick={() => {
            loadAvailableUnits();
            setInviteOpen(true);
          }}
        >
          <Icon name="plus" size={18} /> Invite tenant
        </button>
      </div>

      <Notification type={notice.type} message={notice.msg} />
      {error && <div className="form-error">{error}</div>}

      {/* ---------- Tab bar ---------- */}
      <div
        className="tab-bar"
        style={{
          display: "flex",
          gap: 8,
          marginBottom: 16,
          borderBottom: "1px solid #e5e7eb",
        }}
      >
        <button
          type="button"
          onClick={() => setTab("tenants")}
          style={{
            padding: "10px 16px",
            background: "none",
            border: "none",
            cursor: "pointer",
            borderBottom:
              tab === "tenants" ? "2px solid #2563eb" : "2px solid transparent",
            fontWeight: tab === "tenants" ? 600 : 400,
            color: tab === "tenants" ? "#2563eb" : "#374151",
          }}
        >
          All tenants ({tenants.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("requests")}
          style={{
            padding: "10px 16px",
            background: "none",
            border: "none",
            cursor: "pointer",
            borderBottom:
              tab === "requests"
                ? "2px solid #2563eb"
                : "2px solid transparent",
            fontWeight: tab === "requests" ? 600 : 400,
            color: tab === "requests" ? "#2563eb" : "#374151",
          }}
        >
          Tenancy requests{" "}
          {pendingRequestCount > 0 && (
            <span
              style={{
                background: "#dc2626",
                color: "#fff",
                borderRadius: 999,
                padding: "1px 7px",
                fontSize: 11,
                marginLeft: 4,
              }}
            >
              {pendingRequestCount}
            </span>
          )}
        </button>
      </div>

      {/* ---------- Tenants tab ---------- */}
      {tab === "tenants" && (
        <section className="data-card">
          <div className="data-card__toolbar">
            <SearchBar
              value={tenantQuery}
              onChange={setTenantQuery}
              placeholder="Search tenants..."
            />
            <label className="select-filter">
              <select
                value={tenantStatusFilter}
                onChange={(e) => setTenantStatusFilter(e.target.value)}
              >
                <option>All</option>
                {TENANT_STATUS_FILTERS.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <span className="record-count">
              {visibleTenants.length} record
              {visibleTenants.length === 1 ? "" : "s"}
            </span>
          </div>

          {tenantsLoading ? (
            <LoadingIndicator label="Loading tenants..." />
          ) : visibleTenants.length ? (
            <DataTable columns={tenantColumns} rows={visibleTenants} />
          ) : (
            <p className="empty-state">
              No tenants yet. Click "Invite tenant" to send your first
              invitation.
            </p>
          )}
        </section>
      )}

      {/* ---------- Requests tab ---------- */}
      {tab === "requests" && (
        <section className="data-card">
          <div className="data-card__toolbar">
            <SearchBar
              value={requestQuery}
              onChange={setRequestQuery}
              placeholder="Search requests..."
            />
            <label className="select-filter">
              <select
                value={requestStatusFilter}
                onChange={(e) => setRequestStatusFilter(e.target.value)}
              >
                <option>All</option>
                {REQUEST_STATUS_FILTERS.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <span className="record-count">
              {visibleRequests.length} record
              {visibleRequests.length === 1 ? "" : "s"}
            </span>
          </div>

          {requestsLoading ? (
            <LoadingIndicator label="Loading requests..." />
          ) : visibleRequests.length ? (
            <DataTable columns={requestColumns} rows={visibleRequests} />
          ) : (
            <p className="empty-state">
              No tenancy requests. Tenants submit requests from their side after
              browsing available units.
            </p>
          )}
        </section>
      )}

      {/* ---------- Invite modal ---------- */}
      <Modal
        open={inviteOpen}
        title="Invite a tenant"
        onClose={() => setInviteOpen(false)}
      >
        <form className="modal-form" onSubmit={submitInvite}>
          <p className="form-note">
            The tenant will receive an email with a setup link. They set their
            own password and become active.
          </p>
          <label>
            <span>Full name</span>
            <input name="fullName" required minLength={2} />
          </label>
          <label>
            <span>Email</span>
            <input name="email" type="email" required />
          </label>
          <label>
            <span>Phone (optional)</span>
            <input name="phone" type="tel" placeholder="+2547XXXXXXXX" />
          </label>
          <label>
            <span>Assign unit (optional)</span>
            <select name="unitId" defaultValue="">
              <option value="">— No unit assigned —</option>
              {unitOptions(null)}
            </select>
          </label>
          {availableUnits.length === 0 && (
            <p className="form-note">
              You have no unoccupied units available to assign. You can assign a
              unit later from the tenant list.
            </p>
          )}
          <div className="modal__actions">
            <button
              type="button"
              className="button button--quiet"
              onClick={() => setInviteOpen(false)}
              disabled={submitting}
            >
              Cancel
            </button>
            <button className="button" type="submit" disabled={submitting}>
              {submitting ? "Sending..." : "Send invitation"}
            </button>
          </div>
        </form>
      </Modal>

      {/* ---------- Reassign unit modal ---------- */}
      <Modal
        open={!!assignTarget}
        title="Assign unit"
        onClose={() => setAssignTarget(null)}
      >
        {assignTarget && (
          <form className="modal-form" onSubmit={submitAssign}>
            <p style={{ marginBottom: 8 }}>
              Assign a unit to <strong>{assignTarget.fullName}</strong> (
              {assignTarget.email})
            </p>
            {assignTarget.assignedUnitNumber && (
              <p className="form-note">
                Currently assigned: {assignTarget.assignedPropertyName} ·{" "}
                {assignTarget.assignedUnitNumber}. Selecting a new unit will
                deactivate this assignment.
              </p>
            )}
            <label>
              <span>Unit</span>
              <select
                name="unitId"
                defaultValue={
                  assignTarget.assignedUnitId
                    ? String(assignTarget.assignedUnitId)
                    : ""
                }
              >
                <option value="">— Unassign —</option>
                {unitOptions(assignTarget.assignedUnitId)}
                {assignTarget.assignedUnitId &&
                  !availableUnits.some(
                    (u) => u.unitId === assignTarget.assignedUnitId,
                  ) && (
                    <option value={assignTarget.assignedUnitId}>
                      {assignTarget.assignedPropertyName} ·{" "}
                      {assignTarget.assignedUnitNumber} (current)
                    </option>
                  )}
              </select>
            </label>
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
                {submitting ? "Saving..." : "Save assignment"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* ---------- Resend modal ---------- */}
      <Modal
        open={!!resendTarget}
        title="Resend invitation"
        onClose={() => setResendTarget(null)}
      >
        {resendTarget && (
          <div>
            <p>
              Resend the invitation to <strong>{resendTarget.fullName}</strong>{" "}
              ({resendTarget.email})? The previous link will be invalidated.
            </p>
            <div className="modal__actions">
              <button
                type="button"
                className="button button--quiet"
                onClick={() => setResendTarget(null)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button"
                onClick={confirmResend}
                disabled={submitting}
              >
                {submitting ? "Sending..." : "Resend invite"}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* ---------- Approve modal ---------- */}
      <Modal
        open={!!approveTarget}
        title="Approve tenancy request"
        onClose={() => setApproveTarget(null)}
      >
        {approveTarget && (
          <form className="modal-form" onSubmit={submitApprove}>
            <p style={{ marginBottom: 8 }}>
              Approve <strong>{approveTarget.tenantName}</strong> for{" "}
              {approveTarget.propertyName} · {approveTarget.unitNumber}?
            </p>
            <p style={{ fontSize: 13, color: "#6b7280" }}>
              Monthly rent: KES{" "}
              {Number(approveTarget.monthlyRent || 0).toLocaleString("en-KE")} ·
              Requested start: {fmtDate(approveTarget.requestedStartDate)}
            </p>
            <p className="form-note">
              This creates an ACTIVE lease, marks the unit occupied, creates a
              security deposit, and generates the first rent charge — all in one
              transaction.
            </p>
            <label>
              <span>Lease end date</span>
              <input name="endDate" type="date" required />
            </label>
            <label>
              <span>Security deposit (KES, defaults to one month's rent)</span>
              <input
                name="securityDepositAmount"
                type="number"
                min="0"
                placeholder={String(approveTarget.monthlyRent || "")}
              />
            </label>
            <div className="modal__actions">
              <button
                type="button"
                className="button button--quiet"
                onClick={() => setApproveTarget(null)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button className="button" type="submit" disabled={submitting}>
                {submitting ? "Approving..." : "Approve & create lease"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* ---------- Reject modal ---------- */}
      <Modal
        open={!!rejectTarget}
        title="Reject tenancy request"
        onClose={() => setRejectTarget(null)}
      >
        {rejectTarget && (
          <form className="modal-form" onSubmit={submitReject}>
            <p>
              Reject <strong>{rejectTarget.tenantName}</strong>'s request for{" "}
              {rejectTarget.propertyName} · {rejectTarget.unitNumber}? The
              tenant will be notified.
            </p>
            <label>
              <span>Reason (optional, shared with tenant)</span>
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
                // type="button"
                className="button button--danger"
                type="submit"
                disabled={submitting}
              >
                {submitting ? "Rejecting..." : "Reject request"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </DashboardShell>
  );
}
