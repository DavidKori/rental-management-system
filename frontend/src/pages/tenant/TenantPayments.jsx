import { useCallback, useEffect, useMemo, useState } from "react";
import DashboardShell from "../../components/DashboardShell.jsx";
import StatisticsCard from "../../components/StatisticsCard.jsx";
import LoadingIndicator from "../../components/LoadingIndicator.jsx";
import Modal from "../../components/Modal.jsx";
import Icon from "../../components/Icon.jsx";
import { api, apiConfig } from "../../services/api.js";
import { useAuth } from "../../context/AuthContext.jsx";

const E = apiConfig.endpoints;

const fmtKES = (v) =>
  `KES ${Number(v || 0).toLocaleString("en-KE", {
    maximumFractionDigits: 0,
  })}`;

const fmtDate = (
  v,
  opts = { day: "2-digit", month: "short", year: "numeric" },
) => {
  if (!v) return "—";
  const d = new Date(String(v).replace(" ", "T"));
  return isNaN(d) ? v : d.toLocaleDateString("en-KE", opts);
};

const fmtMonth = (v) => {
  if (!v) return "—";
  const d = new Date(String(v).replace(" ", "T"));
  return isNaN(d)
    ? v
    : d.toLocaleDateString("en-KE", { month: "long", year: "numeric" });
};

