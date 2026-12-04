import { createRoot } from "react-dom/client";
import { PageRenderer } from "./PageRenderer";
import { pageSnapshot } from "./pageSnapshot";
import { ixPartKinds } from "./ixStaging";
import type { PageSpec } from "./pageSpec";
import { STAGE_REVIEWS, type StageHas, type StageReviewRequest } from "./stageReview";
import type { IxScreen } from "./ixStaging";

// A picture of the screens the direction composed, for the direction itself to look at
// (stageReview.ts): the site is drawn off screen in a 16:9 window with every screen arrived and
// nothing pinned, so the picture is the screens stacked from top to bottom.

const groups: Record<string, string> = { title: ".page-heading", text: ".page-paragraph", items: ".page-card", picture: ".page-image", action: ":is(.page-button, .page-form)" };
const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

export async function stagePicture(page: PageSpec): Promise<{ image: string; has: StageHas[] } | null> {
  const host = document.createElement("div");
  host.setAttribute("data-ix-still", ""); host.setAttribute("aria-hidden", "true"); host.inert = true;
  host.style.cssText = "position:fixed;left:-20000px;top:0;width:1280px;height:720px;overflow:auto;contain:layout paint;pointer-events:none";
  document.body.append(host);
  const root = createRoot(host);
  try {
    root.render(<PageRenderer input={page} />);
    let drawn: HTMLElement | null = null;
    for (let i = 0; i < 90 && !drawn; i++) { await new Promise((r) => setTimeout(r, 100)); drawn = host.querySelector<HTMLElement>(".rendered-page[data-ix-free]"); }
    if (!drawn) return null;
    for (let i = 0; i < 4; i++) await frame();
    await new Promise((r) => setTimeout(r, 250));
    const sections = [...drawn.querySelectorAll<HTMLElement>(".page-section")].filter((s) => !s.parentElement?.closest(".page-section") && !s.classList.contains("role-footer"));
    const hero = sections.find((s) => s.classList.contains("role-hero")) ?? sections[0], screens = [hero, ...sections.filter((s) => s !== hero)].slice(0, 8);
    const has = screens.map((s, n) => {
      const out: StageHas = [];
      for (const what of ixPartKinds) {
        if (what === "choice") { if (n === 0) out.push({ what, n: 1, words: "" }); continue; }
        const els = [...s.querySelectorAll<HTMLElement>(groups[what])].filter((e) => !e.parentElement?.closest(".page-card"));
        // The opening's own picture is the one the choice changes.
        const count = what === "picture" && n === 0 ? Math.max(1, els.length) : els.length;
        if (count) out.push({ what, n: Math.min(24, count), words: (els[0]?.textContent ?? "").trim().slice(0, 40) });
      }
      return out;
    });
    // Only the screens: the picture ends where the last of them ends.
    const last = screens[screens.length - 1].getBoundingClientRect(), top = drawn.getBoundingClientRect().top;
    const image = await pageSnapshot(drawn, 720, Math.round(((last.bottom - top) * 720) / 1280));
    return image ? { image, has } : null;
  } catch { return null; }
  finally { root.unmount(); host.remove(); }
}

/** The direction looks at its own screens and revises them, twice. Each look is one paid request; a look that fails ends the looking and keeps what there is. */
export async function lookAtStage(page: PageSpec, ask: Pick<StageReviewRequest, "brief" | "references">, post: (body: Omit<StageReviewRequest, "requestId">) => Promise<{ seen: string; screens: IxScreen[] }>, onLook?: (round: number) => void): Promise<{ page: PageSpec; seen: string[] }> {
  const seen: string[] = [];
  for (let round = 1; round <= STAGE_REVIEWS; round++) {
    const screens = page.extras?.interact?.screens;
    if (!screens?.length) break;
    onLook?.(round);
    const shot = await stagePicture(page);
    if (!shot) break;
    // Only the screens the page really has are looked at (a direction may have written one too many).
    const n = Math.min(screens.length, shot.has.length);
    try {
      const got = await post({ image: shot.image, screens: screens.slice(0, n), has: shot.has.slice(0, n), ...ask, round });
      seen.push(got.seen);
      page = { ...page, extras: { ...page.extras, interact: { ...page.extras!.interact!, screens: [...got.screens, ...screens.slice(n)] } } };
    } catch { break; }
  }
  return { page, seen };
}

