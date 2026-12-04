import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as k from "../../kit/iso-kit.mjs";
import { kitScript } from "../../scripts/inline-kit.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const theme = process.argv.includes("--light") ? "light" : "dark";

const WIDTH = 540;
const HEIGHT = 640;

// ── Motor geometry ─────────────────────────────────────────────────────────────
// Vertical motor, axis along z. All radii and positions in world units (≈mm at 1:1).
const MX = 0, MY = 0;          // motor center in x-y

const R_OUTER  = 28;            // stator shell outer radius
const R_INNER  = 23;            // stator shell inner wall
const R_MAGNET = 19;            // magnet inner face (air-gap side)
const R_ROTOR  = 15;            // rotor outer radius
const R_SHAFT  = 3.2;           // shaft radius
const R_COMM   = 9.5;           // commutator radius
const R_BEARING = 7.5;          // bearing block radius

const PLATE   = { x: -78, y: -78, w: 156, d: 156, r: 10 };
const PLATE_H = 12;
const FOOT_H  = 5;

const Z_BOT    = PLATE_H;       // 12  motor body bottom
const Z_TOP    = 92;            // motor body top
const H_MOTOR  = Z_TOP - Z_BOT; // 80
const Z_SHAFT_TOP = 122;        // shaft tip above motor
const Z_PULLEY = Z_TOP + 18;    // output pulley

// ── Helpers ────────────────────────────────────────────────────────────────────
const P = k.fitProjection(
  [
    ...k.boxCorners(PLATE, -PLATE_H - FOOT_H, 0),
    [R_OUTER + 20, MY, Z_BOT + 15],           // terminal box right extent
    [-R_OUTER - 15, MY, Z_BOT + 15],          // brush holder left extent
    [MX, R_OUTER + 15, Z_BOT + 15],           // brush holder back extent
    [MX, -R_OUTER - 15, Z_BOT + 15],          // brush holder front extent
    [R_OUTER, R_OUTER, Z_SHAFT_TOP + 6],      // top-back
    [-R_OUTER, -R_OUTER, Z_SHAFT_TOP + 6],    // top-front
  ],
  WIDTH,
  HEIGHT,
  { pad: 36, azimuth: 44 },
);

const at = (pt) => k.iso(pt, P);
const S  = (paths, style)   => k.solidSvg(paths, style);
const L2 = (d, style)       => k.lineSvg(d, style);
const D  = (pts, style)     => k.dotsSvg(pts, style);

// Build a closed 2-D ring segment in the x-y plane (arc slice of a hollow cylinder)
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

// ── Drawing functions ──────────────────────────────────────────────────────────

function plate() {
  const out = [`<path class="iso-halo" d="${k.haloOf(PLATE, -PLATE_H - FOOT_H, PLATE_H, P)}"/>`];
  const feetCorners = k.corners(PLATE, 22);
  feetCorners.sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));
  for (const [x, y] of feetCorners) {
    out.push(S(k.cylinder(x, y, 7, -PLATE_H - FOOT_H, 1.6, P, 28), { tone: "lo" }));
    out.push(S(k.cylinder(x, y, 5.4, -PLATE_H - FOOT_H + 1.6, FOOT_H - 1.6, P, 28), { tone: "mid" }));
  }
  out.push(S(k.slabOf(PLATE, -PLATE_H, PLATE_H, P, 8, 1.6), { tone: "mid" }));
  out.push(L2(k.planOutline(k.insetPlan(PLATE, 5), 0, P), { tone: "lo" }));
  return out.join("");
}

function statorShell() {
  const out = [];
  // Ghost cylinder: draw outlines only (see-through casing)
  // Top circle
  out.push(L2(k.ring(MX, MY, R_OUTER, Z_TOP, P, 48), { tone: "mid" }));
  // Bottom: visible front arc
  out.push(L2(k.sideArc(MX, MY, R_OUTER, Z_BOT, P, 32), { tone: "mid" }));
  // Silhouette lines
  const sinA = Math.sin(P.azimuth * Math.PI / 180);
  const cosA = Math.cos(P.azimuth * Math.PI / 180);
  const sx1 = [-sinA * R_OUTER, cosA * R_OUTER];
  const sx2 = [sinA * R_OUTER, -cosA * R_OUTER];
  for (const [lx, ly] of [sx1, sx2]) {
    out.push(L2(k.segment([lx, ly, Z_BOT], [lx, ly, Z_TOP], P), { tone: "mid" }));
  }
  // Inner wall top circle (hints at shell thickness)
  out.push(L2(k.ring(MX, MY, R_INNER, Z_TOP, P, 48), { tone: "lo" }));
  return out.join("");
}

