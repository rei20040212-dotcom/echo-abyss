(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(root.EchoIso);
  } else {
    root.EchoColonyAssets = factory(root.EchoIso);
  }
}(typeof self !== 'undefined' ? self : this, function (EchoIso) {
  'use strict';

  // Deterministic PRNG for consistent organic weathering, cracks, rubble & foliage
  function makeRng(seed) {
    let s = (seed | 0) || 1337;
    return function () {
      s = (s * 1664525 + 1013904223) | 0;
      return ((s >>> 0) / 4294967296);
    };
  }

  function hexToRgb(hex) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.replace(/(.)/g, '$1$1') : h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function shadeHex(hex, delta) {
    const [r, g, b] = hexToRgb(hex);
    const cl = (v) => Math.max(0, Math.min(255, Math.round(v + delta)));
    return `rgb(${cl(r)},${cl(g)},${cl(b)})`;
  }

  function poly(g, pts, fill, stroke = null, lw = 1) {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
    if (fill) {
      g.fillStyle = fill;
      g.fill();
    }
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = lw;
      g.stroke();
    }
  }

  function line(g, x0, y0, x1, y1, col, lw = 1) {
    g.strokeStyle = col;
    g.lineWidth = lw;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
  }

  // Creates an offscreen sprite canvas and adds crisp 1px pixel-art outline around opaque edges
  function makeOutlinedSprite(w, h, scale, drawFn, outlineCol = '#0d0e13') {
    const c = document.createElement('canvas');
    c.width = w * scale;
    c.height = h * scale;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.save();
    g.scale(scale, scale);
    drawFn(g, w, h);
    g.restore();

    if (outlineCol && c.width > 0 && c.height > 0) {
      const img = g.getImageData(0, 0, c.width, c.height);
      const d = img.data;
      const cw = c.width;
      const ch = c.height;
      const [or, og, ob] = hexToRgb(outlineCol);
      const mark = new Uint8Array(cw * ch);
      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
          const idx = (y * cw + x) * 4;
          if (d[idx + 3] > 28) continue;
          const hasOpaqueNeighbor =
            (x > 0 && d[idx - 4 + 3] > 110) ||
            (x < cw - 1 && d[idx + 4 + 3] > 110) ||
            (y > 0 && d[idx - cw * 4 + 3] > 110) ||
            (y < ch - 1 && d[idx + cw * 4 + 3] > 110);
          if (hasOpaqueNeighbor) mark[y * cw + x] = 1;
        }
      }
      for (let p = 0; p < mark.length; p++) {
        if (!mark[p]) continue;
        const idx = p * 4;
        d[idx] = or;
        d[idx + 1] = og;
        d[idx + 2] = ob;
        d[idx + 3] = 245;
      }
      g.putImageData(img, 0, 0);
    }
    return c;
  }

  // Local 2:1 isometric helper relative to an arbitrary origin (ox, oy) inside a sprite canvas
  function isoLocal(wx, wy, wz, ox, oy) {
    return [ox + (wx - wy), oy + (wx + wy) * 0.5 - wz];
  }

  // Draws textured multi-material isometric wall polygon with bricks/corrugation/cracks/moss/rust
  function drawTexturedFace(g, pts, opts) {
    const { baseCol, style = 'concrete', seed = 1, side = 'L', mossBottom = true, rustTop = true } = opts;
    const rng = makeRng(seed);
    g.save();
    poly(g, pts, baseCol);
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
    g.clip();

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of pts) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }

    const slope = side === 'L' ? 0.5 : -0.5;

    if (style === 'corrugated') {
      for (let x = minX; x < maxX; x += 3.5) {
        g.fillStyle = (Math.floor(x) & 1) ? 'rgba(0,0,0,0.22)' : 'rgba(255,245,230,0.08)';
        g.fillRect(x, minY, 1.5, maxY - minY);
      }
    } else if (style === 'plank') {
      for (let y = minY - 40; y < maxY + 40; y += 5) {
        line(g, minX, y, maxX, y + (maxX - minX) * slope, 'rgba(14,10,8,0.36)', 1);
        line(g, minX, y + 1, maxX, y + 1 + (maxX - minX) * slope, 'rgba(255,230,195,0.07)', 0.7);
      }
    } else if (style === 'brick') {
      for (let y = minY - 40; y < maxY + 40; y += 4.5) {
        line(g, minX, y, maxX, y + (maxX - minX) * slope, 'rgba(18,12,10,0.34)', 0.8);
        const rowShift = ((Math.round(y / 4.5)) & 1) * 4;
        for (let x = minX + rowShift; x < maxX; x += 8) {
          const by = y + (x - minX) * slope;
          if (rng() < 0.35) {
            g.fillStyle = rng() < 0.5 ? 'rgba(92,46,34,0.35)' : 'rgba(42,26,22,0.25)';
            g.fillRect(x, by, 6, 3.5);
          }
          line(g, x, by, x, by + 4.5, 'rgba(18,12,10,0.26)', 0.7);
        }
      }
    } else {
      // Cracked concrete / weathered plaster with exposed brick wounds & grit speckles
      for (let y = minY - 30; y < maxY + 30; y += 11) {
        line(g, minX, y, maxX, y + (maxX - minX) * slope, 'rgba(12,13,16,0.22)', 0.8);
      }
      // 2-3 exposed brickwork/rebar wounds where plaster flaked off
      const patches = 1 + Math.floor(rng() * 3);
      for (let p = 0; p < patches; p++) {
        const px = minX + 6 + rng() * Math.max(8, maxX - minX - 18);
        const py = minY + 8 + rng() * Math.max(8, maxY - minY - 22);
        const pw = 8 + rng() * 10;
        const ph = 6 + rng() * 8;
        g.fillStyle = '#5e362b';
        g.fillRect(px, py, pw, ph);
        g.fillStyle = '#3b211a';
        for (let yy = py + 2; yy < py + ph; yy += 3) {
          g.fillRect(px, yy, pw, 0.8);
        }
        g.fillStyle = 'rgba(220,210,195,0.14)';
        g.fillRect(px - 1, py - 1, pw + 2, 1);
      }
    }

    // Structural cracks
    const crackN = 2 + Math.floor(rng() * 3);
    g.strokeStyle = 'rgba(12, 12, 15, 0.58)';
    g.lineWidth = 1;
    for (let c = 0; c < crackN; c++) {
      let cx = minX + 4 + rng() * Math.max(4, maxX - minX - 10);
      let cy = minY + 6 + rng() * Math.max(6, maxY - minY - 14);
      g.beginPath();
      g.moveTo(cx, cy);
      for (let s = 0; s < 3; s++) {
        cx += (rng() - 0.35) * 8;
        cy += 4 + rng() * 6;
        g.lineTo(cx, cy);
      }
      g.stroke();
    }

    // Rust drip streaks from upper edge / windows
    if (rustTop) {
      const drips = 2 + Math.floor(rng() * 4);
      for (let d = 0; d < drips; d++) {
        const dx = minX + 4 + rng() * Math.max(4, maxX - minX - 8);
        const dh = 8 + rng() * 16;
        const dy = minY + (dx - minX) * (side === 'L' ? 0.5 : -0.5) + (side === 'R' ? (maxX - minX) * 0.5 : 0);
        g.fillStyle = 'rgba(108, 50, 30, 0.42)';
        g.fillRect(dx, Math.max(minY, dy - 6), 2.5, dh);
      }
    }

    // Soot / eave shadow band along top edge
    g.fillStyle = 'rgba(10, 12, 16, 0.34)';
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    g.lineTo(pts[1][0], pts[1][1]);
    g.lineTo(pts[1][0], pts[1][1] + 7);
    g.lineTo(pts[0][0], pts[0][1] + 7);
    g.closePath();
    g.fill();

    // Damp & moss grime creeping up bottom edge
    if (mossBottom) {
      g.fillStyle = 'rgba(18, 22, 20, 0.44)';
      g.beginPath();
      g.moveTo(pts[3][0], pts[3][1] - 9);
      g.lineTo(pts[2][0], pts[2][1] - 9);
      g.lineTo(pts[2][0], pts[2][1]);
      g.lineTo(pts[3][0], pts[3][1]);
      g.closePath();
      g.fill();
      for (let mx = minX; mx < maxX; mx += 5) {
        if (rng() < 0.55) {
          const my = maxY - 4 - rng() * 5;
          g.fillStyle = rng() < 0.5 ? '#354a30' : '#4a633f';
          g.fillRect(mx, my, 4 + rng() * 3, 4);
        }
      }
    }

    // Grime speckle pass
    for (let s = 0; s < 16; s++) {
      g.fillStyle = rng() < 0.5 ? 'rgba(0,0,0,0.18)' : 'rgba(235,225,210,0.07)';
      g.fillRect(minX + rng() * (maxX - minX), minY + rng() * (maxY - minY), 2, 1.5);
    }
    g.restore();
  }

  // Draws an isometric prism with textured faces directly onto sprite canvas
  function drawPrism(g, ox, oy, x, y, z, dx, dy, dz, cfg) {
    const p = (wx, wy, wz) => isoLocal(wx, wy, wz, ox, oy);
    const tN = p(x, y, z + dz);
    const tE = p(x + dx, y, z + dz);
    const tS = p(x + dx, y + dy, z + dz);
    const tW = p(x, y + dy, z + dz);
    if (dz > 0) {
      const bE = p(x + dx, y, z);
      const bS = p(x + dx, y + dy, z);
      const bW = p(x, y + dy, z);
      drawTexturedFace(g, [tW, tS, bS, bW], {
        baseCol: cfg.left, style: cfg.styleL || cfg.style || 'concrete',
        seed: (cfg.seed || 1) * 17 + 3, side: 'L', mossBottom: cfg.moss !== false, rustTop: cfg.rust !== false
      });
      drawTexturedFace(g, [tE, tS, bS, bE], {
        baseCol: cfg.right, style: cfg.styleR || cfg.style || 'concrete',
        seed: (cfg.seed || 1) * 31 + 7, side: 'R', mossBottom: cfg.moss !== false, rustTop: cfg.rust !== false
      });
      poly(g, [tW, tS, bS, bW], null, cfg.edge || '#131418', 1);
      poly(g, [tE, tS, bS, bE], null, cfg.edge || '#131418', 1);
    }
    poly(g, [tN, tE, tS, tW], cfg.top, cfg.topEdge || cfg.edge || '#131418', 1);
  }

  // Draws creeping vine/ivy foliage clusters at an isometric point
  function drawFoliageCluster(g, cx, cy, r, seed, colA = '#2e452b', colB = '#49663c', colC = '#6b8750') {
    const rng = makeRng(seed);
    const blobs = 5 + Math.floor(rng() * 4);
    for (let i = 0; i < blobs; i++) {
      const ang = (i / blobs) * Math.PI * 2 + rng() * 0.6;
      const dist = rng() * r * 0.62;
      const bx = Math.round(cx + Math.cos(ang) * dist);
      const by = Math.round(cy + Math.sin(ang) * dist * 0.65);
      const br = Math.max(2, Math.round(r * (0.42 + rng() * 0.35)));
      g.fillStyle = colA;
      g.beginPath(); g.arc(bx, by + 1, br, 0, Math.PI * 2); g.fill();
      g.fillStyle = colB;
      g.beginPath(); g.arc(bx - 1, by, br * 0.82, 0, Math.PI * 2); g.fill();
      if (rng() < 0.65) {
        g.fillStyle = colC;
        g.beginPath(); g.arc(bx - 1.5, by - 1, Math.max(1.5, br * 0.45), 0, Math.PI * 2); g.fill();
      }
    }
  }

  // Draws a broken / boarded / warm-lit window directly onto a left or right face
  function drawWindowOnFace(g, ox, oy, baseX, baseY, baseZ, u0, u1, z0, z1, face, mode, winCol = '#f0b354') {
    const p = (u, z) => face === 'L'
      ? isoLocal(baseX + u, baseY, baseZ + z, ox, oy)
      : isoLocal(baseX, baseY + u, baseZ + z, ox, oy);
    const f0 = p(u0 - 1, z0 - 1), f1 = p(u1 + 1, z0 - 1), f2 = p(u1 + 1, z1 + 1), f3 = p(u0 - 1, z1 + 1);
    poly(g, [f0, f1, f2, f3], '#222428', '#111215', 0.8);
    const w0 = p(u0, z0), w1 = p(u1, z0), w2 = p(u1, z1), w3 = p(u0, z1);

    if (mode === 'lit') {
      poly(g, [w0, w1, w2, w3], winCol);
      const midU = (u0 + u1) * 0.5;
      const midZ = (z0 + z1) * 0.5;
      const m0 = p(midU, z0), m1 = p(midU, z1);
      const h0 = p(u0, midZ), h1 = p(u1, midZ);
      line(g, m0[0], m0[1], m1[0], m1[1], '#2e251d', 1.4);
      line(g, h0[0], h0[1], h1[0], h1[1], '#2e251d', 1.4);
    } else if (mode === 'boarded') {
      poly(g, [w0, w1, w2, w3], '#141518');
      // Nailed skewed timber boards across opening
      const b1a = p(u0 - 1.5, z0 + 2), b1b = p(u1 + 1.5, z0 + 4.5);
      const b2a = p(u0 - 1.5, z1 - 4), b2b = p(u1 + 1.5, z1 - 1.5);
      const b3a = p(u0 + 1, z0 + 1), b3b = p(u1 - 1, z1 - 1);
      line(g, b1a[0], b1a[1], b1b[0], b1b[1], '#735135', 2.4);
      line(g, b2a[0], b2a[1], b2b[0], b2b[1], '#5c3f28', 2.4);
      line(g, b3a[0], b3a[1], b3b[0], b3b[1], '#856040', 1.8);
    } else {
      // Shattered dark glass with jagged glass shards
      poly(g, [w0, w1, w2, w3], '#12151a');
      const s0 = p(u0, z1), s1 = p(u0 + 4, z1), s2 = p(u0 + 1.5, z1 - 4);
      poly(g, [s0, s1, s2], '#4b616e');
      const s3 = p(u1, z0), s4 = p(u1 - 4, z0), s5 = p(u1 - 1.5, z0 + 4);
      poly(g, [s3, s4, s5], '#3d4f59');
    }
    // Concrete/wood sill
    const sl0 = p(u0 - 1.5, z0 - 1.5), sl1 = p(u1 + 1.5, z0 - 1.5);
    line(g, sl0[0], sl0[1], sl1[0], sl1[1], '#595c61', 2);
  }

  // Draws an external rusted metal staircase with handrails & landing against a wall
  function drawMetalStairs(g, ox, oy, x0, y0, zBot, zTop, dir = 'x', width = 10) {
    const steps = 6;
    const stepRun = dir === 'x' ? 28 : 26;
    const p = (wx, wy, wz) => isoLocal(wx, wy, wz, ox, oy);
    const colFrame = '#30343a';
    const colHi = '#5e656e';
    const colRust = '#6b3e2e';

    // Support posts
    const postTop = dir === 'x' ? p(x0 + stepRun, y0 + width, zTop) : p(x0 + width, y0 + stepRun, zTop);
    const postBot = dir === 'x' ? p(x0 + stepRun, y0 + width, zBot) : p(x0 + width, y0 + stepRun, zBot);
    line(g, postTop[0], postTop[1], postBot[0], postBot[1], colFrame, 2.5);
    line(g, postTop[0], postTop[1], postBot[0], postBot[1], colRust, 1);

    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const sz = zBot + (zTop - zBot) * t;
      const sx = dir === 'x' ? x0 + t * stepRun : x0;
      const sy = dir === 'y' ? y0 + t * stepRun : y0;
      const dx = dir === 'x' ? stepRun / steps + 1 : width;
      const dy = dir === 'y' ? stepRun / steps + 1 : width;
      const a = p(sx, sy, sz), b = p(sx + dx, sy, sz), c = p(sx + dx, sy + dy, sz), d = p(sx, sy + dy, sz);
      poly(g, [a, b, c, d], (i & 1) ? colHi : '#494f57', '#17191d', 0.8);
    }

    // Angled iron stringer & handrail
    const b0 = p(x0, y0 + (dir === 'x' ? width : 0), zBot);
    const t0 = dir === 'x' ? p(x0 + stepRun, y0 + width, zTop) : p(x0 + width, y0 + stepRun, zTop);
    line(g, b0[0], b0[1], t0[0], t0[1], colFrame, 2);
    line(g, b0[0], b0[1] - 11, t0[0], t0[1] - 11, colHi, 1.4);
    line(g, b0[0], b0[1], b0[0], b0[1] - 11, colFrame, 1.5);
    line(g, t0[0], t0[1], t0[0], t0[1] - 11, colFrame, 1.5);
  }

  // Draws a pitched/collapsed corrugated & patched roof with optional exposed rafters
  function drawPitchedOrCollapsedRoof(g, ox, oy, wx, wy, zBase, dx, dy, roofH, opts) {
    const p = (x, y, z) => isoLocal(x, y, z, ox, oy);
    const {
      roofL = '#6e3a32', roofR = '#4a2621', patchCol = '#3b4e57',
      wallR = '#4f4840', collapsedCorner = false, seed = 1
    } = opts;
    const eave = 5;
    const rN = p(wx - eave, wy - eave, zBase);
    const rE = p(wx + dx + eave, wy - eave, zBase);
    const rS = p(wx + dx + eave, wy + dy + eave, zBase);
    const rW = p(wx - eave, wy + dy + eave, zBase);
    const ridgeW = p(wx - eave, wy + dy * 0.5, zBase + roofH);
    const ridgeE = p(wx + dx + eave, wy + dy * 0.5, zBase + roofH);

    // Back roof plane
    poly(g, [rN, rE, ridgeE, ridgeW], roofR, '#131110', 1);

    if (collapsedCorner) {
      // Dark exposed attic cavity + diagonal timber/steel rafters on right third of front slope
      const splitX = wx + dx * 0.62;
      const rMidB = p(splitX, wy + dy + eave, zBase);
      const rMidT = p(splitX, wy + dy * 0.5, zBase + roofH);
      // Dark interior hole
      poly(g, [rMidB, rS, ridgeE, rMidT], '#151314', '#100e0f', 1);
      // Intact corrugated left/center slope
      poly(g, [rW, rMidB, rMidT, ridgeW], roofL, '#131110', 1);
      // Exposed diagonal rafters across the collapsed roof bay
      for (let f = 0.08; f <= 0.95; f += 0.22) {
        const bx = splitX + (wx + dx + eave - splitX) * f;
        const rb = p(bx, wy + dy + eave, zBase);
        const rt = p(bx, wy + dy * 0.5, zBase + roofH);
        line(g, rb[0], rb[1], rt[0], rt[1], '#63432b', 2.2);
        line(g, rb[0], rb[1] - 0.5, rt[0], rt[1] - 0.5, '#855c3c', 0.8);
      }
      // Broken purlin beams
      const pur1A = p(splitX, wy + dy * 0.75, zBase + roofH * 0.5);
      const pur1B = p(wx + dx + eave - 2, wy + dy * 0.75, zBase + roofH * 0.5);
      line(g, pur1A[0], pur1A[1], pur1B[0], pur1B[1], '#4d3320', 1.8);
    } else {
      poly(g, [rW, rS, ridgeE, ridgeW], roofL, '#131110', 1);
    }

    // Mismatched sheet metal repair patches bolted onto roof
    const rng = makeRng(seed + 19);
    const pStart = 0.14 + rng() * 0.24;
    const pEnd = Math.min(collapsedCorner ? 0.56 : 0.86, pStart + 0.24);
    const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const bL = lerp(rW, rS, pStart), bR = lerp(rW, rS, pEnd);
    const uL = lerp(ridgeW, ridgeE, pStart), uR = lerp(ridgeW, ridgeE, pEnd);
    poly(g, [lerp(bL, uL, 0.1), lerp(bR, uR, 0.1), lerp(bR, uR, 0.78), lerp(bL, uL, 0.78)], patchCol, '#181414', 0.9);

    // Gable wall triangle on East side
    poly(g, [rE, rS, ridgeE], wallR, '#131110', 1);

    // Corrugated metal vertical ribs
    const ribMax = collapsedCorner ? 0.60 : 0.94;
    for (let s = 0.10; s < ribMax; s += 0.11) {
      const a = lerp(rW, rS, s);
      const b = lerp(ridgeW, ridgeE, s);
      line(g, a[0], a[1], b[0], b[1], 'rgba(12,10,10,0.34)', 0.9);
    }
    // Ridge beam
    line(g, ridgeW[0], ridgeW[1], ridgeE[0], ridgeE[1], '#8f5f47', 2);
  }

  // Draws cylindrical rusted rooftop water tower on 4-legged cross-braced steel frame
  function drawRooftopWaterTower(g, ox, oy, wx, wy, wz, scale = 1) {
    const p = (x, y, z) => isoLocal(x, y, z, ox, oy);
    const r = 9 * scale;
    const legH = 11 * scale;
    const tankH = 16 * scale;
    // 4 steel support legs + X-bracing
    const corners = [[-r * 0.75, -r * 0.75], [r * 0.75, -r * 0.75], [r * 0.75, r * 0.75], [-r * 0.75, r * 0.75]];
    for (const [cx, cy] of corners) {
      const bot = p(wx + cx, wy + cy, wz);
      const top = p(wx + cx * 0.8, wy + cy * 0.8, wz + legH);
      line(g, bot[0], bot[1], top[0], top[1], '#2a2d33', 2);
    }
    const fL0 = p(wx - r * 0.75, wy + r * 0.75, wz), fL1 = p(wx + r * 0.6, wy + r * 0.6, wz + legH);
    const fR0 = p(wx + r * 0.75, wy + r * 0.75, wz), fR1 = p(wx - r * 0.6, wy + r * 0.6, wz + legH);
    line(g, fL0[0], fL0[1], fL1[0], fL1[1], '#42464d', 1);
    line(g, fR0[0], fR0[1], fR1[0], fR1[1], '#42464d', 1);

    // Cylindrical steel tank body
    const base = p(wx, wy, wz + legH);
    const top = p(wx, wy, wz + legH + tankH);
    const wPx = r * 1.45;
    const hRad = r * 0.68;
    const grad = g.createLinearGradient(base[0] - wPx, base[1], base[0] + wPx, base[1]);
    grad.addColorStop(0.0, '#6b7780');
    grad.addColorStop(0.35, '#828f99');
    grad.addColorStop(0.70, '#4d565e');
    grad.addColorStop(1.0, '#31373d');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(top[0] - wPx, top[1]);
    g.lineTo(top[0] + wPx, top[1]);
    g.lineTo(base[0] + wPx, base[1]);
    g.ellipse(base[0], base[1], wPx, hRad, 0, 0, Math.PI, false);
    g.closePath();
    g.fill();
    g.strokeStyle = '#121417'; g.lineWidth = 1; g.stroke();
    // Conical/domed rusted cap
    g.fillStyle = '#5c666e';
    g.beginPath();
    g.ellipse(top[0], top[1], wPx, hRad, 0, 0, Math.PI * 2);
    g.fill(); g.stroke();
    // Rust band & survival wheel emblem
    g.fillStyle = 'rgba(115, 55, 34, 0.58)';
    g.fillRect(top[0] - wPx + 1, top[1] + tankH * 0.4, wPx * 2 - 2, 3);
    g.strokeStyle = '#dfd0b8'; g.lineWidth = 1.2;
    g.beginPath(); g.arc(top[0] - 2, top[1] + tankH * 0.48, 3.2, 0, Math.PI * 2); g.stroke();
  }

  // =========================================================================
  // 1. ASYMMETRICAL MULTI-PART BUILDING SPRITE BAKER (cached per key)
  // =========================================================================
  const buildingCache = new Map();

  // Draws a hanging cloth banner with post-apocalyptic spoked-wheel emblem onto a face
  function drawWallBanner(g, ox, oy, baseX, baseY, baseZ, w, h, face, col) {
    const p = (u, z) => face === 'L'
      ? isoLocal(baseX + u, baseY + 0.6, baseZ + z, ox, oy)
      : isoLocal(baseX + 0.6, baseY + u, baseZ + z, ox, oy);
    const tL = p(0, h), tR = p(w, h), bR = p(w, 2), bM = p(w * 0.5, 0), bL = p(0, 2);
    poly(g, [tL, tR, bR, bM, bL], col, '#141110', 0.9);
    const rodL = p(-1.5, h), rodR = p(w + 1.5, h);
    line(g, rodL[0], rodL[1], rodR[0], rodR[1], '#735a42', 1.5);
    const ctr = p(w * 0.5, h * 0.52);
    g.strokeStyle = '#dfd0b8';
    g.lineWidth = 1;
    g.beginPath(); g.arc(ctr[0], ctr[1], 2.7, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#dfd0b8';
    g.fillRect(ctr[0] - 0.6, ctr[1] - 0.6, 1.2, 1.2);
  }

  function getBuildingSprite(cfg) {
    const lv = cfg.level !== undefined ? cfg.level : 1;
    const tier = lv >= 50 ? 5 : lv >= 35 ? 4 : lv >= 20 ? 3 : lv >= 10 ? 2 : lv >= 1 ? 1 : 0;
    const arch = cfg.archetype || cfg.id || 'filler';
    const key = `${arch}|t${tier}|dx${cfg.dx}|dy${cfg.dy}|wh${cfg.wallH}|rh${cfg.roofH}|s${cfg.seed || 0}|hl${cfg.activeHighlight ? 1 : 0}|wl${cfg.wallL || ''}|rf${cfg.roofL || ''}|bn${cfg.bannerCol || ''}`;
    const existing = buildingCache.get(key);
    if (existing) return existing;

    const dx = cfg.dx || 82;
    const dy = cfg.dy || 64;
    const effWallH = (cfg.wallH || 48) + (tier >= 5 ? 18 : tier === 4 ? 12 : tier === 3 ? 7 : tier === 2 ? 3 : 0);
    const effRoofH = (cfg.roofH || 20) + (tier >= 5 ? 7 : tier >= 4 ? 4 : 0);

    // Compute generous bounding box in logical pixels around anchor (wx, wy, wz)
    const padL = dy + 34;
    const padR = dx + 36;
    const padTop = effWallH + effRoofH + 74;
    const padBot = (dx + dy) * 0.5 + 28;
    const W = Math.ceil(padL + padR);
    const H = Math.ceil(padTop + padBot);
    const ox = Math.ceil(padL);
    const oy = Math.ceil(padTop);
    const scale = 2;

    const canvas = makeOutlinedSprite(W, H, scale, (g) => {
      const p = (wx, wy, wz) => isoLocal(wx, wy, wz, ox, oy);
      const seed = cfg.seed || 101;
      const rng = makeRng(seed);
      const edgeCol = cfg.activeHighlight ? '#f5c258' : '#121318';

      // 1) Broken Concrete Foundation Plinth + Rubble Chunks + Moss Seam
      drawPrism(g, ox, oy, -4, -4, 0, dx + 8, dy + 8, 8, {
        top: '#525559', left: '#383a3e', right: '#25272a',
        style: 'concrete', seed: seed + 1, edge: edgeCol, moss: true, rust: false
      });
      // Corner rubble & spilled bricks
      for (let ri = 0; ri < 6; ri++) {
        const rx = -2 + rng() * (dx + 4);
        const ry = dy + 3 + rng() * 5;
        const rp = p(rx, ry, 0);
        g.fillStyle = ri % 2 === 0 ? '#6e4538' : '#575a5e';
        g.fillRect(rp[0] - 2, rp[1] - 1, 4, 2.5);
      }

      if (tier === 0) {
        // Salvage Construction Site Plot (rebar posts, timber stack, tarpaulin bundle, sandbags)
        for (const [rx, ry] of [[8, 8], [dx - 10, 8], [dx - 10, dy - 10], [8, dy - 10]]) {
          const rb = p(rx, ry, 8);
          line(g, rb[0], rb[1], rb[0], rb[1] - 18, '#6b4738', 2);
        }
        drawPrism(g, ox, oy, 10, 12, 8, Math.max(24, dx * 0.44), Math.max(18, dy * 0.36), 11, {
          top: '#6e523a', left: '#523c2a', right: '#38291d', style: 'plank', seed: seed + 3, edge: edgeCol
        });
        drawPrism(g, ox, oy, dx * 0.52, dy * 0.44, 8, Math.max(18, dx * 0.32), Math.max(16, dy * 0.34), 8, {
          top: '#3e5446', left: '#2c3d32', right: '#1e2922', style: 'corrugated', seed: seed + 7, edge: edgeCol
        });
        drawFoliageCluster(g, ...p(6, dy - 2, 10), 6, seed + 13);
      } else if (arch === 'drill_rig') {
        // Concrete machinery deck + corrugated diesel winch shed + fuel cylinder + steel exhaust
        drawPrism(g, ox, oy, 0, 0, 8, dx, dy, 4, {
          top: '#4e5054', left: '#36383b', right: '#252729', style: 'concrete', seed, edge: edgeCol
        });
        const shackH = 26 + Math.min(18, Math.floor(lv * 0.36));
        drawPrism(g, ox, oy, 10, 10, 12, 36, 28, shackH, {
          top: tier >= 3 ? '#784830' : '#5e392d', left: '#66635e', right: '#474542',
          style: 'corrugated', seed: seed + 4, edge: edgeCol
        });
        drawWindowOnFace(g, ox, oy, 10, 38, 12, 8, 22, 4, 16, 'L', 'lit', '#f0a442');
        drawPrism(g, ox, oy, 14, 16, 12 + shackH, 7, 7, 16, {
          top: '#242220', left: '#524944', right: '#36302c', style: 'corrugated', seed: seed + 9
        });
        drawRooftopWaterTower(g, ox, oy, 64, 24, 12, 0.78);
        drawFoliageCluster(g, ...p(6, dy - 2, 13), 5.5, seed + 22);
      } else if (arch === 'watchtower' || arch === 'gate') {
        // Fortified stepped concrete bunker bastion with sandbags, external steel stair/ladder & rooftop cistern
        const wL = cfg.wallL || '#5d6066';
        const wR = cfg.wallR || '#3f4247';
        drawPrism(g, ox, oy, 0, 0, 8, dx, dy, effWallH * 0.72, {
          top: '#4c4f54', left: wL, right: wR, style: 'concrete', seed, edge: edgeCol
        });
        // Recessed upper bunker story
        const uDx = dx * 0.78, uDy = dy * 0.78;
        drawPrism(g, ox, oy, dx * 0.11, dy * 0.11, 8 + effWallH * 0.72, uDx, uDy, effWallH * 0.34, {
          top: '#565a61', left: shadeHex(wL, 8), right: shadeHex(wR, 5), style: 'concrete', seed: seed + 9, edge: edgeCol
        });
        // Sandbag parapet & rusted steel railings along upper walkway
        for (let sx = 6; sx < dx - 8; sx += 11) {
          drawPrism(g, ox, oy, sx, dy - 6, 8 + effWallH * 0.72, 9, 5, 5, {
            top: '#96876d', left: '#756853', right: '#544a3b', style: 'concrete', seed: seed + sx, moss: false, rust: false
          });
        }
        // Heavy blast doorway & slit windows
        if (arch === 'gate') {
          drawPrism(g, ox, oy, dx * 0.25, dy - 2, 8, dx * 0.42, 4, 34, {
            top: '#464a52', left: '#23282e', right: '#191c21', style: 'corrugated', seed: seed + 4
          });
          const gp = p(dx * 0.46, dy + 2, 24);
          g.fillStyle = '#4ae396'; g.fillRect(gp[0] - 5, gp[1] - 4, 10, 6);
        } else {
          drawWindowOnFace(g, ox, oy, 0, dy, 8, dx * 0.22, dx * 0.42, 16, 28, 'L', 'lit', cfg.winCol || '#f0b354');
          drawWindowOnFace(g, ox, oy, 0, dy, 8, dx * 0.60, dx * 0.78, 16, 28, 'L', 'boarded');
        }
        // External rusted steel stairs on side
        drawMetalStairs(g, ox, oy, dx - 28, dy + 1, 8, 8 + effWallH * 0.72, 'x', 8);
        // Rooftop water tower + blinking radio mast
        drawRooftopWaterTower(g, ox, oy, dx * 0.45, dy * 0.46, 8 + effWallH * 1.06, 0.92);
        const ant = p(dx * 0.72, dy * 0.28, 8 + effWallH * 1.06);
        line(g, ant[0], ant[1], ant[0], ant[1] - 28, '#656e78', 1.8);
        line(g, ant[0] - 5, ant[1] - 20, ant[0] + 5, ant[1] - 20, '#656e78', 1.2);
        drawFoliageCluster(g, ...p(2, dy, 12), 7, seed + 5);
        drawFoliageCluster(g, ...p(dx, dy * 0.3, 8 + effWallH * 0.72), 6, seed + 12);
      } else if (arch === 'greenhouse') {
        // Bent steel rib-frame dome with patched tarp & overgrown flora bursting out
        drawPrism(g, ox, oy, 0, 0, 8, dx, dy, 14, {
          top: '#444b45', left: '#525753', right: '#383b38', style: 'concrete', seed, edge: edgeCol
        });
        // Translucent soiled glass / tarp arched walls & ribs
        drawPrism(g, ox, oy, 4, 4, 22, dx - 8, dy - 8, effWallH - 12, {
          top: '#4c7361', left: '#446b5c', right: '#2e4a40', style: 'corrugated', seed: seed + 3, edge: edgeCol
        });
        // Steel arch frame ribs & tarp roof patches
        drawPitchedOrCollapsedRoof(g, ox, oy, 3, 3, 8 + effWallH, dx - 6, dy - 6, effRoofH * 0.85, {
          roofL: '#567d6a', roofR: '#3b5749', patchCol: '#785a40', wallR: '#42594d', collapsedCorner: true, seed
        });
        drawWindowOnFace(g, ox, oy, 4, dy - 4, 22, 10, 32, 3, 18, 'L', 'lit', '#8ce8b5');
        drawWindowOnFace(g, ox, oy, 4, dy - 4, 22, 42, 66, 3, 18, 'L', 'broken');
        // Dense foliage spilling over base & collapsed roof corner
        drawFoliageCluster(g, ...p(dx * 0.78, dy - 2, 8 + effWallH), 9, seed + 22, '#28452a', '#447342', '#73a65b');
        drawFoliageCluster(g, ...p(12, dy + 2, 14), 8, seed + 29, '#28452a', '#447342', '#73a65b');
        drawFoliageCluster(g, ...p(dx - 8, dy + 2, 12), 7, seed + 33, '#28452a', '#447342', '#73a65b');
      } else if (arch === 'workshop') {
        // Asymmetrical industrial repair shop: concrete+brick main bay + collapsed corrugated annex + open glowing smith bay + external steel stairs + twin chimneys
        const mainDx = Math.round(dx * 0.68);
        const annexDx = dx - mainDx + 4;
        // Main 2-story concrete & brick workshop
        drawPrism(g, ox, oy, 0, 0, 8, mainDx, dy, effWallH, {
          top: '#444649', left: cfg.wallL || '#6e6358', right: cfg.wallR || '#4d463e', style: 'brick', seed, edge: edgeCol
        });
        // Lower corrugated lean-to side annex on right
        drawPrism(g, ox, oy, mainDx - 2, 8, 8, annexDx, dy - 10, Math.round(effWallH * 0.62), {
          top: '#4d575c', left: '#5e4538', right: '#423128', style: 'corrugated', seed: seed + 5, edge: edgeCol
        });
        // Collapsed pitched roof with exposed rafters on main workshop!
        drawPitchedOrCollapsedRoof(g, ox, oy, 0, 0, 8 + effWallH, mainDx, dy, effRoofH, {
          roofL: cfg.roofL || '#5e342a', roofR: cfg.roofR || '#40221c', patchCol: '#485961', wallR: '#4d463e', collapsedCorner: true, seed
        });
        // Shed roof on annex
        drawPitchedOrCollapsedRoof(g, ox, oy, mainDx - 2, 8, 8 + Math.round(effWallH * 0.62), annexDx, dy - 10, 10, {
          roofL: '#435259', roofR: '#2e383d', patchCol: '#6e4230', wallR: '#423128', collapsedCorner: false, seed: seed + 8
        });
        // Glowing open forge bay door + boarded upper window
        drawWindowOnFace(g, ox, oy, 0, dy, 8, 12, 34, 2, 22, 'L', 'lit', '#f2933a');
        drawWindowOnFace(g, ox, oy, 0, dy, 8, 14, 34, Math.max(26, effWallH - 18), effWallH - 5, 'L', 'boarded');
        // External rusted metal stairs climbing annex to upper bay
        drawMetalStairs(g, ox, oy, mainDx + 4, dy, 8, 8 + Math.round(effWallH * 0.62), 'x', 9);
        // Twin industrial smokestacks & flanged pipe
        drawPrism(g, ox, oy, 10, 14, 8 + effWallH + effRoofH * 0.5, 9, 9, 22, {
          top: '#2e2b29', left: '#5c3c31', right: '#3d2720', style: 'corrugated', seed: seed + 11
        });
        drawPrism(g, ox, oy, 26, 16, 8 + effWallH + effRoofH * 0.45, 7, 7, 17, {
          top: '#2e2b29', left: '#4c5259', right: '#33373b', style: 'corrugated', seed: seed + 13
        });
        drawFoliageCluster(g, ...p(4, dy + 1, 10), 6, seed + 40);
      } else if (arch === 'house' || arch === 'merchant' || arch === 'barter' || arch === 'infirmary' || arch === 'antique_shop') {
        // Multi-volume survivor settlement building matching "建物バリエーション" in the concept sheet:
        // Cracked concrete/brick lower level + stepped upper timber/tin level + wooden balcony + external metal stairs + patched/collapsed roof + rooftop tank/AC + ivy!
        const wL = cfg.wallL || '#7d7265';
        const wR = cfg.wallR || '#574f46';
        const lowerH = Math.round(effWallH * 0.52);
        const upperH = effWallH - lowerH;
        const hasBalcony = arch === 'merchant' || arch === 'barter' || arch === 'house';
        const hasWaterTank = arch === 'house' || arch === 'merchant' || tier >= 3;
        const collapsed = arch === 'antique_shop' || arch === 'barter' || (seed % 3 === 1);

        // Ground floor sturdy concrete/brick base
        drawPrism(g, ox, oy, 0, 0, 8, dx, dy, lowerH, {
          top: '#47433e', left: wL, right: wR, style: (arch === 'infirmary' ? 'concrete' : 'brick'), seed, edge: edgeCol
        });
        // Stepped/recessed upper story (creates asymmetric 2-story silhouette!)
        const insetY = hasBalcony ? 12 : 6;
        const insetX = (arch === 'antique_shop') ? 10 : 4;
        drawPrism(g, ox, oy, insetX, 2, 8 + lowerH, dx - insetX - 4, dy - insetY, upperH, {
          top: '#3d3934', left: shadeHex(wL, -8), right: shadeHex(wR, -6),
          style: (arch === 'infirmary' ? 'corrugated' : 'plank'), seed: seed + 17, edge: edgeCol
        });

        // Protruding 2nd-floor timber balcony / catwalk with railing & diagonal braces
        if (hasBalcony) {
          const bZ = 8 + lowerH;
          drawPrism(g, ox, oy, 4, dy - insetY, bZ - 3, dx - 12, insetY + 6, 3, {
            top: '#6e5138', left: '#523b28', right: '#38281b', style: 'plank', seed: seed + 21, moss: false
          });
          // Wooden railing posts & top rail
          const rA = p(5, dy + 5, bZ), rB = p(dx - 9, dy + 5, bZ);
          line(g, rA[0], rA[1] - 9, rB[0], rB[1] - 9, '#7a593c', 1.6);
          for (let rx = 5; rx <= dx - 9; rx += 9) {
            const rp = p(rx, dy + 5, bZ);
            line(g, rp[0], rp[1], rp[0], rp[1] - 9, '#5c412a', 1.3);
          }
          // External metal side stair up to balcony
          drawMetalStairs(g, ox, oy, dx - 10, 12, 8, bZ, 'y', 8);
        }

        // Ground-floor doorway & striped frayed shop awning
        const dU0 = dx * 0.18, dU1 = dU0 + 18;
        drawWindowOnFace(g, ox, oy, 0, dy, 8, dU0, dU1, 0, 22, 'L', 'lit', cfg.winCol || '#f0b354');
        drawWindowOnFace(g, ox, oy, 0, dy, 8, dx * 0.56, dx * 0.80, 10, 24, 'L', 'lit', cfg.winCol || '#f0b354');
        // Upper windows (mix of boarded, shattered & warm lit)
        drawWindowOnFace(g, ox, oy, insetX, dy - insetY + 2, 8 + lowerH, 10, 26, 6, Math.max(16, upperH - 5), 'L', collapsed ? 'boarded' : 'lit', cfg.winCol || '#f0b354');
        if (dx > 72) {
          drawWindowOnFace(g, ox, oy, insetX, dy - insetY + 2, 8 + lowerH, 36, 52, 6, Math.max(16, upperH - 5), 'L', 'broken');
        }
        drawWindowOnFace(g, ox, oy, dx, 0, 8, dy * 0.28, dy * 0.54, 10, 23, 'R', (seed & 1) ? 'boarded' : 'lit', cfg.winCol || '#f0b354');

        // Frayed striped awning over lower storefront
        if (cfg.awningCol || arch === 'merchant' || arch === 'barter' || arch === 'infirmary') {
          const aCol = cfg.awningCol || '#6e342c';
          const aAlt = cfg.awningAlt || '#bfb299';
          const steps = 4;
          for (let s = 0; s < steps; s++) {
            const u0 = 8 + s * ((dx - 16) / steps);
            const u1 = u0 + ((dx - 16) / steps);
            poly(g, [p(u0, dy, 31), p(u1, dy, 31), p(u1, dy + 11, 24), p(u0, dy + 11, 24)], (s & 1) ? aAlt : aCol, '#171412', 0.8);
          }
        }

        // Pitched / partially collapsed patched corrugated roof
        drawPitchedOrCollapsedRoof(g, ox, oy, insetX - 2, 1, 8 + effWallH, dx - insetX - 2, dy - insetY + 2, effRoofH, {
          roofL: cfg.roofL || '#6e3830', roofR: cfg.roofR || '#4a241f',
          patchCol: cfg.roofPatchCol || '#3d4f59', wallR: wR, collapsedCorner: collapsed, seed
        });

        // Rooftop water cistern / AC unit / chimney & external drainage pipe
        if (hasWaterTank) {
          drawRooftopWaterTower(g, ox, oy, dx * 0.34, dy * 0.34, 8 + effWallH + effRoofH * 0.45, 0.72);
        } else {
          drawPrism(g, ox, oy, dx * 0.60, dy * 0.35, 8 + effWallH + effRoofH * 0.3, 12, 10, 8, {
            top: '#6b7075', left: '#4c5054', right: '#333638', style: 'corrugated', seed: seed + 30
          });
        }
        if (cfg.hasChimney) {
          drawPrism(g, ox, oy, dx * 0.16, 12, 8 + effWallH + effRoofH * 0.4, 8, 8, 18, {
            top: '#302c2a', left: '#593c31', right: '#3d2820', style: 'brick', seed: seed + 31
          });
        }
        // External rusted pipe running down corner
        const ptT = p(dx - 3, dy - insetY + 3, 8 + effWallH - 4);
        const ptB = p(dx + 1, dy + 1, 2);
        line(g, ptT[0], ptT[1], ptB[0], ptB[1], '#24201e', 4);
        line(g, ptT[0], ptT[1], ptB[0], ptB[1], '#6e4532', 2);

        // Creeping ivy/vines on corners & base
        drawFoliageCluster(g, ...p(2, dy + 1, 10), 6.5, seed + 51);
        drawFoliageCluster(g, ...p(insetX + 2, dy - insetY + 2, 8 + lowerH + 8), 5.5, seed + 57);
      } else {
        // 4 distinct Filler Shanty / Ruined Urban Dwelling variants (never uniform!)
        const variant = Math.abs(seed) % 4;
        const wL = cfg.wallL || '#6f6a63';
        const wR = cfg.wallR || '#4d4a45';
        if (variant === 0) {
          // Ruined 2-story brick/concrete apartment with collapsed corner roof & fire-escape stairs
          drawPrism(g, ox, oy, 0, 0, 8, dx, dy, effWallH, {
            top: '#424447', left: wL, right: wR, style: 'brick', seed, edge: edgeCol
          });
          drawPitchedOrCollapsedRoof(g, ox, oy, 0, 0, 8 + effWallH, dx, dy, effRoofH, {
            roofL: cfg.roofL || '#5e3830', roofR: cfg.roofR || '#40251f', patchCol: '#3f525c', wallR: wR, collapsedCorner: true, seed
          });
          drawMetalStairs(g, ox, oy, 8, dy + 1, 8, 8 + effWallH * 0.65, 'x', 8);
          drawWindowOnFace(g, ox, oy, 0, dy, 8, dx * 0.56, dx * 0.80, 10, 23, 'L', 'lit', cfg.winCol || '#f0b354');
          drawWindowOnFace(g, ox, oy, 0, dy, 8, dx * 0.54, dx * 0.78, effWallH - 18, effWallH - 5, 'L', 'boarded');
          drawFoliageCluster(g, ...p(dx - 4, dy + 1, 8 + effWallH - 2), 7, seed + 9);
        } else if (variant === 1) {
          // Stacked salvaged container-shack + timber lean-to
          drawPrism(g, ox, oy, 0, 4, 8, dx, dy - 6, Math.round(effWallH * 0.56), {
            top: '#3b4a52', left: '#445863', right: '#2f3e47', style: 'corrugated', seed, edge: edgeCol
          });
          drawPrism(g, ox, oy, 6, 8, 8 + Math.round(effWallH * 0.56), dx - 18, dy - 16, Math.round(effWallH * 0.46), {
            top: '#4a4036', left: '#6e5742', right: '#4f3d2e', style: 'plank', seed: seed + 4, edge: edgeCol
          });
          drawPitchedOrCollapsedRoof(g, ox, oy, 5, 7, 8 + Math.round(effWallH * 1.02), dx - 16, dy - 14, 12, {
            roofL: '#6e3b2e', roofR: '#4a261e', patchCol: '#59634c', wallR: '#4f3d2e', collapsedCorner: false, seed
          });
          drawWindowOnFace(g, ox, oy, 0, dy - 2, 8, 12, 28, 3, 20, 'L', 'lit', '#f0a442');
          drawWindowOnFace(g, ox, oy, 6, dy - 8, 8 + Math.round(effWallH * 0.56), 10, 26, 4, 15, 'L', 'broken');
          drawFoliageCluster(g, ...p(dx - 8, dy, 12), 6, seed + 19);
        } else if (variant === 2) {
          // Corrugated tin & concrete workshop shack with rooftop tank + frayed tarp porch
          drawPrism(g, ox, oy, 0, 0, 8, dx, dy, effWallH * 0.86, {
            top: '#45484c', left: wL, right: wR, style: 'corrugated', seed, edge: edgeCol
          });
          drawPitchedOrCollapsedRoof(g, ox, oy, 0, 0, 8 + effWallH * 0.86, dx, dy, effRoofH * 0.85, {
            roofL: '#3d4f57', roofR: '#29363b', patchCol: '#704432', wallR: wR, collapsedCorner: false, seed
          });
          drawRooftopWaterTower(g, ox, oy, dx * 0.65, dy * 0.42, 8 + effWallH * 0.86 + effRoofH * 0.4, 0.65);
          drawWindowOnFace(g, ox, oy, 0, dy, 8, 14, 30, 4, 21, 'L', 'lit', '#f0b354');
          drawWindowOnFace(g, ox, oy, 0, dy, 8, dx * 0.56, dx * 0.78, 12, 24, 'L', 'boarded');
          drawFoliageCluster(g, ...p(4, dy + 1, 10), 7, seed + 31);
        } else {
          // Concrete slab ruin with upper wooden balcony, broken windows & heavy ivy
          drawPrism(g, ox, oy, 0, 0, 8, dx, dy, effWallH * 0.54, {
            top: '#4a4d52', left: wL, right: wR, style: 'concrete', seed, edge: edgeCol
          });
          drawPrism(g, ox, oy, 6, 4, 8 + effWallH * 0.54, dx - 10, dy - 12, effWallH * 0.46, {
            top: '#473c33', left: '#756352', right: '#524438', style: 'plank', seed: seed + 9, edge: edgeCol
          });
          drawPitchedOrCollapsedRoof(g, ox, oy, 5, 3, 8 + effWallH, dx - 8, dy - 10, effRoofH, {
            roofL: cfg.roofL || '#63372e', roofR: cfg.roofR || '#42241e', patchCol: '#485961', wallR: '#524438', collapsedCorner: true, seed
          });
          drawWindowOnFace(g, ox, oy, 0, dy, 8, 14, 32, 3, 21, 'L', 'lit', cfg.winCol || '#f0b354');
          drawWindowOnFace(g, ox, oy, 6, dy - 8, 8 + effWallH * 0.54, 14, 34, 4, 16, 'L', 'broken');
          drawFoliageCluster(g, ...p(dx - 6, dy, 8 + effWallH * 0.54), 8, seed + 44);
          drawFoliageCluster(g, ...p(2, dy + 1, 10), 6, seed + 49);
        }
      }

      // Cloth settlement banner & higher-tier satellite/conduit details (all built structures)
      if (tier >= 1 && arch !== 'drill_rig') {
        if (cfg.bannerCol) {
          drawWallBanner(g, ox, oy, dx, 0, 8, 12, 18, 'R', cfg.bannerCol);
        }
        if (tier >= 2) {
          // Sagging external electrical conduit + junction box along front-right corner
          const cA = p(4, dy, 8 + Math.round(effWallH * 0.48));
          const cB = p(dx - 6, dy, 8 + Math.round(effWallH * 0.44));
          g.strokeStyle = '#1b1d22'; g.lineWidth = 1.2;
          g.beginPath(); g.moveTo(cA[0], cA[1]);
          g.quadraticCurveTo((cA[0] + cB[0]) * 0.5, (cA[1] + cB[1]) * 0.5 + 4, cB[0], cB[1]);
          g.stroke();
        }
        if (tier >= 3 && arch !== 'watchtower' && arch !== 'gate') {
          // Rooftop comms dish / radar mast on Tier 3-5 upgrades
          const dBase = p(dx * 0.72, dy * 0.25, 8 + effWallH + effRoofH * 0.35);
          line(g, dBase[0], dBase[1], dBase[0], dBase[1] - 12, '#6d7580', 1.5);
          g.strokeStyle = '#8b94a0'; g.lineWidth = 1.4;
          g.beginPath(); g.arc(dBase[0] - 2, dBase[1] - 12, 4.5, -Math.PI * 0.7, Math.PI * 0.2); g.stroke();
        }
      }
    }, '#0d0e13');

    const entry = { canvas, ox, oy, w: W, h: H };
    buildingCache.set(key, entry);
    return entry;
  }

  function drawBuildingAsset(ctx, cfg, camIsoX, camIsoY, viewW, viewH, nowSec = 0) {
    const asset = getBuildingSprite(cfg);
    const iso = EchoIso.worldToIso(cfg.wx, cfg.wy, cfg.wz || 0);
    const scr = EchoIso.isoToScreen(iso.ix, iso.iy, camIsoX, camIsoY, viewW, viewH);

    // Grounded contact shadow beneath entire building footprint
    const shIso = EchoIso.worldToIso(cfg.wx + (cfg.dx || 80) * 0.52, cfg.wy + (cfg.dy || 64) * 0.54, cfg.wz || 0);
    const shScr = EchoIso.isoToScreen(shIso.ix, shIso.iy, camIsoX, camIsoY, viewW, viewH);
    ctx.fillStyle = 'rgba(6, 7, 11, 0.44)';
    ctx.beginPath();
    ctx.ellipse(shScr.sx + 4, shScr.sy + 5, ((cfg.dx || 80) + (cfg.dy || 64)) * 0.58, ((cfg.dx || 80) + (cfg.dy || 64)) * 0.25, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.drawImage(asset.canvas, Math.round(scr.sx - asset.ox), Math.round(scr.sy - asset.oy), asset.w, asset.h);

    // Subtle live warm flicker at doorway lantern & Lv badge
    const lIso = EchoIso.worldToIso(cfg.wx + (cfg.dx || 80) * 0.36, cfg.wy + (cfg.dy || 64) + 3, (cfg.wz || 0) + 26);
    const lScr = EchoIso.isoToScreen(lIso.ix, lIso.iy, camIsoX, camIsoY, viewW, viewH);
    const pulse = 0.72 + 0.28 * Math.sin(nowSec * 5.2 + cfg.wx * 0.08);
    ctx.fillStyle = `rgba(245, 174, 72, ${(0.24 * pulse).toFixed(2)})`;
    ctx.beginPath(); ctx.ellipse(lScr.sx, lScr.sy, 11, 8, 0, 0, Math.PI * 2); ctx.fill();

    const lv = cfg.level || 0;
    if (lv > 0 && cfg.buildingId) {
      const tier = lv >= 50 ? 5 : lv >= 35 ? 4 : lv >= 20 ? 3 : lv >= 10 ? 2 : 1;
      const effWallH = (cfg.wallH || 48) + (tier >= 5 ? 18 : tier === 4 ? 12 : tier === 3 ? 7 : tier === 2 ? 3 : 0);
      const effRoofH = (cfg.roofH || 20) + (tier >= 5 ? 7 : tier >= 4 ? 4 : 0);
      const bIso = EchoIso.worldToIso(cfg.wx + (cfg.dx || 80) * 0.5, cfg.wy + (cfg.dy || 64) * 0.5, (cfg.wz || 0) + 18 + effWallH + effRoofH);
      const bScr = EchoIso.isoToScreen(bIso.ix, bIso.iy, camIsoX, camIsoY, viewW, viewH);
      const bw = lv >= 10 ? 28 : 24;
      const bh = 11;
      const bx = Math.round(bScr.sx - bw * 0.5);
      const by = Math.round(bScr.sy - bh * 0.5);
      ctx.fillStyle = 'rgba(10, 13, 20, 0.90)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = tier >= 5 ? '#ffe787' : tier >= 4 ? '#c06bff' : tier >= 3 ? '#8ce8f5' : tier >= 2 ? '#4ae396' : '#f0b354';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
      ctx.fillStyle = tier >= 5 ? '#fff1ad' : tier >= 4 ? '#e8bfff' : tier >= 3 ? '#b5f6ff' : '#ffe099';
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`Lv.${lv}`, bScr.sx, bScr.sy + 0.5);
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
    }
  }

  // =========================================================================
  // 2. NON-BOXY SURVIVAL PROP SPRITE BAKER (cylinders, cars, cages, tents, pipes)
  // =========================================================================
  const propCache = new Map();

  function drawCylinderIso(g, cx, cy, rx, ry, h, bodyGradStops, capCol, ribCol = '#2a201b') {
    const grad = g.createLinearGradient(cx - rx, cy, cx + rx, cy);
    for (const [stop, col] of bodyGradStops) grad.addColorStop(stop, col);
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(cx - rx, cy - h);
    g.lineTo(cx + rx, cy - h);
    g.lineTo(cx + rx, cy);
    g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI, false);
    g.closePath();
    g.fill();
    g.strokeStyle = '#101114'; g.lineWidth = 0.9; g.stroke();
    // Horizontal rolled drum ribs
    for (const frac of [0.33, 0.67]) {
      g.strokeStyle = ribCol; g.lineWidth = 1.2;
      g.beginPath();
      g.ellipse(cx, cy - h * frac, rx, ry * 0.9, 0, 0.08, Math.PI - 0.08);
      g.stroke();
    }
    // Top rim ellipse
    g.fillStyle = capCol;
    g.beginPath();
    g.ellipse(cx, cy - h, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#101114'; g.lineWidth = 0.9; g.stroke();
    g.strokeStyle = 'rgba(255,240,220,0.22)'; g.lineWidth = 0.7;
    g.beginPath();
    g.ellipse(cx, cy - h, rx * 0.72, ry * 0.72, 0, 0, Math.PI * 2);
    g.stroke();
  }

  function getPropSprite(prop) {
    const kind = prop.kind;
    const key = `${kind}|${prop.len || 0}|${prop.hasSign ? 1 : 0}|${prop.carCol || ''}|${prop.awningCol || ''}|${prop.bannerCol || ''}`;
    const existing = propCache.get(key);
    if (existing) return existing;

    const W = (kind === 'car_wreck' || kind === 'chain_fence' || kind === 'pipe_run') ? 104 : 68;
    const H = (kind === 'water_tank' || kind === 'well') ? 76 : 64;
    const ox = Math.round(W * 0.5);
    const oy = Math.round(H * 0.72);
    const scale = 2;

    const canvas = makeOutlinedSprite(W, H, scale, (g) => {
      const p = (wx, wy, wz) => isoLocal(wx, wy, wz, ox, oy);
      if (kind === 'barrel_pair') {
        // Curved cylindrical rusted red-brown drum + blue chemical drum
        const b1 = p(-6, -2, 0);
        const b2 = p(7, 3, 0);
        drawCylinderIso(g, b1[0], b1[1], 7, 3.6, 15, [[0, '#6e3226'], [0.35, '#8f4635'], [0.75, '#54241b'], [1, '#361610']], '#7d3b2d');
        g.fillStyle = '#472017'; g.fillRect(b1[0] - 3, b1[1] - 11, 3, 5);
        drawCylinderIso(g, b2[0], b2[1], 6.8, 3.5, 14, [[0, '#364d5c'], [0.35, '#4c6b80'], [0.75, '#2b3e4a'], [1, '#1a262e']], '#3e596b', '#1b2830');
      } else if (kind === 'keg_stack') {
        // 2 drums + olive X-ribbed jerrycan
        const d1 = p(-8, -3, 0);
        const d2 = p(5, -2, 0);
        drawCylinderIso(g, d1[0], d1[1], 6.5, 3.3, 14, [[0, '#693426'], [0.35, '#8a4836'], [1, '#3a1a12']], '#753c2d');
        drawCylinderIso(g, d2[0], d2[1], 6.5, 3.3, 14, [[0, '#44523d'], [0.35, '#5e7054'], [1, '#262e22']], '#526149', '#1e241b');
        // Olive military jerrycan with molded X-ridge & handle on right
        drawPrism(g, ox, oy, -3, 5, 0, 7, 10, 10, {
          top: '#5d6e4c', left: '#4b593d', right: '#333d29', style: 'concrete', seed: 9, moss: false, rust: false
        });
        const jc = p(4, 10, 5);
        line(g, jc[0] - 2, jc[1] - 2, jc[0] + 2, jc[1] + 2, '#2d3624', 1);
        line(g, jc[0] + 2, jc[1] - 2, jc[0] - 2, jc[1] + 2, '#2d3624', 1);
      } else if (kind === 'crates') {
        // Diagonal-braced weathered wood crate + military steel ammo/cargo case
        drawPrism(g, ox, oy, -12, -7, 0, 15, 14, 14, {
          top: '#946a44', left: '#755133', right: '#523822', style: 'plank', seed: 3, moss: false
        });
        // Diagonal wooden X-brace on left-front face
        const cA = p(-12, 7, 1), cB = p(3, 7, 13), cC = p(-12, 7, 13), cD = p(3, 7, 1);
        line(g, cA[0], cA[1], cB[0], cB[1], '#573a22', 1.8);
        line(g, cC[0], cC[1], cD[0], cD[1], '#855d3b', 1.8);
        // Steel cargo case beside it
        drawPrism(g, ox, oy, 3, -1, 0, 12, 10, 9, {
          top: '#55616b', left: '#3e474f', right: '#292f36', style: 'corrugated', seed: 7, moss: false
        });
        const lt = p(9, 9, 6);
        g.fillStyle = '#c49242'; g.fillRect(lt[0] - 2, lt[1] - 1, 4, 2);
      } else if (kind === 'generator') {
        // Tubular black steel roll-cage portable survival generator with red fuel tank & wheels
        drawPrism(g, ox, oy, -10, -7, 3, 20, 14, 11, {
          top: '#8a352c', left: '#6e2821', right: '#4a1b16', style: 'corrugated', seed: 14, moss: false
        });
        // Recessed silver engine & exhaust block
        drawPrism(g, ox, oy, -5, -5, 4, 10, 10, 7, {
          top: '#757d85', left: '#52585e', right: '#373b40', style: 'corrugated', seed: 15, moss: false
        });
        // Black tubular steel roll-cage frame around edges
        const corners = [[-11, -8], [11, -8], [11, 8], [-11, 8]];
        for (const [cx, cy] of corners) {
          const b = p(cx, cy, 2), t = p(cx, cy, 15);
          line(g, b[0], b[1], t[0], t[1], '#1c1f24', 2);
        }
        const t0 = p(-11, -8, 15), t1 = p(11, -8, 15), t2 = p(11, 8, 15), t3 = p(-11, 8, 15);
        poly(g, [t0, t1, t2, t3], null, '#22262c', 1.8);
        // Rubber wheels
        const w1 = p(-7, 8, 2), w2 = p(8, 8, 2);
        g.fillStyle = '#14161a';
        g.beginPath(); g.arc(w1[0], w1[1], 3.5, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.arc(w2[0], w2[1], 3.5, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#757c85';
        g.fillRect(w1[0] - 1, w1[1] - 1, 2, 2);
        g.fillRect(w2[0] - 1, w2[1] - 1, 2, 2);
      } else if (kind === 'water_tank' || kind === 'well') {
        drawRooftopWaterTower(g, ox, oy, 0, 0, 0, 1.15);
      } else if (kind === 'car_wreck') {
        // Sloped post-apocalyptic wrecked SUV/van with wheel arches, rubber tires, shattered windshield & rust/moss
        const cBody = prop.carCol || '#3d5159';
        const cSide = prop.carSide || '#29373d';
        const cRoof = prop.carRoof || '#526b75';
        // Lower chassis body
        drawPrism(g, ox, oy, -23, -12, 4, 46, 24, 10, {
          top: cRoof, left: cBody, right: cSide, style: 'concrete', seed: 25, moss: true
        });
        // Sloped cabin shell (narrower front-to-back, leaving sloped hood at +X!)
        const h0 = p(-18, -10, 14), h1 = p(6, -10, 14), h2 = p(6, 10, 14), h3 = p(-18, 10, 14);
        const r0 = p(-15, -9, 23), r1 = p(1, -9, 23), r2 = p(1, 9, 23), r3 = p(-15, 9, 23);
        poly(g, [h3, h2, r2, r3], cBody, '#121417', 1); // Left cabin side + door windows
        poly(g, [h1, h2, r2, r1], '#1a2229', '#121417', 1); // Sloped front windshield!
        poly(g, [r0, r1, r2, r3], cRoof, '#121417', 1); // Roof
        // Cracked side windows & windshield glare
        poly(g, [p(-14, 10, 15), p(-3, 10, 15), p(-4, 10, 21), p(-13, 10, 21)], '#15191f');
        line(g, ...p(1, 2, 16), ...p(4, -3, 20), '#566b75', 1);
        // Rust hood blotch + moss tuft
        const hd = p(14, 0, 14.5);
        g.fillStyle = 'rgba(115, 56, 32, 0.72)'; g.fillRect(hd[0] - 5, hd[1] - 2, 10, 4);
        drawFoliageCluster(g, ...p(16, 8, 9), 4.5, 81);
        // Heavy bumpers & 3 visible flat tires
        for (const [tx, ty] of [[-13, 12], [13, 12], [13, -12]]) {
          const wp = p(tx, ty, 3);
          g.fillStyle = '#121417';
          g.beginPath(); g.arc(wp[0], wp[1], 4.8, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#5c6169';
          g.beginPath(); g.arc(wp[0], wp[1], 2.1, 0, Math.PI * 2); g.fill();
        }
      } else if (kind === 'barricade') {
        // A-frame sawhorse roadblock with striped warning plank
        const l0 = p(-14, 4, 0), l1 = p(-14, -4, 0), lTop = p(-14, 0, 14);
        const r0 = p(14, 4, 0), r1 = p(14, -4, 0), rTop = p(14, 0, 14);
        line(g, l0[0], l0[1], lTop[0], lTop[1], '#3b3d42', 2.2);
        line(g, l1[0], l1[1], lTop[0], lTop[1], '#3b3d42', 2.2);
        line(g, r0[0], r0[1], rTop[0], rTop[1], '#3b3d42', 2.2);
        line(g, r1[0], r1[1], rTop[0], rTop[1], '#3b3d42', 2.2);
        drawPrism(g, ox, oy, -15, -2, 8, 30, 4, 6, {
          top: '#8c532b', left: '#9e472d', right: '#692d1c', style: 'plank', seed: 41, moss: false
        });
        for (const sx of [-9, -1, 7]) {
          const sp = p(sx, 2, 11);
          g.fillStyle = '#ded1b8'; g.fillRect(sp[0] - 2, sp[1] - 2, 4, 4);
        }
      } else if (kind === 'cone') {
        const bp = p(0, 0, 0);
        poly(g, [p(-5, -5, 0), p(5, -5, 0), p(5, 5, 0), p(-5, 5, 0)], '#2a2d33', '#121317', 0.8);
        poly(g, [[bp[0] - 3.5, bp[1] - 1], [bp[0] + 3.5, bp[1] - 1], [bp[0] + 1, bp[1] - 11], [bp[0] - 1, bp[1] - 11]], '#c4522b', '#18100d', 0.8);
        g.fillStyle = '#e0d6c5'; g.fillRect(bp[0] - 2, bp[1] - 7, 4, 2);
      } else if (kind === 'pipe_run') {
        // Cylindrical flanged rusted steel industrial pipeline with bolted collars on concrete cradles
        const len = prop.len || 42;
        drawPrism(g, ox, oy, -len * 0.42, -5, 0, 7, 10, 5, { top: '#525559', left: '#3a3d40', right: '#292b2e', style: 'concrete', seed: 5 });
        drawPrism(g, ox, oy, len * 0.42 - 7, -5, 0, 7, 10, 5, { top: '#525559', left: '#3a3d40', right: '#292b2e', style: 'concrete', seed: 6 });
        const pL = p(-len * 0.5, 0, 8), pR = p(len * 0.5, 0, 8);
        line(g, pL[0], pL[1], pR[0], pR[1], '#241a16', 10);
        line(g, pL[0], pL[1], pR[0], pR[1], '#6e4b3c', 7.5);
        line(g, pL[0], pL[1] - 2, pR[0], pR[1] - 2, '#8f6652', 2.2);
        // Bolted flange collars
        for (const t of [0.15, 0.5, 0.85]) {
          const fx = pL[0] + (pR[0] - pL[0]) * t;
          const fy = pL[1] + (pR[1] - pL[1]) * t;
          line(g, fx, fy - 5, fx, fy + 5, '#3b2b24', 3);
        }
      } else if (kind === 'tent') {
        // Pitched olive/ochre canvas A-frame survival tent with wooden ridge pole & open doorway
        const fL = p(-16, 12, 0), fR = p(16, 12, 0), bL = p(-16, -12, 0), bR = p(16, -12, 0);
        const rL = p(-16, 0, 18), rR = p(16, 0, 18);
        poly(g, [bL, bR, rR, rL], '#384031', '#141711', 1);
        poly(g, [fL, fR, rR, rL], '#57634b', '#141711', 1);
        // Patch on tarp
        poly(g, [p(-6, 6, 8), p(4, 6, 8), p(4, 2, 14), p(-6, 2, 14)], '#785a40', '#241c14', 0.8);
        // Open dark entry on +X gable end showing crates inside
        poly(g, [fR, bR, rR], '#454f3c', '#141711', 1);
        poly(g, [p(16, 7, 0), p(16, -7, 0), rR], '#151718');
        g.fillStyle = '#8a623f'; g.fillRect(rR[0] - 2, rR[1] + 9, 5, 4);
      } else if (kind === 'workbench') {
        drawPrism(g, ox, oy, -15, -8, 0, 4, 16, 9, { top: '#4a3728', left: '#36281d', right: '#241b13', style: 'plank', seed: 11, moss: false });
        drawPrism(g, ox, oy, 11, -8, 0, 4, 16, 9, { top: '#4a3728', left: '#36281d', right: '#241b13', style: 'plank', seed: 12, moss: false });
        drawPrism(g, ox, oy, -16, -9, 9, 32, 18, 2.5, { top: '#856244', left: '#614630', right: '#453121', style: 'plank', seed: 13, moss: false });
        const wb = p(0, 0, 12);
        g.fillStyle = '#333a42'; g.fillRect(wb[0] - 9, wb[1] - 3, 5, 3); // vise
        g.fillStyle = '#8fa0b0'; g.fillRect(wb[0] - 2, wb[1] - 2, 7, 2); // wrench
        g.fillStyle = '#c47b3b'; g.fillRect(wb[0] + 6, wb[1] - 3, 4, 3); // toolbox
      } else if (kind === 'bench') {
        const l0 = p(-11, 4, 0), l1 = p(11, 4, 0);
        line(g, l0[0], l0[1], l0[0], l0[1] - 6, '#26292e', 2.2);
        line(g, l1[0], l1[1], l1[0], l1[1] - 6, '#26292e', 2.2);
        drawPrism(g, ox, oy, -13, -5, 4, 26, 10, 2, { top: '#7d5a3c', left: '#593e28', right: '#3d2a1b', style: 'plank', seed: 2, moss: false });
        drawPrism(g, ox, oy, -13, -5, 8, 26, 2, 4, { top: '#8c6544', left: '#61442c', right: '#45301e', style: 'plank', seed: 3, moss: false });
      } else if (kind === 'table') {
        drawPrism(g, ox, oy, -11, -8, 0, 22, 16, 8, { top: '#785a42', left: '#523c2b', right: '#38291d', style: 'plank', seed: 17, moss: false });
        const tp = p(0, 0, 10);
        g.fillStyle = '#6c7680'; g.fillRect(tp[0] - 5, tp[1] - 3, 4, 4);
        g.fillStyle = '#ffcf70'; g.fillRect(tp[0] - 1, tp[1] - 5, 2, 4);
      } else if (kind === 'sacks') {
        // Bulging sandbags & tarp bundle
        for (const [sx, sy, sz, col] of [[-5, 2, 0, '#99896e'], [5, 0, 0, '#85775f'], [0, -1, 5, '#4b5c48']]) {
          const sp = p(sx, sy, sz);
          g.fillStyle = shadeHex(col, -20);
          g.beginPath(); g.ellipse(sp[0], sp[1] - 2, 7.5, 4.5, 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = col;
          g.beginPath(); g.ellipse(sp[0] - 1, sp[1] - 3.5, 6.2, 3.4, 0, 0, Math.PI * 2); g.fill();
        }
      } else if (kind === 'cart') {
        drawPrism(g, ox, oy, -14, -9, 4, 28, 18, 7, { top: '#595e63', left: '#404448', right: '#2c2f33', style: 'plank', seed: 22, moss: false });
        drawPrism(g, ox, oy, -10, -5, 11, 10, 10, 8, { top: '#8a623f', left: '#61432a', right: '#452f1c', style: 'plank', seed: 23, moss: false });
        const cCyl = p(6, 0, 11);
        drawCylinderIso(g, cCyl[0], cCyl[1], 5, 2.6, 10, [[0, '#693426'], [0.4, '#8a4836'], [1, '#3a1a12']], '#753c2d');
        for (const [wx, wy] of [[-6, 10], [8, 10]]) {
          const wp = p(wx, wy, 3);
          g.strokeStyle = '#1b1d21'; g.lineWidth = 2.2;
          g.beginPath(); g.arc(wp[0], wp[1], 3.8, 0, Math.PI * 2); g.stroke();
        }
      } else if (kind === 'scrap_pile') {
        // Organic scrap mound: broken concrete + rusted corrugated sheet + old tire + rebar
        const sp = p(0, 0, 0);
        g.fillStyle = '#47433e'; g.beginPath(); g.ellipse(sp[0], sp[1] - 3, 16, 8, 0, 0, Math.PI * 2); g.fill();
        poly(g, [[sp[0] - 11, sp[1] - 3], [sp[0] + 4, sp[1] - 11], [sp[0] + 13, sp[1] - 6], [sp[0] - 2, sp[1] + 1]], '#6e4030', '#18100d', 0.9);
        g.strokeStyle = '#1b1d21'; g.lineWidth = 2.8;
        g.beginPath(); g.arc(sp[0] - 4, sp[1] - 6, 4.2, 0, Math.PI * 2); g.stroke();
        line(g, sp[0] - 9, sp[1] - 8, sp[0] + 8, sp[1] - 14, '#707880', 1.4);
      } else if (kind === 'chain_fence') {
        const len = prop.len || 44;
        drawPrism(g, ox, oy, -len * 0.5, -3, 0, len, 6, 3, { top: '#4e5257', left: '#383b40', right: '#26282b', style: 'concrete', seed: 71 });
        const pL = p(-len * 0.5 + 2, 0, 3), pM = p(0, 0, 3), pR = p(len * 0.5 - 2, 0, 3);
        line(g, pL[0], pL[1], pL[0], pL[1] - 23, '#5c626b', 2);
        line(g, pM[0], pM[1], pM[0], pM[1] - 23, '#5c626b', 2);
        line(g, pR[0], pR[1], pR[0], pR[1] - 23, '#5c626b', 2);
        line(g, pL[0], pL[1] - 21, pR[0], pR[1] - 21, '#78808a', 1.2);
        line(g, pL[0], pL[1] - 10, pR[0], pR[1] - 10, '#626973', 1);
        for (let t = 0.08; t < 0.94; t += 0.12) {
          const mx = pL[0] + (pR[0] - pL[0]) * t;
          const my = pL[1] + (pR[1] - pL[1]) * t;
          line(g, mx - 3, my - 2, mx + 3, my - 20, 'rgba(145,155,165,0.55)', 0.8);
          line(g, mx + 3, my - 2, mx - 3, my - 20, 'rgba(145,155,165,0.55)', 0.8);
        }
        if (prop.hasSign) {
          g.fillStyle = '#c4983d'; g.fillRect(pM[0] - 4, pM[1] - 16, 8, 7);
          g.fillStyle = '#181410'; g.fillRect(pM[0] - 1.5, pM[1] - 14, 3, 3);
        }
      } else if (kind === 'weapon_rack') {
        drawPrism(g, ox, oy, -12, -5, 0, 24, 10, 4, { top: '#52565c', left: '#3b3e42', right: '#292b2e', style: 'concrete', seed: 8 });
        const wr = p(0, 0, 4);
        g.fillStyle = '#47362b'; g.fillRect(wr[0] - 10, wr[1] - 16, 2, 16); g.fillRect(wr[0] + 8, wr[1] - 16, 2, 16);
        g.fillRect(wr[0] - 10, wr[1] - 14, 20, 2);
        g.fillStyle = '#8fa0b0'; g.fillRect(wr[0] - 6, wr[1] - 19, 2, 14); g.fillRect(wr[0] - 1, wr[1] - 21, 2, 16);
        g.fillStyle = '#6e4532'; g.fillRect(wr[0] + 2, wr[1] - 13, 6, 7);
      } else if (kind === 'planter') {
        drawPrism(g, ox, oy, -10, -7, 0, 20, 14, 7, { top: '#473e34', left: '#5c5f63', right: '#404245', style: 'concrete', seed: 5 });
        drawFoliageCluster(g, ...p(0, 0, 9), 8, 91, '#2a4528', '#466e3c', '#739954');
      } else if (kind === 'brazier' || kind === 'campfire') {
        const bp = p(0, 0, 0);
        drawCylinderIso(g, bp[0], bp[1], 7, 3.6, 10, [[0, '#4f2c20'], [0.4, '#6b3b2b'], [1, '#2e1a13']], '#1f1c1a');
      } else if (kind === 'stall') {
        drawPrism(g, ox, oy, -16, -9, 0, 32, 18, 11, { top: '#785a40', left: '#523b29', right: '#3b291c', style: 'plank', seed: 61, moss: false });
        for (const [px, py] of [[-14, -8], [13, -8]]) {
          const b = p(px, py, 11), t = p(px, py, 27);
          line(g, b[0], b[1], t[0], t[1], '#4a3829', 2);
        }
        const colA = prop.awningCol || '#7a3b32', colB = prop.awningAlt || '#bfb299';
        for (let st = 0; st < 4; st++) {
          const u0 = -16 + st * 8, u1 = u0 + 8;
          poly(g, [p(u0, -9, 27), p(u1, -9, 27), p(u1, 11, 21), p(u0, 11, 21)], (st & 1) ? colB : colA, '#181310', 0.9);
        }
      } else if (kind === 'sign_post') {
        const bp = p(0, 0, 0);
        line(g, bp[0], bp[1], bp[0], bp[1] - 34, '#3b342e', 3);
        line(g, bp[0] - 2, bp[1] - 33, bp[0] + 12, bp[1] - 33, '#5c524a', 2);
        g.fillStyle = prop.bannerCol || '#7a352e'; g.fillRect(bp[0] + 1, bp[1] - 31, 10, 14);
        g.fillStyle = '#dfd0b8'; g.fillRect(bp[0] + 4, bp[1] - 27, 4, 4);
      } else if (kind === 'laundry') {
        const pL = p(-18, 0, 0), pR = p(18, 0, 0);
        line(g, pL[0], pL[1], pL[0], pL[1] - 26, '#3b3632', 2);
        line(g, pR[0], pR[1], pR[0], pR[1] - 26, '#3b3632', 2);
        g.strokeStyle = '#8f8474'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(pL[0], pL[1] - 24);
        g.quadraticCurveTo((pL[0] + pR[0]) * 0.5, (pL[1] + pR[1]) * 0.5 - 19, pR[0], pR[1] - 24);
        g.stroke();
        const cols = ['#7a5248', '#526370', '#8c7d5e'];
        for (let ci = 0; ci < 3; ci++) {
          const t = 0.24 + ci * 0.26;
          const cx = pL[0] + (pR[0] - pL[0]) * t;
          const cy = pL[1] + (pR[1] - pL[1]) * t - 22;
          g.fillStyle = cols[ci]; g.fillRect(cx - 3, cy, 6, 8);
        }
      }
    }, '#0d0e13');

    const entry = { canvas, ox, oy, w: W, h: H };
    propCache.set(key, entry);
    return entry;
  }

  function drawPropAsset(ctx, prop, camIsoX, camIsoY, viewW, viewH, nowSec = 0) {
    const asset = getPropSprite(prop);
    const iso = EchoIso.worldToIso(prop.wx, prop.wy, prop.wz || 0);
    const scr = EchoIso.isoToScreen(iso.ix, iso.iy, camIsoX, camIsoY, viewW, viewH);

    // Subtle grounded contact shadow
    ctx.fillStyle = 'rgba(7, 8, 12, 0.36)';
    ctx.beginPath();
    ctx.ellipse(scr.sx + 2, scr.sy + 2, prop.kind === 'car_wreck' ? 24 : 13, prop.kind === 'car_wreck' ? 11 : 6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.drawImage(asset.canvas, Math.round(scr.sx - asset.ox), Math.round(scr.sy - asset.oy), asset.w, asset.h);

    // Dynamic flame animation on burn barrels / campfires & LED blink on generators
    if (prop.kind === 'campfire' || prop.kind === 'brazier') {
      const fIso = EchoIso.worldToIso(prop.wx, prop.wy, (prop.wz || 0) + 11);
      const fs = EchoIso.isoToScreen(fIso.ix, fIso.iy, camIsoX, camIsoY, viewW, viewH);
      const flk = Math.sin(nowSec * 12 + prop.wx) > 0 ? 1 : 0;
      ctx.fillStyle = '#e86223'; ctx.fillRect((fs.sx - 4) | 0, (fs.sy - 7 - flk) | 0, 8, 8);
      ctx.fillStyle = '#ffcf5c'; ctx.fillRect((fs.sx - 2) | 0, (fs.sy - 6 - flk) | 0, 4, 5);
      ctx.fillStyle = '#fff5bd'; ctx.fillRect((fs.sx - 1) | 0, (fs.sy - 4 - flk) | 0, 2, 2);
    } else if (prop.kind === 'generator') {
      const gIso = EchoIso.worldToIso(prop.wx, prop.wy + 7, (prop.wz || 0) + 8);
      const gs = EchoIso.isoToScreen(gIso.ix, gIso.iy, camIsoX, camIsoY, viewW, viewH);
      const blink = Math.sin(nowSec * 18 + prop.wx) > 0;
      ctx.fillStyle = blink ? '#4ae396' : '#ffb347';
      ctx.fillRect((gs.sx - 1) | 0, (gs.sy - 1) | 0, 2, 2);
    }
  }

  // =========================================================================
  // 3. ORGANIC WASTELAND TREES & INDUSTRIAL STREETLAMPS
  // =========================================================================
  let treeCache = null;
  let lampCache = null;

  function drawTreeAsset(ctx, tr, camIsoX, camIsoY, viewW, viewH) {
    if (!treeCache) {
      const W = 54, H = 64, ox = 27, oy = 54;
      treeCache = makeOutlinedSprite(W, H, 2, (g) => {
        // Gnarled roots & crooked dark bark trunk
        line(g, ox - 5, oy, ox - 1, oy - 4, '#382a20', 2.5);
        line(g, ox + 5, oy, ox + 1, oy - 4, '#382a20', 2.5);
        line(g, ox, oy, ox - 1, oy - 22, '#3d2e23', 5);
        line(g, ox - 1, oy - 2, ox - 2, oy - 20, '#594435', 2);
        line(g, ox - 1, oy - 14, ox - 9, oy - 24, '#3d2e23', 2.5);
        line(g, ox, oy - 16, ox + 8, oy - 26, '#3d2e23', 2.5);
        // Layered olive/sage organic foliage crown
        drawFoliageCluster(g, ox, oy - 31, 14, 77, '#273827', '#3c5438', '#5c754d');
        drawFoliageCluster(g, ox - 8, oy - 25, 9, 88, '#233324', '#384d34', '#506944');
        drawFoliageCluster(g, ox + 8, oy - 26, 9, 99, '#233324', '#384d34', '#506944');
      }, '#0d0e13');
    }
    const iso = EchoIso.worldToIso(tr.wx, tr.wy, tr.wz || 0);
    const scr = EchoIso.isoToScreen(iso.ix, iso.iy, camIsoX, camIsoY, viewW, viewH);
    ctx.fillStyle = 'rgba(7, 8, 12, 0.40)';
    ctx.beginPath(); ctx.ellipse(scr.sx + 2, scr.sy + 2, 16, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.drawImage(treeCache, Math.round(scr.sx - 27), Math.round(scr.sy - 54), 54, 64);
  }

  function drawLampAsset(ctx, lp, camIsoX, camIsoY, viewW, viewH, nowSec = 0) {
    if (!lampCache) {
      const W = 28, H = 56, ox = 12, oy = 50;
      lampCache = makeOutlinedSprite(W, H, 2, (g) => {
        // Flanged cast-iron base, tapered post, curved gooseneck bracket & caged lantern
        g.fillStyle = '#2d3138'; g.fillRect(ox - 4, oy - 4, 8, 4);
        g.fillStyle = '#3b4048'; g.fillRect(ox - 2, oy - 38, 4, 34);
        g.fillStyle = '#5c636e'; g.fillRect(ox - 1, oy - 37, 1.5, 32);
        // Curved arm
        g.strokeStyle = '#26292e'; g.lineWidth = 2.5;
        g.beginPath(); g.moveTo(ox, oy - 37); g.quadraticCurveTo(ox + 6, oy - 44, ox + 10, oy - 37); g.stroke();
        // Caged lantern housing
        g.fillStyle = '#1f2226'; g.fillRect(ox + 7, oy - 37, 6, 8);
        g.fillStyle = '#e89b3c'; g.fillRect(ox + 8, oy - 35, 4, 5);
      }, '#0d0e13');
    }
    const iso = EchoIso.worldToIso(lp.wx, lp.wy, lp.wz || 0);
    const scr = EchoIso.isoToScreen(iso.ix, iso.iy, camIsoX, camIsoY, viewW, viewH);
    ctx.fillStyle = 'rgba(7, 8, 12, 0.36)';
    ctx.beginPath(); ctx.ellipse(scr.sx, scr.sy + 1, 6, 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.drawImage(lampCache, Math.round(scr.sx - 12), Math.round(scr.sy - 50), 28, 56);
    const flk = 0.78 + 0.22 * Math.sin(nowSec * 7 + lp.wx);
    ctx.fillStyle = `rgba(255, 224, 140, ${flk.toFixed(2)})`;
    ctx.fillRect((scr.sx + 9) | 0, (scr.sy - 34) | 0, 2, 3);
  }

  // =========================================================================
  // 4. PRE-BAKED TILED & CRACKED COLONY GROUND TERRAIN CANVAS
  // =========================================================================
  let colonyGroundCache = null;

  function ensureColonyGroundCache(colonyWorld) {
    if (colonyGroundCache) return colonyGroundCache;
    // Bounding iso rectangle covering x: 20..1030, y: 20..630, z: -56..+45
    const minIx = -620, maxIx = 1020;
    const minIy = -30, maxIy = 890;
    const W = maxIx - minIx;
    const H = maxIy - minIy;
    const ox = -minIx;
    const oy = -minIy;
    const scale = 2;

    const c = document.createElement('canvas');
    c.width = W * scale;
    c.height = H * scale;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.save();
    g.scale(scale, scale);

    const p = (wx, wy, wz) => isoLocal(wx, wy, wz, ox, oy);
    const tileSz = 24;

    // Helper: draw crumbled retaining wall & exposed rebar cliff face along tier front/side
    const drawTerraceBase = (t, topFill, leftCol, rightCol, seed) => {
      const rng = makeRng(seed);
      const bZ = -56;
      const topZ = t.z;
      const tN = p(t.x1, t.y1, topZ), tE = p(t.x2, t.y1, topZ), tS = p(t.x2, t.y2, topZ), tW = p(t.x1, t.y2, topZ);
      const bE = p(t.x2, t.y1, bZ), bS = p(t.x2, t.y2, bZ), bW = p(t.x1, t.y2, bZ);

      // Retaining cliff faces with concrete vertical joints & mossy stains
      poly(g, [tW, tS, bS, bW], leftCol, '#0e0f12', 1);
      poly(g, [tE, tS, bS, bE], rightCol, '#0e0f12', 1);
      // Exposed rebar & crumbling concrete joints along retaining front face
      for (let x = t.x1 + 24; x < t.x2 - 12; x += 48) {
        const s0 = p(x, t.y2, topZ), s1 = p(x, t.y2, bZ);
        line(g, s0[0], s0[1], s1[0], s1[1], 'rgba(10,11,14,0.48)', 1.2);
        if (rng() < 0.45) {
          drawFoliageCluster(g, s0[0], s0[1] + 5, 5, seed + x, '#263824', '#3d5736', '#557348');
        }
        if (rng() < 0.4) {
          line(g, s0[0] + 6, s0[1] + 2, s0[0] + 10, s0[1] + 6, '#6e402e', 1);
        }
      }

      // Base tier top surface
      poly(g, [tN, tE, tS, tW], topFill);

      // Clip to tier top & paint individual 24x24 isometric survival tiles!
      g.save();
      g.beginPath();
      g.moveTo(tN[0], tN[1]); g.lineTo(tE[0], tE[1]); g.lineTo(tS[0], tS[1]); g.lineTo(tW[0], tW[1]);
      g.closePath();
      g.clip();

      const cols = ['#4a4946', '#444649', '#524b43', '#3e4144', '#4d4a44'];
      for (let x = t.x1; x < t.x2; x += tileSz) {
        for (let y = t.y1; y < t.y2; y += tileSz) {
          const w = Math.min(tileSz, t.x2 - x);
          const h = Math.min(tileSz, t.y2 - y);
          const trng = makeRng(x * 73 + y * 139 + seed);
          const roll = trng();

          const dN = p(x, y, topZ), dE = p(x + w, y, topZ), dS = p(x + w, y + h, topZ), dW = p(x, y + h, topZ);
          const isRoad = (t.name === 'main_plaza' && y >= 312 && y < 366 && x >= 88 && x <= 903);

          let fill = cols[Math.floor(trng() * cols.length)];
          if (isRoad) {
            fill = trng() < 0.25 ? '#2b2d31' : '#303338';
          } else if (roll < 0.14) {
            // Exposed dirt/sand earth tile
            fill = '#594b3e';
          } else if (roll < 0.26) {
            // Mossy earth & grass patch
            fill = '#3c4738';
          }
          poly(g, [dN, dE, dS, dW], fill);

          // Tile seam & crisp top-left slab bevel
          line(g, dW[0], dW[1], dS[0], dS[1], 'rgba(12,13,16,0.44)', 0.9);
          line(g, dS[0], dS[1], dE[0], dE[1], 'rgba(12,13,16,0.44)', 0.9);
          if (!isRoad) {
            line(g, dN[0], dN[1] + 0.5, dE[0], dE[1] + 0.5, 'rgba(235,225,210,0.09)', 0.7);
          }

          const ctr = p(x + w * 0.5, y + h * 0.5, topZ);

          if (isRoad) {
            // Crumbled asphalt road markings + cracks + gravel
            if (y >= 332 && y < 346 && ((Math.floor(x / tileSz) & 1) === 0)) {
              const s0 = p(x + 3, 340, topZ), s1 = p(x + w - 4, 340, topZ);
              line(g, s0[0], s0[1], s1[0], s1[1], 'rgba(204, 178, 122, 0.42)', 2);
            }
            if (trng() < 0.35) {
              line(g, ctr[0] - 8, ctr[1] - 2, ctr[0] + 6, ctr[1] + 3, 'rgba(10,11,14,0.65)', 1);
            }
            if (trng() < 0.16) {
              g.fillStyle = '#5c4e41'; g.fillRect(ctr[0] - 4, ctr[1] - 2, 7, 3);
            }
          } else {
            // Branching concrete cracks, chipped corners, weeds, rubble or drain grates
            if (trng() < 0.42) {
              const c0 = [ctr[0] - 7 + trng() * 5, ctr[1] - 3 + trng() * 3];
              const c1 = [ctr[0] + 1, ctr[1] + 1];
              const c2 = [ctr[0] + 7, ctr[1] - 1 + trng() * 4];
              g.strokeStyle = 'rgba(12,13,16,0.58)'; g.lineWidth = 0.9;
              g.beginPath(); g.moveTo(c0[0], c0[1]); g.lineTo(c1[0], c1[1]); g.lineTo(c2[0], c2[1]); g.stroke();
            }
            if (roll >= 0.14 && roll < 0.30) {
              // Tufts of grass & weeds sprouting from cracks
              g.fillStyle = '#4e6941'; g.fillRect(ctr[0] - 4, ctr[1] - 2, 5, 2.5);
              g.fillStyle = '#6f8a54'; g.fillRect(ctr[0] - 2, ctr[1] - 3, 2, 2);
              g.fillRect(ctr[0] + 2, ctr[1], 2.5, 2);
            } else if (trng() < 0.15) {
              // Scattered rubble pebbles / broken brick bits
              g.fillStyle = '#6b493c'; g.fillRect(ctr[0] - 3, ctr[1] - 1, 3, 2);
              g.fillStyle = '#5c5e61'; g.fillRect(ctr[0] + 2, ctr[1] + 1, 2.5, 1.8);
            } else if (trng() < 0.05) {
              // Storm drain grate
              poly(g, [p(x + 6, y + 6, topZ), p(x + 18, y + 6, topZ), p(x + 18, y + 18, topZ), p(x + 6, y + 18, topZ)], '#1c1e22', '#4c5057', 0.9);
              g.fillStyle = '#0c0d10';
              g.fillRect(ctr[0] - 5, ctr[1] - 1, 10, 1);
              g.fillRect(ctr[0] - 3, ctr[1] + 1, 6, 1);
            }
          }
        }
      }

      // Crumbled road curb along main_plaza asphalt borders
      if (t.name === 'main_plaza') {
        for (let cx = 92; cx < 890; cx += 28) {
          if ((cx % 56) === 0) continue;
          const k0 = p(cx, 312, topZ), k1 = p(cx + 22, 312, topZ);
          line(g, k0[0], k0[1], k1[0], k1[1], '#66635d', 2);
          const k2 = p(cx, 366, topZ), k3 = p(cx + 22, 366, topZ);
          line(g, k2[0], k2[1], k3[0], k3[1], '#66635d', 2);
        }
      }

      g.restore();

      // Crumbled top-edge border & concrete curb blocks along tier front ledges
      line(g, tW[0], tW[1], tS[0], tS[1], '#696c70', 1.4);
      line(g, tS[0], tS[1], tE[0], tE[1], '#4d5054', 1.4);
    };

    // Draw Tier 0 (Upper Overlook), Stairs 0..1, Tier 1 (Main Street), Stairs 2..3, Tier 2 (Lower Basin)
    drawTerraceBase(colonyWorld.tiers[0], '#474644', '#2e3033', '#202224', 101);
    drawPrism(g, ox, oy, colonyWorld.tiers[0].x1 + 4, colonyWorld.tiers[0].y1, 42, colonyWorld.tiers[0].x2 - colonyWorld.tiers[0].x1 - 8, 6, 15, {
      top: '#525459', left: '#3b3d42', right: '#282a2e', style: 'concrete', seed: 105
    });
    for (const [px1, px2] of [[colonyWorld.tiers[0].x1 + 8, 178], [252, 712], [792, colonyWorld.tiers[0].x2 - 42]]) {
      drawPrism(g, ox, oy, px1, colonyWorld.tiers[0].y2 - 5, 42, px2 - px1, 5, 7, {
        top: '#5c5f63', left: '#424447', right: '#2d2f33', style: 'concrete', seed: px1 + 11
      });
    }

    // Stairs 0..1
    for (let si = 0; si < 2; si++) {
      const st = colonyWorld.stairs[si];
      const steps = 7;
      for (let i = 0; i < steps; i++) {
        const t = i / steps;
        const sz = st.zTop + i * ((st.zBot - st.zTop) / steps);
        const nextZ = st.zTop + (i + 1) * ((st.zBot - st.zTop) / steps);
        const sy = st.y1 + (st.y2 - st.y1) * t;
        const sdy = (st.y2 - st.y1) / steps + 0.5;
        const boxH = Math.max(4, Math.max(sz, nextZ) - (st.zBot - 6));
        drawPrism(g, ox, oy, st.x1, sy, st.zBot - 6, st.x2 - st.x1, sdy, boxH, {
          top: (i & 1) ? '#595c61' : '#4e5257', left: '#3a3d40', right: '#26292c', style: 'concrete', seed: si * 20 + i
        });
      }
    }

    drawTerraceBase(colonyWorld.tiers[1], '#434446', '#2b2d30', '#1e2022', 202);
    for (const [px1, px2] of [[colonyWorld.tiers[1].x1 + 12, 342], [426, 642], [726, colonyWorld.tiers[1].x2 - 12]]) {
      drawPrism(g, ox, oy, px1, colonyWorld.tiers[1].y2 - 5, 0, px2 - px1, 5, 7, {
        top: '#595c61', left: '#404245', right: '#2c2e30', style: 'concrete', seed: px1 + 21
      });
    }

    // Stairs 2..3
    for (let si = 2; si < 4; si++) {
      const st = colonyWorld.stairs[si];
      const steps = 6;
      for (let i = 0; i < steps; i++) {
        const t = i / steps;
        const sz = st.zTop + i * ((st.zBot - st.zTop) / steps);
        const nextZ = st.zTop + (i + 1) * ((st.zBot - st.zTop) / steps);
        const sy = st.y1 + (st.y2 - st.y1) * t;
        const sdy = (st.y2 - st.y1) / steps + 0.5;
        const boxH = Math.max(4, Math.max(sz, nextZ) - (st.zBot - 6));
        drawPrism(g, ox, oy, st.x1, sy, st.zBot - 6, st.x2 - st.x1, sdy, boxH, {
          top: (i & 1) ? '#595c61' : '#4e5257', left: '#3a3d40', right: '#26292c', style: 'concrete', seed: si * 20 + i
        });
      }
    }

    drawTerraceBase(colonyWorld.tiers[2], '#383b38', '#252724', '#191b18', 303);

    // Industrial Drainage Canal & Timber-Steel Bridge
    const cn = colonyWorld.canal;
    drawPrism(g, ox, oy, cn.x1, cn.y1, -36, cn.x2 - cn.x1, cn.y2 - cn.y1, 7, {
      top: '#244e59', left: '#183740', right: '#11272e', style: 'concrete', seed: 401
    });
    drawPrism(g, ox, oy, 932, 154, -29, 26, 26, 72, {
      top: '#346978', left: '#244d59', right: '#193640', style: 'concrete', seed: 402
    });
    drawPrism(g, ox, oy, 675, 496, -34, 275, 36, 6, {
      top: '#235361', left: '#183b45', right: '#102830', style: 'concrete', seed: 403
    });
    drawPrism(g, ox, oy, cn.bridgeX1, cn.y1 - 6, -24, cn.bridgeX2 - cn.bridgeX1, cn.y2 - cn.y1 + 12, 6, {
      top: '#6e523a', left: '#4a3726', right: '#33261a', style: 'plank', seed: 404
    });

    g.restore();
    colonyGroundCache = { canvas: c, minIx, minIy, w: W, h: H };
    return colonyGroundCache;
  }

  function drawColonyGround(ctx, colonyWorld, camIsoX, camIsoY, viewW, viewH, nowSec) {
    const gc = ensureColonyGroundCache(colonyWorld);
    const drawX = Math.round(gc.minIx - camIsoX + viewW * 0.5);
    const drawY = Math.round(gc.minIy - camIsoY + viewH * 0.5);
    ctx.drawImage(gc.canvas, drawX, drawY, gc.w, gc.h);

    const toS = (wx, wy, wz = 0) => {
      const iso = EchoIso.worldToIso(wx, wy, wz);
      return EchoIso.isoToScreen(iso.ix, iso.iy, camIsoX, camIsoY, viewW, viewH);
    };

    // Animated rain puddles reflecting amber dusk
    const puddles = [
      { x: 320, y: 144, z: 42, r: 12 }, { x: 690, y: 142, z: 42, r: 10 },
      { x: 255, y: 348, z: 0, r: 15 }, { x: 540, y: 356, z: 0, r: 13 }, { x: 780, y: 346, z: 0, r: 14 },
      { x: 310, y: 576, z: -28, r: 11 }, { x: 645, y: 572, z: -28, r: 12 }
    ];
    for (const pd of puddles) {
      const ps = toS(pd.x, pd.y, pd.z);
      ctx.fillStyle = 'rgba(26, 38, 48, 0.72)';
      ctx.beginPath(); ctx.ellipse(ps.sx, ps.sy, pd.r, pd.r * 0.48, 0, 0, Math.PI * 2); ctx.fill();
      const gl = 0.22 + 0.08 * Math.sin(nowSec * 3.1 + pd.x);
      ctx.fillStyle = `rgba(240, 164, 72, ${gl.toFixed(2)})`;
      ctx.beginPath(); ctx.ellipse(ps.sx - 2, ps.sy - 0.5, pd.r * 0.48, pd.r * 0.2, 0, 0, Math.PI * 2); ctx.fill();
    }

    // Animated canal ripples & east sluice waterfall droplets
    const cn = colonyWorld.canal;
    for (let wx = cn.x1 + 24; wx < cn.x2 - 18; wx += 48) {
      const shift = ((nowSec * 20 + wx) % 24) - 12;
      const ws = toS(wx + shift, (cn.y1 + cn.y2) * 0.5, -29);
      ctx.fillStyle = 'rgba(130, 206, 218, 0.42)';
      ctx.fillRect((ws.sx - 8) | 0, (ws.sy - 1) | 0, 14, 2);
    }
    for (let fi = 0; fi < 14; fi++) {
      const frac = ((nowSec * 0.85 + fi / 14) % 1);
      const drop = toS(945 + Math.sin(fi * 2.1) * 4, 160 + frac * 22, 42 - frac * 70);
      ctx.fillStyle = fi % 3 === 0 ? 'rgba(204, 238, 242, 0.78)' : 'rgba(98, 178, 196, 0.68)';
      ctx.fillRect((drop.sx - 2) | 0, (drop.sy - 4) | 0, 4, 7);
    }
    const splash = toS(945, 178, -26);
    const splPulse = 10 + Math.sin(nowSec * 9) * 3;
    ctx.fillStyle = 'rgba(182, 224, 230, 0.36)';
    ctx.beginPath(); ctx.ellipse(splash.sx, splash.sy, splPulse, splPulse * 0.5, 0, 0, Math.PI * 2); ctx.fill();
  }

  return {
    drawColonyGround,
    drawBuildingAsset,
    drawPropAsset,
    drawTreeAsset,
    drawLampAsset,
    getBuildingSprite,
    getPropSprite
  };
}));
