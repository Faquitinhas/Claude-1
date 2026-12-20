// Simulador mínimo de la API de plugins de Figma: prueba pantallas-3d.js sin gastar llamadas del conector.
const fs = require("fs");
let nextId = 100;
const loadedFonts = new Set();
const errors = [];
const fail = (msg) => { throw new Error(msg); };
const CONTAINERS = new Set(["PAGE", "FRAME", "COMPONENT", "COMPONENT_SET", "INSTANCE", "GROUP"]);
const CONSTRAINTS = new Set(["MIN", "MAX", "CENTER", "STRETCH", "SCALE"]);

function checkColor(c, withAlpha, where) {
  const keys = Object.keys(c).sort().join(",");
  const want = withAlpha ? "a,b,g,r" : "b,g,r";
  if (keys !== want) fail(`${where}: color keys ${keys}, want ${want}`);
  for (const k of Object.keys(c)) if (typeof c[k] !== "number" || c[k] < 0 || c[k] > 1 || Number.isNaN(c[k])) fail(`${where}: color ${k}=${c[k]} out of range`);
}
function checkPaints(ps, where) {
  if (!Array.isArray(ps)) fail(`${where}: paints must be array`);
  for (const p of ps) {
    if (p.type === "SOLID") { checkColor(p.color, false, where); if (p.opacity !== undefined && (p.opacity < 0 || p.opacity > 1)) fail(where + " opacity"); }
    else if (p.type === "GRADIENT_LINEAR") {
      if (!Array.isArray(p.gradientTransform) || p.gradientTransform.length !== 2) fail(where + ": gradientTransform");
      for (const s of p.gradientStops) { checkColor(s.color, true, where + " stop"); if (s.position < 0 || s.position > 1) fail(where + " stop pos"); }
    } else if (p.type === "IMAGE") { if (typeof p.imageHash !== "string" || p.imageHash.length !== 40) fail(`${where}: bad imageHash ${p.imageHash}`); if (!["FILL", "FIT", "CROP", "TILE"].includes(p.scaleMode)) fail(where + " scaleMode"); }
    else fail(`${where}: paint type ${p.type}`);
  }
}
function checkEffects(es, where) {
  for (const e of es) {
    if (!["DROP_SHADOW", "INNER_SHADOW"].includes(e.type)) fail(where + " effect type");
    checkColor(e.color, true, where + " effect");
    for (const k of ["offset", "radius", "visible", "blendMode"]) if (e[k] === undefined) fail(`${where}: effect missing ${k}`);
  }
}