function magnets() {
  const out = [];
  const GAP = 0.18;  // gap at poles to separate N/S visually
  const Z0 = Z_BOT + 4, H_MAG = H_MOTOR - 8;

  // N pole: right half (x > 0), angle -π/2 to +π/2
  const nRing = arcRing2D(R_MAGNET, R_INNER, -Math.PI / 2 + GAP, Math.PI / 2 - GAP, 20);
  out.push(S(k.extrude(nRing, Z0, H_MAG, P, { convex: false }), { tone: "hi", crease: "lo", className: "em-n-pole" }));

  // S pole: left half (x < 0), angle π/2 to 3π/2
  const sRing = arcRing2D(R_MAGNET, R_INNER, Math.PI / 2 + GAP, 3 * Math.PI / 2 - GAP, 20);
  out.push(S(k.extrude(sRing, Z0, H_MAG, P, { convex: false }), { tone: "lo", crease: "lo", className: "em-s-pole" }));

  // N label (on top face of N pole)
  const nLabelPos = [R_MAGNET + (R_INNER - R_MAGNET) / 2, 0]; // center of N pole, x>0
  out.push(k.faceTextSvg(k.topMatrix(nLabelPos, Z0 + H_MAG, P, "x"), "N", { size: 5, tone: "hi", anchor: "middle" }));

  // S label
  const sLabelPos = [-(R_MAGNET + (R_INNER - R_MAGNET) / 2), 0];
  out.push(k.faceTextSvg(k.topMatrix(sLabelPos, Z0 + H_MAG, P, "x"), "S", { size: 5, tone: "mid", anchor: "middle" }));

  return out.join("");
}

function rotorCore() {
  const out = [];
  out.push(S(k.cylinder(MX, MY, R_ROTOR, Z_BOT + 8, H_MOTOR - 14, P, 32), { tone: "mid", crease: "lo" }));
  // Lamination marks (horizontal lines on rotor side)
  for (let z = Z_BOT + 14; z < Z_TOP - 10; z += 8) {
    out.push(L2(k.sideArc(MX, MY, R_ROTOR, z, P, 24), { tone: "lo" }));
  }
  return out.join("");
}

function commutator() {
  const out = [];
  // Main commutator drum
  out.push(S(k.cylinder(MX, MY, R_COMM, Z_BOT + 2, 8, P, 32, 0.4), { tone: "hi", crease: "lo", className: "em-commutator" }));
  // 3 segment division lines (at 120° spacing), on top of commutator ring
  out.push(L2(k.ring(MX, MY, R_COMM - 0.5, Z_BOT + 10, P, 32), { tone: "lo" }));
  // Mica insulation slots (3 dark lines on the commutator drum)
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const cx = MX + R_COMM * Math.cos(a), cy = MY + R_COMM * Math.sin(a);
    out.push(L2(k.segment([cx, cy, Z_BOT + 2], [cx, cy, Z_BOT + 10], P), { tone: "lo" }));
  }
  return out.join("");
}

function brushes() {
  const out = [];
  // Two brushes pressing commutator from opposite sides (along y axis)
  for (const [sby, dir] of [[R_COMM + 2, 1], [-R_COMM - 10, -1]]) {
    // Brush body
    const bPlan = { x: -4, y: sby, w: 8, d: 8, r: 1.5 };
    out.push(S(k.slabOf(bPlan, Z_BOT + 3, 7, P, 2, 0.4), { tone: "hi", crease: "lo" }));
    // Spring holder (small cylinder behind brush)
    out.push(S(k.cylinder(-4 + 4, sby + (dir > 0 ? 8 : -8), 2.5, Z_BOT + 4, 5, P, 16), { tone: "lo" }));
    out.push(S(k.cylinder(4, sby + (dir > 0 ? 8 : -8), 2.5, Z_BOT + 4, 5, P, 16), { tone: "lo" }));
    // Spring coil (simple line segment as stand-in)
    const sc = k.coil(sby + (dir > 0 ? 8 : -4), sby + (dir > 0 ? 20 : -20), [MX, Z_BOT + 6], 2.5, 3, "y", P);
    out.push(L2(sc.back, { tone: "faint" }));
    out.push(L2(sc.front, { tone: "lo" }));
    // Brush holder bracket
    const holderPlan = { x: -7, y: sby + (dir > 0 ? 8 : -18), w: 14, d: 10, r: 1 };
    out.push(S(k.slabOf(holderPlan, Z_BOT + 2, 3, P, 2), { tone: "lo" }));
  }
  return out.join("");
}

