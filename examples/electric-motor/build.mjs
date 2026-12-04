import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as k from "../../kit/iso-kit.mjs";
import { kitScript } from "../../scripts/inline-kit.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const theme = process.argv.includes("--light") ? "light" : "dark";

// ── Destructure kit so function bodies work as browser globals too ─────────────
const {
  fitProjection, boxCorners, iso, depthOf, haloOf, ring, sideArc, segment,
  coil, slabOf, cylinder, extrude, figureSvg, plateHtml, pageHtml,
  topMatrix, sideMatrix, faceTextSvg, planOutline, insetPlan,
  solidSvg: S, lineSvg: L2, dotsSvg: D, corners, roundedPlan,
} = k;

// ── Geometry constants (injected into browser too) ────────────────────────────
const WIDTH = 540, HEIGHT = 640;
const MX = 0, MY = 0;
const R_OUTER = 28, R_INNER = 23, R_MAGNET = 19, R_ROTOR = 15;
const R_SHAFT = 3.2, R_COMM = 9.5, R_BEARING = 7.5;
const PLATE   = { x: -78, y: -78, w: 156, d: 156, r: 10 };
const PLATE_H = 12, FOOT_H = 5;
const Z_BOT = 12, Z_TOP = 92, H_MOTOR = Z_TOP - Z_BOT;
const Z_SHAFT_TOP = 122, Z_PULLEY = Z_TOP + 18;
const R_AVG_MAG   = (R_MAGNET + R_INNER) / 2;
const Z_MID_MOTOR = Z_BOT + 4 + (H_MOTOR - 8) / 2;

// Scene corner cloud (used by fitProjection)
function sceneCorners(az) {
  return [
    ...boxCorners(PLATE, -PLATE_H - FOOT_H, 0),
    [R_OUTER + 20, MY, Z_BOT + 15],
    [-R_OUTER - 15, MY, Z_BOT + 15],
    [MX, R_OUTER + 15, Z_BOT + 15],
    [MX, -R_OUTER - 15, Z_BOT + 15],
    [R_OUTER, R_OUTER, Z_SHAFT_TOP + 6],
    [-R_OUTER, -R_OUTER, Z_SHAFT_TOP + 6],
  ];
}

function computeP(azimuth, elevation = 30) {
  return fitProjection(sceneCorners(azimuth), WIDTH, HEIGHT, { pad: 36, azimuth, elevation });
}

const P0 = computeP(44);

// ── Helper ────────────────────────────────────────────────────────────────────
function arcRing2D(r_inner, r_outer, a_from, a_to, steps = 18) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = a_from + (i / steps) * (a_to - a_from);
    pts.push([r_outer * Math.cos(a), r_outer * Math.sin(a)]);
  }
  for (let i = 0; i <= steps; i++) {
    const a = a_to - (i / steps) * (a_to - a_from);
    pts.push([r_inner * Math.cos(a), r_inner * Math.sin(a)]);
  }
  return pts;
}

// ── Draw functions (all accept P explicitly; use destructured globals) ─────────

function drawPlate(P) {
  const out = [`<path class="iso-halo" d="${haloOf(PLATE, -PLATE_H - FOOT_H, PLATE_H, P)}"/>`];
  const feetCorners = corners(PLATE, 22);
  feetCorners.sort((a, b) => depthOf([b[0], b[1], 0], P) - depthOf([a[0], a[1], 0], P));
  for (const [x, y] of feetCorners) {
    out.push(S(cylinder(x, y, 7, -PLATE_H - FOOT_H, 1.6, P, 28), { tone: "lo" }));
    out.push(S(cylinder(x, y, 5.4, -PLATE_H - FOOT_H + 1.6, FOOT_H - 1.6, P, 28), { tone: "mid" }));
  }
  out.push(S(slabOf(PLATE, -PLATE_H, PLATE_H, P, 8, 1.6), { tone: "mid" }));
  out.push(L2(planOutline(insetPlan(PLATE, 5), 0, P), { tone: "lo" }));
  return `<g data-comp="plate">${out.join("")}</g>`;
}

