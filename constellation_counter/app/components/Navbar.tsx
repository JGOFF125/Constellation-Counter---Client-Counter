import Link from "next/link";
import SparkBrand from "./SparkBrand";

// Dejo a la mano el tablero y el login de demo
export default function Navbar() {
  return (
    <header className="topbar">
      <Link
        href="/dashboard"
        className="brand"
        aria-label="Constellation Counter dashboard"
      >
        <span className="brand-mark" aria-hidden="true">
          <SparkBrand />
        </span>
        <span>
          <strong>
            Constellation<span className="brand-counter"> Counter</span>
          </strong>
          <small>TELUS Spark · Science Centre</small>
        </span>
      </Link>
      <div className="topbar-actions">
        <span className="prototype-badge">
          <span />
          Prototype
        </span>
        <Link className="account-link" href="/login">
          Demo login
        </Link>
      </div>
    </header>
  );
}