function shaft() {
  const out = [];
  // Main shaft through the entire motor (long cylinder, looks like a rod)
  out.push(S(k.cylinder(MX, MY, R_SHAFT, Z_BOT - 10, Z_SHAFT_TOP - Z_BOT + 10, P, 20), { tone: "hi", lit: true, crease: "none" }));
  // Output end keyway notch hint
  out.push(L2(k.segment([MX + R_SHAFT, MY, Z_TOP + 6], [MX + R_SHAFT, MY, Z_TOP + 15], P), { tone: "lo" }));
  out.push(L2(k.segment([MX - R_SHAFT, MY, Z_TOP + 6], [MX - R_SHAFT, MY, Z_TOP + 15], P), { tone: "lo" }));
  return out.join("");
}

function bearings() {
  const out = [];
  // Top bearing (front side)
  out.push(S(k.cylinder(MX, MY, R_BEARING, Z_TOP, 7, P, 24, 0.4), { tone: "lo", crease: "lo" }));
  out.push(L2(k.ring(MX, MY, R_SHAFT + 1.5, Z_TOP + 7, P, 20), { tone: "faint" }));
  // Bottom bearing
  out.push(S(k.cylinder(MX, MY, R_BEARING, Z_BOT - 7, 7, P, 24, 0.4), { tone: "lo", crease: "lo" }));
  out.push(L2(k.ring(MX, MY, R_SHAFT + 1.5, Z_BOT, P, 20), { tone: "faint" }));
  return out.join("");
}

function outputPulley() {
  const out = [];
  // Pulley (belt drive wheel on shaft top)
  out.push(S(k.cylinder(MX, MY, 10, Z_PULLEY, 14, P, 32, 0.6), { tone: "mid", crease: "lo" }));
  out.push(S(k.cylinder(MX, MY, 7.5, Z_PULLEY + 2, 10, P, 24), { tone: "lo" }));
  // Belt groove marks
  out.push(L2(k.ring(MX, MY, 10, Z_PULLEY + 7, P, 32), { tone: "lo" }));
  out.push(L2(k.ring(MX, MY, 10, Z_PULLEY + 4, P, 32), { tone: "lo" }));
  out.push(L2(k.ring(MX, MY, 10, Z_PULLEY + 10, P, 32), { tone: "lo" }));
  return out.join("");
}

function terminalBox() {
  const out = [];
  // Small terminal box on the right side of the motor body
  const tbPlan = { x: R_OUTER - 1, y: -10, w: 16, d: 20, r: 2 };
  out.push(S(k.slabOf(tbPlan, Z_BOT + 18, 12, P, 3, 0.5), { tone: "mid" }));
  // + and - terminal screws
  out.push(S(k.cylinder(R_OUTER + 4, -4, 2, Z_BOT + 28, 3, P, 16), { tone: "hi" }));
  out.push(S(k.cylinder(R_OUTER + 4,  6, 2, Z_BOT + 28, 3, P, 16), { tone: "hi" }));
  // Wires going to brushes (simple line segments)
  out.push(L2(k.segment([R_OUTER + 4, -4, Z_BOT + 31], [0, R_COMM + 6, Z_BOT + 7], P), { tone: "lo", dashed: true }));
  out.push(L2(k.segment([R_OUTER + 4,  6, Z_BOT + 31], [0, -R_COMM - 6, Z_BOT + 7], P), { tone: "lo", dashed: true }));
  return out.join("");
}

// ── Top face cross-section ─────────────────────────────────────────────────────
// SVG drawn in topMatrix coordinates (x=world_x, y=world_y) on the motor's top face.
// Colour-coded: N pole = blue tint, S pole = red tint, coil slots = gold when energised.

