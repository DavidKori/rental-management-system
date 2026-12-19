import { useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/Navbar.jsx";
import Footer from "../components/Footer.jsx";
import Icon from "../components/Icon.jsx";
import Notification from "../components/Notification.jsx";
import heroImage from "../assets/images/kilifi-apartments.png";

const features = [
  [
    "building",
    "Property Management",
    "Keep every registered property organized in one reliable workspace.",
  ],
  [
    "home",
    "Unit Management",
    "Track rental units, monthly rent, and occupancy status at a glance.",
  ],
  [
    "users",
    "Tenant Management",
    "Maintain accurate tenant information and tenancy records.",
  ],
  [
    "file",
    "Lease Management",
    "Follow agreements, key dates, deposits, and lease status.",
  ],
  [
    "wallet",
    "Rent Payment Tracking",
    "Record and monitor monthly rent payments in Kenyan Shillings.",
  ],
  [
    "tool",
    "Maintenance Management",
    "Submit, prioritize, and follow maintenance requests to completion.",
  ],
];

export default function LandingPage() {
  const [sent, setSent] = useState(false);
  const submit = (event) => {
    event.preventDefault();
    setSent(true);
    event.currentTarget.reset();
  };
  return (
    <div className="public-page">
      <Navbar />
      <main>
        <section
          className="hero"
          style={{ backgroundImage: `url(${heroImage})` }}
        >
          <div className="hero__overlay" />
          <div className="container hero__content">
            <span className="eyebrow eyebrow--light">
              <i />
              Rental management, made clearer
            </span>
            <h1>
              Simplifying Property
              <br />
              Rental Management
            </h1>
            <p>
              Manage rental properties, tenants, leases, rent payments, and
              maintenance requests efficiently through one centralized platform.
            </p>
            <div className="hero__actions">
              <Link className="button button--light" to="/login">
                Get started <Icon name="arrow" size={18} />
              </Link>
              <Link className="button button--glass" to="/login">
                Log in
              </Link>
            </div>
            <div className="hero__trust">
              <span>
                <Icon name="check" size={17} /> Landlord tools
              </span>
              <span>
                <Icon name="check" size={17} /> Tenant access
              </span>
              <span>
                <Icon name="check" size={17} /> Secure records
              </span>
            </div>
          </div>
        </section>
        <section className="section about" id="about">
          <div className="container about__grid">
            <div className="about__visual">
              <img
                src={heroImage}
                alt="Modern residential apartments surrounded by tropical gardens"
              />
              <div className="about__note">
                <strong>One shared platform</strong>
                <span>Built around better landlord–tenant relationships.</span>
              </div>
            </div>
            <div>
              <span className="eyebrow">
                <i />
                About the platform
              </span>
              <h2>
                Rental operations should feel organized, not overwhelming.
              </h2>
              <p>
                KCRPMS is a digital property rental management platform designed
                to simplify rental operations by connecting landlords and
                tenants through an organized and accessible system.
              </p>
              <div className="about__points">
                <span>
                  <Icon name="check" />
                  Centralized rental records
                </span>
                <span>
                  <Icon name="check" />
                  Clear communication and status
                </span>
                <span>
                  <Icon name="check" />
                  Role-specific, accessible tools
                </span>
              </div>
              <Link className="text-link" to="/login">
                Explore the platform <Icon name="arrow" size={17} />
              </Link>
            </div>
          </div>
        </section>
        <section className="section section--soft" id="features">
          <div className="container">
            <div className="section-heading">
              <span className="eyebrow">
                <i />
                Everything in one place
              </span>
              <h2>Tools for the full rental journey</h2>
              <p>
                Purpose-built workflows make day-to-day property management
                clear for landlords and tenants alike.
              </p>
            </div>
            <div className="feature-grid">
              {features.map(([icon, title, text], index) => (
                <article className="feature-card" key={title}>
                  <span className="feature-card__number">0{index + 1}</span>
                  <span className="feature-card__icon">
                    <Icon name={icon} />
                  </span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                  <span className="feature-card__link">
                    Learn more <Icon name="arrow" size={15} />
                  </span>
                </article>
              ))}
            </div>
          </div>
        </section>
        <section className="section steps" id="how-it-works">
          <div className="container">
            <div className="section-heading section-heading--light">
              <span className="eyebrow eyebrow--light">
                <i />
                How it works
              </span>
              <h2>From access to action in three steps</h2>
              <p>
                A focused experience that helps every user find what they need.
              </p>
            </div>
            <div className="steps__grid">
              {[
                [
                  "01",
                  "Register or receive an account",
                  "Start with secure access created for your role.",
                ],
                [
                  "02",
                  "Open your dashboard",
                  "See the landlord or tenant workspace designed for you.",
                ],
                [
                  "03",
                  "Manage rental activity",
                  "Follow records, payments, leases, and maintenance.",
                ],
              ].map(([n, title, text]) => (
                <article key={n}>
                  <span>{n}</span>
                  <div>
                    <h3>{title}</h3>
                    <p>{text}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
        <section className="section contact" id="contact">
          <div className="container contact__grid">
            <div>
              <span className="eyebrow">
                <i />
                Contact us
              </span>
              <h2>Have a question about KCRPMS?</h2>
              <p>
                Send a message and the KCRPMS support team will respond through
                the contact details you provide.
              </p>
              <div className="contact__details">
                <div>
                  <Icon name="file" />
                  <span>
                    <small>Email</small>
                    <a href="mailto:peteragira18@gmail.com">
                      peteragira18@gmail.com
                    </a>
                  </span>
                </div>
                <div>
                  <Icon name="user" />
                  <span>
                    <small>Phone</small>
                    <a href="tel: +254768628863">+254768628863</a>
                  </span>
                </div>
              </div>
            </div>
            <form className="contact-form" onSubmit={submit}>
              <Notification
                message={
                  sent
                    ? "Your message is ready for submission. Backend connection is required to deliver it."
                    : ""
                }
              />
              <div className="form-row">
                <label>
                  Name
                  <input required placeholder="Your full name" />
                </label>
                <label>
                  Email
                  <input type="email" required placeholder="you@example.com" />
                </label>
              </div>
              <label>
                Subject
                <input required placeholder="How can we help?" />
              </label>
              <label>
                Message
                <textarea
                  required
                  rows="5"
                  placeholder="Tell us more about your question..."
                />
              </label>
              <button className="button" type="submit">
                Send message <Icon name="arrow" size={17} />
              </button>
            </form>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
