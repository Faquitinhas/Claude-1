// Arma en Figma los componentes 3D y las 6 pantallas de la interfaz, en la página "Interfaz 3D"
// del archivo https://www.figma.com/design/lhTCQy6g8OrZc82moqXCNA (usa los renders ya subidos).
// Corre con la herramienta use_figma del conector de Figma (una sola llamada) o con cualquier
// plugin que ejecute código de la API de plugins con await y return en el nivel de arriba.
// Probar sin Figma: node tools/figma/simulador.cjs tools/figma/pantallas-3d.js
// Se puede repetir: borra un intento anterior con los mismos nombres.
const page = await figma.getNodeByIdAsync("6:386");
if (!page || page.type !== "PAGE") return { error: "pageNotFound" };
await figma.setCurrentPageAsync(page);
const FONT = { family: "Fredoka One", style: "Regular" };
await figma.loadFontAsync(FONT);

const removed = [];
for (const n of [...page.children]) {
  if (n.name === "Componentes 3D" || n.name === "Pantallas 3D") { removed.push(n.id); n.remove(); }
}

// ---------- colores y variables ----------
const rgb = (r, g, b) => ({ r: r / 255, g: g / 255, b: b / 255 });
const mix = (c, d, t) => ({ r: c.r + (d.r - c.r) * t, g: c.g + (d.g - c.g) * t, b: c.b + (d.b - c.b) * t });
const WHITE = rgb(255, 255, 255), INK = rgb(35, 30, 50);
const PANEL = rgb(255, 248, 232), PANEL_D = rgb(255, 226, 170);
const VAR_NUM = { verde: 3, verdeOscuro: 4, amarillo: 5, amarilloOscuro: 6, rojo: 7, rojoOscuro: 8, azul: 9, azulOscuro: 10, violeta: 11, violetaOscuro: 12, panel: 13, panelOscuro: 14, tinta: 15, blanco: 16 };
const V = {};
await Promise.all(Object.entries(VAR_NUM).map(async ([k, n]) => { V[k] = await figma.variables.getVariableByIdAsync("VariableID:2:" + n); }));
const solid = (color, varName, opacity) => {
  const p = { type: "SOLID", color: { r: color.r, g: color.g, b: color.b } };
  if (opacity !== undefined) p.opacity = opacity;
  const v = varName ? V[varName] : null;
  return v ? figma.variables.setBoundVariableForPaint(p, "color", v) : p;
};
const INK_P = solid(INK, "tinta");
const vgrad = (stops) => ({
  type: "GRADIENT_LINEAR",
  gradientTransform: [[0, 1, 0], [-1, 0, 1]],
  gradientStops: stops.map(([p, c, a]) => ({ position: p, color: { r: c.r, g: c.g, b: c.b, a: a === undefined ? 1 : a } })),
});
const softShadow = (y, r, a) => ({ type: "DROP_SHADOW", color: { r: 0, g: 0, b: 0, a }, offset: { x: 0, y }, radius: r, spread: 0, visible: true, blendMode: "NORMAL" });
const innerLight = { type: "INNER_SHADOW", color: { r: 1, g: 1, b: 1, a: 0.45 }, offset: { x: 0, y: 3 }, radius: 0, spread: 0, visible: true, blendMode: "NORMAL" };

const C = {
  Verde: [rgb(90, 220, 90), rgb(40, 150, 50), "verdeOscuro"],
  Amarillo: [rgb(255, 205, 60), rgb(230, 140, 20), "amarilloOscuro"],
  Rojo: [rgb(255, 90, 90), rgb(190, 40, 50), "rojoOscuro"],
  Azul: [rgb(80, 180, 255), rgb(30, 110, 210), "azulOscuro"],
  Violeta: [rgb(170, 110, 255), rgb(110, 60, 200), "violetaOscuro"],
};

const HASH = {
  bg_lobby: "9aa30e14c736c5107ed570dbe5a9af33ad1f03df", bg_pads: "f9ddfae36a09c41aded394899f2cd886ba777750",
  bg_egg: "6df079f8920c8002aa3ccf212d614045d407f9a5", bg_reveal: "f4bbacf150fe53a2cc2896edcffc00bfabf148f2",
  bg_plot: "f91004d76195a06b53014574dfeeda4550b17f3d",
  ic_coin: "085456f6122fca93ca79a8509956dd9a8ce9292d", ic_arrow: "6ef2c7ed987e571fb6bf675477b934caf3cea99d",
  ic_book: "ae05adfffc51373ca5e667f5c015011288c7426a", ic_house: "6534ccdd79dd1f89d470cc3cafc444cf0f4a6bea",
  ic_rope: "b43f0335d68b9cc8703f87eec03edabf096bb385", ic_clover: "7dd7ddd3c90d0c7254ef22c37f0f2af6e18131fc",
  ic_lock: "a05a68a844dfb5aed6e2afdbcbb04a281e1c30ba", ic_rocket: "ffc8ec39d07f24cf759aaed870eaeeb2dbb6245f",
  ic_egg_pradera: "bd053b0776d8f3b6a90e7520b4510f03c64096f4",
  ic_pet_pollito: "103cf8081263df73333b1cb87c8b2552ff45f8e3", ic_pet_conejo: "46d2f1a203e1f10f4cf011e9cc437406d336ca14",
  ic_pet_zorro: "808af34d87a993bc2726099aac2739e9e81c7812", ic_pet_buho: "d40a05bb86f83fbf4c3f22b36316f4a32f01fc2b",
  ic_pet_oso_polar: "755f70b7c9642303f6f00dc918a9ded63c9cf563", ic_pet_unicornio: "c56082bafb5204b712349f48c404aba35a4bc5c6",
  ic_pet_dragon: "44677a337395a7f5c50223911eb4023e9f1814ab", ic_pet_gatonauta: "bae0da4e68800777c57873cfac43ab01e19c70fa",
};
const imagePaint = (key, mode) => ({ type: "IMAGE", imageHash: HASH[key], scaleMode: mode || "FIT" });