function drawStatorShell(P) {
  const sinA = Math.sin(P.azimuth * Math.PI / 180);
  const cosA = Math.cos(P.azimuth * Math.PI / 180);
  const sx1 = [-sinA * R_OUTER, cosA * R_OUTER];
  const sx2 = [sinA * R_OUTER, -cosA * R_OUTER];
  return `<g data-comp="stator" class="em-ghost-stator">
    ${L2(ring(MX, MY, R_OUTER, Z_TOP, P, 48), { tone: "mid" })}
    ${L2(sideArc(MX, MY, R_OUTER, Z_BOT, P, 32), { tone: "mid" })}
    ${L2(segment([sx1[0], sx1[1], Z_BOT], [sx1[0], sx1[1], Z_TOP], P), { tone: "mid" })}
    ${L2(segment([sx2[0], sx2[1], Z_BOT], [sx2[0], sx2[1], Z_TOP], P), { tone: "mid" })}
    ${L2(ring(MX, MY, R_INNER, Z_TOP, P, 48), { tone: "lo" })}
  </g>`;
}

function drawNPole(P) {
  const GAP = 0.18;
  const nRing = arcRing2D(R_MAGNET, R_INNER, -Math.PI / 2 + GAP, Math.PI / 2 - GAP, 20);
  const nLabel = faceTextSvg(
    topMatrix([R_AVG_MAG, 0], Z_BOT + 4 + H_MOTOR - 8, P, "x"),
    "N", { size: 5, tone: "hi", anchor: "middle" }
  );
  return `<g data-comp="n-pole" class="em-n-pole">
    ${S(extrude(nRing, Z_BOT + 4, H_MOTOR - 8, P, { convex: false }), { tone: "hi", crease: "lo" })}
    ${nLabel}
  </g>`;
}

function drawSPole(P) {
  const GAP = 0.18;
  const sRing = arcRing2D(R_MAGNET, R_INNER, Math.PI / 2 + GAP, 3 * Math.PI / 2 - GAP, 20);
  const sLabel = faceTextSvg(
    topMatrix([-R_AVG_MAG, 0], Z_BOT + 4 + H_MOTOR - 8, P, "x"),
    "S", { size: 5, tone: "mid", anchor: "middle" }
  );
  return `<g data-comp="s-pole" class="em-s-pole">
    ${S(extrude(sRing, Z_BOT + 4, H_MOTOR - 8, P, { convex: false }), { tone: "lo", crease: "lo" })}
    ${sLabel}
  </g>`;
}

function drawRotorCore(P) {
  const lams = [];
  for (let z = Z_BOT + 14; z < Z_TOP - 10; z += 8)
    lams.push(L2(sideArc(MX, MY, R_ROTOR, z, P, 24), { tone: "lo" }));
  return `<g data-comp="rotor">
    ${S(cylinder(MX, MY, R_ROTOR, Z_BOT + 8, H_MOTOR - 14, P, 32), { tone: "mid", crease: "lo" })}
    ${lams.join("")}
  </g>`;
}

function drawCommutator(P) {
  const slots = [0, 1, 2].map(i => {
    const a = (i / 3) * Math.PI * 2;
    const cx = MX + R_COMM * Math.cos(a), cy = MY + R_COMM * Math.sin(a);
    return L2(segment([cx, cy, Z_BOT + 2], [cx, cy, Z_BOT + 10], P), { tone: "lo" });
  }).join("");
  return `<g data-comp="commutator">
    ${S(cylinder(MX, MY, R_COMM, Z_BOT + 2, 8, P, 32, 0.4), { tone: "hi", crease: "lo" })}
    ${L2(ring(MX, MY, R_COMM - 0.5, Z_BOT + 10, P, 32), { tone: "lo" })}
    ${slots}
  </g>`;
}

