import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { discoverCases, muuuuuCategory, parseAwwwardsListing, parseMuuuuuListing, resetDiscovery } from "./caseDiscovery";

const listing = readFileSync(new URL("../tests/fixtures/muuuuu-listing-20261129.html", import.meta.url), "utf8");
beforeEach(() => resetDiscovery());

describe("case discovery (no AI)", () => {
  it("reads MUUUUU's listing: case page, title and the original site address", () => {
    const cases = parseMuuuuuListing(listing);
    expect(cases).toHaveLength(3);
    expect(cases[0]).toMatchObject({ source: "muuuuu", title: "Mr.BLACK", caseUrl: "https://muuuuu.org/industry/restaurant/24878.html", originalUrl: "https://mrblack-case.dolganev.com/", date: "2026-09-19" });
    expect(cases.every((c) => c.originalUrl === null || /^https:\/\//.test(c.originalUrl))).toBe(true);
  });
  it("chooses the gallery category from the owner's words", () => {
    expect(muuuuuCategory("巷口咖啡店")).toBe("restaurant");
    expect(muuuuuCategory("攝影社")).toBe("art");
    expect(muuuuuCategory("某某")).toBe("company");
  });
  it("reads Awwwards entries by address only, never a private or odd address", () => {
    const html = '<a href="/sites/studio-one">Studio One</a><a href="https://www.awwwards.com/sites/studio-one">again</a><a href="https://evil.example.com/sites/x">x</a><a href="/sites/two-studio/">Two <b>Studio</b></a>';
    expect(parseAwwwardsListing(html).map((c) => [c.title, c.caseUrl])).toEqual([["Studio One", "https://www.awwwards.com/sites/studio-one"], ["Two Studio", "https://www.awwwards.com/sites/two-studio/"]]);
  });
  it("respects robots.txt, reports each gallery's stage, and keeps results so a repeat sends nothing", async () => {
    const asked: string[] = [];
    const fetcher = (async (u: string) => {
      asked.push(u);
      if (u === "https://muuuuu.org/robots.txt") return new Response("User-agent: *\nDisallow: /wp-admin/\n", { status: 200 });
      if (u.startsWith("https://muuuuu.org/category/industry/restaurant")) return new Response(listing, { status: 200, headers: { "content-type": "text/html; charset=UTF-8" } });
      if (u === "https://www.awwwards.com/robots.txt") throw new TypeError("connection reset");
      return new Response("", { status: 404 });
    }) as unknown as typeof fetch;
    const out = await discoverCases("咖啡店", ["muuuuu", "awwwards"], fetcher);
    expect(out.sources).toEqual([
      { source: "muuuuu", status: "ok", listing: "https://muuuuu.org/category/industry/restaurant", found: 3 },
      { source: "awwwards", status: "unreachable", listing: "https://www.awwwards.com/websites/", found: 0 },
    ]);
    expect(out.cases.filter((c) => c.originalUrl)).toHaveLength(3);
    const before = asked.length;
    await discoverCases("咖啡店", ["muuuuu"], fetcher);
    expect(asked.length).toBe(before);
  }, 20_000);
  it("a gallery whose robots.txt disallows the listing is not read", async () => {
    let listed = false;
    const fetcher = (async (u: string) => { if (u.endsWith("/robots.txt")) return new Response("User-agent: *\nDisallow: /category/\n", { status: 200 }); listed = true; return new Response("", { status: 200 }); }) as unknown as typeof fetch;
    const out = await discoverCases("咖啡店", ["muuuuu"], fetcher);
    expect(out.sources[0].status).toBe("robots");
    expect(listed).toBe(false);
  });
});
