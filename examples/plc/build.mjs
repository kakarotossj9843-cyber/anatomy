import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as k from "../../kit/iso-kit.mjs";
import { kitScript } from "../../scripts/inline-kit.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const theme = process.argv.includes("--light") ? "light" : "dark";

const WIDTH = 720;
const HEIGHT = 460;

// World layout — 1 unit ≈ 1 mm, z up
const PLATE = { x: -195, y: -72, w: 390, d: 144, r: 10 };
const PLATE_H = 12;
const FOOT_H = 5;

const RAIL_Z = PLATE_H;
const RAIL = { x: -175, y: -20, w: 350, d: 12, r: 2 };
const RAIL_H = 8;
const MOD_Z = RAIL_Z + RAIL_H; // 20

const MOD_Y = -65; // front face of all modules
const MOD_D = 70;  // depth (front to back)
const MOD_H = 90;  // height
const MOD_TOP = MOD_Z + MOD_H; // 110

// Module x positions (all share same y/d/h)
const PSU = { x: -170, w: 40 };
const CPU = { x: -130, w: 74 };
const INP = { x:  -56, w: 54 };
const OUT = { x:   -2, w: 54 };

// Cable duct above modules
const DUCT_Z = MOD_TOP + 4;
const DUCT = { x: RAIL.x + 6, y: MOD_Y - 6, w: RAIL.w - 12, d: MOD_D + 12, r: 3 };
const DUCT_H = 18;

// Input channel count
const CH = 4;
const CH_W = (INP.w - 6) / CH; // width per channel in input/output modules

const P = k.fitProjection(
  [
    ...k.boxCorners(PLATE, -PLATE_H - FOOT_H, 0),
    [RAIL.x, MOD_Y, DUCT_Z + DUCT_H + 2],
    [RAIL.x + RAIL.w, MOD_Y + MOD_D, MOD_TOP],
  ],
  WIDTH, HEIGHT,
  { pad: 28, azimuth: 44 },
);

const at = (pt) => k.iso(pt, P);
const S = (p, s) => k.solidSvg(p, s);
const L = (d, s) => k.lineSvg(d, s);
const D = (pts, s) => k.dotsSvg(pts, s);
const byDepth = (pts) => [...pts].sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));
const planeOf = (y) => k.sideMatrix([0, y], 0, P, "left");
const onFace = (pts) => k.pathOf(pts.map(([x, z]) => at([x, MOD_Y, z])));

function plate() {
  const out = [`<path class="iso-halo" d="${k.haloOf(PLATE, -PLATE_H - FOOT_H, PLATE_H, P)}"/>`];
  for (const [fx, fy] of byDepth(k.corners(PLATE, 22))) {
    out.push(S(k.cylinder(fx, fy, 7, -PLATE_H - FOOT_H, 1.6, P, 28), { tone: "lo" }));
    out.push(S(k.cylinder(fx, fy, 5.4, -PLATE_H - FOOT_H + 1.6, FOOT_H - 1.6, P, 28), { tone: "mid" }));
  }
  out.push(S(k.slabOf(PLATE, -PLATE_H, PLATE_H, P, 8, 1.6), { tone: "mid" }));
  out.push(L(k.planOutline(k.insetPlan(PLATE, 5), 0, P), { tone: "lo" }));
  const screws = k.corners(PLATE, 12);
  out.push(L(screws.map(([sx, sy]) => k.ring(sx, sy, 2.4, 0, P, 16)).join(""), { tone: "lo" }));
  out.push(D(screws.map(([sx, sy]) => at([sx, sy, 0])), { size: 0.55 }));
  // Ruler strip on front edge
  const strip = { x: PLATE.x + 16, y: PLATE.y + PLATE.d - 14, w: PLATE.w - 32, d: 7, r: 1 };
  out.push(S(k.slabOf(strip, 0, 0.6, P, 3), { tone: "lo", crease: "none" }));
  const ticks = k.topTicks(strip.x + 4, strip.x + strip.w - 4, 4, 5, strip.y + 0.8, 0.6, [2, 3.6], P);
  out.push(L(ticks.minor, { tone: "lo" }), L(ticks.major, { tone: "mid" }));
  // Label plate on plate surface
  const lp = { x: PLATE.x + 20, y: PLATE.y + PLATE.d - 30, w: 60, d: 10, r: 1.2 };
  out.push(S(k.slabOf(lp, 0, 0.8, P, 3), { tone: "lo", crease: "none" }));
  out.push(L([48, 36].map((w, i) => k.lineOnTop([lp.x + 5, lp.y + 3 + i * 3.5], [lp.x + 5 + w, lp.y + 3 + i * 3.5], 0.8, P)).join(""), { tone: "lo", free: true }));
  return out.join("");
}

