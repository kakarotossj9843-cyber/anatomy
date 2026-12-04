import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as k from "../../kit/iso-kit.mjs";
import { kitScript } from "../../scripts/inline-kit.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const theme = process.argv.includes("--light") ? "light" : "dark";

const WIDTH = 740;
const HEIGHT = 460;

// ── Base plate ────────────────────────────────────────────────────────────────
const PLATE = { x: -175, y: -58, w: 470, d: 120, r: 10 };
const PLATE_H = 12;
const FOOT_H = 5;

// ── Machine geometry ──────────────────────────────────────────────────────────
const X_IN = -120;    // input end x
const X_OUT = 165;    // output end x
const L = X_OUT - X_IN;  // 285

const RAIL_Z = 44;    // bottom of rails
const RAIL_H = 10;    // rail height
const RAIL_W = 12;    // rail width in y
const RAIL_TOP = RAIL_Z + RAIL_H;  // 54

const Y_BACK_CENTER = 15;
const Y_BACK_INNER = Y_BACK_CENTER - RAIL_W / 2;  // 9
const Y_BACK_OUTER = Y_BACK_CENTER + RAIL_W / 2;  // 21

const GAP_IN = 8;     // gap at input end (mm)
const GAP_OUT = 26;   // gap at output end (mm)
const GAP_RANGE = GAP_OUT - GAP_IN;  // 18

const BIN_Z = PLATE_H;         // 12
const BIN_H = 16;
const BIN_TOP = BIN_Z + BIN_H; // 28

const N_SEGS = 9;
const SEG_L = L / N_SEGS;  // ~31.7

// ── Helper functions ──────────────────────────────────────────────────────────
const frontInner = (x) => Y_BACK_INNER - GAP_IN - ((x - X_IN) * GAP_RANGE) / L;
const frontOuter = (x) => frontInner(x) - RAIL_W;
const gapAt = (x) => Math.max(GAP_IN, Math.min(GAP_OUT, GAP_IN + ((x - X_IN) * GAP_RANGE) / L));
const berryY = (x) => (Y_BACK_INNER + frontInner(x)) / 2;
const fallX = (r) => X_IN + ((2 * r - GAP_IN) * L) / GAP_RANGE;

// Berry definitions
const BERRY_A = { r: 5, label: "< 10 mm", fallX: fallX(5) };   // ≈ -89
const BERRY_B = { r: 7, label: "10–14 mm", fallX: fallX(7) };  // ≈ -24
const BERRY_C = { r: 9, label: "14–18 mm", fallX: fallX(9) };  // ≈ 38

// ── Projection ────────────────────────────────────────────────────────────────
const P = k.fitProjection(
  [
    ...k.boxCorners(PLATE, -PLATE_H - FOOT_H, 0),
    [X_OUT + 20, Y_BACK_OUTER + 12, RAIL_TOP + 20],
    [X_IN - 40, frontOuter(X_IN) - 8, RAIL_TOP + 15],
    [X_OUT + 10, frontOuter(X_OUT) - 5, RAIL_TOP + 20],
  ],
  WIDTH,
  HEIGHT,
  { pad: 38, azimuth: 44 },
);

const at = (point) => k.iso(point, P);
const S = (paths, style) => k.solidSvg(paths, style);
const L2 = (d, style) => k.lineSvg(d, style);
const D = (points, style) => k.dotsSvg(points, style);

// ── Drawing functions ─────────────────────────────────────────────────────────

function plate() {
  const out = [`<path class="iso-halo" d="${k.haloOf(PLATE, -PLATE_H - FOOT_H, PLATE_H, P)}"/>`];
  const feetCorners = k.corners(PLATE, 22);
  const sorted = [...feetCorners].sort(
    (a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P),
  );
  for (const [x, y] of sorted) {
    out.push(S(k.cylinder(x, y, 7, -PLATE_H - FOOT_H, 1.6, P, 28), { tone: "lo" }));
    out.push(S(k.cylinder(x, y, 5.4, -PLATE_H - FOOT_H + 1.6, FOOT_H - 1.6, P, 28), { tone: "mid" }));
  }
  out.push(S(k.slabOf(PLATE, -PLATE_H, PLATE_H, P, 8, 1.6), { tone: "mid" }));
  out.push(L2(k.planOutline(k.insetPlan(PLATE, 5), 0, P), { tone: "lo" }));
  return out.join("");
}