// ---------- ayudas ----------
// figma.createAutoLayout existe en use_figma; en un plugin común se arma a mano.
const autoLayout = (dir, props) => {
  if (typeof figma.createAutoLayout === "function") return figma.createAutoLayout(dir, props);
  const f = figma.createFrame();
  f.layoutMode = dir; f.primaryAxisSizingMode = "AUTO"; f.counterAxisSizingMode = "AUTO";
  Object.assign(f, props || {});
  return f;
};
const isAuto = (n) => "layoutMode" in n && n.layoutMode !== "NONE";

// Placa 3D como UI.slab del juego: canto oscuro abajo, cara con degradé y brillo.
function slab(parent, o) {
  const made = [];
  let idx = o.at;
  const add = (kind, name) => {
    const r = kind === "ellipse" ? figma.createEllipse() : figma.createRectangle();
    r.name = name;
    if (idx === undefined) parent.appendChild(r); else parent.insertChild(idx++, r);
    if (isAuto(parent)) r.layoutPositioning = "ABSOLUTE";
    made.push(r);
    return r;
  };
  const x = o.x || 0, y = o.y || 0, d = o.depth, fh = o.h - d;
  const lip = add("rect", "Canto");
  lip.resize(o.w, fh); lip.x = x; lip.y = y + d; lip.cornerRadius = o.radius;
  lip.fills = [o.darkPaint || solid(o.dark)];
  lip.strokes = [INK_P]; lip.strokeWeight = 3; lip.strokeAlign = "INSIDE";
  lip.effects = o.noShadow ? [] : [softShadow(6, 14, 0.3)];
  lip.constraints = { horizontal: "STRETCH", vertical: "STRETCH" };
  const face = add("rect", "Cara");
  face.resize(o.w, fh); face.x = x; face.y = y; face.cornerRadius = o.radius;
  face.fills = [o.fill || vgrad([[0, mix(o.base, WHITE, 0.42)], [0.55, o.base], [1, mix(o.base, o.dark, 0.6)]])];
  face.strokes = [INK_P]; face.strokeWeight = 4; face.strokeAlign = "INSIDE";
  face.effects = [innerLight];
  face.constraints = { horizontal: "STRETCH", vertical: "STRETCH" };
  if (o.gloss !== false) {
    const round = o.radius * 2 >= Math.min(o.w, fh);
    const g = add(round ? "ellipse" : "rect", "Brillo");
    const inset = round ? Math.round(o.w * 0.2) : Math.round(Math.max(7, Math.min(o.radius * 0.6, 16)));
    const gh = round ? Math.round(fh * 0.3) : Math.max(2, Math.round(Math.min(fh * 0.38, 28)));
    g.resize(Math.max(2, o.w - inset * 2), gh);
    g.x = x + inset; g.y = y + (round ? Math.round(fh * 0.07) : 5);
    if (!round) g.cornerRadius = Math.max(4, o.radius - 6);
    g.fills = [vgrad([[0, WHITE, 0.6], [1, WHITE, 0]])];
    g.constraints = { horizontal: "STRETCH", vertical: "MIN" };
  }
  return made;
}

// Texto del juego: Fredoka One, blanco con borde y sombra de tinta.
function txt(chars, size, o = {}) {
  const t = figma.createText();
  t.fontName = FONT;
  t.characters = chars;
  t.fontSize = size;
  t.fills = [o.color ? solid(o.color, o.colorVar) : solid(WHITE, "blanco")];
  const sw = o.stroke === undefined ? Math.max(2, Math.round(size / 10)) : o.stroke;
  if (sw > 0) {
    t.strokes = [INK_P];
    try { t.strokeAlign = "OUTSIDE"; t.strokeWeight = sw; } catch (e) { t.strokeAlign = "CENTER"; t.strokeWeight = sw * 2; }
    t.effects = [{ type: "DROP_SHADOW", color: { r: INK.r, g: INK.g, b: INK.b, a: 1 }, offset: { x: 0, y: Math.max(2, Math.round(size / 12)) }, radius: 0, spread: 0, visible: true, blendMode: "NORMAL" }];
  }
  if (o.name) t.name = o.name;
  return t;
}
// Texto de ancho fijo y centrado (después de colgarlo de su padre).
function fixWidth(t, w, align) {
  t.textAlignHorizontal = align || "CENTER";
  t.resize(w, Math.max(1, t.height));
  t.textAutoResize = "HEIGHT";
}
function img(name, w, h, key, mode) {
  const r = figma.createRectangle();
  r.name = name; r.resize(w, h);
  r.fills = [imagePaint(key, mode)];
  return r;
}
function newComponent(name, w, h) {
  const c = figma.createComponent();
  c.name = name;
  if (w) c.resize(w, h);
  c.fills = []; c.clipsContent = false;
  return c;
}
function hugComponent(name, dir, pad) {
  const c = newComponent(name);
  c.layoutMode = dir || "HORIZONTAL";
  c.primaryAxisAlignItems = "CENTER"; c.counterAxisAlignItems = "CENTER";
  c.paddingLeft = pad[0]; c.paddingRight = pad[1]; c.paddingTop = pad[2]; c.paddingBottom = pad[3];
  c.primaryAxisSizingMode = "AUTO"; c.counterAxisSizingMode = "AUTO";
  return c;
}
function styleSet(set, name, description) {
  set.name = name;
  set.layoutMode = "HORIZONTAL";
  set.itemSpacing = 28; set.paddingLeft = 28; set.paddingRight = 28; set.paddingTop = 40; set.paddingBottom = 32;
  set.counterAxisAlignItems = "MIN";
  set.primaryAxisSizingMode = "AUTO"; set.counterAxisSizingMode = "AUTO";
  set.fills = [];
  set.description = description;
  return set;
}
const variant = (set, name) => {
  const v = set.children.find((c) => c.name === name);
  if (!v) throw new Error("No existe la variante " + name + " en " + set.name);
  return v;
};
const bind = (node, prop, key) => { node.componentPropertyReferences = Object.assign({}, node.componentPropertyReferences || {}, { [prop]: key }); };

