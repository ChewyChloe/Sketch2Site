import { describe, expect, it } from "vitest";
import { captureAll, type Capture } from "./inspirationCapture";

// One site that never answers, or fails, must not keep the board from appearing.
describe("captureAll", () => {
  it("returns every page in order, a slow one as timeout, a failing one as unreachable", async () => {
    const capture = (url: string): Promise<Capture> =>
      url.includes("slow") ? new Promise(() => undefined)
        : url.includes("bad") ? Promise.reject(new Error("boom"))
        : Promise.resolve({ url, jpeg: "data:image/jpeg;base64,AA", evidence: "work-site", capturedUrl: url });
    const started = Date.now();
    const shots = await captureAll(["https://a.example", "https://slow.example", "https://bad.example", "https://b.example"], capture, { perUrlMs: 200, totalMs: 2000 });
    expect(Date.now() - started).toBeLessThan(1500);
    expect(shots.map((s) => ("skipped" in s ? s.skipped : "ok"))).toEqual(["ok", "timeout", "unreachable", "ok"]);
  });
  it("stops starting new pages when the total time is used up", async () => {
    const capture = (url: string) => new Promise<Capture>((res) => setTimeout(() => res({ url, jpeg: "x", evidence: "work-site", capturedUrl: url }), 150));
    const shots = await captureAll(["1", "2", "3", "4", "5", "6"].map((n) => "https://" + n + ".example"), capture, { perUrlMs: 1000, totalMs: 250, concurrency: 2 });
    expect(shots.filter((s) => "jpeg" in s).length).toBe(2);
    expect(shots.filter((s) => "skipped" in s && s.skipped === "timeout").length).toBe(4);
  });
});