function collectionBins() {
  const out = [];

  // Four bin zones, ordered back-to-front by depth
  const zones = [
    { x: X_IN,   xe: -55,   label: "descarte",  toneVal: "lo" },
    { x: -55,    xe: 15,    label: "10–14 mm",  toneVal: "lo" },
    { x: 15,     xe: 95,    label: "14–18 mm",  toneVal: "lo" },
    { x: 95,     xe: X_OUT, label: "18+ mm",    toneVal: "lo" },
  ];

  zones.sort(
    (a, b) =>
      k.depthOf([(a.x + a.xe) / 2, (Y_BACK_OUTER + frontOuter(a.xe)) / 2, BIN_Z + BIN_H / 2], P) -
      k.depthOf([(b.x + b.xe) / 2, (Y_BACK_OUTER + frontOuter(b.xe)) / 2, BIN_Z + BIN_H / 2], P),
  );

  for (const z of zones) {
    const y_front = frontOuter(z.xe) - 2;
    const plan = { x: z.x, y: y_front, w: z.xe - z.x, d: Y_BACK_OUTER + 2 - y_front, r: 2 };
    out.push(S(k.slabOf(plan, BIN_Z, BIN_H, P, 4, 0.5), { tone: z.toneVal }));
    // Label on bin top
    const lx = z.x + (z.xe - z.x) / 2;
    const ly = (y_front + Y_BACK_OUTER + 2) / 2 + 2;
    out.push(k.faceTextSvg(k.topMatrix([lx, ly], BIN_TOP, P, "x"), z.label, {
      size: 4.5,
      tone: "mid",
      anchor: "middle",
    }));
  }

  return out.join("");
}

function supports() {
  const out = [];
  const posts = [
    // 4 corners
    [X_IN,  Y_BACK_OUTER + 2],
    [X_OUT, Y_BACK_OUTER + 2],
    [X_IN,  frontOuter(X_IN)  - 2],
    [X_OUT, frontOuter(X_OUT) - 2],
    // 2 intermediates at 1/3 length
    [X_IN + L * 0.4, Y_BACK_OUTER + 2],
    [X_IN + L * 0.4, frontOuter(X_IN + L * 0.4) - 2],
  ];

  posts.sort(
    (a, b) =>
      k.depthOf([a[0], a[1], PLATE_H + (RAIL_Z - PLATE_H) / 2], P) -
      k.depthOf([b[0], b[1], PLATE_H + (RAIL_Z - PLATE_H) / 2], P),
  );

  for (const [px, py] of posts) {
    out.push(
      S(k.slabOf({ x: px - 3, y: py - 3, w: 6, d: 6, r: 1.5 }, PLATE_H, RAIL_Z - PLATE_H, P, 2, 0.4), {
        tone: "mid",
      }),
    );
  }
  return out.join("");
}

function crossBraces() {
  const out = [];
  for (const frac of [0.22, 0.65]) {
    const bx = X_IN + L * frac;
    const y_back = Y_BACK_OUTER + 2;
    const y_front = frontOuter(bx) - 2;
    const plan = { x: bx - 1.5, y: y_front, w: 3, d: y_back - y_front, r: 1 };
    out.push(S(k.slabOf(plan, PLATE_H + 8, 4, P, 2), { tone: "lo" }));
  }
  return out.join("");
}

function vibrationMotor() {
  const out = [];
  const mx = X_IN + L * 0.55;
  const my = Y_BACK_CENTER;
  // Motor body
  out.push(S(k.cylinder(mx, my, 6, PLATE_H + 2, 10, P, 24, 0.5), { tone: "mid" }));
  out.push(L2(k.knurl(mx, my, 6, PLATE_H + 2, PLATE_H + 11, 24, P, 0.3), { tone: "lo" }));
  // Eccentric shaft cap
  out.push(S(k.cylinder(mx, my, 2.8, PLATE_H + 12, 3, P, 16), { tone: "lo" }));
  // Mounting bracket
  const bPlan = { x: mx - 8, y: my - 2, w: 16, d: 4, r: 1 };
  out.push(S(k.slabOf(bPlan, PLATE_H, 2, P, 2), { tone: "lo" }));
  return out.join("");
}

function backRail() {
  const out = [];
  const plan = { x: X_IN, y: Y_BACK_CENTER - RAIL_W / 2, w: L, d: RAIL_W, r: 2 };
  out.push(S(k.slabOf(plan, RAIL_Z, RAIL_H, P, 4, 0.6), { tone: "hi", crease: "lo" }));
  out.push(L2(k.planOutline(k.insetPlan(plan, 2.5), RAIL_TOP, P, 4), { tone: "faint" }));
  return out.join("");
}

