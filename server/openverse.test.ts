import { beforeEach, describe, expect, it } from "vitest";
import { downloadUrl, fetchPicture, maxPictureBytes, PictureError, resetPictureSearch, retryAfterMs, searchPictures } from "./openverse";

beforeEach(() => resetPictureSearch());

// Openverse with a stand-in fetch (no network): which results are kept, in what order, and how
// downloads are guarded. The real anonymous search is checked separately (scripts/openverse-live.ts).
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const result = (n: number, over: Record<string, unknown> = {}) => ({
  id: id(n), title: `Pour over coffee ${n}`, url: `https://live.staticflickr.com/1/${n}_b.jpg`, width: 2400, height: 1600,
  creator: "Someone", creator_url: "https://www.flickr.com/photos/someone", license: "cc0", license_version: "1.0",
  license_url: "https://creativecommons.org/publicdomain/zero/1.0/", foreign_landing_url: `https://www.flickr.com/photos/someone/${n}`,
  provider: "flickr", filetype: "jpg", mature: false, tags: [{ name: "coffee" }], ...over,
});
const jsonFetch = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })) as unknown as typeof fetch;
const q = { query: "pour over coffee warm", ratio: "3:2" as const, style: "photo" as const, look: ["warm"], skip: 0 };

describe("searchPictures", () => {
  it("keeps only CC0 / public domain, known hosts, large enough and close to the frame's shape", async () => {
    const results = [
      result(1),
      result(2, { license: "by" }),
      result(3, { url: "https://example.com/3.jpg" }),
      result(4, { width: 640, height: 480 }),
      result(5, { width: 1000, height: 3000 }),
      result(6, { mature: true }),
      result(7, { license: "pdm", provider: "stocksnap", url: "https://cdn.stocksnap.io/img/7.jpg", tags: [{ name: "warm" }] }),
      { id: "not-a-uuid" },
    ];
    let asked = "";
    const fetcher = (async (u: string) => { asked = u; return jsonFetch({ results })("" as never); }) as unknown as typeof fetch;
    const { pictures, rejected } = await searchPictures(q, fetcher);
    expect(asked).toContain("license=cc0%2Cpdm");
    expect(asked).toContain("mature=false");
    expect(pictures.map((p) => p.id)).toEqual([id(7), id(1)]);
    expect(rejected).toEqual({ licence: 1, host: 1, small: 1, shape: 1, mature: 1, format: 1 });
    expect(pictures[0]).toMatchObject({ license: "pdm", creator: "Someone", landingUrl: "https://www.flickr.com/photos/someone/7" });
  });
  it("nothing good enough gives an empty list, never a poor picture", async () => {
    const { pictures } = await searchPictures(q, jsonFetch({ results: [result(1, { width: 800, height: 500 })] }));
    expect(pictures).toEqual([]);
  });
  it("throttling is reported as such", async () => {
    await expect(searchPictures(q, jsonFetch({ detail: "Request was throttled." }, 429))).rejects.toMatchObject({ code: "THROTTLED" });
  });
  it("while throttled, nothing more is sent until the asked-for wait has passed", async () => {
    let calls = 0;
    const throttled = (async () => { calls++; return new Response("{}", { status: 429, headers: { "content-type": "application/json", "retry-after": "120" } }); }) as unknown as typeof fetch;
    await expect(searchPictures(q, throttled)).rejects.toMatchObject({ code: "THROTTLED" });
    await expect(searchPictures({ ...q, query: "another subject" }, throttled)).rejects.toMatchObject({ code: "THROTTLED" });
    expect(calls).toBe(1);
    expect(retryAfterMs("30")).toBe(30_000);
    expect(retryAfterMs(null)).toBe(60_000);
    expect(retryAfterMs("99999")).toBe(3_600_000);
  });
  it("one search serves 重新推薦 and the same brief again (no new request)", async () => {
    let calls = 0;
    const results = [1, 2, 3, 4, 5, 6].map((n) => result(n));
    const counting = (async () => { calls++; return new Response(JSON.stringify({ results }), { status: 200, headers: { "content-type": "application/json" } }); }) as unknown as typeof fetch;
    const first = await searchPictures(q, counting);
    const next = await searchPictures({ ...q, skip: 3 }, counting);
    const again = await searchPictures({ ...q, query: "Pour over coffee warm" }, counting);
    expect(calls).toBe(1);
    expect(first.pictures.map((p) => p.id)).toEqual(again.pictures.map((p) => p.id));
    expect(next.pictures.map((p) => p.id)).not.toContain(first.pictures[0].id);
  });
  it("search words are checked (no markup or symbols)", async () => {
    await expect(searchPictures({ ...q, query: "<script>" }, jsonFetch({ results: [] }))).rejects.toThrow();
  });
  it("text from results is cleaned and only https links are kept", async () => {
    const { pictures } = await searchPictures(q, jsonFetch({ results: [result(1, { title: "<b>coffee</b>", creator_url: "javascript:alert(1)" })] }));
    expect(pictures[0].title).toBe("bcoffee/b");
    expect(pictures[0].creatorUrl).toBeNull();
  });
});

