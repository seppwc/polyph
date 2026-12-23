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
    backgroundColor: "#f8fafc",
    backgroundImage:
      "radial-gradient(circle at top center, rgba(16, 185, 129, 0.14), transparent 55%)",
    color: "#0f172a",
    lineHeight: 1.5,
    WebkitFontSmoothing: "antialiased",
  },
  "input:focus-visible, select:focus-visible, textarea:focus-visible, button:focus-visible, a:focus-visible":
    {
      outline: "2px solid #10b981",
      outlineOffset: "2px",
    },
});

export const sharedStyles = defineStyles({
  pageContainer: {
    maxWidth: "760px",
    margin: "3rem auto",
    padding: "2.25rem",
    backgroundColor: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: "16px",
    boxShadow:
      "0 1px 2px rgba(15, 23, 42, 0.04), 0 12px 32px rgba(15, 23, 42, 0.06)",
  },
  pageContainerNarrow: {
    maxWidth: "480px",
    margin: "4.5rem auto",
  },
  heading: {
    margin: "0 0 0.25rem",
    fontSize: "1.5rem",
    fontWeight: 700,
    letterSpacing: "-0.025em",
    color: "#0f172a",
  },
  subheading: {
    margin: 0,
    fontSize: "0.9375rem",
    color: "#64748b",
  },
  stackForm: {
    display: "flex",
    flexDirection: "column",
    gap: "1rem",
  },
  field: {
    display: "flex",
    flexDirection: "column",
    gap: "0.4rem",
    fontSize: "0.875rem",
    fontWeight: 600,
    color: "#334155",
  },
  input: {
    width: "100%",
    padding: "0.625rem 0.875rem",
    fontSize: "0.9375rem",
    fontFamily: "inherit",
    color: "#0f172a",
    backgroundColor: "#f8fafc",
    border: "1px solid #cbd5e1",
    borderRadius: "10px",
    transition: "border-color 0.15s ease, background-color 0.15s ease",
    "&:focus": {
      backgroundColor: "#ffffff",
      borderColor: "#10b981",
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
    border: "1px solid #cbd5e1",
    backgroundColor: "#ffffff",
    color: "#0f172a",
    cursor: "pointer",
    textDecoration: "none",
    whiteSpace: "nowrap",
    transition:
      "background-color 0.15s ease, border-color 0.15s ease, transform 0.1s ease",
    "&:hover:not(:disabled)": {
      backgroundColor: "#f1f5f9",
      borderColor: "#94a3b8",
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
    borderColor: "#059669",
    backgroundImage: "linear-gradient(135deg, #34d399 0%, #10b981 100%)",
    backgroundColor: "#10b981",
    color: "#064e3b",
    boxShadow: "0 1px 2px rgba(5, 150, 105, 0.2)",
    "&:hover:not(:disabled)": {
      backgroundImage: "linear-gradient(135deg, #10b981 0%, #059669 100%)",
      borderColor: "#047857",
      color: "#ffffff",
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
    color: "#64748b",
    fontSize: "0.9375rem",
    margin: "1.25rem 0",
    textAlign: "center",
  },
});