function frontRailSegments() {
  const segs = Array.from({ length: N_SEGS }, (_, i) => i);

  // Sort by depth: furthest first (painter's order)
  segs.sort((a, b) => {
    const xa = X_IN + (a + 0.5) * SEG_L;
    const ya = frontOuter(xa) + RAIL_W / 2;
    const xb = X_IN + (b + 0.5) * SEG_L;
    const yb = frontOuter(xb) + RAIL_W / 2;
    return k.depthOf([xb, yb, RAIL_Z + 5], P) - k.depthOf([xa, ya, RAIL_Z + 5], P);
  });

  return segs
    .map((i) => {
      const x0 = X_IN + i * SEG_L - 1.5;
      const x1 = X_IN + (i + 1) * SEG_L + 1.5;
      const xm = X_IN + (i + 0.5) * SEG_L;
      const yi = frontInner(xm);
      const plan = { x: x0, y: yi - RAIL_W, w: x1 - x0, d: RAIL_W, r: 1.5 };
      return S(k.slabOf(plan, RAIL_Z, RAIL_H, P, 3, 0.6), { tone: "hi", crease: "lo" });
    })
    .join("");
}

function endPieces() {
  const out = [];

  // Input crossbar
  const yfi = frontOuter(X_IN) - 2;
  const planIn = { x: X_IN - 7, y: yfi, w: 7, d: Y_BACK_OUTER + 3 - yfi, r: 2 };
  out.push(S(k.slabOf(planIn, RAIL_Z, RAIL_H, P, 3, 0.5), { tone: "mid" }));

  // Output crossbar
  const yfo = frontOuter(X_OUT) - 2;
  const planOut = { x: X_OUT, y: yfo, w: 7, d: Y_BACK_OUTER + 3 - yfo, r: 2 };
  out.push(S(k.slabOf(planOut, RAIL_Z, RAIL_H, P, 3, 0.5), { tone: "mid" }));

  return out.join("");
}

function infeedHopper() {
  const out = [];
  const HX = X_IN - 42;
  const hy = berryY(X_IN);

  // Hopper walls (front and back)
  out.push(
    S(k.slabOf({ x: HX, y: hy - 20, w: 24, d: 5, r: 1.5 }, RAIL_Z - 10, RAIL_H + 10, P, 3, 0.5), { tone: "mid" }),
  );
  out.push(
    S(k.slabOf({ x: HX, y: hy + 15, w: 24, d: 5, r: 1.5 }, RAIL_Z - 10, RAIL_H + 10, P, 3, 0.5), { tone: "mid" }),
  );
  // Back wall
  out.push(
    S(k.slabOf({ x: HX, y: hy - 20, w: 5, d: 35, r: 1 }, RAIL_Z, RAIL_H, P, 2, 0.4), { tone: "lo" }),
  );
  // Bridge to rail
  const bridgePlan = { x: HX + 20, y: hy - 7, w: X_IN - HX - 20, d: 14, r: 1 };
  out.push(S(k.slabOf(bridgePlan, RAIL_Z, RAIL_H, P, 2, 0.3), { tone: "mid", crease: "none" }));

  // Flow dots on top
  out.push(
    D(
      [-3, -1, 1, 3].map((o) => at([HX + 12, hy + o, RAIL_TOP + 0.2])),
      { size: 0.8, tone: "faint" },
    ),
  );
  return out.join("");
}

function exitChute() {
  const out = [];
  const ey = berryY(X_OUT);
  // Collect large berries that traveled the full length
  const plan = { x: X_OUT + 7, y: ey - 16, w: 28, d: 32, r: 2 };
  out.push(S(k.slabOf(plan, BIN_Z, RAIL_H + 5, P, 3, 0.4), { tone: "lo" }));
  // Label on top
  out.push(
    k.faceTextSvg(k.topMatrix([X_OUT + 21, ey], BIN_Z + RAIL_H + 5, P, "x"), "18+", {
      size: 5,
      tone: "mid",
      anchor: "middle",
    }),
  );
  return out.join("");
}

