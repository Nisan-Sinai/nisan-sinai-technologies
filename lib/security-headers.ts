type Env = Record<string, string | undefined>;

const GOOGLE_ANALYTICS =
  "https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com";

/** The admin page talks to Supabase from the browser, so its origin must be allowed. */
function supabaseOrigin(env: Env): string {
  try {
    return new URL(env.SUPABASE_URL ?? "").origin;
  } catch {
    return "";
  }
}

/**
 * Sent with every response. The pages are prerendered and Next.js puts its data
 * in inline scripts, so script-src needs 'unsafe-inline'; a nonce would force
 * every page to render per request.
 */
export function securityHeaders(env: Env): { key: string; value: string }[] {
  const development = env.NODE_ENV === "development";
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' https://www.googletagmanager.com${development ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: ${GOOGLE_ANALYTICS}`,
    "font-src 'self'",
    ["connect-src 'self'", supabaseOrigin(env), GOOGLE_ANALYTICS, development ? "ws:" : ""]
      .filter(Boolean)
      .join(" "),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  return [
    { key: "Content-Security-Policy", value: policy },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ];
}