function drawOneBrush(sby, dir, P) {
  const bPlan = { x: -4, y: sby, w: 8, d: 8, r: 1.5 };
  const springY0 = sby + (dir > 0 ? 8 : -8);
  const springY1 = sby + (dir > 0 ? 20 : -20);
  const sc = coil(springY0, springY1, [MX, Z_BOT + 6], 2.5, 3, "y", P);
  const holderPlan = { x: -7, y: sby + (dir > 0 ? 8 : -18), w: 14, d: 10, r: 1 };
  return `
    ${S(slabOf(bPlan, Z_BOT + 3, 7, P, 2, 0.4), { tone: "hi", crease: "lo" })}
    ${S(cylinder(-4 + 4, springY0, 2.5, Z_BOT + 4, 5, P, 16), { tone: "lo" })}
    ${S(cylinder(4, springY0, 2.5, Z_BOT + 4, 5, P, 16), { tone: "lo" })}
    ${L2(sc.back, { tone: "faint" })}
    ${L2(sc.front, { tone: "lo" })}
    ${S(slabOf(holderPlan, Z_BOT + 2, 3, P, 2), { tone: "lo" })}
  `;
}

const BRUSH_BACK_Y  =  R_COMM + 2;
const BRUSH_FRONT_Y = -R_COMM - 10;

function drawBrushes(P) {
  const dBack  = depthOf([0, BRUSH_BACK_Y,  Z_BOT + 6], P);
  const dFront = depthOf([0, BRUSH_FRONT_Y, Z_BOT + 6], P);
  const backFirst = dBack > dFront;
  const b1 = `<g data-comp="brushes">${drawOneBrush(BRUSH_BACK_Y, 1, P)}</g>`;
  const b2 = `<g data-comp="brushes">${drawOneBrush(BRUSH_FRONT_Y, -1, P)}</g>`;
  return backFirst ? b1 + b2 : b2 + b1;
}

function drawShaft(P) {
  return `<g data-comp="shaft">
    ${S(cylinder(MX, MY, R_SHAFT, Z_BOT - 10, Z_SHAFT_TOP - Z_BOT + 10, P, 20), { tone: "hi", lit: true, crease: "none" })}
    ${L2(segment([MX + R_SHAFT, MY, Z_TOP + 6], [MX + R_SHAFT, MY, Z_TOP + 15], P), { tone: "lo" })}
    ${L2(segment([MX - R_SHAFT, MY, Z_TOP + 6], [MX - R_SHAFT, MY, Z_TOP + 15], P), { tone: "lo" })}
  </g>`;
}

function drawBearings(P) {
  return `<g data-comp="bearings">
    ${S(cylinder(MX, MY, R_BEARING, Z_TOP, 7, P, 24, 0.4), { tone: "lo", crease: "lo" })}
    ${L2(ring(MX, MY, R_SHAFT + 1.5, Z_TOP + 7, P, 20), { tone: "faint" })}
    ${S(cylinder(MX, MY, R_BEARING, Z_BOT - 7, 7, P, 24, 0.4), { tone: "lo", crease: "lo" })}
    ${L2(ring(MX, MY, R_SHAFT + 1.5, Z_BOT, P, 20), { tone: "faint" })}
  </g>`;
}

function drawPulley(P) {
  return `<g data-comp="pulley">
    ${S(cylinder(MX, MY, 10, Z_PULLEY, 14, P, 32, 0.6), { tone: "mid", crease: "lo" })}
    ${S(cylinder(MX, MY, 7.5, Z_PULLEY + 2, 10, P, 24), { tone: "lo" })}
    ${L2(ring(MX, MY, 10, Z_PULLEY + 7, P, 32), { tone: "lo" })}
    ${L2(ring(MX, MY, 10, Z_PULLEY + 4, P, 32), { tone: "lo" })}
    ${L2(ring(MX, MY, 10, Z_PULLEY + 10, P, 32), { tone: "lo" })}
  </g>`;
}

function drawTerminalBox(P) {
  const tbPlan = { x: R_OUTER - 1, y: -10, w: 16, d: 20, r: 2 };
  return `<g data-comp="terminal-box">
    ${S(slabOf(tbPlan, Z_BOT + 18, 12, P, 3, 0.5), { tone: "mid" })}
    ${S(cylinder(R_OUTER + 4, -4, 2, Z_BOT + 28, 3, P, 16), { tone: "hi" })}
    ${S(cylinder(R_OUTER + 4,  6, 2, Z_BOT + 28, 3, P, 16), { tone: "hi" })}
    ${L2(segment([R_OUTER + 4, -4, Z_BOT + 31], [0, BRUSH_BACK_Y + 6, Z_BOT + 7], P), { tone: "lo", dashed: true })}
    ${L2(segment([R_OUTER + 4,  6, Z_BOT + 31], [0, BRUSH_FRONT_Y - 6, Z_BOT + 7], P), { tone: "lo", dashed: true })}
  </g>`;
}