describe("fetchPicture", () => {
  const routes = (map: Record<string, () => Response>) => (async (u: string) => (map[u] ?? (() => new Response("no", { status: 404 })))()) as unknown as typeof fetch;
  const meta = (over: Record<string, unknown> = {}) => () => new Response(JSON.stringify(result(1, over)), { headers: { "content-type": "application/json" } });
  const jpeg = () => new Response(new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]), { headers: { "content-type": "image/jpeg" } });

  it("looks the id up on Openverse and downloads from the listed host", async () => {
    const got = await fetchPicture(id(1), routes({ [`https://api.openverse.org/v1/images/${id(1)}/`]: meta(), "https://live.staticflickr.com/1/1_b.jpg": jpeg }));
    expect(got.type).toBe("image/jpeg");
    expect(got.bytes.length).toBe(6);
    expect(got.picture.license).toBe("cc0");
  });
  it("refuses ids that are not uuids, other licences and other hosts", async () => {
    await expect(fetchPicture("../../etc", routes({}))).rejects.toMatchObject({ code: "INVALID" });
    await expect(fetchPicture(id(1), routes({ [`https://api.openverse.org/v1/images/${id(1)}/`]: meta({ license: "by-nc" }) }))).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(fetchPicture(id(1), routes({ [`https://api.openverse.org/v1/images/${id(1)}/`]: meta({ url: "https://192.168.0.1/a.jpg" }) }))).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("a redirect to a host that is not listed is refused", async () => {
    const away = () => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest" } });
    await expect(fetchPicture(id(1), routes({ [`https://api.openverse.org/v1/images/${id(1)}/`]: meta(), "https://live.staticflickr.com/1/1_b.jpg": away }))).rejects.toBeInstanceOf(PictureError);
  });
  it("non-pictures and oversized files are refused", async () => {
    const html = () => new Response("<html>", { headers: { "content-type": "text/html" } });
    await expect(fetchPicture(id(1), routes({ [`https://api.openverse.org/v1/images/${id(1)}/`]: meta(), "https://live.staticflickr.com/1/1_b.jpg": html }))).rejects.toMatchObject({ code: "UNAVAILABLE" });
    const big = () => new Response(new Uint8Array(maxPictureBytes + 10), { headers: { "content-type": "image/jpeg" } });
    await expect(fetchPicture(id(1), routes({ [`https://api.openverse.org/v1/images/${id(1)}/`]: meta(), "https://live.staticflickr.com/1/1_b.jpg": big }))).rejects.toMatchObject({ code: "UNAVAILABLE" });
  });
  it("big Wikimedia files are taken at 1600 px", () => {
    expect(downloadUrl("https://upload.wikimedia.org/wikipedia/commons/6/60/Cup.jpg", 4000)).toBe("https://upload.wikimedia.org/wikipedia/commons/thumb/6/60/Cup.jpg/1600px-Cup.jpg");
    expect(downloadUrl("https://upload.wikimedia.org/wikipedia/commons/6/60/Cup.jpg", 1200)).toBe("https://upload.wikimedia.org/wikipedia/commons/6/60/Cup.jpg");
  });
});

