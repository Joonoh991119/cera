// The text bar (font · size · line spacing · alignment) applied to what is selected. Pure logic (tests: web/tests/restyle.test.mjs).
// A selection means text in two ways: text picked directly, and the label inside a picked box or on a picked arrow.
// After a change the text must be measured again, or the old font's box stays around the new glyphs:
// - a label goes through the same path as a new label (convertToExcalidrawElements with label, as flow/label.js and mermaidStyle.js do):
//   it wraps to the box from the original text, and when it gets taller the box grows in height (never shrinks, never widens —
//   arrows bound to the box do not follow a scene update; a single glyph wider than the box keeps the place the editor gives that alignment in the box
//   and overhangs it). A label on an arrow is re-measured but the arrow is left alone.
// - free text goes through restoreElements (its repair pass is where it re-measures), one element at a time: a fixed width (autoResize: false)
//   is kept and re-wrapped. Only the measured fields are taken back, so the repair pass cannot drop a frame it did not see.
// All changes come back as one scene, so one undo step returns them.

const NODE = new Set(["rectangle", "diamond", "ellipse"]);
const defined = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const bump = (e, patch, rand) => ({ ...e, ...patch, version: e.version + 1, versionNonce: Math.floor(rand() * 2 ** 31) });

/** Live text elements that a selection { id: true } stands for: selected text, and the label of any selected container */
export function textsIn(elements, selectedIds) {
  const on = (id) => !!(id && selectedIds && selectedIds[id]);
  return elements.filter((e) => e.type === "text" && !e.isDeleted && (on(e.id) || on(e.containerId)));
}

/** What the text bar shows: per field the value all texts share, or null when they differ (or there is no text). font = the FONTS id whose slot matches */
export function sharedStyle(texts, fonts) {
  const shared = (key) => {
    if (!texts.length) return null;
    const v = texts[0][key];
    return texts.every((e) => e[key] === v) ? v ?? null : null;
  };
  const family = shared("fontFamily");
  const font = family == null ? null : fonts.find((f) => f.family === family);
  return { font: font ? font.id : null, fontSize: shared("fontSize"), lineHeight: shared("lineHeight"), textAlign: shared("textAlign") };
}

/** A label re-made in its container with the new style: { text fields, grown container height or null } */
function measureLabel(t, c, convert) {
  const style = { fontSize: t.fontSize, fontFamily: t.fontFamily, lineHeight: t.lineHeight, textAlign: t.textAlign, verticalAlign: t.verticalAlign, strokeColor: t.strokeColor };
  const sk = { type: c.type, id: c.id, x: c.x, y: c.y, width: c.width, height: c.height, angle: c.angle || 0,
    ...(c.points ? { points: c.points } : null), label: { text: t.originalText ?? t.text, ...style } };
  const made = convert([sk], { regenerateIds: false });
  const m = made.find((e) => e.type === "text"), box = made.find((e) => e.id === c.id);
  if (!m) return null;
  // A glyph wider than the room makes the editor widen its temporary box and place the text in that wider box. The real box keeps its width,
  // so ask the editor where the room's anchor is in the real box: a one-dot label (never wider than the room) placed there with the same
  // alignment. The label then takes that anchor: left edge on the dot's left, centre on its centre, right edge on its right.
  let x = m.x;
  if (NODE.has(c.type) && box && box.width > c.width) {
    const dot = convert([{ ...sk, label: { ...sk.label, text: "." } }], { regenerateIds: false });
    const d = dot.find((e) => e.type === "text"), dbox = dot.find((e) => e.id === c.id);
    const share = t.textAlign === "left" ? 0 : t.textAlign === "right" ? 1 : 0.5;
    x = d && !(dbox && dbox.width > c.width) ? d.x + (d.width - m.width) * share : m.x - (box.width - c.width) * share;   // a room narrower than a dot: undo the widening
  }
  return {
    fit: { text: m.text, originalText: m.originalText, lineHeight: m.lineHeight, x, y: m.y, width: m.width, height: m.height },
    height: NODE.has(c.type) && box && box.height > c.height ? box.height : null,
  };
}

/**
 * Apply patch ({ fontFamily | fontSize | lineHeight | textAlign }) to the texts that selectedIds stands for, and measure them again.
 * elements: the whole scene (including deleted). tools: { convert: convertToExcalidrawElements, restore: restoreElements, rand }.
 * Returns the new scene, or null when no text is selected. If measuring throws (fonts not ready), the style still changes and the text stays as it was.
 */
export function restyleTexts(elements, selectedIds, patch, { convert, restore, rand = Math.random }) {
  const targets = textsIn(elements, selectedIds);
  if (!targets.length) return null;
  const byId = new Map(elements.map((e) => [e.id, e]));
  const next = new Map();
  for (const t of targets) {
    const styled = { ...t, ...patch };
    const c = t.containerId ? byId.get(t.containerId) : null;
    let fit = {};
    try {
      if (c && !c.isDeleted) {
        const r = measureLabel(styled, c, convert);
        if (r) {
          fit = r.fit;
          const prev = next.get(c.id) || c;
          if (r.height && r.height > prev.height) next.set(c.id, bump(c, { height: r.height }, rand));
        }
      } else {
        const [m] = restore([{ ...styled, text: t.originalText ?? t.text }], null, { repairBindings: true, refreshDimensions: true });
        if (m) fit = { text: m.text, originalText: m.originalText, x: m.x, y: m.y, width: m.width, height: m.height };
      }
    } catch (_) { fit = {}; }
    next.set(t.id, bump(t, { ...patch, ...defined(fit) }, rand));
  }
  return elements.map((e) => next.get(e.id) || e);
}
