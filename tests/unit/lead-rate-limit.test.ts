import { describe, expect, it } from "vitest";
import { allowLead } from "@/lib/lead-rate-limit";

const from = (address: string) => new Headers({ "x-real-ip": address });

describe("allowLead", () => {
  it("allows five leads in ten minutes, then allows again once they expire", () => {
    const headers = from("203.0.113.1");
    for (let index = 0; index < 5; index += 1) expect(allowLead(headers, 0)).toBe(true);
    expect(allowLead(headers, 1_000)).toBe(false);
    expect(allowLead(headers, 10 * 60 * 1000)).toBe(true);
  });

  it("counts each sender separately, by the first forwarded address", () => {
    const headers = new Headers({ "x-forwarded-for": "203.0.113.2, 10.0.0.1" });
    for (let index = 0; index < 5; index += 1) allowLead(headers, 0);
    expect(allowLead(from("203.0.113.2"), 0)).toBe(false);
    expect(allowLead(from("203.0.113.3"), 0)).toBe(true);
  });

  it("never blocks a request whose sender is unknown", () => {
    for (let index = 0; index < 10; index += 1) {
      expect(allowLead(new Headers(), 0)).toBe(true);
    }
  });

  it("forgets the oldest sender instead of growing without bound", () => {
    const oldest = from("oldest");
    for (let index = 0; index < 5; index += 1) allowLead(oldest, 0);
    expect(allowLead(oldest, 0)).toBe(false);
    for (let index = 0; index < 1_000; index += 1) allowLead(from(`sender-${index}`), 0);
    expect(allowLead(oldest, 0)).toBe(true);
  });
});
