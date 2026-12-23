import { defineGlobalStyles, defineStyles } from "vaporcss";

defineGlobalStyles({
  "*, *::before, *::after": {
    boxSizing: "border-box",
  },
  body: {
    margin: 0,
    minHeight: "100vh",
    fontFamily:
      'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    backgroundColor: "#faf8f5",
    backgroundImage:
      "radial-gradient(circle at top center, rgba(255, 224, 102, 0.16), transparent 55%)",
    color: "#1c1917",
    lineHeight: 1.5,
    WebkitFontSmoothing: "antialiased",
  },
  "input:focus-visible, button:focus-visible, a:focus-visible": {
    outline: "2px solid #f59e0b",
    outlineOffset: "2px",
  },
});

export const sharedStyles = defineStyles({
  pageContainer: {
    maxWidth: "720px",
    margin: "3.5rem auto",
    padding: "2.25rem",
    backgroundColor: "#ffffff",
    border: "1px solid #e7e5e4",
    borderRadius: "16px",
    boxShadow:
      "0 1px 2px rgba(28, 25, 23, 0.04), 0 12px 32px rgba(28, 25, 23, 0.06)",
  },
  pageContainerNarrow: {
    maxWidth: "430px",
    margin: "5rem auto",
  },
  brandHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "1rem",
    marginBottom: "1.75rem",
  },
  brandCenter: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "0.75rem",
    marginBottom: "1.75rem",
    textAlign: "center",
  },
  heading: {
    margin: "0 0 0.25rem",
    fontSize: "1.5rem",
    fontWeight: 700,
    letterSpacing: "-0.025em",
    color: "#1c1917",
  },
  subheading: {
    margin: 0,
    fontSize: "0.9375rem",
    color: "#78716c",
  },
  stackForm: {
    display: "flex",
    flexDirection: "column",
    gap: "1.125rem",
  },
  field: {
    display: "flex",
    flexDirection: "column",
    gap: "0.4rem",
    fontSize: "0.875rem",
    fontWeight: 600,
    color: "#44403c",
  },
  input: {
    width: "100%",
    padding: "0.625rem 0.875rem",
    fontSize: "0.9375rem",
    color: "#1c1917",
    backgroundColor: "#fafaf9",
    border: "1px solid #d6d3d1",
    borderRadius: "10px",
    transition: "border-color 0.15s ease, background-color 0.15s ease",
    "&:focus": {
      backgroundColor: "#ffffff",
      borderColor: "#f59e0b",
    },
  },
  formActions: {
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    marginTop: "0.5rem",
  },
  button: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "0.5625rem 1rem",
    fontFamily: "inherit",
    fontSize: "0.875rem",
    fontWeight: 600,
    lineHeight: 1.25,
    borderRadius: "10px",
    border: "1px solid #d6d3d1",
    backgroundColor: "#ffffff",
    color: "#1c1917",
    cursor: "pointer",
    textDecoration: "none",
    whiteSpace: "nowrap",
    transition:
      "background-color 0.15s ease, border-color 0.15s ease, transform 0.1s ease",
    "&:hover:not(:disabled)": {
      backgroundColor: "#f5f5f4",
      borderColor: "#a8a29e",
    },
    "&:active:not(:disabled)": {
      transform: "translateY(1px)",
    },
    "&:disabled": {
      opacity: 0.5,
      cursor: "not-allowed",
    },
  },
  buttonPrimary: {
    borderColor: "#d97706",
    backgroundImage: "linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%)",
    backgroundColor: "#f59e0b",
    color: "#1c1917",
    boxShadow: "0 1px 2px rgba(217, 119, 6, 0.2)",
    "&:hover:not(:disabled)": {
      backgroundImage: "linear-gradient(135deg, #f59e0b 0%, #d97706 100%)",
      borderColor: "#b45309",
    },
  },
  buttonDanger: {
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    color: "#dc2626",
    "&:hover:not(:disabled)": {
      backgroundColor: "#fee2e2",
      borderColor: "#fca5a5",
    },
  },
  alert: {
    padding: "0.75rem 1rem",
    margin: "0 0 1rem",
    borderRadius: "10px",
    border: "1px solid #fecaca",
    backgroundColor: "#fef2f2",
    color: "#b91c1c",
    fontSize: "0.875rem",
    fontWeight: 500,
  },
  statusText: {
    color: "#78716c",
    fontSize: "0.9375rem",
    margin: "1.25rem 0",
    textAlign: "center",
  },
});