// The same for the 3D direction's room: a picture of every corner as its camera frames it,
// stacked from top to bottom, with a pale box where the site's words sit in that corner.
import { worldShots } from "./World3D";
import type { RoomReviewRequest } from "./stageReview";
import type { WorldProp } from "./worlds";
type Corner = RoomReviewRequest["corners"][number];
const picture = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("picture")); i.src = src; });

export async function roomPicture(page: PageSpec): Promise<{ image: string; corners: Corner[] } | null> {
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true"); host.inert = true;
  host.style.cssText = "position:fixed;left:-20000px;top:0;width:1280px;height:720px;overflow:auto;pointer-events:none";
  document.body.append(host);
  const root = createRoot(host);
  try {
    root.render(<PageRenderer input={page} />);
    let drawn: HTMLElement | null = null;
    for (let i = 0; i < 120 && !drawn; i++) { await new Promise((r) => setTimeout(r, 100)); drawn = host.querySelector<HTMLElement>('.rendered-page[data-world="on"]'); }
    const holder = drawn?.querySelector(".world-holder"), take = holder && worldShots.get(holder);
    if (!drawn || !take) return null;
    await new Promise((r) => setTimeout(r, 300));
    const W = 720, H = 405, shots = take(W, H).slice(0, 8);
    const sections = [...drawn.querySelectorAll<HTMLElement>(".page-section")].filter((s) => !s.parentElement?.closest(".page-section"));
    const corners: Corner[] = shots.map((_, i) => { const s = sections[i]; return { title: (s?.querySelector("h1,h2,h3")?.textContent ?? "").trim().slice(0, 40), role: ([...(s?.classList ?? [])].find((c) => c.startsWith("role-"))?.slice(5) ?? "").slice(0, 24), pictures: Math.min(24, s?.querySelectorAll("img").length ?? 0) }; });
    const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H * shots.length;
    const ctx = canvas.getContext("2d");
    if (!ctx || !shots.length) return null;
    for (let i = 0; i < shots.length; i++) {
      ctx.drawImage(await picture(shots[i].image), 0, i * H, W, H);
      // Where the words sit: the side the subject is not on.
      if (shots[i].side) { const x = shots[i].side > 0 ? W * 0.05 : W * 0.6; ctx.fillStyle = "rgba(255,255,255,.16)"; ctx.fillRect(x, i * H + H * 0.3, W * 0.35, H * 0.42); ctx.strokeStyle = "rgba(255,255,255,.8)"; ctx.lineWidth = 2; ctx.strokeRect(x, i * H + H * 0.3, W * 0.35, H * 0.42); }
      ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.fillRect(0, i * H, 92, 24); ctx.fillStyle = "#fff"; ctx.font = "600 14px sans-serif"; ctx.textBaseline = "middle"; ctx.fillText(`corner ${i}`, 10, i * H + 12);
    }
    return { image: canvas.toDataURL("image/jpeg", 0.72), corners };
  } catch { return null; }
  finally { root.unmount(); host.remove(); }
}

/** The 3D direction looks at its own room and revises it, twice; a look that fails ends the looking and keeps what there is. */
export async function lookAtRoom(page: PageSpec, brief: RoomReviewRequest["brief"], post: (body: Omit<RoomReviewRequest, "requestId">) => Promise<{ seen: string; props: WorldProp[] }>, onLook?: (round: number) => void): Promise<{ page: PageSpec; seen: string[] }> {
  const seen: string[] = [];
  for (let round = 1; round <= STAGE_REVIEWS; round++) {
    const props = page.extras?.world?.props;
    if (!props?.length) break;
    onLook?.(round);
    const shot = await roomPicture(page);
    if (!shot) break;
    try {
      const got = await post({ image: shot.image, props, corners: shot.corners, brief, round });
      seen.push(got.seen);
      page = { ...page, extras: { ...page.extras, world: { ...page.extras!.world!, props: got.props } } };
    } catch { break; }
  }
  return { page, seen };
}
