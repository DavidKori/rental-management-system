import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import FormInput from "../components/FormInput.jsx";
import Icon from "../components/Icon.jsx";
import Logo from "../components/Logo.jsx";
import LoadingIndicator from "../components/LoadingIndicator.jsx";
import heroImage from "../assets/images/kilifi-apartments.png";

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
  const [loading, setLoading] = useState(false);
  const { signup } = useAuth();
  const navigate = useNavigate();

  const validate = () => {
    const next = {};
    if (!form.fullName.trim() || form.fullName.trim().length < 2)
      next.fullName = "Enter your full name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email))
      next.email = "Enter a valid email address.";
    if (form.phone && !/^\+?\d{9,15}$/.test(form.phone))
      next.phone = "Phone must be 9–15 digits, optional leading +.";
    if (!form.password || form.password.length < 6)
      next.password = "Password must be at least 6 characters.";
    if (form.password !== form.confirmPassword)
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
      navigate(
        user.role === "LANDLORD" ? "/landlord/dashboard" : "/tenant/dashboard",
        { replace: true },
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
            Join KCRPMS
          </span>
          <h1>Set up your landlord account in minutes.</h1>
          <p>
            Create properties, add tenants, track leases and payments — all in
            one organized workspace.
          </p>
          <div>
            <span>
              <Icon name="check" />
              Free landlord registration
            </span>
            <span>
              <Icon name="check" />
              Invite your own tenants
            </span>
          </div>
        </div>
        <small>Tenants are invited by their landlord — no self signup.</small>
      </section>

      <section className="login-panel">
        <div className="login-panel__inner">
          <Link className="login-back" to="/login">
            <span>←</span> Back to login
          </Link>
          <div className="login-brand-mobile">
            <Logo />
          </div>
          <span className="eyebrow">
            <i />
            Landlord signup
          </span>
          <h2>Create your account</h2>
          <p>Public signup is for landlords only.</p>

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
              placeholder="Your full name"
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
              placeholder="+2547xxxxxxxx"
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

            <FormInput
              id="confirmPassword"
              label="Confirm password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              placeholder="Repeat your password"
              value={form.confirmPassword}
              error={errors.confirmPassword}
              onChange={(e) =>
                setForm({ ...form, confirmPassword: e.target.value })
              }
            />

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
            Already registered? <Link to="/login">Sign in</Link>
          </small>
        </div>
      </section>
    </main>
  );
}