// ---------- marco de componentes ----------
const host = autoLayout("VERTICAL", { name: "Componentes 3D" });
host.x = 4320; host.y = -1400;
host.paddingLeft = 48; host.paddingRight = 48; host.paddingTop = 48; host.paddingBottom = 48; host.itemSpacing = 48;
host.fills = [solid(rgb(226, 233, 252))];
host.cornerRadius = 24;
host.appendChild(txt("Componentes 3D (el mismo estilo que UI.slab en el juego)", 34, { color: INK, colorVar: "tinta", stroke: 0 }));
const hostRow = (name) => {
  const r = autoLayout("HORIZONTAL", { name });
  r.itemSpacing = 56; r.counterAxisAlignItems = "MIN"; r.fills = [];
  host.appendChild(r);
  return r;
};
const created = { components: [], sets: [] };

// 1) Botón 3D: 5 colores, texto e ícono opcional
const row1 = hostRow("Botones");
const btnVariants = Object.keys(C).map((name) => {
  const [base, dark, darkVar] = C[name];
  const c = hugComponent("Color=" + name, "HORIZONTAL", [22, 24, 10, 20]);
  c.itemSpacing = 8;
  c.appendChild(img("Ícono", 40, 40, "ic_coin"));
  c.appendChild(txt("Comprar", 28, { name: "Texto" }));
  slab(c, { w: c.width, h: c.height, base, dark, darkPaint: solid(dark, darkVar), radius: 18, depth: 8, at: 0 });
  return c;
});
const btnSet = styleSet(figma.combineAsVariants(btnVariants, row1), "Botón 3D",
  "Botón con profundidad: canto oscuro abajo, cara con degradé, brillo y borde de tinta. Igual que UI.button en el juego (UI.slab).");
const kBtnText = btnSet.addComponentProperty("Texto", "TEXT", "Comprar");
const kBtnIcon = btnSet.addComponentProperty("Mostrar ícono", "BOOLEAN", true);
for (const v of btnSet.children) {
  bind(v.findOne((n) => n.name === "Texto"), "characters", kBtnText);
  bind(v.findOne((n) => n.name === "Ícono"), "visible", kBtnIcon);
}
created.sets.push(btnSet.id);

// 2) Botón TIRAR (redondo y grande)
const pull = newComponent("Botón TIRAR 3D", 170, 178);
row1.appendChild(pull);
slab(pull, { w: 170, h: 178, base: C.Verde[0], dark: C.Verde[1], darkPaint: solid(C.Verde[1], C.Verde[2]), radius: 85, depth: 8 });
const pullIcon = img("Ícono", 100, 100, "ic_rope"); pull.appendChild(pullIcon); pullIcon.x = 35; pullIcon.y = 10;
const pullText = txt("TIRAR", 34, { name: "Texto" }); pull.appendChild(pullText); fixWidth(pullText, 170); pullText.x = 0; pullText.y = 104;
bind(pullText, "characters", pull.addComponentProperty("Texto", "TEXT", "TIRAR"));
pull.description = "Botón grande para tirar de la cuerda en el modo lanzamiento.";
created.components.push(pull.id);

// 3) Etiqueta oscura (pistas y avisos chicos)
const hint = hugComponent("Etiqueta oscura", "HORIZONTAL", [18, 20, 9, 11]);
row1.appendChild(hint);
hint.itemSpacing = 8; hint.cornerRadius = 22;
hint.fills = [solid(INK, "tinta", 0.75)];
const hintIcon = img("Ícono", 30, 30, "ic_lock"); hint.appendChild(hintIcon);
const hintText = txt("Entrá a una zona de lanzamiento", 22, { name: "Texto" }); hint.appendChild(hintText);
const kHint = hint.addComponentProperty("Texto", "TEXT", "Entrá a una zona de lanzamiento");
const kHintIcon = hint.addComponentProperty("Mostrar ícono", "BOOLEAN", false);
bind(hintText, "characters", kHint);
bind(hintIcon, "visible", kHintIcon);
hint.description = "Pista sobre fondo oscuro translúcido.";
created.components.push(hint.id);

