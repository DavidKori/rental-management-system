import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import FormInput from "../components/FormInput.jsx";
import Icon from "../components/Icon.jsx";
import Logo from "../components/Logo.jsx";
import LoadingIndicator from "../components/LoadingIndicator.jsx";
import heroImage from "../assets/images/kilifi-apartments.png";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?\d{9,15}$/;

export default function SignupPage() {
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: "",
  });
  const [errors, setErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const { signup } = useAuth();
  const navigate = useNavigate();

  const validate = () => {
    const next = {};
    if (!form.fullName || form.fullName.trim().length < 2)
      next.fullName = "Full name must be at least 2 characters.";
    if (!EMAIL_RE.test(form.email)) next.email = "Enter a valid email address.";
    if (form.phone && !PHONE_RE.test(form.phone.trim()))
      next.phone = "Phone must be 9–15 digits, optional leading +.";
    if (!form.password || form.password.length < 6)
      next.password = "Password must be at least 6 characters.";
    if (form.confirmPassword !== form.password)
      next.confirmPassword = "Passwords do not match.";
    setErrors(next);
    return !Object.keys(next).length;
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!validate()) return;
    setLoading(true);
    setErrors({});
    try {
      const user = await signup({
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || null,
        password: form.password,
        role: "LANDLORD",
      });
      navigate("/landlord/dashboard", { replace: true });
    } catch (error) {
      let message = error.message || "The request could not be completed.";
      let fieldErrors = {};
      if (error.status === 409) {
        message = "That email is already registered. Try signing in instead.";
        fieldErrors.email = message;
      } else if (error.status === 403) {
        message = "Public signup is for landlords only.";
      } else if (error.status === 400 && error.data?.message) {
        message = error.data.message;
      }
      setErrors({ ...fieldErrors, form: message });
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
            Join KCRPMS
          </span>
          <h1>Run your rentals with clarity from day one.</h1>
          <p>
            Create a landlord account to manage properties, tenants, leases, and
            rent — all in one dependable place.
          </p>
          <div>
            <span>
              <Icon name="check" />
              Free landlord account
            </span>
            <span>
              <Icon name="check" />
              Secure role-based access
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
            Create account
          </span>
          <h2>Create your landlord account</h2>
          <p>Start managing your rentals in a few minutes.</p>
          <form onSubmit={submit} noValidate>
            {errors.form && (
              <div className="form-error" role="alert">
                {errors.form}
              </div>
            )}
            <FormInput
              id="fullName"
              label="Full name"
              type="text"
              autoComplete="name"
              placeholder="e.g. Amina Mwangi"
              value={form.fullName}
              error={errors.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            />
            <FormInput
              id="email"
              label="Email address"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={form.email}
              error={errors.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
            <FormInput
              id="phone"
              label="Phone (optional)"
              type="tel"
              autoComplete="tel"
              placeholder="+254 7XX XXX XXX"
              value={form.phone}
              error={errors.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
            <div className="password-field">
              <FormInput
                id="password"
                label="Password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="At least 6 characters"
                value={form.password}
                error={errors.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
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
            <div className="form-options">
              <label>
                <input type="checkbox" required />I agree to the KCRPMS terms of
                use
              </label>
            </div>
            <button className="button button--full" disabled={loading}>
              {loading ? (
                <LoadingIndicator label="Creating account..." />
              ) : (
                <>
                  Create account <Icon name="arrow" size={17} />
                </>
              )}
            </button>
          </form>
          <small className="login-help">
            Already have an account? <Link to="/login">Sign in</Link>
          </small>
          <small className="login-help">
            Tenants are invited by their landlord — no public signup.
          </small>
        </div>
      </section>
    </main>
  );
}
