// Relative fetch URLs keep combined deployments on the current host.
export const apiOrigin = process.env.NEXT_PUBLIC_COMBINED === "true"
  ? (typeof window === "undefined" ? "" : window.location.origin)
  : (process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001")