function drawCrossSection(P) {
  const tm = topMatrix([MX, MY], Z_TOP, P, "x");
  const GAP = 0.15;

  function arcPath(r_in, r_out, a0, a1, n = 18) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + (i / n) * (a1 - a0);
      pts.push(`${(r_out * Math.cos(a)).toFixed(2)},${(r_out * Math.sin(a)).toFixed(2)}`);
    }
    for (let i = 0; i <= n; i++) {
      const a = a1 - (i / n) * (a1 - a0);
      pts.push(`${(r_in * Math.cos(a)).toFixed(2)},${(r_in * Math.sin(a)).toFixed(2)}`);
    }
    return "M " + pts.join(" L ") + " Z";
  }

  const slotsSvg = [0, 1, 2].map((i) => {
    const a = (i / 3) * Math.PI * 2;
    const cos = Math.cos(a), sin = Math.sin(a);
    const perp_x = -sin, perp_y = cos;
    const rx = R_ROTOR * cos, ry = R_ROTOR * sin;
    const len = 9, hw = 1.8;
    const pts = [
      [rx + perp_x * hw, ry + perp_y * hw],
      [rx - perp_x * hw, ry - perp_y * hw],
      [(R_ROTOR - len) * cos - perp_x * hw, (R_ROTOR - len) * sin - perp_y * hw],
      [(R_ROTOR - len) * cos + perp_x * hw, (R_ROTOR - len) * sin + perp_y * hw],
    ].map((p) => p.map((v) => v.toFixed(2)).join(",")).join(" L ");
    return `<path class="em-slot em-slot-${i}" d="M ${pts} Z"/>`;
  }).join("");

  return `<g data-comp="cross-section" transform="${tm}" class="em-xsec">
    <circle r="${R_INNER}" class="em-xsec-wall"/>
    <path d="${arcPath(R_MAGNET, R_INNER, -Math.PI / 2 + GAP, Math.PI / 2 - GAP)}" class="em-xsec-n"/>
    <path d="${arcPath(R_MAGNET, R_INNER, Math.PI / 2 + GAP, 3 * Math.PI / 2 - GAP)}" class="em-xsec-s"/>
    <circle r="${R_MAGNET}" class="em-xsec-gap"/>
    <g class="em-rotor-group">
      <circle r="${R_ROTOR}" class="em-xsec-rotor"/>
      ${slotsSvg}
    </g>
    <circle r="${R_SHAFT}" class="em-xsec-shaft"/>
    <text x="${((R_MAGNET + R_INNER) / 2).toFixed(1)}" y="1" class="em-xsec-label em-xsec-nlabel">N</text>
    <text x="${(-(R_MAGNET + R_INNER) / 2).toFixed(1)}" y="1" class="em-xsec-label em-xsec-slabel">S</text>
  </g>`;
}

// ── Main figure composer (depth-sorted by component group) ────────────────────
function figure(P) {
  const dN = depthOf([R_AVG_MAG,  0, Z_MID_MOTOR], P);
  const dS = depthOf([-R_AVG_MAG, 0, Z_MID_MOTOR], P);
  const dTerm  = depthOf([R_OUTER + 10, 0, Z_BOT + 24], P);
  const dCenter = depthOf([0, 0, Z_MID_MOTOR], P);

  const items = [
    { d: depthOf([0, 0, -PLATE_H], P) + 999, svg: drawPlate(P) },   // always back
    { d: depthOf([0, 0, Z_MID_MOTOR], P) + 500, svg: drawStatorShell(P) },
  ];

  // Magnets: sort by depth (back-to-front = bigger depth first in drawing order)
  if (dN > dS) {
    items.push({ d: dN, svg: drawNPole(P) });
    items.push({ d: dS, svg: drawSPole(P) });
  } else {
    items.push({ d: dS, svg: drawSPole(P) });
    items.push({ d: dN, svg: drawNPole(P) });
  }

  items.push({ d: dCenter - 2, svg: drawRotorCore(P) });
  items.push({ d: dCenter - 3, svg: drawCommutator(P) });
  items.push({ d: dCenter + 10, svg: drawBrushes(P) });
  items.push({ d: dCenter - 1, svg: drawShaft(P) });
  items.push({ d: dCenter - 4, svg: drawBearings(P) });
  items.push({ d: dTerm, svg: drawTerminalBox(P) });
  items.push({ d: dCenter + 500, svg: drawPulley(P) });   // always front-top
  items.push({ d: Infinity, svg: drawCrossSection(P) });  // always on top

  items.sort((a, b) => b.d - a.d);
  return items.map(i => i.svg).join("");
}

