import { component, Link } from "polyph";
import { appRoutes } from "./routes";
import { sharedStyles } from "./styles";

export const NotFoundPage = component("NotFoundPage", {
  view: () => (
    <main class={`${sharedStyles.pageContainer} ${sharedStyles.pageContainerNarrow}`}>
      <h1 class={sharedStyles.heading}>Page Not Found</h1>
      <p class={sharedStyles.statusText}>
        The habit page you requested does not exist.
      </p>
      <Link
        class={`${sharedStyles.button} ${sharedStyles.buttonPrimary}`}
        to={appRoutes.habits()}
      >
        Back to habits
      </Link>
    </main>
  ),
  examples: [
    {
      name: "renders not found heading and link back to habits",
      expect: {
        state: null,
        a11y: [
          { role: "heading", name: "Page Not Found", level: 1 },
          { role: "link", name: "Back to habits" },
        ],
      },
    },
  ],
});
