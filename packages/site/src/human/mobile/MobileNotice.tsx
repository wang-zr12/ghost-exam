import { Link } from "react-router-dom";
import { mobileNotice } from "../../copy.js";
import "./mobile.css";

// The phone notice (R15.1-R15.3). On a phone, show the copy-deck "best on a
// keyboard" message with a link to watch a replay instead. It never starts a
// shift and never disparages the device.

export function MobileNotice(): React.JSX.Element {
  return (
    <section className="mobile-notice">
      <h1 className="mobile-notice__title">{mobileNotice.title}</h1>
      <p className="mobile-notice__body">{mobileNotice.body}</p>
      <Link className="btn btn--primary" to="/replay">
        {mobileNotice.cta}
      </Link>
    </section>
  );
}