describe("registered access and limits", () => {
  it("uses a client-credentials token when configured, keeps it, and falls back to anonymous when it is refused", async () => {
    const { useOpenverseAuth, limitWaitMs } = await import("./openverse");
    useOpenverseAuth({ clientId: "client-1", clientSecret: "secret-not-real" });
    const calls: { url: string; auth?: string; body?: string }[] = [];
    let refuse = false;
    const fetcher = (async (u: string, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({ url: u, auth: headers.Authorization, body: typeof init?.body === "string" ? init.body : undefined });
      if (u.endsWith("/auth_tokens/token/")) return new Response(JSON.stringify({ access_token: "token-abcdefghij", expires_in: 36000, token_type: "Bearer" }), { status: 200, headers: { "content-type": "application/json" } });
      if (refuse && headers.Authorization) return new Response("{}", { status: 401, headers: { "content-type": "application/json" } });
      return new Response(JSON.stringify({ results: [result(1)] }), { status: 200, headers: { "content-type": "application/json", "x-ratelimit-available-oauth_burst": "5" } });
    }) as unknown as typeof fetch;
    await searchPictures(q, fetcher);
    await searchPictures({ ...q, query: "another coffee" }, fetcher);
    expect(calls.filter((c) => c.url.endsWith("/auth_tokens/token/"))).toHaveLength(1);
    expect(calls[0].body).toContain("grant_type=client_credentials");
    expect(calls.filter((c) => c.url.includes("/images/")).every((c) => c.auth === "Bearer token-abcdefghij")).toBe(true);
    refuse = true;
    const { pictures } = await searchPictures({ ...q, query: "third coffee" }, fetcher);
    expect(pictures).toHaveLength(1);
    expect(calls.at(-1)!.auth).toBeUndefined();
    useOpenverseAuth(undefined);
    // No requests left in the burst window: wait a minute; none left for the day: wait an hour.
    expect(limitWaitMs(new Headers({ "x-ratelimit-available-anon_burst": "0" }))).toBe(60_000);
    expect(limitWaitMs(new Headers({ "x-ratelimit-available-anon_sustained": "0", "x-ratelimit-available-anon_burst": "3" }))).toBe(3_600_000);
    expect(limitWaitMs(new Headers({ "x-ratelimit-available-anon_burst": "12" }))).toBe(0);
  });
  it("after the window is used up, nothing more is sent until it has passed", async () => {
    let sent = 0;
    const fetcher = (async () => { sent++; return new Response(JSON.stringify({ results: [result(1)] }), { status: 200, headers: { "content-type": "application/json", "x-ratelimit-available-anon_burst": "0" } }); }) as unknown as typeof fetch;
    await searchPictures(q, fetcher);
    await expect(searchPictures({ ...q, query: "other words" }, fetcher)).rejects.toThrow(PictureError);
    expect(sent).toBe(1);
  });
});

describe("results must show what was searched for (real search, 2026-12-01)", () => {
  it("drops a wasp macro and an unrelated group photo found by 「camera contact」, keeps a camera photo", async () => {
    const { relevant } = await import("./openverse");
    expect(relevant({ title: "Chrysidid Wasp, Side_2014-07-01-11.12.50 ZS PMax", tags: [{ name: "insect" }, { name: "camera" }, { name: "macro" }] }, "camera contact")).toBe(false);
    expect(relevant({ title: "Old film camera on a desk", tags: [] }, "camera contact sheets window warm natural light photography")).toBe(true);
    expect(relevant({ title: "Group photo of 9 ladies and 10 gentlemen, probably", tags: [{ name: "camera" }, { name: "contact" }] }, "camera contact")).toBe(false);
    expect(relevant({ title: "Sunset", tags: [] }, "warm natural light")).toBe(true);
    // The title names the subject but a full set of tags describes something else: not placed.
    expect(relevant({ title: "Pour over coffee, Gastown", tags: ["blur", "abstract", "macro", "orange", "texture"].map((name) => ({ name })) }, "pour over coffee")).toBe(false);
    expect(relevant({ title: "Pour over coffee", tags: ["coffee", "cup", "cafe", "drink"].map((name) => ({ name })) }, "pour over coffee")).toBe(true);
  });
});