// Pre-render berries at their initial world positions
// draw LAST so they're always visually on top
function berries() {
  const out = [];

  // Static initial positions (JS will animate from these)
  const defs = [
    { ...BERRY_A, ix: -85,  iz: RAIL_TOP + BERRY_A.r },  // rolling, before fallX
    { ...BERRY_B, ix: -25,  iz: RAIL_TOP + BERRY_B.r },  // near fall point
    { ...BERRY_C, ix:  25,  iz: RAIL_TOP + BERRY_C.r },  // rolling on rails
  ];

  for (let i = 0; i < defs.length; i++) {
    const b = defs[i];
    const iy = berryY(b.ix);
    out.push(
      `<g class="bs-berry" data-berry="${i}" data-init-x="${b.ix}" data-init-y="${iy.toFixed(3)}" data-init-z="${b.iz}" data-fall-x="${b.fallX.toFixed(1)}" data-r="${b.r}">`,
    );
    out.push(
      S(k.cylinder(b.ix, iy, b.r, b.iz - b.r, 2 * b.r, P, 24, b.r * 0.08), {
        tone: "hi",
        lit: i === 1,
        className: "bs-berry-solid",
      }),
    );
    out.push("</g>");
  }
  return out.join("");
}

// ── Gap indicator lines ───────────────────────────────────────────────────────
function gapLines() {
  const out = [];
  // Show gap size markers at a few positions along the rail
  for (const x of [X_IN + 60, X_IN + 140, X_IN + 220]) {
    const yi = frontInner(x);
    // Vertical tick on front face of back rail inner edge
    out.push(L2(k.segment([x, Y_BACK_INNER, RAIL_Z + 2], [x, Y_BACK_INNER, RAIL_TOP - 2], P), { tone: "faint" }));
    // Vertical tick on back face of front rail inner edge
    out.push(L2(k.segment([x, yi, RAIL_Z + 2], [x, yi, RAIL_TOP - 2], P), { tone: "faint" }));
    // Gap arrow (double-headed dotted line)
    out.push(L2(k.segment([x, yi + 0.5, RAIL_TOP - 2], [x, Y_BACK_INNER - 0.5, RAIL_TOP - 2], P), {
      tone: "faint",
      dotted: true,
    }));
  }
  return out.join("");
}

// ── Compose figure ────────────────────────────────────────────────────────────
const svg = k.figureSvg({
  width: WIDTH,
  height: HEIGHT,
  label:
    "Blueberry calibrator with two rails: a straight back rail and a diverging front rail. The gap between the rails increases from left (input) to right (output). Small blueberries fall through the gap early; large ones travel further. Three collection bins below catch each size grade.",
  body: [
    plate(),
    collectionBins(),
    vibrationMotor(),
    supports(),
    crossBraces(),
    gapLines(),
    backRail(),
    frontRailSegments(),
    endPieces(),
    infeedHopper(),
    exitChute(),
    berries(),   // drawn last → always on top
  ],
});

// ── Custom CSS ────────────────────────────────────────────────────────────────
const BS_CSS = `
.bs-berry-solid.iso-solid > .iso-fill { fill: var(--anatomy-face); }
.bs-berry-solid.iso-solid > .iso-top  { fill: var(--anatomy-top); }
.bs-berry[data-state="rolling"] .bs-berry-solid.iso-solid > .iso-fill { fill: var(--bs-berry-fill,var(--anatomy-face)); }
.bs-berry[data-falling="true"] .bs-berry-solid { opacity: .9; }
`;