// 4) Botón lateral 3D: ícono 3D que sale por arriba
const row2 = hostRow("HUD");
const SIDE = [["Amarillo", "ic_pet_zorro", "Animales"], ["Verde", "ic_arrow", "Mejoras"], ["Azul", "ic_book", "Índice"], ["Violeta", "ic_house", "Parcela"], ["Rojo", "ic_rocket", "Lanzar"]];
const sideVariants = SIDE.map(([name, icon, label]) => {
  const [base, dark, darkVar] = C[name];
  const c = newComponent("Color=" + name, 96, 104);
  slab(c, { w: 96, h: 104, base, dark, darkPaint: solid(dark, darkVar), radius: 22, depth: 8 });
  const i = img("Ícono", 84, 84, icon); c.appendChild(i); i.x = 6; i.y = -24;
  const t = txt(label, 17, { name: "Texto" }); c.appendChild(t); fixWidth(t, 96); t.x = 0; t.y = 66;
  return c;
});
const sideSet = styleSet(figma.combineAsVariants(sideVariants, row2), "Botón lateral 3D",
  "Botones del costado del HUD, en 2 columnas. El ícono es un render del modelo 3D.");
const kSideText = sideSet.addComponentProperty("Texto", "TEXT", "Animales");
for (const v of sideSet.children) bind(v.findOne((n) => n.name === "Texto"), "characters", kSideText);
created.sets.push(sideSet.id);

// 5) Contador de monedas 3D
const counter = newComponent("Contador de monedas 3D", 300, 96);
row2.appendChild(counter);
slab(counter, { x: 44, y: 12, w: 252, h: 78, base: rgb(70, 80, 150), dark: rgb(25, 28, 70), radius: 33, depth: 6,
  fill: vgrad([[0, rgb(100, 112, 196)], [0.5, rgb(70, 80, 150)], [1, rgb(42, 48, 108)]]) });
const coin = img("Moneda", 92, 92, "ic_coin"); counter.appendChild(coin); coin.x = 0; coin.y = 2;
const coinValue = txt("$12.4K", 36, { name: "Valor", color: rgb(255, 225, 90) }); counter.appendChild(coinValue); coinValue.x = 100; coinValue.y = 10;
const coinRate = txt("+$318/s", 18, { name: "Por segundo", color: rgb(150, 255, 140) }); counter.appendChild(coinRate); coinRate.x = 104; coinRate.y = 54;
bind(coinValue, "characters", counter.addComponentProperty("Valor", "TEXT", "$12.4K"));
bind(coinRate, "characters", counter.addComponentProperty("Por segundo", "TEXT", "+$318/s"));
counter.description = "Monedas y monedas por segundo, con la moneda 3D. Abajo a la izquierda en el juego.";
created.components.push(counter.id);

// 6) Aviso 3D (para todo el servidor)
const toast = hugComponent("Aviso 3D", "HORIZONTAL", [12, 24, 8, 16]);
row2.appendChild(toast);
toast.itemSpacing = 10;
toast.appendChild(img("Ícono", 44, 44, "ic_pet_unicornio"));
const toastText = txt("Tomi sacó Unicornio Dorado (1 en 4.140)", 22, { name: "Texto" }); toast.appendChild(toastText);
slab(toast, { w: toast.width, h: toast.height, base: C.Violeta[0], dark: C.Violeta[1], darkPaint: solid(C.Violeta[1], C.Violeta[2]), radius: 26, depth: 6, at: 0 });
const kToast = toast.addComponentProperty("Texto", "TEXT", "Tomi sacó Unicornio Dorado (1 en 4.140)");
bind(toastText, "characters", kToast);
toast.description = "Aviso arriba al centro cuando alguien saca algo raro.";
created.components.push(toast.id);

// 7) Panel 3D: cuerpo crema + encabezado de color + botón X
const row3 = hostRow("Paneles");
const PANEL_W = 760, PANEL_H = 560;
const panelVariants = [["Verde", "MEJORAS"], ["Amarillo", "ANIMALES"], ["Azul", "ÍNDICE"]].map(([name, title]) => {
  const [base] = C[name];
  const c = newComponent("Color=" + name, PANEL_W, PANEL_H);
  slab(c, { w: PANEL_W, h: PANEL_H, base: PANEL, dark: rgb(222, 186, 120), radius: 28, depth: 10, gloss: false,
    fill: vgrad([[0, WHITE], [0.3, PANEL], [1, mix(PANEL, PANEL_D, 0.5)]]) });
  slab(c, { x: 12, y: 12, w: PANEL_W - 24, h: 72, base, dark: mix(base, INK, 0.35), radius: 18, depth: 6 });
  const t = txt(title, 36, { name: "Título" }); c.appendChild(t); fixWidth(t, PANEL_W - 24); t.x = 12; t.y = 20;
  slab(c, { x: PANEL_W - 12 - 12 - 50, y: 17, w: 50, h: 52, base: C.Rojo[0], dark: C.Rojo[1], darkPaint: solid(C.Rojo[1], C.Rojo[2]), radius: 14, depth: 6, noShadow: true });
  const xt = txt("X", 28, { name: "Cerrar" }); c.appendChild(xt); fixWidth(xt, 50); xt.x = PANEL_W - 74; xt.y = 21;
  return c;
});
const panelSet = styleSet(figma.combineAsVariants(panelVariants, row3), "Panel 3D",
  "Panel con profundidad (UI.panel). El contenido va encima, dentro del cuerpo: desde y=92, con 16 de margen a los costados.");
const kTitle = panelSet.addComponentProperty("Título", "TEXT", "MEJORAS");
for (const v of panelSet.children) bind(v.findOne((n) => n.name === "Título"), "characters", kTitle);
created.sets.push(panelSet.id);