function crossSection() {
  const tm = k.topMatrix([MX, MY], Z_TOP, P, "x");

  // Helper: arc path in topMatrix coords (standard SVG, y=world_y)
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

  const GAP = 0.15;

  // 3 rotor coil slots, as rectangles aligned radially (defined once; JS rotates group)
  const slotsSvg = [0, 1, 2]
    .map((i) => {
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
      ]
        .map((p) => p.map((v) => v.toFixed(2)).join(","))
        .join(" L ");
      return `<path class="em-slot em-slot-${i}" d="M ${pts} Z"/>`;
    })
    .join("");

  return `<g transform="${tm}" class="em-xsec">
    <!-- stator inner wall -->
    <circle r="${R_INNER}" class="em-xsec-wall"/>
    <!-- N pole (x > 0 side) -->
    <path d="${arcPath(R_MAGNET, R_INNER, -Math.PI / 2 + GAP, Math.PI / 2 - GAP)}" class="em-xsec-n"/>
    <!-- S pole (x < 0 side) -->
    <path d="${arcPath(R_MAGNET, R_INNER, Math.PI / 2 + GAP, 3 * Math.PI / 2 - GAP)}" class="em-xsec-s"/>
    <!-- air gap circle -->
    <circle r="${R_MAGNET}" class="em-xsec-gap"/>
    <!-- rotor (rotating group, JS sets transform) -->
    <g class="em-rotor-group">
      <circle r="${R_ROTOR}" class="em-xsec-rotor"/>
      ${slotsSvg}
    </g>
    <!-- shaft centre -->
    <circle r="${R_SHAFT}" class="em-xsec-shaft"/>
    <!-- N / S labels -->
    <text x="${((R_MAGNET + R_INNER) / 2).toFixed(1)}" y="1" class="em-xsec-label em-xsec-nlabel">N</text>
    <text x="${(-(R_MAGNET + R_INNER) / 2).toFixed(1)}" y="1" class="em-xsec-label em-xsec-slabel">S</text>
  </g>`;
}

// ── Painter's order helper ─────────────────────────────────────────────────────
// N pole (x>0) is deeper (farther from viewer at azimuth 44°) than S pole (x<0).
// Sorted depth of magnet centers: depth_N > depth_S → draw N first.

function figure() {
  return [
    plate(),
    // Ghost stator (drawn before magnets so magnets appear inside it)
    statorShell(),
    // N pole first (further from viewer)
    magnets(),
    // Rotor core inside magnets
    rotorCore(),
    // Commutator at bottom of rotor stack
    commutator(),
    // Central shaft (lit, always on top of cylinder fills)
    shaft(),
    // Bearings sandwich the motor body
    bearings(),
    // Brush assemblies on the outside
    brushes(),
    // Terminal box on the right
    terminalBox(),
    // Output pulley at top of shaft
    outputPulley(),
    // Cross-section on the top face — drawn last to stay on top
    crossSection(),
  ].join("");
}

const svg = k.figureSvg({
  width: WIDTH,
  height: HEIGHT,
  label:
    "A brushed DC electric motor, cutaway view. Inside the cylindrical stator casing sit two permanent magnets: N pole on the right, S pole on the left. The rotor (armature) spins inside. At the bottom, a commutator with two brushes switches current direction each half-turn so the magnetic force always acts in the same rotational direction.",
  body: figure(),
});

// ── Custom CSS ─────────────────────────────────────────────────────────────────
const EM_CSS = `
/* ghost stator */
.em-xsec-wall { fill:none; stroke:var(--anatomy-mid); stroke-width:.5; }
/* N pole: blue tint on the cross-section arc */
.em-xsec-n { fill:var(--anatomy-blue); opacity:.18; stroke:var(--anatomy-blue); stroke-width:.4; }
/* S pole: red tint */
.em-xsec-s { fill:var(--anatomy-red);  opacity:.18; stroke:var(--anatomy-red);  stroke-width:.4; }
/* air gap circle */
.em-xsec-gap { fill:none; stroke:var(--anatomy-faint); stroke-width:.35; }
/* rotor in cross-section */
.em-xsec-rotor { fill:var(--anatomy-shade-1); stroke:var(--anatomy-mid); stroke-width:.5; }
/* coil slots (gold / lit when energised, grey when inactive) */
.em-slot { fill:var(--anatomy-shade-0); stroke:var(--anatomy-lo); stroke-width:.35; transition:fill .1s; }
.em-slot.em-energised { fill:var(--anatomy-green); opacity:.85; stroke:var(--anatomy-green); }
/* shaft cross-section dot */
.em-xsec-shaft { fill:var(--anatomy-lit); stroke:none; }
/* pole labels */
.em-xsec-label { font-size:4.5px; font-family:var(--anatomy-mono); font-weight:700; dominant-baseline:middle; text-anchor:middle; }
.em-xsec-nlabel { fill:var(--anatomy-blue); }
.em-xsec-slabel { fill:var(--anatomy-red); }
/* 3-D pole tint overrides */
.em-n-pole.iso-solid > .iso-fill  { fill:color-mix(in srgb,var(--anatomy-paper) 60%,var(--anatomy-blue) 40%); }
.em-n-pole.iso-solid > .iso-top   { fill:color-mix(in srgb,var(--anatomy-top)   60%,var(--anatomy-blue) 40%); }
.em-s-pole.iso-solid > .iso-fill  { fill:color-mix(in srgb,var(--anatomy-paper) 60%,var(--anatomy-red)  40%); }
.em-s-pole.iso-solid > .iso-top   { fill:color-mix(in srgb,var(--anatomy-top)   60%,var(--anatomy-red)  40%); }
`;