function dinRail() {
  const out = [];
  out.push(S(k.slabOf(RAIL, RAIL_Z, RAIL_H, P, 3, 0.4), { tone: "hi", crease: "lo" }));
  // Channel groove lines on rail top
  out.push(L(k.lineOnTop([RAIL.x + 12, RAIL.y + 3], [RAIL.x + RAIL.w - 12, RAIL.y + 3], RAIL_Z + RAIL_H, P), { tone: "faint" }));
  out.push(L(k.lineOnTop([RAIL.x + 12, RAIL.y + 9], [RAIL.x + RAIL.w - 12, RAIL.y + 9], RAIL_Z + RAIL_H, P), { tone: "faint" }));
  // End stops
  for (const ex of [RAIL.x, RAIL.x + RAIL.w - 8]) {
    const stop = { x: ex, y: RAIL.y - 5, w: 8, d: RAIL.d + 10, r: 1.2 };
    out.push(S(k.slabOf(stop, RAIL_Z, RAIL_H + 10, P, 2, 0.4), { tone: "mid" }));
    out.push(D([at([ex + 4, RAIL.y + RAIL.d / 2, RAIL_Z + RAIL_H + 10])], { size: 0.5 }));
  }
  return out.join("");
}

function modBox(mx, mw, zBot = MOD_Z, h = MOD_H, tone = "mid") {
  const plan = { x: mx, y: MOD_Y, w: mw, d: MOD_D, r: 3 };
  const out = [];
  out.push(S(k.slabOf(plan, zBot, h, P, 4, 0.6), { tone }));
  // Top cap inset line
  out.push(L(k.planOutline(k.insetPlan(plan, 2.5), zBot + h, P, 4), { tone: "faint" }));
  // DIN rail clip tab at base
  const clip = { x: mx + 8, y: MOD_Y + 12, w: mw - 16, d: 4, r: 1 };
  out.push(S(k.slabOf(clip, zBot - 4, 6, P, 2, 0.4), { tone: "lo" }));
  // Module connector socket visible on bottom-front
  const sock = { x: mx + mw / 2 - 10, y: MOD_Y, w: 20, d: 8, r: 1 };
  out.push(S(k.slabOf(sock, zBot, 4, P, 2, 0.3), { tone: "lo" }));
  // Side seam
  out.push(L(k.sideSeam({ x: mx, y: MOD_Y, w: mw, d: MOD_D, r: 3 }, zBot + 14, P, 4), { tone: "faint" }));
  return out.join("");
}

// Cylinder LED indicator at world x, z on the MOD_Y face
function led(x, z, className = "") {
  const out = [];
  out.push(S(k.cylinder(x, MOD_Y, 2.4, z, 3, P, 16), { tone: "lo", className: `plc-led ${className}` }));
  out.push(S(k.cylinder(x, MOD_Y, 1.5, z + 3, 1, P, 12), { tone: "hi", crease: "none" }));
  return out.join("");
}

// Small screw terminal block at x, z on MOD_Y face, n channels wide
function terminals(x, z, n) {
  const BW = CH_W - 2; // block width per channel
  const out = [];
  for (let i = 0; i < n; i++) {
    const bx = x + i * CH_W;
    const bplan = { x: bx, y: MOD_Y, w: BW, d: 15, r: 1 };
    out.push(S(k.slabOf(bplan, z, 14, P, 2, 0.4), { tone: "lo" }));
    // Two screws on top per terminal
    for (const sx of [bx + 3, bx + BW - 3]) {
      out.push(L(k.ring(sx, MOD_Y + 5, 2.2, z + 14, P, 12), { tone: "lo" }));
      out.push(D([at([sx, MOD_Y + 5, z + 14])], { size: 0.5 }));
    }
    // Wire entry slot on front face
    out.push(`<g transform="${planeOf(MOD_Y)}"><path class="iso-line" data-tone="faint" d="M${bx + 2} ${-(z + 2)} V${-(z + 7)} M${bx + BW - 2} ${-(z + 2)} V${-(z + 7)}"/></g>`);
  }
  // Channel separator grooves on top
  for (let i = 1; i < n; i++) {
    const sx = x + i * CH_W - 1;
    out.push(L(k.lineOnTop([sx, MOD_Y + 2], [sx, MOD_Y + 13], z + 14, P), { tone: "faint" }));
  }
  return out.join("");
}