// 8) Fila de mejora 3D
const row4 = hostRow("Mejoras y lanzamiento");
const ROW_W = PANEL_W - 32, ROW_H = 100;
const upRow = newComponent("Fila de mejora 3D", ROW_W, ROW_H);
row4.appendChild(upRow);
slab(upRow, { w: ROW_W, h: ROW_H, base: WHITE, dark: rgb(215, 200, 170), radius: 18, depth: 6, gloss: false,
  fill: vgrad([[0, WHITE], [1, rgb(246, 241, 232)]]) });
const upIcon = img("Ícono", 84, 84, "ic_rope"); upRow.appendChild(upIcon); upIcon.x = 10; upIcon.y = 4;
const head = autoLayout("HORIZONTAL", { name: "Encabezado" });
head.itemSpacing = 10; head.counterAxisAlignItems = "CENTER"; head.fills = [];
upRow.appendChild(head); head.x = 104; head.y = 8;
const upName = txt("Cuerda", 26, { name: "Nombre", color: INK, colorVar: "tinta", stroke: 0 }); head.appendChild(upName);
const lvl = autoLayout("HORIZONTAL", { name: "Nivel" });
lvl.paddingLeft = 10; lvl.paddingRight = 10; lvl.paddingTop = 2; lvl.paddingBottom = 4; lvl.cornerRadius = 10;
lvl.fills = [solid(C.Azul[0], "azul")]; lvl.strokes = [INK_P]; lvl.strokeWeight = 2.5;
head.appendChild(lvl);
const lvlText = txt("Nv 4", 16, { name: "Nivel" }); lvl.appendChild(lvlText);
const upDesc = txt("Tirás más fuerte: el cohete llega más lejos.", 15, { name: "Descripción", color: rgb(95, 88, 110), stroke: 0 });
upRow.appendChild(upDesc); fixWidth(upDesc, 310, "LEFT"); upDesc.x = 104; upDesc.y = 46;
const upValue = txt("140 » 165 m", 19, { name: "Valor", color: C.Verde[1], colorVar: "verdeOscuro", stroke: 0 });
upRow.appendChild(upValue); fixWidth(upValue, 116); upValue.x = 424; upValue.y = 34;
const upBuy = variant(btnSet, "Color=Verde").createInstance();
upRow.appendChild(upBuy);
upBuy.name = "Comprar";
upBuy.setProperties({ [kBtnText]: "$1.2K" });
upBuy.x = ROW_W - 14 - upBuy.width; upBuy.y = Math.round((ROW_H - 6 - upBuy.height) / 2);
const kUpName = upRow.addComponentProperty("Nombre", "TEXT", "Cuerda");
const kUpLvl = upRow.addComponentProperty("Nivel", "TEXT", "Nv 4");
const kUpDesc = upRow.addComponentProperty("Descripción", "TEXT", "Tirás más fuerte: el cohete llega más lejos.");
const kUpVal = upRow.addComponentProperty("Valor", "TEXT", "140 » 165 m");
bind(upName, "characters", kUpName); bind(lvlText, "characters", kUpLvl); bind(upDesc, "characters", kUpDesc); bind(upValue, "characters", kUpVal);
upRow.description = "Fila del panel de Mejoras: ícono 3D, nombre y nivel, qué hace, valor actual » siguiente y botón de compra.";
created.components.push(upRow.id);

// 9) Barra de fuerza 3D
const bar = newComponent("Barra de fuerza 3D", 150, 470);
row4.appendChild(bar);
const barLabel = txt("FUERZA", 26, { name: "Título" }); bar.appendChild(barLabel); fixWidth(barLabel, 150); barLabel.x = 0; barLabel.y = 0;
slab(bar, { x: 47, y: 44, w: 56, h: 410, base: rgb(60, 54, 90), dark: rgb(22, 20, 36), radius: 18, depth: 8, gloss: false, fill: solid(rgb(40, 36, 60)) });
const TRACK_Y = 51, TRACK_H = 388, LEVEL = 0.8;
const fillH = Math.round(TRACK_H * LEVEL);
const barFill = figma.createRectangle(); barFill.name = "Relleno"; bar.appendChild(barFill);
barFill.resize(42, fillH); barFill.x = 54; barFill.y = TRACK_Y + TRACK_H - fillH; barFill.cornerRadius = 12;
barFill.fills = [vgrad([[0, rgb(120, 240, 110)], [0.45, rgb(255, 215, 70)], [1, rgb(255, 90, 90)]])];
barFill.effects = [innerLight];
const perfect = figma.createRectangle(); perfect.name = "Zona perfecta"; bar.appendChild(perfect);
perfect.resize(42, Math.round(TRACK_H * 0.13)); perfect.x = 54; perfect.y = TRACK_Y; perfect.cornerRadius = 12;
perfect.fills = [solid(WHITE, undefined, 0.35)];
perfect.strokes = [solid(WHITE)]; perfect.strokeWeight = 2; perfect.dashPattern = [6, 4];
const marker = figma.createRectangle(); marker.name = "Marcador"; bar.appendChild(marker);
marker.resize(84, 12); marker.x = 33; marker.y = barFill.y - 6; marker.cornerRadius = 6;
marker.fills = [solid(WHITE, "blanco")]; marker.strokes = [INK_P]; marker.strokeWeight = 3;
marker.effects = [softShadow(3, 4, 0.35)];
bar.description = "Barra de timing del lanzamiento: cuanto más arriba la soltás, más fuerte tirás. Arriba está la zona PERFECTO.";
created.components.push(bar.id);