// ── Live JS ───────────────────────────────────────────────────────────────────
const live = `
const P_DATA = ${JSON.stringify(P)};
const X_IN = ${X_IN}, X_OUT = ${X_OUT}, L = ${L};
const Y_BACK_INNER = ${Y_BACK_INNER};
const GAP_IN = ${GAP_IN}, GAP_OUT = ${GAP_OUT}, GAP_RANGE = ${GAP_RANGE};
const RAIL_Z = ${RAIL_Z}, RAIL_H = ${RAIL_H}, RAIL_TOP = ${RAIL_TOP};
const BIN_Z = ${BIN_Z}, BIN_H = ${BIN_H};

const frontInner = (x) => Y_BACK_INNER - GAP_IN - ((x - X_IN) * GAP_RANGE) / L;
const berryY   = (x) => (Y_BACK_INNER + frontInner(x)) / 2;
const gapAt    = (x) => Math.max(GAP_IN, Math.min(GAP_OUT, GAP_IN + ((x - X_IN) * GAP_RANGE) / L));

function isoTranslate([dx, dy, dz]) {
  const sinA = Math.sin(P_DATA.azimuth * Math.PI / 180);
  const cosA = Math.cos(P_DATA.azimuth * Math.PI / 180);
  const sinE = Math.sin(P_DATA.elevation * Math.PI / 180);
  const cosE = Math.cos(P_DATA.elevation * Math.PI / 180);
  const kk   = P_DATA.scale * Math.sqrt(1.6);
  const sx = (dx * sinA - dy * cosA) * kk;
  const sy = ((dx * cosA + dy * sinA) * sinE - dz * cosE) * kk;
  return "translate(" + sx.toFixed(2) + " " + sy.toFixed(2) + ")";
}

const berryEls  = Array.from(document.querySelectorAll("[data-berry]"));
const readoutEl = document.querySelector("[data-readout]");
const still     = matchMedia("(prefers-reduced-motion: reduce)");

// Read initial positions from data attributes
const inits = berryEls.map(el => ({
  ix: +el.dataset.initX,
  iy: +el.dataset.initY,
  iz: +el.dataset.initZ,
  r:  +el.dataset.r,
  fallX: +el.dataset.fallX,
}));

const SPEED  = 48;    // world units / second
const PHASE  = [0, 0.9, 1.75]; // staggered start offsets in seconds
const CYCLE  = 3.4;   // seconds per complete cycle
const FALL_TIME = 0.4; // seconds to fall into bin

function animateBerries(ts) {
  const t = ts / 1000;

  for (let i = 0; i < 3; i++) {
    const b    = inits[i];
    const el   = berryEls[i];
    if (!el) continue;

    const phase = (t + PHASE[i]) % CYCLE;
    const rawX  = X_IN + 12 + phase * SPEED;

    let wx, wy, wz, visible = true;

    if (rawX > X_OUT + 20 || phase * SPEED < 0) {
      visible = false;
    } else if (rawX < b.fallX) {
      // Rolling on rails
      wx = rawX;
      wy = berryY(wx);
      wz = RAIL_TOP + b.r;
    } else {
      // Falling / in bin
      const fallProgress = Math.min(1, (rawX - b.fallX) / (SPEED * FALL_TIME));
      wx = b.fallX;
      wy = berryY(wx);
      const z0 = RAIL_TOP + b.r;
      const z1 = BIN_Z + 2 + b.r;
      wz = z0 - (z0 - z1) * (fallProgress * fallProgress * (3 - 2 * fallProgress));

      if (fallProgress >= 1 && rawX - b.fallX > SPEED * (FALL_TIME + 0.5)) {
        visible = false; // disappears after resting in bin briefly
      }
    }

    if (!visible) {
      el.setAttribute("opacity", "0");
    } else {
      el.removeAttribute("opacity");
      const dx = wx - b.ix;
      const dy = wy - b.iy;
      const dz = wz - b.iz;
      el.setAttribute("transform", isoTranslate([dx, dy, dz]));
    }
  }

  // Update readout based on first berry
  const phase0 = (t + PHASE[0]) % CYCLE;
  const x0  = X_IN + 12 + phase0 * SPEED;
  const gap = gapAt(Math.max(X_IN, Math.min(X_OUT, x0)));
  const cal = gap < 10 ? "descarte" : gap < 14 ? "10–14 mm" : gap < 18 ? "14–18 mm" : "18+ mm";
  if (readoutEl) readoutEl.textContent = "gap " + gap.toFixed(1) + " mm · caliber " + cal;

  if (!still.matches) requestAnimationFrame(animateBerries);
}

if (!still.matches) requestAnimationFrame(animateBerries);
else {
  // Static state: show 3 berries at mid-travel
  if (readoutEl) readoutEl.textContent = "gap 14.0 mm · caliber 10–14 mm";
}
`;

const html = k.pageHtml({
  title: "Calibradora de arándanos",
  theme,
  width: WIDTH,
  body: k.plateHtml({
    fig: "AN-005",
    title: "Calibradora de arándanos",
    hint: "Cómo funciona la clasificación por calibre",
    readout: "gap 14.0 mm · caliber 10–14 mm",
    caption:
      "Dos guías paralelas divergentes; el espacio entre ellas aumenta de izquierda a derecha. " +
      "Un arándano cae cuando el espacio iguala su diámetro.",
    body: svg,
  }),
  script: `<style>${BS_CSS}</style>\n` + kitScript() + live,
});

const outFile = join(HERE, theme === "light" ? "blueberry-sizer-light.html" : "blueberry-sizer.html");
writeFileSync(outFile, html);
console.log("wrote", outFile, Math.round(html.length / 1024) + " KB");