// Label plate on front face
function labelPlate(mx, mw, text) {
  const lx = mx + 4;
  const lw = mw - 8;
  const lz0 = MOD_TOP - 18;
  const lz1 = MOD_TOP - 6;
  return `<g transform="${planeOf(MOD_Y)}">` +
    `<path class="plc-label-bg" d="M${lx} ${-lz1} H${lx + lw} V${-lz0} H${lx} Z"/>` +
    `<text class="plc-label" x="${lx + lw / 2}" y="${-(lz0 + 4)}" font-size="4" text-anchor="middle">${text}</text>` +
    `</g>`;
}

// ── PSU Module ──────────────────────────────────────────────────────────────
function psuModule() {
  const { x: mx, w: mw } = PSU;
  const out = [modBox(mx, mw)];
  out.push(labelPlate(mx, mw, "POWER 24V"));
  // Status LED (green when on — always on in figure)
  out.push(led(mx + mw / 2, MOD_TOP - 30, "plc-pwr-led plc-on"));
  // Input terminals (L / N / PE, top section)
  const tplan = { x: mx + 2, y: MOD_Y, w: mw - 4, d: 14, r: 1 };
  out.push(S(k.slabOf(tplan, MOD_Z + 20, 16, P, 2, 0.4), { tone: "lo" }));
  for (const [sx, label] of [[mx + 7, "L"], [mx + mw / 2, "N"], [mx + mw - 7, "PE"]]) {
    out.push(L(k.ring(sx, MOD_Y + 6, 2.4, MOD_Z + 36, P, 12), { tone: "lo" }));
    out.push(D([at([sx, MOD_Y + 6, MOD_Z + 36])], { size: 0.55 }));
  }
  // Output terminals (+24V / 0V, below input)
  const oplan = { x: mx + 4, y: MOD_Y, w: mw - 8, d: 12, r: 1 };
  out.push(S(k.slabOf(oplan, MOD_Z + 4, 14, P, 2, 0.4), { tone: "lo" }));
  for (const sx of [mx + 10, mx + mw - 10]) {
    out.push(L(k.ring(sx, MOD_Y + 5, 2.2, MOD_Z + 18, P, 12), { tone: "lo" }));
    out.push(D([at([sx, MOD_Y + 5, MOD_Z + 18])], { size: 0.5 }));
  }
  // Fuse indicator dot
  out.push(S(k.cylinder(mx + mw / 2, MOD_Y, 3.5, MOD_TOP - 50, 4, P, 16), { tone: "mid" }));
  out.push(D([at([mx + mw / 2, MOD_Y, MOD_TOP - 46])], { size: 0.6 }));
  return out.join("");
}

