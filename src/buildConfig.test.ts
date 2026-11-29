import { describe, expect, it } from "vitest";
import config from "../vite.config";

// The deployed site's CSP allows fonts from 'self' only (public/_headers): a font inlined as a
// data: URL is blocked there (found on the 2026-11-29 preview deployment).
describe("build config", () => {
  it("never inlines font files", () => {
    const build = (typeof config === "function" ? config({ command: "build", mode: "production" }) : config) as { build?: { assetsInlineLimit?: unknown } };
    const limit = build.build?.assetsInlineLimit as (file: string, content: Buffer) => boolean | undefined;
    expect(typeof limit).toBe("function");
    expect(limit("src/assets/fonts/noto-serif-tc/a.woff2", Buffer.alloc(10))).toBe(false);
    expect(limit("src/assets/icon.svg", Buffer.alloc(10))).toBeUndefined();
  });
});