// ── Live JS ────────────────────────────────────────────────────────────────────
const live = `
const RPM_BASE  = 1200;
const TORQUE_MN = 15;
let   rpm       = RPM_BASE;
let   dir       = 1;         // +1 or -1
let   paused    = false;
let   prevTs    = null;
let   angle     = 0;         // radians, rotor angle

const rotorGroup  = document.querySelector(".em-rotor-group");
const slots       = Array.from(document.querySelectorAll(".em-slot"));
const readoutEl   = document.querySelector("[data-readout]");
const still       = matchMedia("(prefers-reduced-motion: reduce)");

// Click to toggle direction
document.querySelector(".iso-stage").addEventListener("click", () => {
  dir = -dir;
});

function updateReadout() {
  const power = (rpm * TORQUE_MN * Math.PI / 30 / 1000).toFixed(2);
  if (readoutEl)
    readoutEl.textContent = dir > 0
      ? rpm + " rpm · " + TORQUE_MN + " mN·m · " + power + " W"
      : rpm + " rpm CW · " + TORQUE_MN + " mN·m";
}

function frame(ts) {
  if (prevTs !== null && !still.matches) {
    const dt = Math.min((ts - prevTs) / 1000, 0.05);
    angle += dir * (rpm / 60) * 2 * Math.PI * dt;
  }
  prevTs = ts;

  if (rotorGroup) {
    // Rotate the cross-section rotor group.
    // topMatrix maps SVG x→world-x, y→world-y, so a plain SVG rotate() works.
    const deg = (angle * 180 / Math.PI) % 360;
    rotorGroup.setAttribute("transform", "rotate(" + deg.toFixed(2) + ")");
  }

  // Highlight the two slots nearest the N/S poles (commutation logic).
  // N pole is at angle 0 (x>0 half). The energised coil is the one with its
  // conductors inside the N and S pole arcs respectively.
  // With 3 slots at 120° apart, one slot pair carries current at any moment.
  const normAngle = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  // Find which two slots are in the pole regions (0° and 180° ± 60°)
  for (let i = 0; i < 3; i++) {
    const slotAngle = normAngle + (i / 3) * Math.PI * 2;
    const a = ((slotAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    // Energised when slot is in N-pole region (−π/2 to +π/2) or S-pole (π/2 to 3π/2)
    // The active pair is whichever two are straddling the brushes (at ±y axis, 0° and 180°)
    const nearBrush = (a < Math.PI / 3) || (a > 5 * Math.PI / 3) ||
                      (a > 2 * Math.PI / 3 && a < 4 * Math.PI / 3);
    if (slots[i]) slots[i].classList.toggle("em-energised", nearBrush);
  }

  updateReadout();
  if (!still.matches) requestAnimationFrame(frame);
}

if (!still.matches) requestAnimationFrame(frame);
else { updateReadout(); }
`;

const html = k.pageHtml({
  title: "Motor eléctrico DC",
  theme,
  width: WIDTH,
  body: k.plateHtml({
    fig: "AN-006",
    title: "Motor eléctrico DC",
    hint: "Haz clic para invertir el giro",
    readout: "1200 rpm · 15 mN·m · 1.88 W",
    caption:
      "Motor de corriente continua con escobillas. Los magnetos permanentes N/S crean " +
      "un campo radial; la corriente en el bobinado genera una fuerza tangencial. " +
      "El conmutador invierte la corriente cada media vuelta para mantener el torque.",
    body: svg,
  }),
  script: `<style>${EM_CSS}</style>\n` + kitScript() + live,
});

const outFile = join(HERE, theme === "light" ? "electric-motor-light.html" : "electric-motor.html");
writeFileSync(outFile, html);
console.log("wrote", outFile, Math.round(html.length / 1024) + " KB");
