// The size the draft draws a text element at when the owner has not set one (style.css: .node 16px,
// .node.text 24px, .node.heading 32px). The toolbar's size steps, the draft snapshot and AI edits
// start from these, so "bigger" is always bigger than what is on screen (2026-12-01: a paragraph
// drawn at 24 px became 20 px after 「字放大一些」).
export const drawnTextSize: Record<string, number> = { heading: 32, text: 24, button: 16, card: 16 };
