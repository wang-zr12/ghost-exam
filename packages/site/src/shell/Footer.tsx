import { Link } from "react-router-dom";
import { footer } from "../copy.js";
import { REPO_URL } from "../repo.js";
import "./Footer.css";

export function Footer(): React.JSX.Element {
  return (
    <footer className="footer">
      <div className="footer__inner">
        <Link to="/?intro=1" className="footer__link">Watch the intro</Link>
        <Link to="/byo" className="footer__link">
          {footer.byo}
        </Link>
        <span className="footer__built">{footer.builtWithKiro}</span>
        <a className="footer__link" href={REPO_URL} rel="noreferrer">
          {footer.repo}
        </a>
        <Link to="/about" className="footer__link">
          {footer.licenses}
        </Link>
      </div>
    </footer>
  );
}
