import { beforeEach, describe, expect, it } from "vitest";
import { generateImage, ImageRequestSchema, imageReserveUsd, logoUrl, resetImageSources, searchLogos, searchUnsplash, useUnsplash } from "./imageProviders";
import { imageSourceConfig, imageSourceRoute } from "./imageRoutes";
import { remoteImageUrl } from "../src/assetRef";
import { AssetCreditSchema } from "../src/smartFillSchema";

// Unsplash, Logo.dev and OpenAI Images with stand-in responses (no network, no keys, no cost).
beforeEach(() => resetImageSources());
const photo = (id: string, over: Record<string, unknown> = {}) => ({
  id, width: 4000, height: 2667, color: "#a08060", alt_description: "a cup of coffee on a wooden table",
  urls: { regular: `https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?ixid=M3wxMjA3fDB8MXxzZWFyY2h8&ixlib=rb-4.0.3&w=1080&fit=max&q=80`, small: `https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?ixid=M3wxMjA3fDB8MXxzZWFyY2h8&w=400&fit=max&q=80` },
  links: { html: `https://unsplash.com/photos/${id}`, download_location: `https://api.unsplash.com/photos/${id}/download?ixid=M3wxMjA3` },
  user: { name: "Nathan Dumlao", links: { html: "https://unsplash.com/@nate_dumlao" } }, ...over,
});
const reply = (body: unknown, headers: Record<string, string> = {}, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

describe("Unsplash", () => {
  it("searches with the server key, keeps only hotlinkable photos, credits with referral links", async () => {
    const seen: { url: string; auth: string }[] = [];
    const fetcher = (async (u: string, init?: RequestInit) => { seen.push({ url: u, auth: (init!.headers as Record<string, string>).Authorization }); return reply({ results: [photo("abc123XYZ"), photo("bad1234", { urls: { regular: "https://evil.example.com/x.jpg", small: "https://evil.example.com/x.jpg" } })] }, { "x-ratelimit-remaining": "48" }); }) as unknown as typeof fetch;
    const photos = await searchUnsplash({ query: "pour over coffee", orientation: "landscape", page: 1 }, "access-key-not-real", fetcher);
    expect(photos.map((p) => p.id)).toEqual(["abc123XYZ"]);
    expect(seen[0].url).toContain("/search/photos?query=pour+over+coffee");
    expect(seen[0].url).toContain("orientation=landscape");
    expect(seen[0].auth).toBe("Client-ID access-key-not-real");
    expect(photos[0].photographerUrl).toBe("https://unsplash.com/@nate_dumlao?utm_source=sketch2site&utm_medium=referral");
    // The same search again is answered from what was kept.
    await searchUnsplash({ query: "pour over coffee", orientation: "landscape", page: 1 }, "access-key-not-real", fetcher);
    expect(seen).toHaveLength(1);
  });
  it("using a photo looks it up again by id and reports the download; the credit passes the draft schema", async () => {
    const seen: string[] = [];
    const fetcher = (async (u: string) => { seen.push(u); return u.includes("/download") ? reply({ url: "https://images.unsplash.com/x" }) : reply(photo("abc123XYZ")); }) as unknown as typeof fetch;
    const p = await useUnsplash("abc123XYZ", "access-key-not-real", fetcher);
    expect(seen).toEqual(["https://api.unsplash.com/photos/abc123XYZ", "https://api.unsplash.com/photos/abc123XYZ/download?ixid=M3wxMjA3"]);
    const credit = { source: "unsplash", id: p.id, title: p.alt, creator: p.photographer, creatorUrl: p.photographerUrl, landingUrl: p.photoUrl, imageUrl: p.imageUrl, license: "unsplash" };
    expect(AssetCreditSchema.safeParse(credit).success).toBe(true);
    expect(remoteImageUrl("unsplash:abc123XYZ", { "unsplash:abc123XYZ": credit })).toBe(p.imageUrl);
    // An address on another host is never shown, even with a matching ref.
    expect(remoteImageUrl("unsplash:abc123XYZ", { "unsplash:abc123XYZ": { ...credit, imageUrl: "https://evil.example.com/photo-1?ixid=1" } })).toBeNull();
    await expect(useUnsplash("../../me", "k", fetcher)).rejects.toThrow("INVALID");
  });
  it("stops for the hour when the limit is used up, and without a key says it is not set up", async () => {
    let sent = 0;
    const fetcher = (async () => { sent++; return reply({ results: [] }, { "x-ratelimit-remaining": "0" }); }) as unknown as typeof fetch;
    await searchUnsplash({ query: "coffee" }, "k", fetcher);
    await expect(searchUnsplash({ query: "tea" }, "k", fetcher)).rejects.toThrow("THROTTLED");
    expect(sent).toBe(1);
    await expect(searchUnsplash({ query: "tea" }, undefined, fetcher)).rejects.toThrow("NOT_CONFIGURED");
  });
});

describe("Logo.dev", () => {
  it("the browser address uses the publishable key only and asks for 404 instead of a monogram", () => {
    expect(logoUrl("stripe.com", "pk_abcdefgh12345")).toBe("https://img.logo.dev/stripe.com?token=pk_abcdefgh12345&size=256&format=png&retina=true&fallback=404");
    expect(logoUrl("stripe.com", "sk_secret12345678")).toBeNull();
    expect(logoUrl("localhost", "pk_abcdefgh12345")).toBeNull();
  });
  it("brand search uses the secret key on the server and returns checked domains", async () => {
    let auth = "";
    const fetcher = (async (_u: string, init?: RequestInit) => { auth = (init!.headers as Record<string, string>).Authorization; return reply([{ name: "Stripe", domain: "stripe.com" }, { name: "x", domain: "not a domain" }]); }) as unknown as typeof fetch;
    expect(await searchLogos({ query: "stripe" }, "sk_secret_not_real", fetcher)).toEqual([{ name: "Stripe", domain: "stripe.com" }]);
    expect(auth).toBe("Bearer sk_secret_not_real");
  });
  it("the status route never returns a secret", async () => {
    const cfg = imageSourceConfig({ UNSPLASH_ACCESS_KEY: "access-secret-xyz", LOGO_DEV_PUBLISHABLE_KEY: "pk_abcdefgh12345", LOGO_DEV_SECRET_KEY: "sk_secret_xyz123" });
    const out = await imageSourceRoute("/api/generation/assets/providers", {}, cfg);
    const text = JSON.stringify(out.body);
    expect(text).not.toContain("access-secret-xyz");
    expect(text).not.toContain("sk_secret_xyz123");
    expect(out.body).toMatchObject({ unsplash: true, logos: { show: true, search: true }, images: null });
  });
});

describe("OpenAI Images", () => {
  const req = ImageRequestSchema.parse({ requestId: crypto.randomUUID(), prompt: "a calm cafe counter in morning light", size: "1536x1024", quality: "medium", confirmedUsd: 0.075 });
  it("is off unless enabled and its pricing reviewed, and only for listed models", () => {
    expect(imageSourceConfig({}).images).toBeUndefined();
    expect(imageSourceConfig({ SKETCH_AI_IMAGES_ENABLED: "true" }).images).toBeUndefined();
    expect(imageSourceConfig({ SKETCH_AI_IMAGES_ENABLED: "true", SKETCH_IMAGE_PRICING_REVIEWED: "true", SKETCH_IMAGE_MODEL: "dall-e-3" }).images).toBeUndefined();
    expect(imageSourceConfig({ SKETCH_AI_IMAGES_ENABLED: "true", SKETCH_IMAGE_PRICING_REVIEWED: "true" }).images).toEqual({ model: "gpt-image-2" });
  });
  it("the estimate the owner confirms covers the reserve; one request, no retry, refusal reported", async () => {
    expect(imageReserveUsd(req)).toBe(0.075);
    expect(ImageRequestSchema.safeParse({ ...req, confirmedUsd: 0.5 }).success).toBe(false);
    let calls = 0, sent: Record<string, unknown> = {};
    const ok = (async (_u: string, init?: RequestInit) => { calls++; sent = JSON.parse(String(init!.body)); return reply({ data: [{ b64_json: "/9j/4AAQSkZJRg==" }], usage: { input_tokens: 60, output_tokens: 1500 } }); }) as unknown as typeof fetch;
    const got = await generateImage(req, "sk-test-not-real", "gpt-image-2", ok);
    expect(calls).toBe(1);
    expect(sent).toMatchObject({ model: "gpt-image-2", n: 1, size: "1536x1024", quality: "medium", output_format: "jpeg" });
    expect(got.type).toBe("image/jpeg");
    const blocked = (async () => reply({ error: { code: "moderation_blocked" } }, {}, 400)) as unknown as typeof fetch;
    await expect(generateImage(req, "k", "gpt-image-2", blocked)).rejects.toThrow("REFUSED");
  });
});
