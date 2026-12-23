import { describe, expect, it, vi } from "vitest";

import { GET } from "@/app/admin/preview/route";
import { previewReturnAddresses, previewReturnTarget } from "@/lib/preview-sign-in";

const main = "nisan-sinai-technologies.vercel.app";
const build = "nisan-sinai-technologies-abc-team.vercel.app";
const branch = "nisan-sinai-technologies-git-fix-team.vercel.app";
const env = {
  PREVIEW_SIGN_IN_SECRET: "unit-test-value",
  VERCEL_PROJECT_PRODUCTION_URL: main,
  VERCEL_URL: build,
  VERCEL_BRANCH_URL: branch,
};
const fallback = `https://${main}/admin`;

describe("sign-in from a preview", () => {
  it("returns through the main site to the host it started from, with the code", () => {
    const addresses = previewReturnAddresses(env);
    expect(Object.keys(addresses)).toEqual([build, branch]);
    for (const [host, address] of Object.entries(addresses)) {
      expect(new URL(address).host).toBe(main);
      expect(previewReturnTarget(`${address}&type=recovery&code=abc`, env)).toBe(
        `https://${host}/admin?type=recovery&code=abc`,
      );
    }
  });

  it("never passes a sign-in to a host that our deployments did not sign", () => {
    const url = new URL(previewReturnAddresses(env)[build]!);
    url.searchParams.set("host", "nisan-sinai-technologies-evil-team.vercel.app");
    expect(previewReturnTarget(`${url.href}&code=abc`, env)).toBe(fallback);
    url.searchParams.set("sig", "short");
    expect(previewReturnTarget(url.href, env)).toBe(fallback);
    expect(previewReturnTarget(`https://${main}/admin/preview?code=abc`, env)).toBe(fallback);
  });

  it("does nothing without the secret, outside Vercel, or on the main address", () => {
    const address = previewReturnAddresses(env)[build]!;
    expect(previewReturnTarget(address, {})).toBe(fallback);
    expect(previewReturnAddresses({ ...env, PREVIEW_SIGN_IN_SECRET: "" })).toEqual({});
    expect(previewReturnAddresses({ PREVIEW_SIGN_IN_SECRET: "x" })).toEqual({});
    expect(
      previewReturnAddresses({ ...env, VERCEL_URL: main, VERCEL_BRANCH_URL: undefined }),
    ).toEqual({});
  });

  it("answers with a redirect that is not cached", () => {
    vi.stubEnv("PREVIEW_SIGN_IN_SECRET", env.PREVIEW_SIGN_IN_SECRET);
    const response = GET(new Request(`${previewReturnAddresses(env)[branch]!}&code=abc`));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      `https://${branch}/admin?code=abc`,
    );
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    vi.unstubAllEnvs();
  });
});
