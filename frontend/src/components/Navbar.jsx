import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import Logo from "./Logo.jsx";
import Icon from "./Icon.jsx";

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <header className="public-nav">
      <div className="container public-nav__inner">
        <Logo />
        <button
          className="public-nav__toggle"
          onClick={() => setOpen(!open)}
          aria-label="Toggle navigation"
          aria-expanded={open}
        >
          <Icon name={open ? "close" : "menu"} />
        </button>
        <nav className={open ? "is-open" : ""} aria-label="Main navigation">
          <NavLink to="/" onClick={close}>
            Home
          </NavLink>
          <a href="/#about" onClick={close}>
            About
          </a>
          <a href="/#features" onClick={close}>
            Features
          </a>
          <a href="/#contact" onClick={close}>
            Contact
          </a>
          <Link className="nav-login" to="/login" onClick={close}>
            Log in
          </Link>
          <Link className="button button--small" to="/login" onClick={close}>
            Get started <Icon name="arrow" size={16} />
          </Link>
        </nav>
      </div>
    </header>
  );
}
