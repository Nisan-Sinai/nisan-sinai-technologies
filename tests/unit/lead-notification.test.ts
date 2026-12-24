import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notifyNewLead } from "@/lib/lead-notification";
import { contact } from "@/lib/content";

describe("notifyNewLead", () => {
  beforeEach(() => vi.stubEnv("RESEND_API_KEY", "test-key"));

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("does nothing until a key is configured", async () => {
    vi.stubEnv("RESEND_API_KEY", undefined);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await notifyNewLead();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("emails the owner a link to the admin page", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    await notifyNewLead();

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body));
    expect(url).toBe("https://api.resend.com/emails");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer test-key");
    expect(body.to).toEqual([contact.email]);
    expect(body.text).toContain("/admin");
  });

  it("sends to another address when one is configured", async () => {
    vi.stubEnv("LEAD_NOTIFICATION_EMAIL", " owner@example.com ");
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    await notifyNewLead();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).to).toEqual(["owner@example.com"]);
  });

  it("logs a failure and never throws, because the lead is already stored", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 403 })));
    await notifyNewLead();
    expect(log).toHaveBeenLastCalledWith("Lead notification failed", 403);

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(notifyNewLead()).resolves.toBeUndefined();
    expect(log).toHaveBeenLastCalledWith("Lead notification failed", "unreachable");
  });
});
