export const Unnamed = ({ form }) => (
  <form>
    <button />
    <button><svg><path d="M0 0" /></svg></button>
    <a href="#top"></a>
    <input type="search" placeholder="Search" />
    <input {...form.field("email")} />
    <select><option>One</option></select>
    <textarea />
    <img src="/logo.png" />
    <label for="other">Other</label>
    <input id="name" />
  </form>
);
