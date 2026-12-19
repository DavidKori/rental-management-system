import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import FormInput from "../components/FormInput.jsx";
import Icon from "../components/Icon.jsx";
import Logo from "../components/Logo.jsx";
import LoadingIndicator from "../components/LoadingIndicator.jsx";
import heroImage from "../assets/images/kilifi-apartments.png";

export default function LoginPage() {
  const [form, setForm] = useState({
    email: "",
    password: "",
    remember: false,
  });
  const [errors, setErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const { login, startPreview } = useAuth();
  const navigate = useNavigate();
  const destination = (role) =>
    role === "LANDLORD" ? "/landlord/dashboard" : "/tenant/dashboard";
  const validate = () => {
    const next = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email))
      next.email = "Enter a valid email address.";
    if (!form.password) next.password = "Password is required.";
    setErrors(next);
    return !Object.keys(next).length;
  };
  const submit = async (event) => {
    event.preventDefault();
    if (!validate()) return;
    setLoading(true);
    setErrors({});
    try {
      const user = await login(form);
      navigate(destination(user.role), { replace: true });
    } catch (error) {
      setErrors({
        form:
          error.status === 403
            ? "This account is inactive. Contact an administrator."
            : error.message,
      });
    } finally {
      setLoading(false);
    }
  };
  const preview = (role) => navigate(destination(startPreview(role)));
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
            Welcome to KCRPMS
          </span>
          <h1>Better rental management starts with a clear view.</h1>
          <p>
            One dependable place for landlords and tenants to stay informed,
            organized, and connected.
          </p>
          <div>
            <span>
              <Icon name="check" />
              Secure role-based access
            </span>
            <span>
              <Icon name="check" />
              Clear rental records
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
            Account access
          </span>
          <h2>Welcome back</h2>
          <p>Sign in to access your KCRPMS account.</p>
          <form onSubmit={submit} noValidate>
            {errors.form && (
              <div className="form-error" role="alert">
                {errors.form}
              </div>
            )}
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
            <div className="password-field">
              <FormInput
                id="password"
                label="Password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Enter your password"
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
            <div className="form-options">
              <label>
                <input
                  type="checkbox"
                  checked={form.remember}
                  onChange={(e) =>
                    setForm({ ...form, remember: e.target.checked })
                  }
                />
                Remember me
              </label>
              <a href="#forgot">Forgot password?</a>
            </div>
            <button className="button button--full" disabled={loading}>
              {loading ? (
                <LoadingIndicator label="Signing in..." />
              ) : (
                <>
                  Sign in <Icon name="arrow" size={17} />
                </>
              )}
            </button>
          </form>
          <div className="preview-access">
            <span>Preview the interface</span>
            <p>Use sample data without connecting to the backend.</p>
            <div>
              <button onClick={() => preview("LANDLORD")}>Landlord demo</button>
              <button onClick={() => preview("TENANT")}>Tenant demo</button>
            </div>
          </div>
          <small className="login-help">
            New here? <Link to="/signup">Create a landlord account</Link>
          </small>
          <small className="login-help">
            Need help? Contact your KCRPMS administrator.
          </small>
        </div>
      </section>
    </main>
  );
}
