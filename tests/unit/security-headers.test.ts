import { describe, expect, it } from "vitest";
import { securityHeaders } from "@/lib/security-headers";

const policyFor = (env: Record<string, string | undefined>) =>
  securityHeaders(env).find(({ key }) => key === "Content-Security-Policy")!.value;

describe("securityHeaders", () => {
  it("allows the configured Supabase origin and forbids framing", () => {
    const policy = policyFor({ SUPABASE_URL: "https://project.supabase.co/rest" });
    expect(policy).toMatch(/connect-src 'self' https:\/\/project\.supabase\.co https/);
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).not.toContain("unsafe-eval");
  });

  it("still builds a policy when Supabase is missing or malformed", () => {
    for (const SUPABASE_URL of [undefined, "not a url"]) {
      expect(policyFor({ SUPABASE_URL })).toContain("connect-src 'self' https://*.google");
    }
  });

  it("loosens the policy for the development server only", () => {
    const policy = policyFor({ NODE_ENV: "development" });
    expect(policy).toContain("'unsafe-eval'");
    expect(policy).toContain("ws:");
  });
});