// ── CPU Module ──────────────────────────────────────────────────────────────
// Ladder logic rungs drawn in the CPU display window.
// Rung 0: [I0]--[I1]--( Q0 )   (AND)
// Rung 1: [I2]---------( Q1 )
// Rung 2: [I3]---------( Q2 )
function cpuModule() {
  const { x: mx, w: mw } = CPU;
  const out = [modBox(mx, mw)];
  out.push(labelPlate(mx, mw, "CPU 314"));

  // Status LEDs: RUN(green), STOP(yellow), ERR(red)
  const ledz = MOD_TOP - 32;
  out.push(led(mx + 10, ledz, "plc-run-led plc-on"));
  out.push(led(mx + 20, ledz, "plc-stop-led"));
  out.push(led(mx + 30, ledz, "plc-err-led"));

  // Ethernet port cutout
  const ethx = mx + mw - 20;
  const ethplan = { x: ethx, y: MOD_Y, w: 16, d: 10, r: 2 };
  out.push(S(k.slabOf(ethplan, MOD_TOP - 55, 12, P, 3, 0.4), { tone: "lo" }));
  // RJ45 port slots (front face)
  out.push(`<g transform="${planeOf(MOD_Y)}">` +
    `<path class="iso-line" data-tone="faint" d="M${ethx + 3} ${-(MOD_TOP - 55)} H${ethx + 13}"/>` +
    `<path class="iso-line" data-tone="faint" d="M${ethx + 3} ${-(MOD_TOP - 44)} H${ethx + 13}"/>` +
    `</g>`);
  // Green Ethernet activity LED
  out.push(led(ethx - 4, MOD_TOP - 50, "plc-eth-led"));

  // Mode key switch (small cylinder)
  out.push(S(k.cylinder(mx + 42, MOD_Y, 3, MOD_TOP - 55, 5, P, 16), { tone: "mid" }));
  out.push(D([at([mx + 42, MOD_Y, MOD_TOP - 50])], { size: 0.55 }));
  out.push(L(k.ring(mx + 42, MOD_Y, 3, MOD_TOP - 50, P, 16), { tone: "lo" }));

  // Battery cover (small recessed rectangle)
  const bc = { x: mx + 48, y: MOD_Y, w: 16, d: 12, r: 2 };
  out.push(S(k.slabOf(bc, MOD_TOP - 55, 4, P, 2, 0.3), { tone: "lo" }));
  out.push(D([at([bc.x + 8, MOD_Y + 5, MOD_TOP - 51])], { size: 0.5, tone: "lo" }));

  // ── Ladder Logic Display ───────────────────────────────────────────────
  // The display window is a recessed glass panel showing 3 ladder rungs.
  const DX0 = mx + 5;        // display left edge (world x)
  const DX1 = mx + mw - 5;   // display right edge (world x)
  const DZ0 = MOD_Z + 8;     // display bottom z
  const DZ1 = MOD_TOP - 65;  // display top z
  const DW = DX1 - DX0;      // display width ≈ 64
  const DH = DZ1 - DZ0;      // display height ≈ 37

  // Display bezel (raised border)
  const dispPlan = { x: DX0 - 2, y: MOD_Y, w: DW + 4, d: 8, r: 2 };
  out.push(S(k.slabOf(dispPlan, DZ0 - 2, DH + 6, P, 3, 0.4), { tone: "lo" }));

  // Display glass face (dark background)
  out.push(`<g transform="${planeOf(MOD_Y)}">`);
  out.push(`<path class="plc-disp-bg" d="M${DX0} ${-DZ1} H${DX1} V${-DZ0} H${DX0} Z"/>`);

  // Power rails (left and right vertical lines)
  const RL = DX0 + 2;   // left rail x in plane
  const RR = DX1 - 2;   // right rail x in plane
  out.push(`<path class="plc-rail" d="M${RL} ${-DZ0} V${-DZ1} M${RR} ${-DZ0} V${-DZ1}"/>`);

  // Three rungs at different z levels
  const rungZs = [DZ0 + DH * 0.75, DZ0 + DH * 0.47, DZ0 + DH * 0.19];

  // Rung 0: [I0]---[I1]---( Q0 )
  const rz0 = rungZs[0];
  const c0x = RL + (RR - RL) * 0.22;  // contact I0.0 center x
  const c1x = RL + (RR - RL) * 0.47;  // contact I0.1 center x
  const q0x = RL + (RR - RL) * 0.73;  // coil Q0 center x
  // Horizontal rung segments (between elements)
  out.push(`<path class="plc-rung" data-rung="0a" d="M${RL} ${-rz0} H${c0x - 3}"/>`);
  out.push(`<path class="plc-rung" data-rung="0b" data-contact="0" d="M${c0x + 3} ${-rz0} H${c1x - 3}"/>`);
  out.push(`<path class="plc-rung" data-rung="0c" data-contact="1" d="M${c1x + 3} ${-rz0} H${q0x - 5}"/>`);
  out.push(`<path class="plc-rung" data-rung="0d" data-coil="0" d="M${q0x + 5} ${-rz0} H${RR}"/>`);
  // Contact I0.0 symbol: two vertical bars
  out.push(`<path class="plc-contact" data-contact="0" d="M${c0x - 3} ${-rz0 - 4} V${-rz0 + 4} M${c0x + 3} ${-rz0 - 4} V${-rz0 + 4}"/>`);
  // Contact I0.1 symbol
  out.push(`<path class="plc-contact" data-contact="1" d="M${c1x - 3} ${-rz0 - 4} V${-rz0 + 4} M${c1x + 3} ${-rz0 - 4} V${-rz0 + 4}"/>`);
  // Coil Q0 symbol: circle
  out.push(`<circle class="plc-coil" data-coil="0" cx="${q0x}" cy="${-rz0}" r="4.5"/>`);
  // Contact labels
  out.push(`<text class="plc-rung-label" x="${c0x}" y="${-(rz0 + 6)}" text-anchor="middle" font-size="2.8">I0</text>`);
  out.push(`<text class="plc-rung-label" x="${c1x}" y="${-(rz0 + 6)}" text-anchor="middle" font-size="2.8">I1</text>`);
  out.push(`<text class="plc-rung-label" x="${q0x}" y="${-(rz0 + 6.5)}" text-anchor="middle" font-size="2.8">Q0</text>`);

  // Rung 1: [I2]---( Q1 )
  const rz1 = rungZs[1];
  const c2x = RL + (RR - RL) * 0.28;
  const q1x = RL + (RR - RL) * 0.73;
  out.push(`<path class="plc-rung" data-rung="1a" d="M${RL} ${-rz1} H${c2x - 3}"/>`);
  out.push(`<path class="plc-rung" data-rung="1b" data-contact="2" d="M${c2x + 3} ${-rz1} H${q1x - 5}"/>`);
  out.push(`<path class="plc-rung" data-rung="1c" data-coil="1" d="M${q1x + 5} ${-rz1} H${RR}"/>`);
  out.push(`<path class="plc-contact" data-contact="2" d="M${c2x - 3} ${-rz1 - 4} V${-rz1 + 4} M${c2x + 3} ${-rz1 - 4} V${-rz1 + 4}"/>`);
  out.push(`<circle class="plc-coil" data-coil="1" cx="${q1x}" cy="${-rz1}" r="4.5"/>`);
  out.push(`<text class="plc-rung-label" x="${c2x}" y="${-(rz1 + 6)}" text-anchor="middle" font-size="2.8">I2</text>`);
  out.push(`<text class="plc-rung-label" x="${q1x}" y="${-(rz1 + 6.5)}" text-anchor="middle" font-size="2.8">Q1</text>`);

  // Rung 2: [I3]---( Q2 )
  const rz2 = rungZs[2];
  const c3x = RL + (RR - RL) * 0.28;
  const q2x = RL + (RR - RL) * 0.73;
  out.push(`<path class="plc-rung" data-rung="2a" d="M${RL} ${-rz2} H${c3x - 3}"/>`);
  out.push(`<path class="plc-rung" data-rung="2b" data-contact="3" d="M${c3x + 3} ${-rz2} H${q2x - 5}"/>`);
  out.push(`<path class="plc-rung" data-rung="2c" data-coil="2" d="M${q2x + 5} ${-rz2} H${RR}"/>`);
  out.push(`<path class="plc-contact" data-contact="3" d="M${c3x - 3} ${-rz2 - 4} V${-rz2 + 4} M${c3x + 3} ${-rz2 - 4} V${-rz2 + 4}"/>`);
  out.push(`<circle class="plc-coil" data-coil="2" cx="${q2x}" cy="${-rz2}" r="4.5"/>`);
  out.push(`<text class="plc-rung-label" x="${c3x}" y="${-(rz2 + 6)}" text-anchor="middle" font-size="2.8">I3</text>`);
  out.push(`<text class="plc-rung-label" x="${q2x}" y="${-(rz2 + 6.5)}" text-anchor="middle" font-size="2.8">Q2</text>`);

  out.push(`</g>`); // end planeOf

  return out.join("");
}

