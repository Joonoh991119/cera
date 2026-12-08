// node --test tests/restyle.test.mjs -- the text bar: which text a selection means, the style it shows, and re-measuring text after a change
import "./_lang-ko.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { textsIn, sharedStyle, restyleTexts } from "../src/features/fonts/restyle.js";

const FONTS = [{ id: "body", family: 6 }, { id: "hand", family: 5 }, { id: "math", family: null }];
const scene = () => [
  { id: "box", type: "rectangle", x: 0, y: 0, width: 200, height: 60, angle: 0, version: 2, versionNonce: 11, boundElements: [{ type: "text", id: "lab" }] },
  { id: "lab", type: "text", containerId: "box", text: "긴 글이\n접힘", originalText: "긴 글이 접힘", fontFamily: 6, fontSize: 20, lineHeight: 1.25,
    textAlign: "center", verticalAlign: "middle", strokeColor: "#1e1e1e", x: 40, y: 18, width: 120, height: 25, version: 3, versionNonce: 12 },
  { id: "free", type: "text", containerId: null, text: "메모", originalText: "메모", fontFamily: 5, fontSize: 36, lineHeight: 1.25, textAlign: "left",
    x: 300, y: 0, width: 72, height: 45, version: 4, versionNonce: 13 },
  { id: "arrow", type: "arrow", x: 0, y: 100, width: 100, height: 0, points: [[0, 0], [100, 0]], version: 1, versionNonce: 14, boundElements: [{ type: "text", id: "alab" }] },
  { id: "alab", type: "text", containerId: "arrow", text: "예", originalText: "예", fontFamily: 6, fontSize: 20, lineHeight: 1.25, textAlign: "center", x: 40, y: 88, width: 20, height: 25, version: 1, versionNonce: 15 },
  { id: "gone", type: "text", containerId: "box", text: "x", isDeleted: true, fontFamily: 6, fontSize: 20, version: 9, versionNonce: 16 },
  { id: "other", type: "ellipse", x: 0, y: 300, width: 50, height: 50, version: 1, versionNonce: 17 },
];

/** A stand-in for convertToExcalidrawElements' label path: lines × fontSize × lineHeight tall, the box grows to fit text + 10 px */
const fakeConvert = (calls = []) => (skel, opts) => {
  calls.push({ skel, opts });
  const [c] = skel, l = c.label, h = l.fontSize * (l.lineHeight || 1.25) * (l.text.length > 6 ? 2 : 1);
  const box = { ...c, height: Math.max(c.height, h + 10) };
  return [box, { id: "random", type: "text", text: l.text.length > 6 ? "다시\n접은 글" : l.text, originalText: l.text, fontSize: l.fontSize, fontFamily: l.fontFamily,
    lineHeight: l.lineHeight || 1.25, textAlign: l.textAlign, verticalAlign: l.verticalAlign, x: c.x + 5, y: c.y + 5, width: 90, height: h, containerId: c.id }];
};
/** A stand-in for restoreElements(..., { refreshDimensions }): width from text length, height from font */
const fakeRestore = (calls = []) => (els, local, opts) => {
  calls.push({ els, opts });
  return els.map((e) => ({ ...e, width: e.text.length * e.fontSize, height: e.fontSize * e.lineHeight }));
};
const tools = (cc = [], rc = []) => ({ convert: fakeConvert(cc), restore: fakeRestore(rc), rand: () => 0.25 });

test("고른 것이 뜻하는 글 — 상자를 고르면 그 안 글, 지운 글 · 상관없는 것은 빼고", () => {
  const s = scene();
  assert.deepEqual(textsIn(s, { box: true }).map((e) => e.id), ["lab"]);
  assert.deepEqual(textsIn(s, { free: true }).map((e) => e.id), ["free"]);
  assert.deepEqual(textsIn(s, { arrow: true, other: true }).map((e) => e.id), ["alab"]);
  assert.deepEqual(textsIn(s, { box: true, lab: true }).map((e) => e.id), ["lab"]);   // box and its label both selected: once
  assert.deepEqual(textsIn(s, { box: false }), []);
  assert.deepEqual(textsIn(s, {}), []);
});

test("막대에 보일 모양 — 모두 같으면 그 값, 섞이면 null, 수식 칸(글꼴 없음)은 짝짓지 않는다", () => {
  const s = scene();
  assert.deepEqual(sharedStyle(textsIn(s, { box: true }), FONTS), { font: "body", fontSize: 20, lineHeight: 1.25, textAlign: "center" });
  assert.deepEqual(sharedStyle(textsIn(s, { box: true, free: true }), FONTS), { font: null, fontSize: null, lineHeight: 1.25, textAlign: null });
  assert.deepEqual(sharedStyle(textsIn(s, { box: true, arrow: true }), FONTS), { font: "body", fontSize: 20, lineHeight: 1.25, textAlign: "center" });
  assert.deepEqual(sharedStyle([{ fontFamily: 99, fontSize: 12 }], FONTS).font, null);   // a family no button has
  assert.deepEqual(sharedStyle([], FONTS), { font: null, fontSize: null, lineHeight: null, textAlign: null });
});

