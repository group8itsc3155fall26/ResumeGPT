import type { NextFunction, Request, Response } from "express";

/**
 * Origins allowed to call the API. Same-origin requests from the Vite dev server
 * (localhost:8443, 127.0.0.1:8443) and requests with no Origin header (curl,
 * server-to-server) always pass; anything else is refused.
 * shortcut: compares hostnames only, so a different port on an allowed host passes —
 * tighten to a full origin match if the API is ever served from more than one host.
 */
export const DEFAULT_ORIGINS = ["http://localhost", "http://127.0.0.1"];

const hostOf = (value: string): string => {
  try {
    return new URL(value).hostname;
  } catch {
    return "";
  }
};

export function isAllowedOrigin(origin: string | undefined, allowed: string[] = DEFAULT_ORIGINS): boolean {
  if (!origin) return true;
  const host = hostOf(origin);
  return Boolean(host) && allowed.some((entry) => hostOf(entry) === host);
}

/** Security headers on every API response, and a 403 for requests from a foreign origin. */
export function apiGuard(allowed: string[] = DEFAULT_ORIGINS) {
  return (req: Request, res: Response, next: NextFunction) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
    // Responses are per-user data; never let a proxy or the browser cache them.
    res.setHeader("Cache-Control", "no-store");
    if (!isAllowedOrigin(req.get("origin"), allowed)) {
      res.status(403).json({ error: "Requests from this origin are not allowed." });
      return;
    }
    next();
  };
}