// ── Input Module ────────────────────────────────────────────────────────────
function inputModule() {
  const { x: mx, w: mw } = INP;
  const out = [modBox(mx, mw)];
  out.push(labelPlate(mx, mw, "INPUTS"));
  // 4 input channel terminal blocks stacked vertically
  out.push(terminals(mx + 3, MOD_Z + 4, CH));
  // 4 green LEDs (one per channel), spaced across module face
  for (let i = 0; i < CH; i++) {
    const lx = mx + 3 + i * CH_W + CH_W / 2;
    out.push(led(lx, MOD_Z + 25, `plc-iled" data-iled="${i}`));
  }
  // Channel number labels on face
  out.push(`<g transform="${planeOf(MOD_Y)}">`);
  for (let i = 0; i < CH; i++) {
    const lx = mx + 3 + i * CH_W + CH_W / 2;
    out.push(`<text class="plc-ch-label" x="${lx}" y="${-(MOD_Z + 32)}" text-anchor="middle" font-size="2.8">I${i}</text>`);
  }
  out.push(`</g>`);
  // Click target overlay per channel (invisible rect)
  out.push(`<g transform="${planeOf(MOD_Y)}">`);
  for (let i = 0; i < CH; i++) {
    const lx = mx + 3 + i * CH_W;
    out.push(`<rect class="plc-ch-btn" data-ch="${i}" x="${lx}" y="${-(MOD_Z + 40)}" width="${CH_W}" height="20" fill="none" style="cursor:pointer"/>`);
  }
  out.push(`</g>`);
  // Input common bus bar
  const bus = { x: mx + 2, y: MOD_Y + 15, w: mw - 4, d: 4, r: 1 };
  out.push(S(k.slabOf(bus, MOD_Z + 20, 2, P, 2), { tone: "lo", crease: "none" }));
  return out.join("");
}