// ── Initial SVG render ─────────────────────────────────────────────────────────
const svg = k.figureSvg({
  width: WIDTH, height: HEIGHT,
  label: "Motor DC con escobillas. Corte isométrico interactivo. Arrastra para girar.",
  body: figure(P0),
});

// ── Custom CSS ─────────────────────────────────────────────────────────────────
const EM_CSS = `
.em-xsec-wall { fill:none; stroke:var(--anatomy-mid); stroke-width:.5; }
.em-xsec-n { fill:var(--anatomy-blue); opacity:.18; stroke:var(--anatomy-blue); stroke-width:.4; }
.em-xsec-s { fill:var(--anatomy-red);  opacity:.18; stroke:var(--anatomy-red);  stroke-width:.4; }
.em-xsec-gap { fill:none; stroke:var(--anatomy-faint); stroke-width:.35; }
.em-xsec-rotor { fill:var(--anatomy-shade-1); stroke:var(--anatomy-mid); stroke-width:.5; }
.em-slot { fill:var(--anatomy-shade-0); stroke:var(--anatomy-lo); stroke-width:.35; transition:fill .1s; }
.em-slot.em-energised { fill:var(--anatomy-green); opacity:.85; stroke:var(--anatomy-green); }
.em-xsec-shaft { fill:var(--anatomy-lit); stroke:none; }
.em-xsec-label { font-size:4.5px; font-family:var(--anatomy-mono); font-weight:700; dominant-baseline:middle; text-anchor:middle; }
.em-xsec-nlabel { fill:var(--anatomy-blue); }
.em-xsec-slabel { fill:var(--anatomy-red); }
.em-n-pole .iso-solid .iso-fill  { fill:color-mix(in srgb,var(--anatomy-paper) 60%,var(--anatomy-blue) 40%); }
.em-n-pole .iso-solid .iso-top   { fill:color-mix(in srgb,var(--anatomy-top)   60%,var(--anatomy-blue) 40%); }
.em-s-pole .iso-solid .iso-fill  { fill:color-mix(in srgb,var(--anatomy-paper) 60%,var(--anatomy-red)  40%); }
.em-s-pole .iso-solid .iso-top   { fill:color-mix(in srgb,var(--anatomy-top)   60%,var(--anatomy-red)  40%); }

/* orbit cursor */
.iso-stage { cursor: grab; user-select: none; touch-action: none; }
.iso-stage.em-dragging { cursor: grabbing; }

/* component highlight */
[data-comp] { transition: opacity .15s; }
[data-comp].em-dim { opacity: .28; }
[data-comp].em-lit { filter: drop-shadow(0 0 3px var(--anatomy-strong)); }

/* info panel */
#em-info {
  position:absolute; bottom:60px; left:50%; transform:translateX(-50%);
  background:var(--anatomy-shade-1); border:1px solid var(--anatomy-lo);
  border-radius:8px; padding:10px 16px; min-width:220px; max-width:320px;
  font-family:var(--anatomy-mono); font-size:11px; color:var(--anatomy-strong);
  pointer-events:none; opacity:0; transition:opacity .2s;
  box-shadow:0 4px 24px rgba(0,0,0,.35); z-index:10; text-align:center;
}
#em-info.em-visible { opacity:1; }
#em-info .em-info-title { font-size:13px; font-weight:700; margin-bottom:4px; }
#em-info .em-info-hint { font-size:9px; color:var(--anatomy-mid); margin-top:6px; }

/* orbit indicator */
#em-orbit-hint {
  position:absolute; top:10px; right:14px;
  font-family:var(--anatomy-mono); font-size:9px; color:var(--anatomy-mid);
  opacity:.6; pointer-events:none;
}
`;