class Node {
  constructor(type) {
    this.id = "1:" + nextId++;
    this.type = type;
    this.name = type;
    this.parent = null;
    this._x = 0; this._y = 0; this._w = 100; this._h = 100;
    this.visible = true; this.opacity = 1; this.rotation = 0;
    this._fills = type === "FRAME" || type === "COMPONENT" ? [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }] : [];
    this._strokes = []; this._effects = [];
    if (CONTAINERS.has(type)) this.children = [];
    if (["FRAME", "COMPONENT", "COMPONENT_SET", "INSTANCE"].includes(type)) {
      this.layoutMode = "NONE"; this.primaryAxisSizingMode = "AUTO"; this.counterAxisSizingMode = "AUTO";
      this.paddingLeft = this.paddingRight = this.paddingTop = this.paddingBottom = 0; this.itemSpacing = 0; this.counterAxisSpacing = 0; this._wrap = "NO_WRAP";
    }
    this.layoutPositioning = "AUTO";
    this._constraints = { horizontal: "MIN", vertical: "MIN" };
  }
  get x() { return this._x; } set x(v) { if (typeof v !== "number" || Number.isNaN(v)) fail(this.name + " x NaN"); this._x = v; }
  get y() { return this._y; } set y(v) { if (typeof v !== "number" || Number.isNaN(v)) fail(this.name + " y NaN"); this._y = v; }
  get fills() { return this._fills; } set fills(v) { checkPaints(v, this.name + ".fills"); this._fills = v; }
  get strokes() { return this._strokes; } set strokes(v) { checkPaints(v, this.name + ".strokes"); this._strokes = v; }
  get effects() { return this._effects; } set effects(v) { checkEffects(v, this.name); this._effects = v; }
  get constraints() { return this._constraints; } set constraints(v) { if (!CONSTRAINTS.has(v.horizontal) || !CONSTRAINTS.has(v.vertical)) fail("bad constraints"); this._constraints = v; }
  set layoutWrap(v) { if (this.layoutMode !== "HORIZONTAL") fail("layoutWrap needs horizontal auto layout"); this._wrap = v; }
  get layoutWrap() { return this._wrap; }
  set layoutPositioning(v) {
    if (v === "ABSOLUTE" && !(this.parent && this.parent.layoutMode && this.parent.layoutMode !== "NONE")) fail(`${this.name}: ABSOLUTE needs auto-layout parent`);
    this._lp = v;
  }
  get layoutPositioning() { return this._lp; }
  get isAuto() { return this.layoutMode && this.layoutMode !== "NONE"; }
  resize(w, h) {
    if (!(w >= 0.01 && h >= 0.01)) fail(`${this.name}: resize ${w}x${h}`);
    this._w = w; this._h = h;
    if (this.isAuto) { this.primaryAxisSizingMode = "FIXED"; this.counterAxisSizingMode = "FIXED"; }
    if (this.type === "TEXT") this.textAutoResize = "NONE";
  }
  flow() { return this.children.filter((c) => c.visible !== false && c.layoutPositioning !== "ABSOLUTE"); }
  get width() {
    if (this.type === "TEXT") return this.textAutoResize === "WIDTH_AND_HEIGHT" ? this._textW() : this._w;
    if (this.isAuto) {
      const horiz = this.layoutMode === "HORIZONTAL";
      const auto = horiz ? this.primaryAxisSizingMode === "AUTO" : this.counterAxisSizingMode === "AUTO";
      if (auto) {
        const f = this.flow();
        if (horiz) return this.paddingLeft + this.paddingRight + f.reduce((s, c) => s + c.width, 0) + Math.max(0, f.length - 1) * this.itemSpacing;
        return this.paddingLeft + this.paddingRight + Math.max(0, ...f.map((c) => c.width));
      }
    }
    return this._w;
  }
  get height() {
    if (this.type === "TEXT") return this.textAutoResize === "NONE" ? this._h : this._textH();
    if (this.isAuto) {
      const horiz = this.layoutMode === "HORIZONTAL";
      const auto = horiz ? this.counterAxisSizingMode === "AUTO" : this.primaryAxisSizingMode === "AUTO";
      if (auto) {
        const f = this.flow();
        if (!horiz) return this.paddingTop + this.paddingBottom + f.reduce((s, c) => s + c.height, 0) + Math.max(0, f.length - 1) * this.itemSpacing;
        if (this._wrap === "WRAP") { // filas
          const inner = this._w - this.paddingLeft - this.paddingRight; let rows = [], cur = [], cw = 0;
          for (const c of f) { if (cur.length && cw + this.itemSpacing + c.width > inner) { rows.push(cur); cur = []; cw = 0; } cw += (cur.length ? this.itemSpacing : 0) + c.width; cur.push(c); }
          if (cur.length) rows.push(cur);
          return this.paddingTop + this.paddingBottom + rows.reduce((s, r) => s + Math.max(...r.map((c) => c.height)), 0) + Math.max(0, rows.length - 1) * this.counterAxisSpacing;
        }
        return this.paddingTop + this.paddingBottom + Math.max(0, ...f.map((c) => c.height));
      }
    }
    return this._h;
  }
  appendChild(n) { return this.insertChild(this.children.length, n); }
  insertChild(i, n) {
    if (!this.children) fail(this.type + " cannot have children");
    if (this.type === "INSTANCE") fail("cannot append to instance");
    if (n.parent) n.parent.children.splice(n.parent.children.indexOf(n), 1);
    this.children.splice(i, 0, n); n.parent = this; return n;
  }
  remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; this.removed = true; }
  findAll(fn) { const out = []; const walk = (n) => { for (const c of n.children || []) { if (fn(c)) out.push(c); walk(c); } }; walk(this); return out; }
  findOne(fn) { return this.findAll(fn)[0] || null; }
  async screenshot() { return { png: true }; }
  set description(v) { if (!["COMPONENT", "COMPONENT_SET"].includes(this.type)) fail("description on " + this.type); this._desc = v; }
  get description() { return this._desc; }
  // componentes
  addComponentProperty(name, type, def) {
    if (this.type === "COMPONENT" && this.parent && this.parent.type === "COMPONENT_SET") fail("addComponentProperty on variant");
    if (!["COMPONENT", "COMPONENT_SET"].includes(this.type)) fail("addComponentProperty on " + this.type);
    if (!["TEXT", "BOOLEAN", "INSTANCE_SWAP", "VARIANT"].includes(type)) fail("prop type");
    if (type === "BOOLEAN" && typeof def !== "boolean") fail("bool default");
    this._props = this._props || {};
    const key = name + "#" + nextId++ + ":0";
    this._props[key] = { type, defaultValue: def };
    return key;
  }
  get componentPropertyDefinitions() {
    if (this.type === "COMPONENT" && this.parent && this.parent.type === "COMPONENT_SET") fail("componentPropertyDefinitions on variant");
    return this._props || {};
  }
  set componentPropertyReferences(v) {
    let owner = this.parent; while (owner && owner.type !== "COMPONENT") owner = owner.parent;
    if (!owner) fail(this.name + ": reference outside component");
    const defsOwner = owner.parent && owner.parent.type === "COMPONENT_SET" ? owner.parent : owner;
    for (const [prop, key] of Object.entries(v)) {
      const d = (defsOwner._props || {})[key];
      if (!d) fail(`${this.name}: unknown prop key ${key}`);
      if (prop === "characters" && (this.type !== "TEXT" || d.type !== "TEXT")) fail("characters ref mismatch");
      if (prop === "visible" && d.type !== "BOOLEAN") fail("visible ref mismatch");
    }
    this._refs = v;
  }
  get componentPropertyReferences() { return this._refs || null; }
  createInstance() {
    if (this.type !== "COMPONENT") fail("createInstance on " + this.type);
    const inst = cloneTree(this, "INSTANCE");
    inst.mainComponent = this;
    figma.currentPage.appendChild(inst);
    return inst;
  }
  setProperties(props) {
    if (this.type !== "INSTANCE") fail("setProperties on " + this.type);
    const main = this.mainComponent;
    const owner = main.parent && main.parent.type === "COMPONENT_SET" ? main.parent : main;
    const defs = owner._props || {};
    for (const [k, v] of Object.entries(props)) {
      if (!defs[k]) fail(`setProperties: unknown key ${k} on ${owner.name}`);
      if (defs[k].type === "TEXT" && typeof v !== "string") fail("text prop value");
      if (defs[k].type === "BOOLEAN" && typeof v !== "boolean") fail("bool prop value");
      for (const n of this.findAll(() => true)) {
        const r = n._refs || {};
        if (r.characters === k) n.characters = v;
        if (r.visible === k) n.visible = v;
      }
    }
  }
}
function cloneTree(src, rootType) {
  const n = src.type === "TEXT" ? new TextNode() : new Node(rootType || (src.type === "COMPONENT" ? "INSTANCE" : src.type));
  if (n.parent) n.remove();
  for (const k of Object.keys(src)) {
    if (["id", "type", "parent", "children", "_props", "mainComponent"].includes(k)) continue;
    n[k] = src[k];
  }
  if (src.type === "INSTANCE") n.mainComponent = src.mainComponent;
  if (src.children) { n.children = []; for (const c of src.children) { const cc = cloneTree(c); cc.parent = n; n.children.push(cc); } }
  return n;
}
class TextNode extends Node {
  constructor() { super("TEXT"); this._chars = ""; this.fontSize = 12; this.textAutoResize = "WIDTH_AND_HEIGHT"; this._font = { family: "Inter", style: "Regular" }; }
  get fontName() { return this._font; }
  set fontName(f) { if (!loadedFonts.has(f.family + "|" + f.style)) fail("font not loaded " + f.family); this._font = f; }
  get characters() { return this._chars; }
  set characters(v) { if (!loadedFonts.has(this._font.family + "|" + this._font.style)) fail("Cannot write to node with unloaded font"); this._chars = v; }
  set textAutoResize(v) { if (!["NONE", "WIDTH_AND_HEIGHT", "HEIGHT", "TRUNCATE"].includes(v)) fail("textAutoResize"); this._tar = v; }
  get textAutoResize() { return this._tar; }
  set strokeAlign(v) { if (!["INSIDE", "OUTSIDE", "CENTER"].includes(v)) fail("strokeAlign"); this._sa = v; }
  _textW() { return Math.ceil(this._chars.length * this.fontSize * 0.56); }
  _textH() { const lines = Math.max(1, Math.ceil(this._textW() / Math.max(1, this._w))); return Math.ceil(this.fontSize * 1.21 * (this.textAutoResize === "HEIGHT" ? lines : 1)); }
}