// ── Output Module ───────────────────────────────────────────────────────────
function outputModule() {
  const { x: mx, w: mw } = OUT;
  const out = [modBox(mx, mw)];
  out.push(labelPlate(mx, mw, "OUTPUTS"));
  // 4 output channel terminal blocks
  out.push(terminals(mx + 3, MOD_Z + 4, CH));
  // 4 amber LEDs (one per channel)
  for (let i = 0; i < CH; i++) {
    const lx = mx + 3 + i * CH_W + CH_W / 2;
    out.push(led(lx, MOD_Z + 25, `plc-qled" data-qled="${i}`));
  }
  // Channel labels
  out.push(`<g transform="${planeOf(MOD_Y)}">`);
  for (let i = 0; i < CH; i++) {
    const lx = mx + 3 + i * CH_W + CH_W / 2;
    out.push(`<text class="plc-ch-label" x="${lx}" y="${-(MOD_Z + 32)}" text-anchor="middle" font-size="2.8">Q${i}</text>`);
  }
  out.push(`</g>`);
  // Output relay housing (visible side, relay coil stubs)
  for (let i = 0; i < 3; i++) {
    const rx = mx + 5 + i * 16;
    out.push(S(k.cylinder(rx, MOD_Y + 30, 4, MOD_Z + 55, 8, P, 16), { tone: "lo" }));
    out.push(L(k.sideArc(rx, MOD_Y + 30, 4, MOD_Z + 60, P, 10), { tone: "faint" }));
  }
  return out.join("");
}

// ── Cable Duct ──────────────────────────────────────────────────────────────
function cableDuct() {
  const out = [];
  out.push(S(k.slabOf(DUCT, DUCT_Z, DUCT_H, P, 4, 0.5), { tone: "mid" }));
  // Duct cover slots (front face, ventilation grid)
  out.push(`<g transform="${planeOf(DUCT.y)}">`);
  for (let sx = DUCT.x + 10; sx < DUCT.x + DUCT.w - 10; sx += 7) {
    out.push(`<path class="iso-line" data-tone="faint" d="M${sx} ${-(DUCT_Z + 3)} V${-(DUCT_Z + DUCT_H - 3)}"/>`);
  }
  out.push(`</g>`);
  // Duct top channel lines
  out.push(L(k.lineOnTop([DUCT.x + 6, DUCT.y + 3], [DUCT.x + DUCT.w - 6, DUCT.y + 3], DUCT_Z + DUCT_H, P), { tone: "faint" }));
  out.push(L(k.lineOnTop([DUCT.x + 6, DUCT.y + DUCT.d - 3], [DUCT.x + DUCT.w - 6, DUCT.y + DUCT.d - 3], DUCT_Z + DUCT_H, P), { tone: "faint" }));
  // Some wires visible inside duct (through slots)
  for (let i = 0; i < 6; i++) {
    const wx = DUCT.x + 20 + i * 40;
    out.push(S(k.cylinder(wx, DUCT.y + DUCT.d / 2, 1.2, DUCT_Z + 4, DUCT_H - 6, P, 10), { tone: "lo", crease: "none" }));
  }
  return out.join("");
}