// ── Browser live script ────────────────────────────────────────────────────────
// Serialise drawing functions so they can be called in the browser.
// All kit functions are global (injected by kitScript()).
const FNS = [
  arcRing2D, drawPlate, drawStatorShell, drawNPole, drawSPole,
  drawRotorCore, drawCommutator, drawOneBrush, drawBrushes,
  drawShaft, drawBearings, drawPulley, drawTerminalBox, drawCrossSection,
  figure,
].map(f => f.toString()).join("\n\n");

// Alias functions the page script uses by shorter names (kit globals use full names)
const KIT_ALIASES = `
const S = solidSvg, L2 = lineSvg;
`;

// Geometry constants needed by the draw functions
const GEOM = `
const MX=0,MY=0;
const R_OUTER=28,R_INNER=23,R_MAGNET=19,R_ROTOR=15;
const R_SHAFT=3.2,R_COMM=9.5,R_BEARING=7.5;
const PLATE={x:-78,y:-78,w:156,d:156,r:10};
const PLATE_H=12,FOOT_H=5;
const Z_BOT=12,Z_TOP=92,H_MOTOR=80;
const Z_SHAFT_TOP=122,Z_PULLEY=${Z_PULLEY};
const R_AVG_MAG=${R_AVG_MAG};
const Z_MID_MOTOR=${Z_MID_MOTOR};
const BRUSH_BACK_Y=${BRUSH_BACK_Y};
const BRUSH_FRONT_Y=${BRUSH_FRONT_Y};
const WIDTH=${WIDTH},HEIGHT=${HEIGHT};
`;

const SCENE_PTS_SRC = `
function sceneCorners(az) {
  return [
    ...boxCorners(PLATE, -PLATE_H - FOOT_H, 0),
    [R_OUTER + 20, MY, Z_BOT + 15],[-R_OUTER - 15, MY, Z_BOT + 15],
    [MX, R_OUTER + 15, Z_BOT + 15],[MX, -R_OUTER - 15, Z_BOT + 15],
    [R_OUTER, R_OUTER, Z_SHAFT_TOP + 6],[-R_OUTER, -R_OUTER, Z_SHAFT_TOP + 6],
  ];
}
function computeP(azimuth, elevation = 30) {
  return fitProjection(sceneCorners(azimuth), WIDTH, HEIGHT, { pad: 36, azimuth, elevation });
}
`;

const COMPONENT_INFO = `
const COMP_INFO = {
  "plate":         { title:"Placa base", desc:"Chapa de acero atornillada al bastidor. Soporta el peso del motor y absorbe las vibraciones." },
  "stator":        { title:"Carcasa del estátor", desc:"Cilindro de hierro fundido. Cierra el circuito magnético y protege las partes internas." },
  "n-pole":        { title:"Polo Norte (imán N)", desc:"Imán permanente: el campo magnético sale del polo N hacia el interior del entrehierro, atraviesa el bobinado y regresa por el polo S." },
  "s-pole":        { title:"Polo Sur (imán S)", desc:"El campo magnético entra al polo S. La interacción entre el campo del estátor y la corriente del rotor crea el torque." },
  "rotor":         { title:"Rotor (armadura)", desc:"Núcleo laminado de acero silicio. Las láminas finas reducen las corrientes parásitas de Foucault y la pérdida de hierro." },
  "commutator":    { title:"Conmutador", desc:"Cilindro de láminas de cobre separadas por mica. Invierte automáticamente la corriente en el bobinado cada media vuelta, manteniendo el torque siempre en el mismo sentido." },
  "brushes":       { title:"Escobillas de grafito", desc:"Contacto deslizante fijo. Llevan la corriente del circuito externo al conmutador giratorio. El grafito es autolubricante y tiene baja resistencia de contacto." },
  "shaft":         { title:"Eje", desc:"Acero templado. Transmite el torque mecánico al exterior. La ranura del chavetero permite fijar poleas o engranajes sin que resbalen." },
  "bearings":      { title:"Rodamientos", desc:"Rodamientos de bolas sellados. Soportan la carga radial del eje y permiten la rotación con fricción mínima (~0.001 de resistencia)." },
  "pulley":        { title:"Polea de salida", desc:"Polea acanalada para correa trapezoidal. Transmite la potencia mecánica al equipo accionado con relación de transmisión ajustable." },
  "terminal-box":  { title:"Caja de bornes", desc:"Conexión eléctrica. Terminal (+): corriente de entrada. Terminal (−): retorno. Invirtiendo la polaridad se invierte el sentido de giro." },
  "cross-section": { title:"Corte transversal", desc:"Sección A-A en la cima del motor. Muestra la posición de los imanes, el entrehierro y los conductores del bobinado en cada instante." },
};
`;