const pageNode = new Node("PAGE"); pageNode.id = "6:386"; pageNode.name = "Interfaz 3D";
const old1 = new Node("FRAME"); old1.name = "Componentes 3D"; pageNode.appendChild(old1);
const res = new Node("FRAME"); res.name = "Recursos 3D (renders)"; pageNode.appendChild(res);

const figma = {
  mixed: Symbol("mixed"),
  currentPage: pageNode,
  async getNodeByIdAsync(id) { return id === "6:386" ? pageNode : null; },
  async setCurrentPageAsync(p) { if (p.type !== "PAGE") fail("not page"); this.currentPage = p; },
  async loadFontAsync(f) { if (f.family !== "Fredoka One" || f.style !== "Regular") fail("font unavailable"); loadedFonts.add(f.family + "|" + f.style); },
  variables: {
    async getVariableByIdAsync(id) { return { id, name: id }; },
    setBoundVariableForPaint(p, field, v) { if (field !== "color" || p.type !== "SOLID" || !v) fail("bind paint"); return Object.assign({}, p, { boundVariables: { color: { type: "VARIABLE_ALIAS", id: v.id } } }); },
  },
  createFrame() { const n = new Node("FRAME"); this.currentPage.appendChild(n); return n; },
  createComponent() { const n = new Node("COMPONENT"); this.currentPage.appendChild(n); return n; },
  createRectangle() { const n = new Node("RECTANGLE"); this.currentPage.appendChild(n); return n; },
  createEllipse() { const n = new Node("ELLIPSE"); this.currentPage.appendChild(n); return n; },
  createText() { const n = new TextNode(); this.currentPage.appendChild(n); return n; },
  createAutoLayout(dir, props) {
    if (typeof dir === "object") { props = dir; dir = "HORIZONTAL"; }
    const n = new Node("FRAME"); n.layoutMode = dir || "HORIZONTAL"; this.currentPage.appendChild(n);
    Object.assign(n, props || {}); return n;
  },
  combineAsVariants(nodes, parent) {
    for (const n of nodes) { if (n.type !== "COMPONENT") fail("not component"); if (!/^[^=]+=[^=]+$/.test(n.name)) fail("variant name " + n.name); }
    const set = new Node("COMPONENT_SET"); parent.appendChild(set);
    for (const n of nodes) set.appendChild(n);
    return set;
  },
};

