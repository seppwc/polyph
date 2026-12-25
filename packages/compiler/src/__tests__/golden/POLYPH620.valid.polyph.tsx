import { Link } from "polyph";

export const Named = ({ label, inputProps, to }) => (
  <form>
    <button>Save</button>
    <button>{label}</button>
    <button aria-label="Close"><svg /></button>
    <button><svg><title>Close</title></svg></button>
    <Link to={to}><img src="/home.png" alt="Home" /></Link>
    <label>Email <input type="email" /></label>
    <label for="name">Name</label>
    <input id="name" />
    <input type="hidden" />
    <input type="submit" />
    <input {...inputProps} />
    <select aria-label="Sort"><option>One</option></select>
    <textarea aria-labelledby="notes" />
    <img src="/divider.png" alt="" />
  </form>
);