// 10) Chip de tamaño del huevo
const SIZES = [["Normal", rgb(235, 235, 240)], ["GRANDE", rgb(120, 230, 120)], ["ENORME", rgb(90, 190, 255)], ["GIGANTE", rgb(200, 110, 255)], ["COLOSAL", rgb(255, 90, 120)]];
const chipVariants = SIZES.map(([name, color]) => {
  const c = hugComponent("Tamaño=" + name, "HORIZONTAL", [16, 16, 6, 13]);
  c.appendChild(txt(name, 20, { name: "Texto" }));
  slab(c, { w: c.width, h: c.height, base: color, dark: mix(color, INK, 0.45), radius: 16, depth: 5, at: 0 });
  return c;
});
const chipSet = styleSet(figma.combineAsVariants(chipVariants, row4), "Chip de tamaño",
  "Tamaños del huevo: Normal, GRANDE, ENORME, GIGANTE y COLOSAL (más grande, más plata).");
created.sets.push(chipSet.id);

// 11) Tarjeta de animal por rareza
const row5 = hostRow("Animales");
const RAR = [["Común", rgb(210, 210, 215), "ic_pet_pollito", "Pollito", "+$3/s"], ["Raro", rgb(80, 170, 255), "ic_pet_zorro", "Zorro", "+$12/s"],
  ["Épico", rgb(190, 90, 255), "ic_pet_oso_polar", "Oso Polar", "+$45/s"], ["Legendario", rgb(255, 196, 40), "ic_pet_unicornio", "Unicornio", "+$150/s"]];
const CARD_W = 150, CARD_H = 186;
const cardVariants = RAR.map(([name, color, icon, pet, income]) => {
  const c = newComponent("Rareza=" + name, CARD_W, CARD_H);
  slab(c, { w: CARD_W, h: CARD_H, base: color, dark: mix(color, INK, 0.45), radius: 20, depth: 8 });
  const halo = figma.createEllipse(); halo.name = "Halo"; c.appendChild(halo);
  halo.resize(106, 106); halo.x = 22; halo.y = 12; halo.fills = [solid(WHITE, undefined, 0.35)];
  const p = img("Animal", 112, 112, icon); c.appendChild(p); p.x = 19; p.y = 8;
  const n = txt(pet, 17, { name: "Nombre" }); c.appendChild(n); fixWidth(n, CARD_W - 10); n.x = 5; n.y = 120;
  const i = txt(income, 16, { name: "Ingreso", color: rgb(205, 255, 185) }); c.appendChild(i); fixWidth(i, CARD_W - 10); i.x = 5; i.y = 146;
  return c;
});
const cardSet = styleSet(figma.combineAsVariants(cardVariants, row5), "Tarjeta de animal 3D",
  "Animal en el inventario. El color de la placa es el de la rareza (Común, Raro, Épico, Legendario).");
const kCardName = cardSet.addComponentProperty("Nombre", "TEXT", "Pollito");
const kCardIncome = cardSet.addComponentProperty("Ingreso", "TEXT", "+$3/s");
for (const v of cardSet.children) {
  bind(v.findOne((n) => n.name === "Nombre"), "characters", kCardName);
  bind(v.findOne((n) => n.name === "Ingreso"), "characters", kCardIncome);
}
created.sets.push(cardSet.id);

// ---------- pantallas ----------
const wrap = autoLayout("HORIZONTAL", { name: "Pantallas 3D" });
wrap.x = 0; wrap.y = 0;
wrap.paddingLeft = 60; wrap.paddingRight = 60; wrap.paddingTop = 60; wrap.paddingBottom = 60;
wrap.itemSpacing = 80;
wrap.fills = [solid(rgb(30, 33, 52))];
wrap.cornerRadius = 32;
wrap.resize(60 * 2 + 1280 * 3 + 80 * 2, 200);
wrap.primaryAxisSizingMode = "FIXED"; wrap.counterAxisSizingMode = "AUTO";
wrap.layoutWrap = "WRAP"; wrap.counterAxisSpacing = 80;

const SW = 1280, SH = 720;
function screen(caption, bgKey, dim) {
  const col = autoLayout("VERTICAL", { name: caption });
  col.itemSpacing = 18; col.fills = [];
  wrap.appendChild(col);
  col.appendChild(txt(caption, 32, { stroke: 0 }));
  const s = figma.createFrame();
  s.name = "Pantalla " + caption;
  col.appendChild(s);
  s.resize(SW, SH); s.clipsContent = true; s.cornerRadius = 12;
  s.fills = [solid(rgb(150, 200, 255))];
  const bg = img("Fondo (render del juego)", SW, SH, bgKey, "FILL"); s.appendChild(bg); bg.x = 0; bg.y = 0;
  if (dim) { const d = figma.createRectangle(); d.name = "Oscurecer"; s.appendChild(d); d.resize(SW, SH); d.fills = [solid(INK, undefined, 0.45)]; }
  return s;
}
function place(parent, comp, x, y, props, opts) {
  opts = opts || {};
  const inst = comp.createInstance();
  parent.appendChild(inst);
  if (props && Object.keys(props).length) inst.setProperties(props);
  if (opts.icon) {
    const n = inst.findOne((m) => m.name === (opts.iconName || "Ícono"));
    if (!n) throw new Error("Sin ícono en " + comp.name);
    n.fills = [imagePaint(opts.icon)];
  }
  inst.name = opts.name || (comp.parent && comp.parent.type === "COMPONENT_SET" ? comp.parent.name : comp.name);
  inst.x = x === "center" ? Math.round((parent.width - inst.width) / 2) : x;
  inst.y = y;
  return inst;
}
function centerText(parent, t, y) { parent.appendChild(t); t.x = Math.round((parent.width - t.width) / 2); t.y = y; return t; }
const screens = [];