(async () => {
  const code = fs.readFileSync(process.argv[2], "utf8");
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const fn = new AsyncFunction("figma", code);
  const out = await fn(figma);
  console.log(JSON.stringify(out, null, 1).slice(0, 3000));
  // auditoría: textos con fuente que no es Fredoka, nodos sueltos en la página
  const strays = pageNode.children.filter((n) => !["Recursos 3D (renders)", "Componentes 3D", "Pantallas 3D"].includes(n.name));
  console.log("sueltos en la página:", strays.map((n) => n.type + ":" + n.name));
  const wrap = pageNode.children.find((n) => n.name === "Pantallas 3D");
  // revisar que los hijos de cada pantalla queden dentro de 1280x720
  for (const col of wrap.children) {
    const s = col.children[1];
    for (const c of s.children) {
      const out = c.x < 0 || c.y < 0 || c.x + c.width > 1280 || c.y + c.height > 720;
      if (out) console.log("  fuera de pantalla:", s.name, c.name, Math.round(c.x), Math.round(c.y), Math.round(c.width), Math.round(c.height));
    }
    console.log(s.name, s.children.map((c) => `${c.name}@${Math.round(c.x)},${Math.round(c.y)} ${Math.round(c.width)}x${Math.round(c.height)}`).join(" | "));
  }
})().catch((e) => { console.error("ERROR:", e.message); process.exit(1); });
