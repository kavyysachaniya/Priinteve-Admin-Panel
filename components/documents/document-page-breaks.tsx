"use client";

import { useLayoutEffect, useRef } from "react";

const PX_PER_MM = 96 / 25.4;
const PAGE_MM = 297;

/** The blocks that must not be split: rows of the items table, and each block of the bottom section. */
function pageBlocks(content: Element): HTMLElement[] {
  const blocks: Element[] = [];
  for (const child of Array.from(content.children)) {
    if (child.tagName === "TABLE") blocks.push(...Array.from(child.querySelectorAll("tbody tr")));
    else if (child.hasAttribute("data-pdf-anchor-bottom")) blocks.push(...Array.from(child.children));
    else blocks.push(child);
  }
  return (blocks as HTMLElement[]).filter((block) => block.offsetHeight > 0);
}

/**
 * Shows a long document on an uploaded letterhead as real A4 pages on screen: a block that would cross a page's bottom margin
 * moves to the top of the next page. Screen only. Print and the PDF exporter paginate on their own,
 * so the gaps are ignored there (see `data-page-gap` in app/globals.css).
 */
export function DocumentPageBreaks({ topMm, bottomMm }: { topMm: number; bottomMm: number }) {
  const marker = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const root = marker.current?.closest<HTMLElement>(".document-page");
    if (!root) return;
    const content = root.querySelector("[data-pdf-content]") ?? root;

    const paginate = () => {
      root.style.minHeight = "";
      const blocks = pageBlocks(content);
      for (const block of blocks) {
        block.removeAttribute("data-page-gap");
        block.style.removeProperty("--page-gap");
      }

      const pagePx = PAGE_MM * PX_PER_MM;
      const topPx = topMm * PX_PER_MM;
      const bottomPx = bottomMm * PX_PER_MM;
      let page = 0;
      for (const block of blocks) {
        const rootTop = root.getBoundingClientRect().top;
        const rect = block.getBoundingClientRect();
        const pageEnd = (page + 1) * pagePx - bottomPx;
        // A block taller than a whole page stays put: moving it wouldn't help.
        if (rect.bottom - rootTop <= pageEnd || rect.height > pagePx - topPx - bottomPx) continue;

        page += 1;
        const gap = page * pagePx + topPx - (rect.top - rootTop);
        const cell = block.tagName === "TR" ? block.querySelector("td") : null;
        const existing = cell ? parseFloat(getComputedStyle(cell).paddingTop) : parseFloat(getComputedStyle(block).marginTop);
        block.setAttribute("data-page-gap", "");
        block.style.setProperty("--page-gap", `${gap + existing}px`);
      }
      if (page > 0) root.style.minHeight = `${(page + 1) * pagePx}px`;
    };

    paginate();
    // Text can change height once the web font arrives.
    let active = true;
    void document.fonts?.ready.then(() => {
      if (active) paginate();
    });
    return () => {
      active = false;
    };
  });

  return <span ref={marker} hidden />;
}