// ── Custom CSS ──────────────────────────────────────────────────────────────
const PLC_CSS = `
/* Display background */
.plc-disp-bg { fill: var(--anatomy-shade-0); }
/* Power rails */
.plc-rail { stroke: var(--anatomy-mid); stroke-width: 1; fill: none; }
/* Ladder rung lines (default: dim) */
.plc-rung { stroke: var(--anatomy-faint); stroke-width: 0.9; fill: none; transition: stroke .15s; }
/* Contact bars */
.plc-contact { stroke: var(--anatomy-lo); stroke-width: 1; fill: none; transition: stroke .15s; }
/* Coil circles */
.plc-coil { stroke: var(--anatomy-lo); stroke-width: 1; fill: none; transition: stroke .15s; }
/* Labels inside display */
.plc-rung-label { fill: var(--anatomy-faint); font-family: var(--anatomy-mono); }
.plc-ch-label { fill: var(--anatomy-mid); font-family: var(--anatomy-mono); }
/* Module label plate */
.plc-label-bg { fill: var(--anatomy-shade-1); }
.plc-label { fill: var(--anatomy-mid); font-family: var(--anatomy-mono); }
/* Input LEDs: green when active */
.plc-iled > .iso-fill { fill: var(--anatomy-lo) !important; }
.plc-iled > .iso-top  { fill: var(--anatomy-lo) !important; }
.plc-iled.plc-on > .iso-fill { fill: var(--anatomy-green) !important; }
.plc-iled.plc-on > .iso-top  { fill: var(--anatomy-green) !important; opacity: .7; }
/* Output LEDs: amber when active */
.plc-qled > .iso-fill { fill: var(--anatomy-lo) !important; }
.plc-qled > .iso-top  { fill: var(--anatomy-lo) !important; }
.plc-qled.plc-on > .iso-fill { fill: var(--anatomy-red) !important; }
.plc-qled.plc-on > .iso-top  { fill: var(--anatomy-red) !important; opacity: .7; }
/* Always-on LEDs (PSU power, run mode) */
.plc-pwr-led.plc-on > .iso-fill,
.plc-run-led.plc-on > .iso-fill { fill: var(--anatomy-green) !important; }
.plc-pwr-led.plc-on > .iso-top,
.plc-run-led.plc-on > .iso-top  { fill: var(--anatomy-green) !important; opacity: .7; }
/* Active contact wires */
[data-contact].plc-on { stroke: var(--anatomy-green); }
/* Active rungs */
[data-rung].plc-on { stroke: var(--anatomy-green); }
/* Active coils */
[data-coil].plc-on { stroke: var(--anatomy-red); }
/* Channel click buttons */
.plc-ch-btn { pointer-events: all; }
`;

// ── Assemble SVG ─────────────────────────────────────────────────────────────
const svg = k.figureSvg({
  width: WIDTH,
  height: HEIGHT,
  label:
    "An isometric PLC (Programmable Logic Controller) panel on a mounting plate. " +
    "From left to right: a 24 V power supply module, a CPU module with a ladder-logic display window, " +
    "a 4-channel input module with green indicators, and a 4-channel output module with amber indicators. " +
    "Click an input channel to toggle it; the ladder rungs in the CPU display light up to show how the program evaluates.",
  body: [
    plate(),
    dinRail(),
    psuModule(),
    cpuModule(),
    inputModule(),
    outputModule(),
    cableDuct(),
  ],
});

