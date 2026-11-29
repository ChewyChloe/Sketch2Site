import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { discoverCases, muuuuuCategory, parseAwwwardsListing, parseIo3000Listing, parseMuuuuuListing, parseResponsiveJpListing, resetDiscovery } from "./caseDiscovery";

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
    expect(muuuuuCategory("巷口咖啡店")).toBe("industry/restaurant");
    expect(muuuuuCategory("插畫作品集")).toBe("sitetype/portfolio");
    expect(muuuuuCategory("攝影社招生")).toBe("industry/school");
    expect(muuuuuCategory("市集活動宣傳")).toBe("industry/entertainment");
    expect(muuuuuCategory("某某")).toBe("sitetype/brand");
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
  it("reads I/O 3000 and Responsive Web Design JP listings: title, entry page, original site", () => {
    const io = parseIo3000Listing(readFileSync(new URL("../tests/fixtures/io3000-listing-20261130.html", import.meta.url), "utf8"));
    expect(io.length).toBe(3);
    expect(io.every((c) => c.caseUrl.startsWith("https://io3000.com/bm/") && c.originalUrl && !c.originalUrl.includes("io3000.com") && c.title)).toBe(true);
    const rj = parseResponsiveJpListing(readFileSync(new URL("../tests/fixtures/responsive-jp-listing-20261130.html", import.meta.url), "utf8"));
    expect(rj.length).toBe(3);
    expect(rj[0]).toMatchObject({ source: "responsive-jp", title: "INOGU", originalUrl: "https://inogu.archeco.co.jp/" });
  });
});
