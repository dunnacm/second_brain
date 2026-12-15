"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => BranchNotes
});
module.exports = __toCommonJS(main_exports);
var import_obsidian = require("obsidian");

// src/graph.ts
var UP = 1;
var DOWN = 2;
var BOTH = UP | DOWN;
var WIDTH = 212;
var RADIUS = 11;
var DX = WIDTH + 20;
var DY = 158;
var ABOVE = 22;
var BELOW = 108;
function createIndex(paths2, targets) {
  const notes = /* @__PURE__ */ new Map();
  for (const path of paths2) {
    const title = path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/i, "");
    notes.set(path, { path, title, up: [], down: [] });
  }
  for (const note of notes.values()) {
    for (const key of new Set(targets(note.path))) {
      const target = notes.get(key);
      if (target && target !== note) {
        note.down.push(key);
        target.up.push(note.path);
      }
    }
  }
  const compare = new Intl.Collator(void 0, { numeric: true, sensitivity: "base" }).compare;
  const order = (a, b) => compare(notes.get(a).title, notes.get(b).title) || compare(a, b);
  for (const note of notes.values()) {
    note.up.sort(order);
    note.down.sort(order);
  }
  return notes;
}
function initial(root) {
  return { root, expanded: root ? [[root, BOTH]] : [] };
}
function restore(value) {
  const data = value;
  if (!data || typeof data.root !== "string" || !Array.isArray(data.expanded)) return null;
  const state = { root: data.root, expanded: data.expanded.filter((entry) => Array.isArray(entry) && typeof entry[0] === "string" && [UP, DOWN, BOTH].includes(entry[1])) };
  if (Array.isArray(data.positions)) state.positions = data.positions.filter((p) => Array.isArray(p) && typeof p[0] === "string" && Number.isFinite(p[1]) && Number.isFinite(p[2]));
  for (const key of ["pinned", "hidden"]) {
    if (Array.isArray(data[key])) state[key] = data[key].filter((p) => typeof p === "string");
  }
  return state;
}
function rename(state, from, to) {
  const change = (p) => p === from || p.startsWith(from + "/") ? to + p.slice(from.length) : p;
  state.root = change(state.root);
  if (state.positions) state.positions = state.positions.map(([p, x, y]) => [change(p), x, y]);
  if (state.pinned) state.pinned = state.pinned.map(change);
  if (state.hidden) state.hidden = state.hidden.map(change);
  state.expanded = state.expanded.map(([path, mask]) => [change(path), mask]);
}
function layout(index, state) {
  const nodes = /* @__PURE__ */ new Map();
  const masks = new Map(state.expanded);
  const rows = /* @__PURE__ */ new Map();
  const edges = [];
  const queue = [];
  const add = (note, y) => {
    const v = { note, x: 0, y, mask: masks.get(note.path) || 0, parents: [], children: [], span: 1 };
    nodes.set(note.path, v);
    queue.push(v);
    if (!rows.has(y)) rows.set(y, []);
    rows.get(y).push(v);
    return v;
  };
  const root = index.get(state.root);
  if (root) add(root, 0);
  for (const v of queue) {
    for (const dir of [DOWN, UP]) {
      if (!(v.mask & dir)) continue;
      const down = dir === DOWN;
      for (const path of down ? v.note.down : v.note.up) {
        if (nodes.has(path)) continue;
        const other = add(index.get(path), v.y + (down ? DY : -DY));
        (down ? v.children : v.parents).push(other);
      }
    }
  }
  for (let i = queue.length - 1; i >= 0; i--) {
    const v = queue[i];
    for (const group of [v.parents, v.children]) {
      let span = 0;
      let branching = 0;
      for (const n of group) {
        span += n.span;
        if (n.parents.length || n.children.length) branching++;
      }
      v.span = Math.max(v.span, span);
      if (branching <= 1) {
        group.forEach((n, i2) => n.x = (i2 - (group.length - 1) / 2) * DX);
        continue;
      }
      let offset = -span / 2;
      for (const n of group) {
        n.x = (offset + n.span / 2) * DX;
        offset += n.span;
      }
    }
  }
  for (const v of queue) {
    for (const n of v.parents) n.x += v.x;
    for (const n of v.children) n.x += v.x;
    for (const path of v.note.down) {
      const target = nodes.get(path);
      if (target) edges.push({ source: v, target, secondary: target.y !== v.y + DY });
    }
  }
  for (const row of rows.values()) {
    row.sort((a, b) => a.x - b.x);
    const groups = [];
    for (let i2 = 0; i2 < row.length; i2++) {
      const g = { sum: row[i2].x - i2 * DX, size: 1 };
      while (groups.length) {
        const prev = groups[groups.length - 1];
        if (prev.sum / prev.size <= g.sum / g.size) break;
        g.sum += prev.sum;
        g.size += prev.size;
        groups.pop();
      }
      groups.push(g);
    }
    let i = 0;
    for (const g of groups) {
      for (let j = 0; j < g.size; j++, i++) row[i].x = g.sum / g.size + i * DX;
    }
  }
  for (const path of state.hidden ?? []) nodes.delete(path);
  for (const [path, x, y] of state.positions ?? []) {
    const node = nodes.get(path);
    if (node) {
      node.x = x;
      node.y = y;
    }
  }
  if (state.positions?.length || state.hidden?.length) {
    rows.clear();
    for (const node of nodes.values()) {
      if (!rows.has(node.y)) rows.set(node.y, []);
      rows.get(node.y).push(node);
    }
    for (const row of rows.values()) row.sort((a, b) => a.x - b.x);
  }
  const visible = state.hidden?.length ? edges.filter((e) => nodes.has(e.source.note.path) && nodes.has(e.target.note.path)) : edges;
  return { nodes, edges: visible, rows, ...bounds(nodes.values()) };
}
function bounds(nodes) {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const v of nodes) {
    left = Math.min(left, v.x);
    right = Math.max(right, v.x);
    top = Math.min(top, v.y);
    bottom = Math.max(bottom, v.y);
  }
  if (left === Infinity) left = right = top = bottom = 0;
  return { left: left - WIDTH / 2, right: right + WIDTH / 2, top: top - ABOVE, bottom: bottom + BELOW };
}
function changeBranches(state, paths2, direction, expand) {
  const open = new Map(state.expanded);
  for (const path of paths2) {
    const mask = open.get(path) || 0;
    const next = expand ? mask | direction : mask & ~direction;
    if (next) open.set(path, next);
    else open.delete(path);
  }
  return { ...state, expanded: [...open] };
}
function place(state, vertices, pin) {
  const positions = new Map((state.positions ?? []).map((p) => [p[0], p]));
  const pinned = new Set(state.pinned);
  for (const { note: { path }, x, y } of vertices) {
    if (pin === false) pinned.delete(path);
    else {
      positions.set(path, [path, x, y]);
      if (pin) pinned.add(path);
    }
  }
  return { ...state, positions: [...positions.values()], pinned: [...pinned] };
}
function arrange(state) {
  const pinned = new Set(state.pinned);
  return { ...state, positions: state.positions?.filter(([p]) => pinned.has(p)) };
}