export default function TenantPayments() {
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  /* ---------------- M-Pesa payment modal state ---------------- */
  const { user } = useAuth();
  const [payOpen, setPayOpen] = useState(false);
  const [payPhone, setPayPhone] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [paying, setPaying] = useState(false);
  const [payStatus, setPayStatus] = useState(null);
  // payStatus: null | { paymentId, state: "PENDING" | "CONFIRMED" | "REVERSED" }
  const [payError, setPayError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get(E.dashboard);
      setDashboard(res.data || null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /* ---------------- Default form values from dashboard/user ---------------- */
  useEffect(() => {
    if (user?.phone) setPayPhone(user.phone);
  }, [user]);

  useEffect(() => {
    if (dashboard) {
      const out = Number(dashboard.balance?.outstanding || 0);
      setPayAmount(out > 0 ? String(out) : "");
    }
  }, [dashboard]);

  /* ---------------- Poll M-Pesa status while PENDING ---------------- */
  useEffect(() => {
    if (!payStatus || payStatus.state !== "PENDING") return;
    const t = setInterval(async () => {
      try {
        const res = await api.get(E.mpesaStatus(payStatus.paymentId));
        if (res.data && res.data.status !== "PENDING") {
          setPayStatus({
            paymentId: payStatus.paymentId,
            state: res.data.status,
          });
          if (res.data.status === "CONFIRMED") {
            await load();
          }
          clearInterval(t);
        }
      } catch {
        // transient error — keep polling
      }
    }, 3000);
    return () => clearInterval(t);
  }, [payStatus, load]);

  /* ---------------- Initiate STK Push ---------------- */
  const initiatePay = async (e) => {
    e.preventDefault();
    setPayError("");
    setPaying(true);
    try {
      const res = await api.post(E.mpesaStkPush, {
        amount: Number(payAmount),
        phone: payPhone,
      });
      setPayStatus({ paymentId: res.data.paymentId, state: "PENDING" });
    } catch (err) {
      setPayError(err.message);
    } finally {
      setPaying(false);
    }
  };

  const closePayModal = () => {
    setPayOpen(false);
    setPayStatus(null);
    setPayError("");
  };

  const stats = useMemo(() => {
    if (!dashboard) return [];
    const lease = dashboard.lease;
    const outstanding = Number(dashboard.balance?.outstanding || 0);
    const charges = dashboard.balance?.charges || [];
    const nextCharge = charges[0] || null;

    if (!lease) {
      return [
        {
          icon: "wallet",
          label: "Monthly rent",
          value: "—",
          note: "No active lease",
        },
        {
          icon: "calendar",
          label: "Next payment due",
          value: "—",
          note: "—",
          tone: "amber",
        },
        { icon: "check", label: "Current status", value: "—", note: "—" },
        {
          icon: "wallet",
          label: "Outstanding balance",
          value: "—",
          note: "—",
          tone: "blue",
        },
      ];
    }

    return [
      {
        icon: "wallet",
        label: "Monthly rent",
        value: fmtKES(lease.monthlyRent),
        note: "Current lease",
      },
      {
        icon: "calendar",
        label: "Next payment due",
        value: nextCharge ? fmtDate(nextCharge.dueDate) : "—",
        note: nextCharge
          ? `Outstanding ${fmtKES(outstanding)}`
          : "No outstanding rent",
        tone: "amber",
      },
      {
        icon: "check",
        label: "Current status",
        value: outstanding > 0 ? "Outstanding" : "Up to date",
        note: `Paid this month ${fmtKES(dashboard.payments?.paidThisMonth)}`,
      },
      {
        icon: "wallet",
        label: "Outstanding balance",
        value: fmtKES(outstanding),
        note:
          outstanding === 0
            ? "Account up to date"
            : `${charges.length} charge${charges.length === 1 ? "" : "s"} pending`,
        tone: "blue",
      },
    ];
  }, [dashboard]);

  const lease = dashboard?.lease;
  const outstanding = Number(dashboard?.balance?.outstanding || 0);
  const nextCharge = dashboard?.balance?.charges?.[0] || null;
  const lastPayment = dashboard?.payments?.lastPayment || null;

  return (
    <DashboardShell title="Rent Payments">
      <div className="page-intro">
        <div>
          <h2>Rent payments</h2>
          <p>
            Stay informed about your current rent position and next due date.
          </p>
        </div>
        {lease && outstanding > 0 && (
          <button className="button" onClick={() => setPayOpen(true)}>
            <Icon name="wallet" size={18} /> Pay with M-Pesa
          </button>
        )}
      </div>

      {error && <div className="form-error">{error}</div>}

      {loading ? (
        <LoadingIndicator label="Loading payments..." />
      ) : !dashboard ? (
        <div className="empty">
          <strong>No payment data</strong>
          <p>We couldn't load your payment summary. Try again shortly.</p>
        </div>
      ) : (
        <>
          <div className="stats-grid stats-grid--four">
            {stats.map((s) => (
              <StatisticsCard key={s.label} {...s} />
            ))}
          </div>

          {!lease ? (
            <section className="payment-callout">
              <div>
                <h3>No active lease</h3>
                <p>Payment information will appear once your lease starts.</p>
              </div>
            </section>
          ) : outstanding > 0 ? (
            <section className="payment-callout">
              <div>
                <h3>You have outstanding rent</h3>
                <p>
                  {fmtKES(outstanding)} across{" "}
                  {dashboard.balance.charges.length} charge
                  {dashboard.balance.charges.length === 1 ? "" : "s"}.
                  {lastPayment
                    ? ` Last payment ${fmtKES(lastPayment.amount)} on ${fmtDate(lastPayment.paidAt)}.`
                    : " No payments recorded yet."}
                </p>
              </div>
              <span>
                {nextCharge
                  ? `Next due: ${fmtDate(nextCharge.dueDate, { day: "2-digit", month: "long" })}`
                  : "No upcoming charges"}
              </span>
            </section>
          ) : (
            <section className="payment-callout">
              <div>
                <h3>Your rent is up to date</h3>
                <p>
                  {lastPayment
                    ? `The payment of ${fmtKES(lastPayment.amount)} was recorded on ${fmtDate(lastPayment.paidAt)}.`
                    : "No payments recorded yet."}
                </p>
              </div>
              <span>
                {nextCharge
                  ? `Next due: ${fmtDate(nextCharge.dueDate, { day: "2-digit", month: "long" })}`
                  : "No upcoming charges"}
              </span>
            </section>
          )}
        </>
      )}

      {/* ---------------- M-Pesa payment modal ---------------- */}
      <Modal
        open={payOpen}
        title="Pay rent with M-Pesa"
        onClose={closePayModal}
      >
        {!payStatus ? (
          <form className="modal-form" onSubmit={initiatePay}>
            <p className="form-note">
              You'll receive an M-Pesa prompt on your phone. Enter your M-Pesa
              PIN to complete the payment.
            </p>
            <label>
              <span>Amount (KES)</span>
              <input
                type="number"
                min="1"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                required
              />
            </label>
            <label>
              <span>M-Pesa phone number</span>
              <input
                type="tel"
                value={payPhone}
                onChange={(e) => setPayPhone(e.target.value)}
                placeholder="2547XXXXXXXX"
                required
              />
            </label>
            {payError && <div className="form-error">{payError}</div>}
            <div className="modal__actions">
              <button
                type="button"
                className="button button--quiet"
                onClick={closePayModal}
                disabled={paying}
              >
                Cancel
              </button>
              <button className="button" type="submit" disabled={paying}>
                {paying ? "Sending prompt..." : "Send M-Pesa prompt"}
              </button>
            </div>
          </form>
        ) : payStatus.state === "PENDING" ? (
          <div className="modal-form">
            <LoadingIndicator label="Waiting for M-Pesa confirmation..." />
            <p className="form-note">
              Check your phone and enter your M-Pesa PIN. This dialog will
              update automatically once Safaricom confirms the payment.
            </p>
            <div className="modal__actions">
              <button
                type="button"
                className="button button--quiet"
                onClick={closePayModal}
              >
                Close
              </button>
            </div>
          </div>
        ) : payStatus.state === "CONFIRMED" ? (
          <div className="modal-form">
            <div className="notification notification--success">
              Payment confirmed. Your rent has been updated.
            </div>
            <div className="modal__actions">
              <button type="button" className="button" onClick={closePayModal}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="modal-form">
            <div className="form-error">
              Payment did not complete. You can try again, or contact your
              landlord if you were debited.
            </div>
            <div className="modal__actions">
              <button
                type="button"
                className="button button--quiet"
                onClick={() => setPayStatus(null)}
              >
                Try again
              </button>
              <button type="button" className="button" onClick={closePayModal}>
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>
    </DashboardShell>
  );
}
