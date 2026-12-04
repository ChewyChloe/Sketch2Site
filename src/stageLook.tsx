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