// 1 · Lobby
const s1 = screen("1 · Lobby (HUD)", "bg_lobby");
[["Amarillo", 24, 196, "Animales"], ["Verde", 136, 196, "Mejoras"], ["Azul", 24, 334, "Índice"], ["Violeta", 136, 334, "Parcela"], ["Rojo", 24, 472, "Lanzar"]]
  .forEach(([c, x, y, label]) => place(s1, variant(sideSet, "Color=" + c), x, y, null, { name: "Botón " + label }));
place(s1, counter, 16, 604, null, { name: "Monedas" });
place(s1, toast, "center", 22, { [kToast]: "Tomi sacó Unicornio Dorado (1 en 4.140)" }, { name: "Aviso" });
place(s1, hint, "center", 648, { [kHint]: "Entrá a una zona de lanzamiento y pedí tu cohete" }, { name: "Pista" });
screens.push(s1);

// 2 · Lanzamiento
const s2 = screen("2 · Lanzamiento (barra de fuerza)", "bg_pads");
place(s2, bar, 48, 96, null, { name: "Barra de fuerza" });
place(s2, hint, 48 + 150, 96 + marker.y - 22, { [kHint]: "Bosque · 182 m" }, { name: "Zona alcanzada" });
place(s2, hint, 24, 590, { [kHint]: "Nieve: mejorá la Cuerda", [kHintIcon]: true }, { icon: "ic_lock", name: "Zona bloqueada" });
const leave = place(s2, variant(btnSet, "Color=Rojo"), 0, 96, { [kBtnText]: "SALIR (Q)", [kBtnIcon]: false }, { name: "Botón SALIR" });
leave.x = SW - 24 - leave.width;
place(s2, pull, SW - 40 - 170, SH - 110 - 178 + 40, null, { name: "Botón TIRAR" });
const pop = txt("¡PERFECTO!", 80, { color: rgb(255, 225, 90), stroke: 7 });
pop.name = "Texto PERFECTO";
centerText(s2, pop, 150);
pop.rotation = 5;
place(s2, hint, "center", 648, { [kHint]: "Mantené TIRAR y soltá cuando la barra esté arriba" }, { name: "Pista" });
screens.push(s2);

// 3 · Huevo creciendo
const s3 = screen("3 · Huevo creciendo", "bg_egg");
centerText(s3, txt("Bosque · 182 m", 28, { name: "Zona y distancia" }), 22);
centerText(s3, txt("¡El huevo está creciendo!", 54, { color: rgb(255, 225, 90), name: "Título" }), 58);
const chips = autoLayout("HORIZONTAL", { name: "Tamaños" });
chips.itemSpacing = 12; chips.counterAxisAlignItems = "CENTER"; chips.fills = [];
s3.appendChild(chips);
SIZES.forEach(([name], i) => {
  const inst = variant(chipSet, "Tamaño=" + name).createInstance();
  chips.appendChild(inst);
  inst.name = "Chip " + name;
  inst.opacity = i === 1 ? 1 : i === 0 ? 0.7 : 0.35;
});
chips.x = Math.round((SW - chips.width) / 2); chips.y = 140;
centerText(s3, txt("25% de chance de llegar a ENORME", 22, { name: "Chance de crecer" }), 200);
place(s3, counter, 16, 604, null, { name: "Monedas" });
place(s3, hint, "center", 648, { [kHint]: "Cuanto más grande el huevo, más plata da el animal" }, { name: "Pista" });
screens.push(s3);

// 4 · Animal revelado
const s4 = screen("4 · Animal revelado", "bg_reveal");
place(s4, variant(btnSet, "Color=Amarillo"), "center", 18, { [kBtnText]: "¡NUEVO!", [kBtnIcon]: false }, { name: "Insignia ¡NUEVO!" });
centerText(s4, txt("¡Zorro!", 84, { name: "Nombre del animal" }), 78);
const card = autoLayout("VERTICAL", { name: "Ficha del animal" });
card.counterAxisAlignItems = "CENTER"; card.itemSpacing = 10;
card.paddingLeft = 28; card.paddingRight = 28; card.paddingTop = 22; card.paddingBottom = 26;
card.cornerRadius = 26; card.fills = [solid(INK, "tinta", 0.6)];
card.strokes = [solid(WHITE, undefined, 0.25)]; card.strokeWeight = 3;
s4.appendChild(card);
card.appendChild(txt("RARO", 40, { color: rgb(80, 170, 255), name: "Rareza" }));
card.appendChild(txt("1 en 12", 22, { name: "Probabilidad" }));
const sizeChip = variant(chipSet, "Tamaño=GRANDE").createInstance(); card.appendChild(sizeChip); sizeChip.name = "Chip GRANDE";
card.appendChild(txt("+$48/s", 46, { color: rgb(150, 255, 140), name: "Ingreso" }));
card.appendChild(txt("va a tu parcela", 18, { name: "Destino" }));
card.x = 880; card.y = 210;
const actions = autoLayout("HORIZONTAL", { name: "Acciones" });
actions.itemSpacing = 24; actions.fills = [];
s4.appendChild(actions);
const sell = variant(btnSet, "Color=Rojo").createInstance(); actions.appendChild(sell); sell.name = "Botón VENDER"; sell.setProperties({ [kBtnText]: "VENDER $240" });
const ok = variant(btnSet, "Color=Verde").createInstance(); actions.appendChild(ok); ok.name = "Botón ¡GENIAL!"; ok.setProperties({ [kBtnText]: "¡GENIAL!", [kBtnIcon]: false });
actions.x = Math.round((SW - actions.width) / 2); actions.y = 610;
screens.push(s4);