// src/geometry.ts
function inside(p, a, b) {
  return p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y);
}
function arrowhead(node, ux, uy, r, size) {
  const tip = { x: node.x - ux * r, y: node.y - uy * r };
  const base = { x: tip.x - ux * size, y: tip.y - uy * size };
  const wing = (side) => ({ x: base.x - side * uy * size * 0.49, y: base.y + side * ux * size * 0.49 });
  return { tip, base, left: wing(1), right: wing(-1) };
}
function arrow(a, b, scale, secondary, reciprocal = false) {
  const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy);
  const r = RADIUS + 3;
  if (dist <= 2 * r) return null;
  if (reciprocal) {
    // A shared curve keeps both tips clear of the labels below each circle.
    const vertical = Math.abs(dx) < 65 && Math.abs(dy) > Math.abs(dx);
    const reach = vertical ? -118 : dx * 0.45;
    const lift = vertical ? 0 : clamp(Math.abs(reach) * 0.38, 36, 72);
    const other = vertical ? reach : -reach;
    const arc = [{ x: a.x + reach, y: a.y - lift }, { x: b.x + other, y: b.y - lift }];
    const length = Math.hypot(reach, lift);
    const size = Math.min(Math.max(11, 6 / scale), (dist - 2 * r) * 0.4, length * 0.65);
    const reverse = arrowhead(a, -reach / length, lift / length, r, size);
    const head = arrowhead(b, -other / length, lift / length, r, size);
    return { start: reverse.base, arc, reverse, ...head };
  }
  let ux = dx / dist, uy = dy / dist;
  let start = { x: a.x + ux * r, y: a.y + uy * r };
  let arc;
  if (dy < -16 || secondary && dy <= 0) {
    const sign = dx > 0 ? -1 : 1;
    if (Math.abs(dx) < 65) {
      start = { x: a.x + sign * r, y: a.y };
      const lane = b.x + sign * 118;
      arc = [{ x: lane, y: a.y }, { x: lane, y: b.y }];
    } else {
      const lift = dy < -16 ? 0 : 58;
      start = { x: a.x - sign * r, y: a.y };
      arc = [{ x: a.x + dx * 0.45, y: a.y - lift }, { x: b.x - dx * 0.45, y: b.y - lift }];
    }
    const end = arc[1], length = Math.hypot(b.x - end.x, b.y - end.y);
    ux = (b.x - end.x) / length;
    uy = (b.y - end.y) / length;
  }
  const size = Math.min(arc ? Infinity : (dist - 2 * r) * 0.7, Math.max(11, 6 / scale));
  return { start, arc, ...arrowhead(b, ux, uy, r, size) };
}
function spaceIncoming(focus, neighbors, scale) {
  // Orient shared curves toward the hovered circle so all arriving tips can
  // be spaced together. The labels below it and the menu on its right stay clear.
  const arrivals = [];
  for (const n of neighbors.values()) {
    if (!(n.mask & UP)) continue;
    const { source, target, secondary } = n.edge;
    const from = source === focus ? target : source;
    n.line = arrow(from, focus, scale, secondary, n.mask === BOTH);
    if (!n.line) continue;
    const { tip } = n.line;
    arrivals.push({ line: n.line, angle: Math.atan2(tip.x - focus.x, focus.y - tip.y) });
  }
  if (!arrivals.length) return;
  arrivals.sort((a, b) => a.angle - b.angle);
  const left = -Math.PI / 2, right = Math.PI / 2 - 0.28;
  const gap = Math.min(0.58, (right - left) / Math.max(1, arrivals.length - 1));
  // Average the two sweeps so collisions move both tips, leaving isolated ones alone.
  let next = left;
  for (let i = 0; i < arrivals.length; i++) {
    const item = arrivals[i];
    item.forward = clamp(item.angle, next, right - gap * (arrivals.length - 1 - i));
    next = item.forward + gap;
  }
  next = right;
  for (let i = arrivals.length - 1; i >= 0; i--) {
    const { line, angle, forward } = arrivals[i];
    const backward = clamp(angle, left + gap * i, next);
    next = backward - gap;
    const adjusted = (forward + backward) / 2;
    if (Math.abs(adjusted - angle) < 1e-6) continue;
    const ux = -Math.sin(adjusted), uy = Math.cos(adjusted);
    const size = Math.hypot(line.tip.x - line.base.x, line.tip.y - line.base.y);
    Object.assign(line, arrowhead(focus, ux, uy, RADIUS + 3, size));
    const bend = Math.min(64, Math.hypot(line.start.x - line.base.x, line.start.y - line.base.y) / 3);
    line.arc = [line.arc?.[0] ?? line.start, { x: line.base.x - ux * bend, y: line.base.y - uy * bend }];
  }
}