const live = `
${GEOM}
${KIT_ALIASES}
${SCENE_PTS_SRC}
${FNS}
${COMPONENT_INFO}

// ── State ──────────────────────────────────────────────────────────────────────
const RPM_BASE  = 1200, TORQUE_MN = 15;
let   rpm = RPM_BASE, dir = 1, angle = 0, prevTs = null;
let   azimuth = 44, elevation = 30;
let   P = computeP(azimuth, elevation);

// ── Helpers ────────────────────────────────────────────────────────────────────
const stage      = document.querySelector(".iso-stage");
const readoutEl  = document.querySelector("[data-readout]");
const infoEl     = document.getElementById("em-info");

function allComps() { return stage ? stage.querySelectorAll("[data-comp]") : []; }

function applyRotorAngle(deg) {
  const rg = stage && stage.querySelector(".em-rotor-group");
  if (rg) rg.setAttribute("transform", "rotate(" + deg.toFixed(2) + ")");
}

function energiseSlots() {
  const slots = stage ? stage.querySelectorAll(".em-slot") : [];
  const normAngle = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  for (let i = 0; i < 3; i++) {
    const a = ((normAngle + (i / 3) * Math.PI * 2) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    const lit = (a < Math.PI / 3) || (a > 5 * Math.PI / 3) ||
                (a > 2 * Math.PI / 3 && a < 4 * Math.PI / 3);
    if (slots[i]) slots[i].classList.toggle("em-energised", lit);
  }
}

function updateReadout() {
  const power = (rpm * TORQUE_MN * Math.PI / 30 / 1000).toFixed(2);
  if (readoutEl)
    readoutEl.textContent = dir > 0
      ? rpm + " rpm · " + TORQUE_MN + " mN·m · " + power + " W"
      : rpm + " rpm CW · " + TORQUE_MN + " mN·m";
}

// ── Re-render on orbit ─────────────────────────────────────────────────────────
function rerender() {
  P = computeP(azimuth, elevation);
  if (!stage) return;
  const svg = figure(P);
  stage.innerHTML = svg;
  applyRotorAngle(angle * 180 / Math.PI);
  energiseSlots();
  reattachCompListeners();
}

// ── Orbit drag ─────────────────────────────────────────────────────────────────
let dragState = null;
function onDragStart(e) {
  const clientX = e.touches ? e.touches[0].clientX : e.clientX;
  const clientY = e.touches ? e.touches[0].clientY : e.clientY;
  dragState = { x: clientX, y: clientY, az: azimuth, el: elevation };
  if (stage) stage.classList.add("em-dragging");
  e.preventDefault();
}
function onDragMove(e) {
  if (!dragState) return;
  const clientX = e.touches ? e.touches[0].clientX : e.clientX;
  const clientY = e.touches ? e.touches[0].clientY : e.clientY;
  const dx = clientX - dragState.x;
  const dy = clientY - dragState.y;
  azimuth   = dragState.az - dx * 0.5;
  elevation = Math.max(10, Math.min(60, dragState.el + dy * 0.3));
  rerender();
  e.preventDefault();
}
function onDragEnd() {
  dragState = null;
  if (stage) stage.classList.remove("em-dragging");
}

if (stage) {
  stage.addEventListener("mousedown",  onDragStart, { passive: false });
  stage.addEventListener("touchstart", onDragStart, { passive: false });
}
document.addEventListener("mousemove",  onDragMove,  { passive: false });
document.addEventListener("touchmove",  onDragMove,  { passive: false });
document.addEventListener("mouseup",    onDragEnd);
document.addEventListener("touchend",   onDragEnd);

// ── Component click/hover ──────────────────────────────────────────────────────
let hoveredComp = null;

function showInfo(comp) {
  const info = COMP_INFO[comp];
  if (!info || !infoEl) return;
  infoEl.innerHTML =
    '<div class="em-info-title">' + info.title + '</div>' +
    '<div>' + info.desc + '</div>' +
    '<div class="em-info-hint">Clic para anclar · clic fuera para cerrar</div>';
  infoEl.classList.add("em-visible");
}

function hideInfo() {
  if (infoEl) infoEl.classList.remove("em-visible");
}

let pinnedComp = null;

function highlightComp(comp) {
  allComps().forEach(el => {
    const c = el.getAttribute("data-comp");
    el.classList.toggle("em-lit", c === comp);
    el.classList.toggle("em-dim", c !== comp);
  });
}

function clearHighlight() {
  allComps().forEach(el => {
    el.classList.remove("em-lit", "em-dim");
  });
}

function reattachCompListeners() {
  allComps().forEach(el => {
    el.addEventListener("mouseenter", () => {
      if (pinnedComp) return;
      hoveredComp = el.getAttribute("data-comp");
      highlightComp(hoveredComp);
      showInfo(hoveredComp);
    });
    el.addEventListener("mouseleave", () => {
      if (pinnedComp) return;
      hoveredComp = null;
      clearHighlight();
      hideInfo();
    });
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      const comp = el.getAttribute("data-comp");
      if (pinnedComp === comp) {
        pinnedComp = null;
        clearHighlight();
        hideInfo();
      } else {
        pinnedComp = comp;
        highlightComp(comp);
        showInfo(comp);
      }
    });
  });
}

// Click on stage background clears pin
if (stage) {
  stage.addEventListener("click", (e) => {
    if (!e.target.closest("[data-comp]")) {
      pinnedComp = null;
      clearHighlight();
      hideInfo();
    }
  });
}

reattachCompListeners();

// ── Animation loop ─────────────────────────────────────────────────────────────
const still = matchMedia("(prefers-reduced-motion: reduce)");

function frame(ts) {
  if (prevTs !== null && !still.matches && !dragState) {
    const dt = Math.min((ts - prevTs) / 1000, 0.05);
    angle += dir * (rpm / 60) * 2 * Math.PI * dt;
  }
  prevTs = ts;
  applyRotorAngle(angle * 180 / Math.PI);
  energiseSlots();
  updateReadout();
  if (!still.matches) requestAnimationFrame(frame);
}

if (!still.matches) requestAnimationFrame(frame);
else { updateReadout(); }
`;

// ── Info panel + orbit hint HTML ──────────────────────────────────────────────
const extraHtml = `
<div id="em-info" role="tooltip" aria-live="polite"></div>
<div id="em-orbit-hint">↔ Arrastra para girar</div>
`;

const html = k.pageHtml({
  title: "Motor eléctrico DC",
  theme,
  width: WIDTH,
  body: k.plateHtml({
    fig: "AN-006",
    title: "Motor eléctrico DC",
    hint: "Arrastra para girar · clic en componente para más info",
    readout: "1200 rpm · 15 mN·m · 1.88 W",
    caption:
      "Motor de corriente continua con escobillas. Campo radial de los imanes N/S. " +
      "El conmutador invierte la corriente cada media vuelta para mantener el torque.",
    body: svg,
  }).replace("</figure>", extraHtml + "</figure>"),
  script: `<style>${EM_CSS}</style>\n` + kitScript() + live,
});

const outFile = join(HERE, theme === "light" ? "electric-motor-light.html" : "electric-motor.html");
writeFileSync(outFile, html);
console.log("wrote", outFile, Math.round(html.length / 1024) + " KB");
