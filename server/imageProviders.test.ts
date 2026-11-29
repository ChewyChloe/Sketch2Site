import { describe, expect, it } from "vitest";
import { generateImage, ImageRequestSchema, imageReserveUsd, logoUrl, searchLogos } from "./imageProviders";
import { imageSourceConfig, imageSourceRoute } from "./imageRoutes";
import { remoteImageUrl } from "../src/assetRef";
import { AssetCreditSchema } from "../src/smartFillSchema";

// Unsplash, Logo.dev and OpenAI Images with stand-in responses (no network, no keys, no cost).
const photo = (id: string, over: Record<string, unknown> = {}) => ({
  id, width: 4000, height: 2667, color: "#a08060", alt_description: "a cup of coffee on a wooden table",
  urls: { regular: `https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?ixid=M3wxMjA3fDB8MXxzZWFyY2h8&ixlib=rb-4.0.3&w=1080&fit=max&q=80`, small: `https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?ixid=M3wxMjA3fDB8MXxzZWFyY2h8&w=400&fit=max&q=80` },
  links: { html: `https://unsplash.com/photos/${id}`, download_location: `https://api.unsplash.com/photos/${id}/download?ixid=M3wxMjA3` },
  user: { name: "Nathan Dumlao", links: { html: "https://unsplash.com/@nate_dumlao" } }, ...over,
});
const reply = (body: unknown, headers: Record<string, string> = {}, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

describe("Unsplash photos placed before it was removed (2026-11-30)", () => {
  const credit = { source: "unsplash", id: "abc123XYZ", title: "a cup of coffee", creator: "Nathan Dumlao", creatorUrl: "https://unsplash.com/@nate_dumlao?utm_source=sketch2site&utm_medium=referral", landingUrl: "https://unsplash.com/photos/abc123XYZ?utm_source=sketch2site&utm_medium=referral", imageUrl: "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?ixid=M3wxMjA3&w=1080&fit=max", license: "unsplash" };
  it("an old project's credit still validates and its hotlinked photo still resolves; another host never does", () => {
    expect(AssetCreditSchema.safeParse(credit).success).toBe(true);
    expect(remoteImageUrl("unsplash:abc123XYZ", { "unsplash:abc123XYZ": credit })).toBe(credit.imageUrl);
    expect(remoteImageUrl("unsplash:abc123XYZ", { "unsplash:abc123XYZ": { ...credit, imageUrl: "https://evil.example.com/photo-1?ixid=1" } })).toBeNull();
  });
  it("there is no Unsplash route or setting any more", async () => {
    const cfg = imageSourceConfig({ UNSPLASH_ACCESS_KEY: "ignored" });
    expect(JSON.stringify(cfg)).not.toContain("ignored");
    expect((await imageSourceRoute("/api/generation/assets/unsplash/search", { query: "coffee" }, cfg)).status).toBe(404);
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
    const cfg = imageSourceConfig({ LOGO_DEV_PUBLISHABLE_KEY: "pk_abcdefgh12345", LOGO_DEV_SECRET_KEY: "sk_secret_xyz123" });
    const out = await imageSourceRoute("/api/generation/assets/providers", {}, cfg);
    const text = JSON.stringify(out.body);
    expect(text).not.toContain("sk_secret_xyz123");
    expect(out.body).toMatchObject({ logos: { show: true, search: true }, images: null });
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