test("상자 글 — 원문으로 상자 폭에 맞춰 다시 재고, id · 상자 연결은 그대로, 한 판 올림", () => {
  const s = scene(), cc = [], rc = [];
  const out = restyleTexts(s, { box: true }, { fontFamily: 5 }, tools(cc, rc));
  assert.equal(cc.length, 1); assert.equal(rc.length, 0);
  const sk = cc[0].skel[0];
  assert.deepEqual([sk.id, sk.type, sk.width, sk.height, sk.label.text, sk.label.fontFamily, sk.label.fontSize, sk.label.textAlign], ["box", "rectangle", 200, 60, "긴 글이 접힘", 5, 20, "center"]);
  assert.equal(cc[0].opts.regenerateIds, false);
  const lab = out.find((e) => e.id === "lab");
  assert.deepEqual([lab.fontFamily, lab.text, lab.originalText, lab.containerId, lab.version], [5, "다시\n접은 글", "긴 글이 접힘", "box", 4]);
  assert.notEqual(lab.versionNonce, 12);
  assert.equal(out.length, s.length);
  for (const id of ["free", "arrow", "alab", "gone", "other"]) assert.equal(out.find((e) => e.id === id), s.find((e) => e.id === id));   // untouched: same objects
  assert.equal(s[1].fontFamily, 6);   // the input scene is not changed
});

test("상자 글이 커지면 상자 높이만 늘린다(줄이지 않고, 화살표는 그대로)", () => {
  const s = scene();
  const out = restyleTexts(s, { box: true, arrow: true }, { fontSize: 48 }, tools());
  const box = out.find((e) => e.id === "box");
  assert.equal(box.height, 48 * 1.25 * 2 + 10); assert.equal(box.version, 3); assert.equal(box.width, 200);
  assert.equal(out.find((e) => e.id === "arrow"), s.find((e) => e.id === "arrow"));
  assert.equal(out.find((e) => e.id === "alab").fontSize, 48);
  const small = restyleTexts(s, { box: true }, { fontSize: 12 }, tools());
  assert.equal(small.find((e) => e.id === "box"), s[0]);   // smaller text: the box is not touched (no conflict with someone dragging it)
});

test("떠 있는 글 — 편집기의 다시 재기(restore)에 그 글 하나만, 줄 간격이 바뀌면 높이도 따라", () => {
  const s = scene(), rc = [];
  const out = restyleTexts(s, { free: true }, { lineHeight: 1.6 }, tools([], rc));
  assert.equal(rc.length, 1);
  assert.deepEqual(rc[0].els.map((e) => e.id), ["free"]);
  assert.deepEqual(rc[0].opts, { repairBindings: true, refreshDimensions: true });   // the editor re-measures only on its repair pass
  const f = out.find((e) => e.id === "free");
  assert.deepEqual([f.lineHeight, f.height, f.text, f.version], [1.6, 36 * 1.6, "메모", 5]);
});

test("바꿀 글이 없으면 null, 재는 도구도 부르지 않는다", () => {
  const boom = () => { throw new Error("not called"); };
  assert.equal(restyleTexts(scene(), {}, { fontSize: 20 }, { convert: boom, restore: boom }), null);
  assert.equal(restyleTexts(scene(), { other: true }, { fontSize: 20 }, { convert: boom, restore: boom }), null);
});

test("재기가 실패하면 모양 값만 바꾸고 글은 그대로 둔다(보드가 멈추지 않게)", () => {
  const boom = () => { throw new Error("no fonts"); };
  const out = restyleTexts(scene(), { box: true, free: true }, { textAlign: "right" }, { convert: boom, restore: boom, rand: () => 0.5 });
  assert.deepEqual(out.filter((e) => e.type === "text" && !e.isDeleted).map((e) => [e.id, e.textAlign]), [["lab", "right"], ["free", "right"], ["alab", "center"]]);
  assert.equal(out.find((e) => e.id === "lab").text, "긴 글이\n접힘");
});

test("라벨 자체를 골라도 그 상자 안에서 다시 잰다(상자 연결 유지)", () => {
  const cc = [];
  const out = restyleTexts(scene(), { lab: true }, { fontSize: 28 }, tools(cc));
  assert.equal(cc.length, 1); assert.equal(cc[0].skel[0].id, "box");
  const lab = out.find((e) => e.id === "lab");
  assert.deepEqual([lab.fontSize, lab.containerId], [28, "box"]);
});