// ── Live JavaScript ───────────────────────────────────────────────────────────
const live = `
const inputs = [false, false, false, false];
const CH = ${CH};

function outputs() {
  return [
    inputs[0] && inputs[1],  // Q0: I0 AND I1
    inputs[2],               // Q1: I2
    inputs[3],               // Q2: I3
    false,                   // Q3: unused
  ];
}

const svg = document.querySelector(".iso-stage svg");
const readout = document.querySelector("[data-readout]");

function update() {
  const outs = outputs();
  // Input LEDs
  for (let i = 0; i < CH; i++) {
    const led = svg.querySelector(".plc-iled[data-iled='" + i + "']");
    if (led) { if (inputs[i]) led.classList.add("plc-on"); else led.classList.remove("plc-on"); }
  }
  // Output LEDs
  for (let i = 0; i < CH; i++) {
    const led = svg.querySelector(".plc-qled[data-qled='" + i + "']");
    if (led) { if (outs[i]) led.classList.add("plc-on"); else led.classList.remove("plc-on"); }
  }
  // Contacts in display (each contact belongs to one input)
  svg.querySelectorAll("[data-contact]").forEach(el => {
    const ci = parseInt(el.dataset.contact);
    if (inputs[ci]) el.classList.add("plc-on"); else el.classList.remove("plc-on");
  });
  // Coils in display
  svg.querySelectorAll("[data-coil]").forEach(el => {
    const qi = parseInt(el.dataset.coil);
    if (outs[qi]) el.classList.add("plc-on"); else el.classList.remove("plc-on");
  });
  // Rung segments: data-rung="0a" etc means rung 0
  svg.querySelectorAll("[data-rung]").forEach(el => {
    const id = el.dataset.rung;
    const ri = parseInt(id);  // rung index from first char
    // A rung segment is lit if all contacts before it are closed
    // 0a: always lit (from left rail to first contact)
    // 0b: lit if I0 on
    // 0c: lit if I0 AND I1 on
    // 0d: lit if Q0 is on
    let on = false;
    if (id === "0a") on = true;
    else if (id === "0b") on = inputs[0];
    else if (id === "0c") on = inputs[0] && inputs[1];
    else if (id === "0d") on = outs[0];
    else if (id === "1a") on = true;
    else if (id === "1b") on = inputs[2];
    else if (id === "1c") on = outs[1];
    else if (id === "2a") on = true;
    else if (id === "2b") on = inputs[3];
    else if (id === "2c") on = outs[2];
    if (on) el.classList.add("plc-on"); else el.classList.remove("plc-on");
  });
  // Update readout
  const iStr = inputs.map(v => v ? "1" : "0").join("");
  const qStr = outs.slice(0, 3).map(v => v ? "1" : "0").join("");
  readout.textContent = "I: " + iStr + "  ·  Q: " + qStr + "  ·  scan 2.1 ms";
}

// Channel click handlers
svg.querySelectorAll(".plc-ch-btn").forEach(btn => {
  btn.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    const ch = parseInt(btn.dataset.ch);
    if (ch >= 0 && ch < CH) { inputs[ch] = !inputs[ch]; update(); }
  });
});

update();
`;

// ── Page HTML ──────────────────────────────────────────────────────────────
const body = k.plateHtml({
  fig: "Fig 1",
  title: "PLC — Programmable Logic Controller",
  hint: "Click an input channel to toggle it",
  readout: "I: 0000  ·  Q: 000  ·  scan 2.1 ms",
  keys: [
    { mark: "lit",    label: "CPU display: ladder logic rungs — contacts light when inputs are active, coils when output fires" },
    { mark: "raised", label: "Modules mounted on a 35 mm DIN rail: PSU, CPU, input block and output block" },
  ],
  caption:
    "A compact DIN-rail PLC system. The CPU executes a scan cycle: read all inputs, evaluate the ladder-logic program, write all outputs, repeat. " +
    "Rung 0 uses AND logic (I0 AND I1 → Q0); rungs 1 and 2 are direct contacts (I2 → Q1, I3 → Q2). " +
    "Active contacts glow green in the display; energised coils glow amber.",
  body: `<div class="iso-stage" tabindex="0">${svg}</div>`,
});

const filename = theme === "light" ? "plc-light.html" : "plc.html";
writeFileSync(
  join(HERE, filename),
  k.pageHtml({
    title: "PLC — Programmable Logic Controller",
    theme,
    body,
    script: `<style>${PLC_CSS}</style>` + "\n" + kitScript() + live,
    width: WIDTH,
  }),
);
console.log("wrote", filename);