// src/tree.ts
var paths = {
  arrange: "M4 4h5v5H4zM15 4h5v5h-5zM4 15h5v5H4zM15 15h5v5h-5z",
  pin: "m15 3 6 6-3 1-4 5v4l-9-9h4l5-4zM10 14l-7 7",
  expand: "M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5M4 4l6 6m10-6-6 6M4 20l6-6m10 6-6-6",
  close: "M6 6l12 12M6 18 18 6",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  tree: "M9 3h6v5H9zM2 16h6v5H2zM16 16h6v5h-6zM12 8v4M5 16v-4h14v4",
  search: "M20 20l-5-5M17 10a7 7 0 1 1-14 0a7 7 0 0 1 14 0Z",
  fit: "M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5",
  center: "M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0a8 8 0 0 1 16 0M12 11v2",
  plus: "M5 12h14M12 5v14",
  minus: "M5 12h14",
  up: "M12 20V4m-6 6 6-6 6 6",
  down: "M12 4v16m-6-6 6 6 6-6",
  file: "M5 3h9l5 5v13H5ZM14 3v6h5M9 13h6m-6 4h4",
  more: "M5 12h.4m6.4 0h.4m6.4 0h.4",
  back: "M9 6 3 12l6 6m-6-6h11a7 7 0 0 1 7 7"
};
function el(parent, tag, cls, text = "") {
  const node = parent.ownerDocument.createElement(tag);
  node.className = "bn-" + cls;
  node.textContent = text;
  parent.append(node);
  return node;
}
function icon(parent, kind) {
  const doc = parent.ownerDocument, ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg"), line = doc.createElementNS(ns, "path");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  line.setAttribute("d", paths[kind]);
  if (kind === "more") line.setAttribute("stroke-width", "3.25");
  svg.append(line);
  parent.append(svg);
}
function button(parent, label, glyph, fn) {
  const b = el(parent, "button", "button");
  b.type = "button";
  b.setAttribute("aria-label", label);
  b.title = label;
  if (glyph) icon(b, glyph);
  b.onclick = fn;
  return b;
}
function centerOf(b) {
  const box = b.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.bottom };
}
function clamp(n, min, max) {
  return Math.max(min, Math.min(n, max));
}
var Tree = class {
  constructor(container, index, state, host, win) {
    this.container = container;
    this.index = index;
    this.state = state;
    this.host = host;
    this.previous = [];
    this.cards = /* @__PURE__ */ new Map();
    this.selected = /* @__PURE__ */ new Set();
    this.pinned = /* @__PURE__ */ new Set();
    this.pointers = /* @__PURE__ */ new Map();
    this.frame = 0;
    this.scale = 1;
    this.camera = { x: 0, y: 0 };
    this.initialized = false;
    this.traced = "";
    this.keyboardTrace = false;
    this.space = false;
    this.suppressClick = false;
    this.win = win;
    this.view = layout(index, state);
    container.classList.add("bn-view");
    const bar = el(container, "div", "bar");
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", "Graph controls");
    const nav = el(bar, "div", "nav");
    this.back = button(nav, "Previous tree", "back", () => {
      const prev = this.previous.pop();
      if (prev) this.replace(this.index, prev);
    });
    const home = button(nav, "Center the starting note", "tree", () => this.center());
    home.classList.add("bn-root");
    this.rootLabel = el(home, "span", "label");
    this.restoreHidden = button(nav, "Show hidden notes", "eye", () => this.restoreNotes());
    this.resetPositions = button(nav, "Arrange unpinned notes", "arrange", () => this.tidy());
    this.selectionBar = el(bar, "div", "selection");
    this.selectionCount = el(this.selectionBar, "span", "selected-count");
    this.selectionCount.setAttribute("role", "status");
    const expand = button(this.selectionBar, "Expand selection (E)", "expand", () => this.command("e"));
    el(expand, "span", "text", "Expand");
    const options = button(this.selectionBar, "Selection actions", "more", () => this.menu(centerOf(options)));
    button(this.selectionBar, "Clear selection", "close", () => this.setSelection([]));
    const tools = el(bar, "div", "tools");
    button(tools, "Center the starting note", "center", () => this.center());
    button(tools, "Fit all notes", "fit", () => this.fit());
    button(tools, "Zoom out", "minus", () => this.zoom(this.scale / 1.25));
    this.zoomText = button(tools, "Reset to 100% zoom", null, () => this.zoom(1));
    button(tools, "Zoom in", "plus", () => this.zoom(this.scale * 1.25));
    const search = button(bar, "Choose a starting note", "search", () => host.choose());
    search.classList.add("bn-choose");
    el(search, "span", "text", "Choose note");
    this.stage = el(container, "div", "stage");
    this.stage.tabIndex = 0;
    this.stage.setAttribute("aria-label", "Note hierarchy. Drag to select, right-drag to pan. Right-click a dot for actions.");
    this.canvas = el(this.stage, "canvas", "lines");
    this.canvas.setAttribute("aria-hidden", "true");
    this.deck = el(this.stage, "div", "deck");
    this.deck.style.setProperty("--bn-width", WIDTH + "px");
    this.deck.style.setProperty("--bn-radius", RADIUS + "px");
    this.marquee = el(this.stage, "div", "marquee");
    this.marquee.hidden = true;
    this.empty = el(this.stage, "div", "empty");
    icon(this.empty, "tree");
    el(this.empty, "strong", "empty-title", "Choose a starting note");
    el(this.empty, "span", "empty-copy", "Explore its links and the notes that link back to it.");
    const pick = button(this.empty, "Choose a starting note", "search", () => host.choose());
    el(pick, "span", "label", "Choose note");
    const footer = el(container, "div", "footer");
    this.noteCount = el(footer, "span", "count");
    this.noteCount.setAttribute("role", "status");
    this.info = el(footer, "span", "info");
    this.bind();
    this.stopMigration = this.stage.onWindowMigrated((win) => this.bindWindow(win));
    this.update();
    this.bindWindow(win);
  }
  bindWindow(win) {
    if (win !== this.win || !this.observer) {
      this.win.cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.observer?.disconnect();
      this.win = win;
      this.observer = new win.ResizeObserver(() => this.resize());
      this.observer.observe(this.stage);
    }
    this.resize();
  }
  destroy() {
    this.stopMigration();
    this.observer.disconnect();
    clearTimeout(this.touchTimer);
    this.container.replaceChildren();
    this.win.cancelAnimationFrame(this.frame);
    this.container.classList.remove("bn-view");
    this.cards.clear();
  }
  select(path) {
    if (!this.index.has(path)) return;
    if (path === this.state.root) {
      if (!this.view.nodes.has(path)) this.restoreNotes();
      this.center();
      return;
    }
    if (this.state.root) this.previous.push(this.state);
    this.replace(this.index, initial(path));
  }
  replace(index, state, retain = false) {
    if (!retain) {
      if (index !== this.index) this.previous = [];
      this.selected.clear();
    }
    this.state = state;
    this.index = index;
    this.view = layout(index, state);
    this.update();
    if (!retain) {
      this.initialized = false;
      this.resize();
      this.host.save(state);
    } else this.requestDraw();
  }
  update() {
    this.back.hidden = this.previous.length === 0;
    this.cards.clear();
    this.deck.replaceChildren();
    this.traced = "";
    const { nodes, edges } = this.view;
    this.empty.hidden = !!this.index.get(this.state.root);
    this.rootLabel.textContent = this.index.get(this.state.root)?.title || "New Juggl";
    this.noteCount.textContent = nodes.size.toLocaleString() + (nodes.size === 1 ? " note" : " notes") + " \xB7 " + edges.length.toLocaleString() + (edges.length === 1 ? " link" : " links");
    this.pinned = new Set(this.state.pinned);
    const hidden = this.state.hidden?.length ?? 0;
    this.restoreHidden.hidden = !hidden;
    this.restoreHidden.title = "Show hidden notes (" + hidden + ")";
    if (this.restoreHidden.lastChild?.nodeType === 3) this.restoreHidden.lastChild.remove();
    this.restoreHidden.append(String(hidden));
    this.resetPositions.hidden = !this.state.positions?.some(([path]) => !this.pinned.has(path));
    this.setSelection(this.selected);
  }
  clearSelection() {
    if (!this.selected.size) return false;
    this.setSelection([]);
    return true;
  }
  setSelection(paths2) {
    this.selected = new Set(Array.from(paths2).filter((path) => this.view.nodes.has(path)));
    const count = this.selected.size;
    this.selectionBar.hidden = !count;
    this.info.hidden = !!count;
    this.selectionCount.textContent = count.toLocaleString() + " selected";
    this.requestDraw();
  }
  resize() {
    const w = this.stage.clientWidth, h = this.stage.clientHeight;
    if (!w || !h) return;
    const dpr = this.win.devicePixelRatio || 1;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    if (!this.initialized) {
      this.initialized = true;
      this.fit(true);
    } else this.requestDraw();
  }
  center() {
    const v = this.view.nodes.get(this.state.root);
    if (!v) {
      this.fit();
      return;
    }
    this.camera = { x: v.x, y: v.y };
    this.scale = 1;
    this.requestDraw();
  }
  fit(first = false, nodes) {
    const { left, right, top, bottom } = nodes ? bounds(nodes) : this.view;
    const fit = Math.min(1, (this.stage.clientWidth - 36) / (right - left), (this.stage.clientHeight - 36) / (bottom - top));
    if (first && fit < 0.46 && this.view.nodes.has(this.state.root)) {
      this.center();
      return;
    }
    this.scale = Math.max(fit, Number.EPSILON);
    this.camera = { x: (left + right) / 2, y: (top + bottom) / 2 };
    this.requestDraw();
  }
  zoom(scale, at = { x: 0, y: 0 }) {
    const next = clamp(scale, Math.min(0.035, this.scale), 3);
    this.camera.x += at.x * (1 / this.scale - 1 / next);
    this.camera.y += at.y * (1 / this.scale - 1 / next);
    this.scale = next;
    this.requestDraw();
  }
  commit(state) {
    this.replace(this.index, state, true);
    this.host.save(state);
  }
  tidy() {
    this.commit(arrange(this.state));
    this.fit();
  }
  restoreNotes() {
    this.commit({ ...this.state, hidden: [] });
    this.fit();
  }
  expand(paths2, direction, expand) {
    const anchor = this.view.nodes.get(paths2[0]);
    if (!anchor) return;
    this.commit(changeBranches(this.state, paths2, direction, expand));
    const current = this.view.nodes.get(paths2[0]);
    if (!current) return;
    this.camera.x += current.x - anchor.x;
    this.camera.y += current.y - anchor.y;
    if (expand) {
      const relevant = new Set(paths2);
      for (const path of paths2) {
        const n = this.index.get(path);
        if (n && direction & UP) for (const p of n.up) relevant.add(p);
        if (n && direction & DOWN) for (const p of n.down) relevant.add(p);
      }
      const layer = this.vertices(relevant);
      const { left, right, top, bottom } = bounds(layer);
      const w = this.stage.clientWidth - 28, h = this.stage.clientHeight - 28;
      const min = Math.min(0.49, this.scale);
      const all = this.view;
      const fullScale = Math.min(w / (all.right - all.left), h / (all.bottom - all.top));
      if (paths2.length > 1 && fullScale >= min) {
        this.camera = { x: (all.left + all.right) / 2, y: (all.top + all.bottom) / 2 };
        this.scale = Math.min(this.scale, fullScale);
        this.requestDraw();
        return;
      }
      this.scale = Math.max(min, Math.min(this.scale, w / (right - left), h / (bottom - top)));
      const x = w / 2 / this.scale, y = h / 2 / this.scale;
      this.camera.x = right - x >= left + x ? (left + right) / 2 : clamp(this.camera.x, right - x, left + x);
      this.camera.y = bottom - y >= top + y ? (top + bottom) / 2 : clamp(this.camera.y, bottom - y, top + y);
    }
    this.requestDraw();
  }
  vertices(paths2) {
    return Array.from(paths2, (p) => this.view.nodes.get(p)).filter((v) => !!v);
  }
  command(key, paths2 = [...this.selected]) {
    const nodes = this.vertices(paths2);
    switch (key) {
      case "e":
      case "c":
        this.expand(paths2, BOTH, key === "e");
        break;
      case "h":
        this.commit({ ...this.state, hidden: [.../* @__PURE__ */ new Set([...this.state.hidden ?? [], ...paths2])] });
        break;
      case "a":
        this.setSelection(this.view.nodes.keys());
        break;
      case "i":
        this.setSelection([...this.view.nodes.keys()].filter((p) => !this.selected.has(p)));
        break;
      case "n": {
        const next = /* @__PURE__ */ new Set();
        for (const { note } of nodes) for (const p of [...note.up, ...note.down]) next.add(p);
        this.setSelection(next);
        break;
      }
      case "p":
      case "u":
        this.commit(place(this.state, nodes, key === "p"));
        break;
      case "f":
        if (nodes.length) this.fit(false, nodes);
        break;
      case "v":
        this.fit();
        break;
    }
    this.stage.focus({ preventScroll: true });
  }
  menu(point, path) {
    if (path && !this.selected.has(path)) this.setSelection([path]);
    const paths2 = [...this.selected];
    const actions = [];
    const add = (key, name, icon2) => actions.push({ key: key.toUpperCase(), name, icon: icon2, run: () => this.command(key, paths2) });
    if (path) {
      if (paths2.length === 1 && path !== this.state.root) {
        actions.push({ name: "Start here", icon: "network", run: () => this.select(path) });
      }
      actions.push({ name: "Open graph in new window", icon: "external-link", run: () => this.host.openWindow(path) });
    } else {
      add("a", "Select all", "square-dashed");
      add("i", "Invert selection", "flip-horizontal");
      if (paths2.length) {
        add("n", "Select neighbors", "network");
        add("f", "Fit selection", "scan");
      }
    }
    if (paths2.length) {
      const nodes = this.vertices(paths2);
      const canExpand = nodes.some(({ note, mask }) =>
        (note.down.length && !(mask & DOWN)) || (note.up.length && !(mask & UP)));
      const canCollapse = nodes.some(({ note, mask }) =>
        (note.down.length && (mask & DOWN)) || (note.up.length && (mask & UP)));
      if (path && canExpand) add("e", "Expand selection", "expand");
      if (canCollapse) add("c", "Collapse selection", "shrink");
      if (paths2.some((p) => !this.pinned.has(p))) add("p", "Pin selection", "pin");
      if (paths2.some((p) => this.pinned.has(p))) add("u", "Unpin selection", "pin-off");
      add("h", "Hide selection", "eye-off");
    }
    this.host.menu(point, actions);
  }
  activateNode(path, additive) {
    const next = additive ? new Set(this.selected) : /* @__PURE__ */ new Set();
    if (next.has(path)) next.delete(path);
    else next.add(path);
    this.setSelection(next);
    if (!additive) this.host.read(path);
  }
  makeCard(v) {
    const { note } = v;
    const card = el(this.deck, "div", "card");
    card.dataset.path = note.path;
    card.dataset.level = note.path === this.state.root ? "root" : v.y < 0 ? "up" : "down";
    const activate = (e) => this.activateNode(note.path, e.ctrlKey || e.metaKey || e.shiftKey);
    const dot = button(card, "Select " + note.title, null, activate);
    dot.classList.add("bn-dot");
    dot.title = note.path + " \xB7 " + note.up.length + " incoming \xB7 " + note.down.length + " outgoing";
    dot.ondblclick = () => this.expand([note.path], BOTH, true);
    if (this.pinned.has(note.path)) icon(el(card, "span", "pinned"), "pin");
    const head = el(card, "div", "head");
    const open = button(head, "Open " + note.path, null, activate);
    open.classList.add("bn-name");
    el(open, "span", "label", note.title);
    const more = button(head, "Actions for " + note.title, "more", () => this.menu(centerOf(more), note.path));
    more.classList.add("bn-more");
    const links2 = el(card, "div", "links");
    for (const [dir, targets, name, glyph] of [[UP, note.up, "backlinks", "up"], [DOWN, note.down, "links", "down"]]) {
      const count = targets.length, show = !(v.mask & dir);
      const label = count ? (show ? "Expand " : "Collapse ") + name + " (" + count + ")" : "No " + name;
      const control = button(links2, label, glyph, () => this.expand([note.path], dir, show));
      control.title = (dir === UP ? "Incoming" : "Outgoing") + " \xB7 " + label;
      control.disabled = !count;
      control.setAttribute("aria-expanded", String(Boolean(count && !show)));
      el(control, "span", "number", count.toLocaleString());
      if (count) icon(control, show ? "plus" : "minus");
    }
    card.addEventListener("focusin", (e) => {
      if (e.target.matches(":focus-visible")) this.trace(note.path, true);
    });
    card.addEventListener("focusout", () => {
      if (this.keyboardTrace && this.traced === note.path) this.trace("");
    });
    this.cards.set(note.path, card);
    return card;
  }
  trace(path, keyboard = false) {
    this.keyboardTrace = keyboard;
    if (keyboard) this.cursor = void 0;
    if (path === this.traced) return;
    this.traced = path;
    this.requestDraw();
  }
  requestDraw() {
    if (!this.frame) this.frame = this.win.requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }
  draw() {
    const { camera, scale, stage, canvas, view } = this;
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    const x = w / 2 - camera.x * scale, y = h / 2 - camera.y * scale;
    const outline = scale < 0.38;
    this.zoomText.textContent = scale < 0.01 ? "<1%" : Math.round(scale * 100) + "%";
    this.info.textContent = outline ? "Click a branch to zoom in" : "Left-drag to select  \xB7  Right-drag to pan";
    this.deck.style.setProperty("--bn-name-size", clamp(12 / scale, 15, 22) + "px");
    this.deck.style.setProperty("--bn-count-size", clamp(10 / scale, 12, 18) + "px");
    this.deck.style.transform = "translate(" + x + "px," + y + "px) scale(" + scale + ")";
    const ctx = canvas.getContext("2d");
    const dpr = canvas.width / w;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    const left = -x / scale - WIDTH / 2, right = (w - x) / scale + WIDTH / 2;
    const top = -y / scale - BELOW, bottom = (h - y) / scale + ABOVE;
    const style = this.win.getComputedStyle(stage);
    const color = (key) => style.getPropertyValue("--bn-" + key).trim();
    const neutral = color("edge"), active = color("active"), ink = color("ink");
    const orange = color("hot"), dot = color("dot"), tip = color("tip");
    const source = this.traced;
    const neighbors = new Map();
    const roles = ["", "parent", "child", "reciprocal"];
    const colors = { source: orange, child: orange, parent: color("parent"), reciprocal: color("reciprocal") };
    const rim = color("reciprocal-rim");
    const shown = /* @__PURE__ */ new Set();
    const selected = this.selected;
    const drawHead = (head) => {
      ctx.moveTo(head.left.x, head.left.y);
      ctx.lineTo(head.tip.x, head.tip.y);
      ctx.lineTo(head.right.x, head.right.y);
      ctx.closePath();
    };
    const paint = (edge, role, line) => {
      const { source: a, target: b } = edge;
      if (Math.min(a.y, b.y) > bottom + 82 || Math.max(a.y, b.y) < top || Math.min(a.x, b.x) > right + 118 || Math.max(a.x, b.x) < left - 118) return;
      if (line === void 0) line = arrow(a, b, scale, edge.secondary);
      if (!line) return;
      const { start, arc, base } = line;
      const highlight = colors[role];
      const width = highlight ? Math.max(3.2, 1.35 / scale) : Math.max(1.65, 0.6 / scale);
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      if (arc) ctx.bezierCurveTo(arc[0].x, arc[0].y, arc[1].x, arc[1].y, base.x, base.y);
      else ctx.lineTo(base.x, base.y);
      if (line.reverse && rim) {
        ctx.strokeStyle = rim;
        ctx.lineWidth = width + 1.8 / scale;
        ctx.stroke();
      }
      ctx.strokeStyle = highlight || neutral;
      ctx.lineWidth = width;
      ctx.stroke();
      ctx.beginPath();
      drawHead(line);
      if (line.reverse) drawHead(line.reverse);
      if (line.reverse && rim) {
        ctx.strokeStyle = rim;
        ctx.lineWidth = 1.8 / scale;
        ctx.stroke();
      }
      ctx.fillStyle = highlight || tip;
      ctx.fill();
    };
    // Only the directed edges determine the role, even after dragging or re-layout.
    for (const edge of view.edges) {
      const a = edge.source.note.path, b = edge.target.note.path;
      if (source !== a && source !== b) {
        paint(edge);
        continue;
      }
      const path = source === a ? b : a;
      const direction = source === a ? DOWN : UP;
      const neighbor = neighbors.get(path);
      if (neighbor) neighbor.mask |= direction;
      else neighbors.set(path, { edge, mask: direction });
    }
    if (neighbors.size) spaceIncoming(view.nodes.get(source), neighbors, scale);
    for (const { edge, mask, line } of neighbors.values()) paint(edge, roles[mask], line);
    for (const [path, v] of view.nodes) {
      if (v.x < left || v.x > right || v.y < top || v.y > bottom) continue;
      const role = path === source ? "source" : roles[neighbors.get(path)?.mask || 0];
      if (outline) {
        ctx.beginPath();
        ctx.arc(v.x, v.y, Math.max(RADIUS, 1 / scale), 0, Math.PI * 2);
        ctx.fillStyle = colors[role] || (selected.has(path) ? active : dot);
        ctx.fill();
        if (role === "reciprocal" && rim) {
          ctx.strokeStyle = rim;
          ctx.lineWidth = 1 / scale;
          ctx.stroke();
        }
        if (selected.has(path)) {
          ctx.strokeStyle = active;
          ctx.lineWidth = 1.5 / scale;
          ctx.stroke();
        }
        if (scale > 0.2) {
          ctx.fillStyle = ink;
          ctx.font = "bold 24px system-ui";
          ctx.textAlign = "center";
          ctx.fillText(v.note.title, v.x, v.y + 43, WIDTH - 12);
        }
      } else {
        const card = this.cards.get(path) ?? this.makeCard(v);
        card.style.left = v.x + "px";
        card.style.top = v.y + "px";
        if (role && card.dataset.trace !== role) card.dataset.trace = role;
        else if (!role && card.dataset.trace) delete card.dataset.trace;
        const isSelected = selected.has(path);
        if (card.classList.contains("bn-selected") !== isSelected || !card.firstElementChild.hasAttribute("aria-pressed")) {
          card.classList.toggle("bn-selected", isSelected);
          card.firstElementChild.setAttribute("aria-pressed", String(isSelected));
        }
        shown.add(path);
      }
    }
    for (const [path, card] of this.cards) {
      if (shown.has(path)) continue;
      if (this.traced === path) this.trace("");
      card.remove();
      this.cards.delete(path);
    }
    if (this.cursor && !this.gesture && !this.pointers.size) {
      const { x: x2, y: y2 } = this.cursor;
      const el2 = stage.ownerDocument.elementFromPoint(x2, y2);
      if (el2 && stage.contains(el2)) {
        const box = stage.getBoundingClientRect();
        this.trace(this.nodeAt(el2, { x: x2 - box.left - box.width / 2, y: y2 - box.top - box.height / 2 }));
      } else this.trace("");
    }
  }
  world(p) {
    return { x: this.camera.x + p.x / this.scale, y: this.camera.y + p.y / this.scale };
  }
  nodeAt(target, point) {
    if (this.scale >= 0.38) return target.closest(".bn-card")?.dataset.path || "";
    const world = this.world(point);
    let distance = 10 / this.scale, path = "";
    for (const [p, v] of this.view.nodes) {
      const d = Math.hypot(v.x - world.x, v.y - world.y);
      if (d < distance) {
        distance = d;
        path = p;
      }
    }
    return path;
  }
  bind() {
    const stage = this.stage;
    const local = (e) => {
      const box = stage.getBoundingClientRect();
      return { x: e.clientX - box.left - box.width / 2, y: e.clientY - box.top - box.height / 2 };
    };
    const cancelHold = () => clearTimeout(this.touchTimer);
    stage.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (this.gesture) return;
      this.trace("");
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? stage.clientHeight : 1);
      this.zoom(this.scale * Math.exp(clamp(-dy * 2e-3, -1, 1)), local(e));
    }, { passive: false });
    stage.oncontextmenu = (e) => {
      if (this.empty.contains(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      const path = this.nodeAt(e.target, local(e));
      if (path && !this.suppressClick && !this.gesture?.moved && this.gesture?.kind !== "pan") {
        cancelHold();
        this.menu({ x: e.clientX, y: e.clientY }, path);
      }
    };
    stage.onpointerdown = (e) => {
      if (this.empty.contains(e.target)) return;
      cancelHold();
      this.suppressClick = false;
      this.cursor = void 0;
      const point = local(e), target = e.target;
      const path = this.nodeAt(target, point);
      if (e.button === 2 && path) return;
      if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;
      this.pointers.set(e.pointerId, point);
      if (this.pointers.size > 1) {
        this.suppressClick = true;
        this.gesture = void 0;
        this.marquee.hidden = true;
        stage.setPointerCapture(e.pointerId);
        return;
      }
      const touch = e.pointerType === "touch";
      const v = this.view.nodes.get(path);
      const control = target.closest(".bn-links,.bn-more");
      const pan = e.button === 1 || e.button === 2 || this.space || touch && !path;
      const kind = pan ? "pan" : control ? "tap" : path ? "move" : "box";
      this.gesture = {
        kind,
        id: e.pointerId,
        origin: point,
        last: point,
        path,
        start: { x: v?.x || 0, y: v?.y || 0 },
        previous: this.selected,
        additive: e.shiftKey || e.ctrlKey || e.metaKey,
        moved: false
      };
      if (kind === "pan" || kind === "box") {
        stage.focus({ preventScroll: true });
        stage.setPointerCapture(e.pointerId);
        e.preventDefault();
      } else if (!target.closest(":disabled")) target.setPointerCapture(e.pointerId);
      if (touch && path) this.touchTimer = setTimeout(() => {
        this.suppressClick = true;
        this.gesture = void 0;
        this.menu({ x: e.clientX, y: e.clientY }, path);
      }, 480);
    };
    stage.onpointerleave = () => {
      this.cursor = void 0;
      this.trace("");
    };
    stage.onpointermove = (e) => {
      const now = local(e);
      const old = this.pointers.get(e.pointerId);
      if (!old) {
        if (e.pointerType !== "touch") {
          this.cursor = { x: e.clientX, y: e.clientY };
          this.trace(this.nodeAt(e.target, now));
        }
        return;
      }
      this.pointers.set(e.pointerId, now);
      const other = [...this.pointers.entries()].find(([id]) => id !== e.pointerId)?.[1];
      if (other) {
        const before = Math.hypot(old.x - other.x, old.y - other.y);
        const after = Math.hypot(now.x - other.x, now.y - other.y);
        if (before > 1 && after > 1) this.zoom(this.scale * after / before, other);
        return;
      }
      const g = this.gesture;
      if (!g || g.id !== e.pointerId) return;
      if (!g.moved && Math.hypot(now.x - g.origin.x, now.y - g.origin.y) < 4) return;
      cancelHold();
      this.suppressClick = true;
      this.trace("");
      if (!g.moved) {
        g.moved = true;
        stage.setPointerCapture(e.pointerId);
        if (g.kind === "pan" || g.kind === "move") stage.classList.add("bn-dragging");
      }
      if (g.kind === "pan") {
        this.camera.x -= (now.x - g.last.x) / this.scale;
        this.camera.y -= (now.y - g.last.y) / this.scale;
      } else if (g.kind === "move") {
        const v = this.view.nodes.get(g.path);
        if (v) {
          v.x = g.start.x + (now.x - g.origin.x) / this.scale;
          v.y = g.start.y + (now.y - g.origin.y) / this.scale;
        }
      } else if (g.kind === "box") {
        const a = this.world(g.origin), b = this.world(now);
        const box = this.marquee;
        box.hidden = false;
        box.style.left = stage.clientWidth / 2 + Math.min(g.origin.x, now.x) + "px";
        box.style.top = stage.clientHeight / 2 + Math.min(g.origin.y, now.y) + "px";
        box.style.width = Math.abs(now.x - g.origin.x) + "px";
        box.style.height = Math.abs(now.y - g.origin.y) + "px";
        const found = new Set(g.additive ? g.previous : []);
        for (const [path, v] of this.view.nodes) if (inside(v, a, b)) found.add(path);
        this.setSelection(found);
      }
      g.last = now;
      this.requestDraw();
    };
    const finish = (e) => {
      if (e.type === "lostpointercapture" && stage.hasPointerCapture(e.pointerId)) return;
      if (!this.pointers.delete(e.pointerId)) return;
      cancelHold();
      this.marquee.hidden = true;
      stage.classList.remove("bn-dragging");
      const g = this.gesture;
      if (!g || g.id !== e.pointerId) return;
      this.gesture = void 0;
      if (g.moved && g.kind === "move") {
        const v = this.view.nodes.get(g.path);
        if (v) this.commit(place(this.state, [v]));
        stage.focus({ preventScroll: true });
      } else if (!g.moved && e.type === "pointerup" && e.button === 0 && !this.suppressClick) {
        if (this.scale < 0.38) {
          if (g.path) this.activateNode(g.path, g.additive);
          this.camera = this.world(g.origin);
          this.zoom(0.85);
        } else if (g.kind === "box" && !g.additive) this.setSelection([]);
      }
    };
    stage.onpointerup = stage.onpointercancel = stage.onlostpointercapture = finish;
    stage.addEventListener("click", (e) => {
      if (this.suppressClick && e.detail) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
    stage.onkeyup = (e) => {
      if (e.key === " ") this.space = false;
    };
    stage.onblur = () => {
      this.space = false;
    };
    stage.onkeydown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      const path = target.closest(".bn-card")?.dataset.path;
      if (e.key === "ContextMenu" || e.key === "F10" && e.shiftKey) {
        e.preventDefault();
        this.menu(centerOf(target), path);
        return;
      }
      if (e.key === " " && target === stage) {
        this.space = true;
        e.preventDefault();
        return;
      }
      const key = e.key.toLowerCase();
      const chosen = this.selected.size ? [...this.selected] : path ? [path] : [];
      if (["a", "i", "v"].includes(key) || chosen.length && ["e", "c", "h", "p", "u", "n", "f"].includes(key)) {
        this.command(key, chosen);
      } else switch (e.key) {
        case "Escape":
          this.clearSelection();
          break;
        case "+":
        case "=":
          this.zoom(this.scale * 1.25);
          break;
        case "-":
          this.zoom(this.scale / 1.25);
          break;
        case "0":
          this.fit();
          break;
        case "Home":
          this.center();
          break;
        case "ArrowLeft":
          this.camera.x -= 95 / this.scale;
          break;
        case "ArrowRight":
          this.camera.x += 95 / this.scale;
          break;
        case "ArrowUp":
          this.camera.y -= 95 / this.scale;
          break;
        case "ArrowDown":
          this.camera.y += 95 / this.scale;
          break;
        default:
          return;
      }
      this.requestDraw();
      e.preventDefault();
      e.stopPropagation();
    };
  }
};

// src/main.ts
var VIEW = "branch-notes-hierarchy";
function links(app) {
  const resolved = app.metadataCache.resolvedLinks;
  return createIndex(app.vault.getMarkdownFiles().map((f) => f.path), (path) => Object.keys(resolved[path] ?? {}));
}
var PickNote = class extends import_obsidian.FuzzySuggestModal {
  constructor(app, choose) {
    super(app);
    this.choose = choose;
    this.setPlaceholder("Choose a starting note\u2026");
  }
  getItems() {
    return this.app.vault.getMarkdownFiles();
  }
  getItemText(file) {
    return file.path.replace(/\.md$/i, "");
  }
  onChooseItem(file) {
    this.choose(file.path);
  }
};
var TreeView = class extends import_obsidian.ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.reading = Promise.resolve();
    this.readRequest = 0;
    this.scope = new import_obsidian.Scope(this.app.scope);
    this.scope.register([], "Escape", () => {
      if (this.tree?.clearSelection()) return false;
    });
  }
  getDisplayText() {
    return this.plugin.manifest.name;
  }
  getViewType() {
    return VIEW;
  }
  getIcon() {
    return "network";
  }
  getState() {
    return this.readerId ? { readerId: this.readerId } : {};
  }
  async setState(state, result) {
    this.readerId = typeof state?.readerId === "string" ? state.readerId : undefined;
    await super.setState(state, result);
  }
  async onOpen() {
    const start = this.plugin.startFor(this.leaf);
    this.tree = new Tree(this.contentEl, links(this.app), start, {
      choose: () => new PickNote(this.app, (path) => this.go(path)).open(),
      openWindow: (path) => void this.plugin.openWindow(path),
      read: (path) => this.readNote(path),
      save: (state) => this.plugin.remember(state),
      menu: (point, actions) => {
        const menu = new import_obsidian.Menu();
        for (const action of actions) {
          const title = action.key ? action.name + " (" + action.key + ")" : action.name;
          menu.addItem((item) => item.setIcon(action.icon).setTitle(title).onClick(action.run));
        }
        menu.showAtPosition(point, this.contentEl.ownerDocument);
      }
    }, this.leaf.getContainer().win);
    const refresh = () => {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        if (this.tree) this.tree.replace(links(this.app), this.tree.state, true);
      }, 200);
    };
    this.registerEvent(this.app.workspace.on("css-change", () => this.tree?.requestDraw()));
    this.registerEvent(this.app.metadataCache.on("resolved", refresh));
    this.registerEvent(this.app.metadataCache.on("resolve", refresh));
    this.registerEvent(this.app.vault.on("create", refresh));
    this.registerEvent(this.app.vault.on("delete", refresh));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      if (this.tree) {
        rename(this.tree.state, oldPath, file.path);
        this.plugin.remember(this.tree.state);
      }
      refresh();
    }));
    this.app.workspace.onLayoutReady(() => {
      if (this.tree) refresh();
    });
  }
  go(path) {
    if (!this.tree) return;
    if (!this.tree.index.has(path)) this.tree.replace(links(this.app), this.tree.state, true);
    this.tree.select(path);
  }
  async onClose() {
    ++this.readRequest;
    clearTimeout(this.timer);
    this.tree?.destroy();
    this.tree = void 0;
  }
  readNote(path) {
    const request = ++this.readRequest;
    this.reading = this.reading.then(async () => {
      if (request !== this.readRequest) return;
      const file = this.app.vault.getAbstractFileByPath(path);
      if (!(file instanceof import_obsidian.TFile)) {
        new import_obsidian.Notice("This note is no longer available.");
        return;
      }
      const workspace = this.app.workspace;
      const group = this.leaf.parent;
      const siblings = group.parent?.direction === "vertical" ? group.parent.children : [];
      const index = siblings.indexOf(group);
      const neighbors = [siblings[index - 1], siblings[index + 1]];
      let reader = this.readerId ? workspace.getLeafById(this.readerId) : null;
      if (!reader || !neighbors.includes(reader.parent) || reader.getViewState().pinned ||
          !["markdown", "empty"].includes(reader.getViewState().type)) {
        const adjacent = neighbors.find(tabs =>
          tabs?.type === "tabs" && tabs.children.some(leaf =>
            ["markdown", "empty"].includes(leaf.getViewState().type)));
        reader = adjacent
          ? workspace.createLeafInParent(adjacent, adjacent.children.length)
          : workspace.createLeafBySplit(this.leaf, "vertical", true);
        this.readerId = reader.id;
        workspace.requestSaveLayout();
      }
      await reader.openFile(file, { active: false, state: { mode: "preview" } });
      if (!reader.view.containerEl.isShown()) await workspace.revealLeaf(reader);
    }).catch(() => new import_obsidian.Notice("Could not show the note beside the graph."));
  }
};
var BranchNotes = class extends import_obsidian.Plugin {
  constructor() {
    super(...arguments);
    this.last = null;
    this.saving = Promise.resolve();
    this.launches = /* @__PURE__ */ new WeakMap();
  }
  startFor(leaf) {
    const path = this.launches.get(leaf);
    return path ? initial(path) : restore(this.last) ?? initial("");
  }
  async openWindow(path) {
    if (!(this.app.vault.getAbstractFileByPath(path) instanceof import_obsidian.TFile)) {
      new import_obsidian.Notice("This note is no longer available.");
      return;
    }
    const workspace = this.app.workspace;
    try {
      const leaf = workspace.getLeaf(import_obsidian.Platform.isMobile ? "tab" : "window");
      this.launches.set(leaf, path);
      try {
        await leaf.setViewState({ type: VIEW, active: true });
        await workspace.revealLeaf(leaf);
        leaf.view.tree?.bindWindow(leaf.getContainer().win);
      } finally {
        this.launches.delete(leaf);
      }
      if (import_obsidian.Platform.isMobile) new import_obsidian.Notice("Opened in a new tab. Separate windows require Obsidian Desktop.");
    } catch {
      new import_obsidian.Notice("Could not open a new graph window.");
    }
  }
  remember(state) {
    this.last = state;
    this.saving = this.saving.then(() => this.saveData(state)).catch(() => {
      new import_obsidian.Notice("New Juggl could not save your open branches.");
    });
  }
  async onload() {
    this.last = restore(await this.loadData());
    this.registerView(VIEW, (leaf) => new TreeView(leaf, this));
    this.addRibbonIcon("network", "Open New Juggl", () => void this.show(this.app.workspace.getActiveFile()));
    this.addCommand({ id: "open-tree", name: "Open hierarchy for current note", callback: () => void this.show(this.app.workspace.getActiveFile()) });
    this.addCommand({ id: "resume-tree", name: "Resume last hierarchy", callback: () => void this.show(null) });
    this.addCommand({ id: "choose-note", name: "Choose starting note", callback: () => {
      new PickNote(this.app, (path) => void this.show(this.app.vault.getFileByPath(path))).open();
    } });
    const menus = /* @__PURE__ */ new WeakSet();
    const openMenu = (menu, file) => {
      if (!(file instanceof import_obsidian.TFile) || file.extension.toLowerCase() !== "md" || menus.has(menu)) return;
      menus.add(menu);
      menu.addItem((item) => item.setTitle("Open New Juggl").setIcon("network").onClick(() => void this.show(file)));
    };
    this.registerEvent(this.app.workspace.on("file-menu", openMenu));
    this.registerEvent(this.app.workspace.on("editor-menu", (menu, _editor, info) => openMenu(menu, info.file)));
  }
  async show(file) {
    const workspace = this.app.workspace;
    let leaf = workspace.activeLeaf?.view instanceof TreeView ? workspace.activeLeaf : workspace.getLeavesOfType(VIEW)[0];
    if (!leaf) {
      leaf = workspace.getLeaf("tab");
      await leaf.setViewState({ type: VIEW, active: true });
    }
    await workspace.revealLeaf(leaf);
    if (leaf.view instanceof TreeView && file?.extension.toLowerCase() === "md") {
      leaf.view.go(file.path);
    }
  }
};