test("다시 잰 상자가 더 낮게 나와도 상자는 줄이지 않는다", () => {
  const shrink = (skel) => { const [c] = skel; return [{ ...c, height: 20 }, { id: "r", type: "text", text: c.label.text, originalText: c.label.text, x: c.x + 5, y: c.y + 2, width: 50, height: 15 }]; };
  const s = scene();
  const out = restyleTexts(s, { box: true }, { fontSize: 12 }, { convert: shrink, restore: fakeRestore(), rand: () => 0.5 });
  assert.equal(out.find((e) => e.id === "box"), s[0]);
});

/**
  * A stand-in editor for labels: the room for text is the box minus an inset that depends on the shape and its width (a diamond's room is the
  * middle half, here), and text sits at the room's left · middle · right. A glyph wider than the room widens the temporary box until it fits.
  */
const roomOf = (type, W) => (type === "diamond" ? { inset: W / 4 + 5, room: W / 2 - 10 } : type === "ellipse" ? { inset: W * 0.15 + 5, room: W * 0.7 - 10 } : { inset: 5, room: W - 10 });
const placeIn = (c, W, w, align) => { const { inset, room } = roomOf(c.type, W); return c.x + inset + (align === "left" ? 0 : align === "right" ? room - w : (room - w) / 2); };
const editorLike = (glyph) => (skel) => {
  const [c] = skel, l = c.label, w = l.text === "가 나" ? glyph : 8 * l.text.length;   // "가 나" at the new size: each glyph `glyph` px wide
  let W = c.width;
  while (roomOf(c.type, W).room < w) W += 1;
  return [{ ...c, width: W, height: 200 }, { id: "r", type: "text", text: w === glyph ? "가\n나" : l.text, originalText: l.text, x: placeIn(c, W, w, l.textAlign), y: c.y + 5, width: w, height: 190 }];
};

test("글자 하나가 상자보다 넓어도 라벨은 편집기가 그 상자에 놓는 자리에 — 사각 · 마름모 · 타원, 가운데 · 왼 · 오른", () => {
  for (const type of ["rectangle", "diamond", "ellipse"]) {
    const narrow = [{ ...scene()[0], type, x: 10, width: 100 }, { ...scene()[1], originalText: "가 나" }, ...scene().slice(2)];
    for (const align of ["center", "left", "right"]) {
      const out = restyleTexts(narrow, { box: true }, { fontSize: 96, textAlign: align }, { convert: editorLike(110), restore: fakeRestore(), rand: () => 0.5 });
      const lab = out.find((e) => e.id === "lab"), box = out.find((e) => e.id === "box");
      assert.ok(Math.abs(lab.x - placeIn(box, 100, 110, align)) < 1e-9, `${type} ${align}: ${lab.x} vs ${placeIn(box, 100, 110, align)}`);
      assert.equal(box.width, 100);   // the box keeps its width (arrows bound to it would not follow)
    }
  }
});

test("넓어지지 않은 상자에서는 편집기가 놓은 자리를 그대로(한 번만 잰다)", () => {
  const cc = [];
  const calls = (skel, o) => { cc.push(skel); return editorLike(30)(skel, o); };
  const s = [{ ...scene()[0], type: "diamond", width: 200 }, { ...scene()[1], originalText: "가 나" }, ...scene().slice(2)];
  const out = restyleTexts(s, { box: true }, { textAlign: "right" }, { convert: calls, restore: fakeRestore(), rand: () => 0.5 });
  assert.equal(cc.length, 1);
  assert.equal(out.find((e) => e.id === "lab").x, placeIn(s[0], 200, 30, "right"));
});

test("한 점도 못 들어가는 아주 좁은 상자 — 넓힌 만큼 되돌려 라벨 가운데를 상자 가운데에", () => {
  const s = [{ ...scene()[0], x: 0, width: 12 }, { ...scene()[1], originalText: "가 나" }, ...scene().slice(2)];
  const out = restyleTexts(s, { box: true }, { fontSize: 96 }, { convert: editorLike(110), restore: fakeRestore(), rand: () => 0.5 });
  const lab = out.find((e) => e.id === "lab");
  assert.equal(lab.x + lab.width / 2, 6);
});

test("떠 있는 접힌 글(고정 폭)은 화면의 접힌 글이 아니라 원문으로 다시 접는다", () => {
  const s = [...scene(), { id: "fixed", type: "text", containerId: null, text: "고정 폭\n접힌 글", originalText: "고정 폭 접힌 글", autoResize: false, fontFamily: 6, fontSize: 20,
    lineHeight: 1.25, textAlign: "left", x: 0, y: 500, width: 80, height: 50, version: 1, versionNonce: 3 }];
  const rc = [];
  restyleTexts(s, { fixed: true }, { fontSize: 24 }, tools([], rc));
  assert.equal(rc[0].els[0].text, "고정 폭 접힌 글");
  assert.equal(rc[0].els[0].autoResize, false);
});