// 5 · Mejoras
const PX = Math.round((SW - PANEL_W) / 2), PY = 36;
const s5 = screen("5 · Panel de Mejoras", "bg_plot", true);
place(s5, variant(panelSet, "Color=Verde"), PX, PY, { [kTitle]: "MEJORAS" }, { name: "Panel Mejoras" });
const UPS = [
  ["ic_rope", "Cuerda", "Nv 4", "Tirás más fuerte: el cohete llega más lejos.", "140 » 165 m", "$1.2K"],
  ["ic_clover", "Suerte", "Nv 2", "Más chances de animales raros y de colores.", "x1.2 » x1.35", "$800"],
  ["ic_egg_pradera", "Huevo Fértil", "Nv 1", "El huevo tiene más chances de crecer.", "+5% » +10%", "$450"],
  ["ic_house", "Parcela", "Nv 3", "Más lugares para animales que dan plata.", "6 » 7 lugares", "$15K"],
];
UPS.forEach(([icon, name, lv, desc, val, price], i) => {
  const r = place(s5, upRow, PX + 16, PY + 92 + i * 112, { [kUpName]: name, [kUpLvl]: lv, [kUpDesc]: desc, [kUpVal]: val }, { icon, name: "Mejora " + name });
  const nb = r.findOne((n) => n.type === "INSTANCE" && n.name === "Comprar");
  if (!nb) throw new Error("Sin botón Comprar en la fila");
  try { nb.setProperties({ [kBtnText]: price }); } catch (e) {
    const t = nb.findOne((n) => n.type === "TEXT" && n.name === "Texto");
    if (!t) throw e;
    t.characters = price;
  }
});
place(s5, counter, 16, 604, null, { name: "Monedas" });
screens.push(s5);

// 6 · Animales
const s6 = screen("6 · Panel de Animales", "bg_lobby", true);
place(s6, variant(panelSet, "Color=Amarillo"), PX, PY, { [kTitle]: "ANIMALES" }, { name: "Panel Animales" });
const owned = txt("En tu parcela 4/6", 24, { color: INK, colorVar: "tinta", stroke: 0, name: "Lugares en la parcela" });
s6.appendChild(owned); owned.x = PX + 30; owned.y = PY + 106;
const best = place(s6, variant(btnSet, "Color=Verde"), 0, PY + 90, { [kBtnText]: "COLOCAR LOS MEJORES", [kBtnIcon]: false }, { name: "Botón COLOCAR LOS MEJORES" });
best.x = PX + PANEL_W - 28 - best.width;
const PETS = [["Común", "ic_pet_pollito", "Pollito", "+$3/s"], ["Común", "ic_pet_conejo", "Conejo", "+$4/s"], ["Raro", "ic_pet_zorro", "Zorro", "+$12/s"], ["Raro", "ic_pet_buho", "Búho", "+$14/s"],
  ["Común", "ic_pet_gatonauta", "Gatonauta", "+$20/s"], ["Épico", "ic_pet_oso_polar", "Oso Polar", "+$45/s"], ["Legendario", "ic_pet_unicornio", "Unicornio", "+$150/s"], ["Legendario", "ic_pet_dragon", "Dragón Nebular", "+$400/s"]];
const gridX = PX + Math.round((PANEL_W - (4 * CARD_W + 3 * 20)) / 2);
PETS.forEach(([rar, icon, name, inc], i) => {
  place(s6, variant(cardSet, "Rareza=" + rar), gridX + (i % 4) * (CARD_W + 20), PY + 166 + Math.floor(i / 4) * (CARD_H + 10),
    { [kCardName]: name, [kCardIncome]: inc }, { icon, iconName: "Animal", name: "Animal " + name });
});
place(s6, counter, 16, 604, null, { name: "Monedas" });
screens.push(s6);

// ---------- verificación ----------
const all = [host, wrap].flatMap((n) => [n, ...n.findAll(() => true)]);
const types = {};
for (const n of all) types[n.type] = (types[n.type] || 0) + 1;
const families = new Set(all.filter((n) => n.type === "TEXT").map((n) => (n.fontName === figma.mixed ? "mixed" : n.fontName.family + " " + n.fontName.style)));
const imageNodes = all.filter((n) => Array.isArray(n.fills) && n.fills.some((f) => f.type === "IMAGE")).length;
const fullImages = all.filter((n) => Array.isArray(n.fills) && n.fills.some((f) => f.type === "IMAGE") && n.width >= 1000).map((n) => n.name);

let shots = "sin capturas";
try { await wrap.screenshot(); await host.screenshot(); shots = "ok"; } catch (e) { shots = "error: " + e.message; }

return {
  removed, hostId: host.id, wrapId: wrap.id, screenIds: screens.map((s) => s.id),
  sets: created.sets, components: created.components,
  hostSize: [Math.round(host.width), Math.round(host.height)], wrapSize: [Math.round(wrap.width), Math.round(wrap.height)],
  types, fonts: [...families], imageNodes, fullSizeImages: fullImages, shots,
};
