import {motionAssetRefs} from "./assetRef";
import { useAssetUrls } from "./useAssetUrls";
import { PageSchema, allSections, mediaAssetRefs } from "./pageSpec";
import type { PageNode } from "./pageSpec";
import { useEffect, useRef, useMemo } from "react";
import { PageRuntime, FormLive } from "./PageRuntime";
import { componentIdFromElement } from "./pageSpec";
import "./preview.css";
export {
  animationRegistry,
  componentRegistry,
  RenderNode,
} from "./PageRuntime";
export function PageRenderer({
  input,
  selectedId,
  onSelect,
  motionPreview = false,
  replay = 0,
}: {
  input: unknown;
  /** Changing it plays the page from the start again; pictures stay loaded (no blank frames). */
  replay?: number;
  selectedId?: string | null;
  motionPreview?:boolean;
  onSelect?: (id: string) => void;
}) {
  const checked = useMemo(() => PageSchema.safeParse(input), [input]),
    refs: string[] = [];
  const walk = (node: PageNode) => {
    if (node.src) refs.push(node.src);
    refs.push(...motionAssetRefs(node.effects), ...mediaAssetRefs(node.media));
    node.children?.forEach(walk);
  };
  if (checked.success) allSections(checked.data).forEach(walk);
  if (checked.success) for (const ref of [checked.data.brand?.logo, checked.data.brand?.logoAlt, checked.data.brand?.icon]) if (ref) refs.push(ref);
  const urls = useAssetUrls(refs);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    root.current
      ?.querySelectorAll<HTMLElement>("[data-page-id]")
      .forEach((el) => {
        if (el.dataset.pageId === selectedId)
          el.setAttribute("data-page-selected", "true");
        else el.removeAttribute("data-page-selected");
      });
  }, [selectedId, input]);
  return (
    <div
      ref={root}
      data-editable={Boolean(onSelect)}
      onClickCapture={(e) => {
        if (onSelect) {
          const id = componentIdFromElement(e.target as Element);
          if (id) onSelect(id);
        }
      }}
    >
      <FormLive.Provider value={false}>
        <PageRuntime key={replay} input={input} assetUrls={urls} motionPreview={motionPreview} />
      </FormLive.Provider>
    </div>
  );
}
