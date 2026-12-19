import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import FormInput from "../components/FormInput.jsx";
import Icon from "../components/Icon.jsx";
import Logo from "../components/Logo.jsx";
import LoadingIndicator from "../components/LoadingIndicator.jsx";
import heroImage from "../assets/images/kilifi-apartments.png";

export default function AcceptInvitePage() {
  const [params] = useSearchParams();
  const token = params.get("token") || "";
  const [form, setForm] = useState({ password: "", confirmPassword: "" });
  const [errors, setErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const { acceptInvite } = useAuth();
  const navigate = useNavigate();

  const tokenMissing = useMemo(() => !token, [token]);

  const validate = () => {
    const next = {};
    if (!form.password || form.password.length < 6)
      next.password = "Password must be at least 6 characters.";
    if (form.confirmPassword !== form.password)
      next.confirmPassword = "Passwords do not match.";
    setErrors(next);
    return !Object.keys(next).length;
  };

  const submit = async (event) => {
    event.preventDefault();
    if (tokenMissing) return;
    if (!validate()) return;
    setLoading(true);
    setErrors({});
    try {
      const user = await acceptInvite({ token, password: form.password });
      navigate(
        user.role === "LANDLORD" ? "/landlord/dashboard" : "/tenant/dashboard",
        {
          replace: true,
        },
      );
    } catch (error) {
      setErrors({ form: error.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="login-page">
      <section
        className="login-visual"
        style={{ backgroundImage: `url(${heroImage})` }}
      >
        <div className="login-visual__shade" />
        <div className="login-visual__top">
          <Logo light />
        </div>
        <div className="login-visual__copy">
          <span className="eyebrow eyebrow--light">
            <i />
            Tenant onboarding
          </span>
          <h1>Set your password and step into your tenancy.</h1>
          <p>
            Your landlord invited you to KCRPMS. Choose a password to activate
            your account and access your lease, payments, and maintenance.
          </p>
          <div>
            <span>
              <Icon name="check" />
              Secure invitation link
            </span>
            <span>
              <Icon name="check" />
              One-time setup
            </span>
          </div>
        </div>
        <small>Serving rental communities across Kilifi County</small>
      </section>
      <section className="login-panel">
        <div className="login-panel__inner">
          <Link className="login-back" to="/">
            <span>←</span> Back to home
          </Link>
          <div className="login-brand-mobile">
            <Logo />
          </div>
          <span className="eyebrow">
            <i />
            Accept invitation
          </span>
          <h2>Set your password</h2>
          <p>Your invitation expires in 72 hours.</p>
          {tokenMissing ? (
            <div className="form-error" role="alert">
              This invitation link is missing its token. Ask your landlord to
              resend the invite.
            </div>
          ) : (
            <form onSubmit={submit} noValidate>
              {errors.form && (
                <div className="form-error" role="alert">
                  {errors.form}
                </div>
              )}
              <div className="password-field">
                <FormInput
                  id="password"
                  label="New password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="At least 6 characters"
                  value={form.password}
                  error={errors.password}
                  onChange={(e) =>
                    setForm({ ...form, password: e.target.value })
                  }
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  <Icon name="eye" size={18} />
                </button>
              </div>
              <div className="password-field">
                <FormInput
                  id="confirmPassword"
                  label="Confirm password"
                  type={showConfirm ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  value={form.confirmPassword}
                  error={errors.confirmPassword}
                  onChange={(e) =>
                    setForm({ ...form, confirmPassword: e.target.value })
                  }
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm(!showConfirm)}
                  aria-label={showConfirm ? "Hide password" : "Show password"}
                >
                  <Icon name="eye" size={18} />
                </button>
              </div>
              <button className="button button--full" disabled={loading}>
                {loading ? (
                  <LoadingIndicator label="Activating account..." />
                ) : (
                  <>
                    Activate account <Icon name="arrow" size={17} />
                  </>
                )}
              </button>
            </form>
          )}
          <small className="login-help">
            Already activated? <Link to="/login">Sign in</Link>
          </small>
        </div>
      </section>
    </main>
  );
}
