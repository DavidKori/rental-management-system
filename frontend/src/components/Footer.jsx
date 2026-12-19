import Logo from "./Logo.jsx";
export default function Footer() {
  return (
    <footer className="footer">
      <div className="container footer__grid">
        <div>
          <Logo light />
          <p>
            A simpler, more transparent way for Kilifi landlords and tenants to
            manage rental relationships.
          </p>
        </div>
        <div>
          <h3>Explore</h3>
          <a href="/#about">About KCRPMS</a>
          <a href="/#features">Features</a>
          <a href="/#how-it-works">How it works</a>
        </div>
        <div>
          <h3>Account</h3>
          <a href="/login">Landlord access</a>
          <a href="/login">Tenant access</a>
          <a href="/#contact">Contact support</a>
        </div>
        <div>
          <h3>Contact</h3>
          <p>
            Email:{" "}
            <a href="mailto:peteragira18@gmail.com" target="_blank">
              peteragira18@gmail.com
            </a>
          </p>
          <p>
            Phone:{" "}
            <a href="tel:+254768628863" target="_blank">
              +254768628863
            </a>
          </p>
          <p>Kilifi County, Kenya</p>
        </div>
      </div>
      <div className="container footer__bottom">
        <span>© {new Date().getFullYear()} KCRPMS. All rights reserved.</span>
        <span>Built for better rental management.</span>
      </div>
    </footer>
  );
}
