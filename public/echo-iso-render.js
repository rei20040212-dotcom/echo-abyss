(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(root.EchoMatter);
  } else {
    root.EchoIso = factory(root.EchoMatter);
  }
}(typeof self !== 'undefined' ? self : this, function (EchoMatter) {
  'use strict';

  // Unified 2:1 Isometric Projection:
  // ix = wx - wy
  // iy = (wx + wy) * 0.5 - wz
  function worldToIso(wx, wy, wz = 0) {
    return {
      ix: wx - wy,
      iy: (wx + wy) * 0.5 - wz
    };
  }

  function isoToWorld(ix, iy, targetZ = 0) {
    const adjY = iy + targetZ;
    return {
      wx: (ix + adjY * 2) * 0.5,
      wy: (adjY * 2 - ix) * 0.5
    };
  }

  function isoToScreen(ix, iy, camIsoX, camIsoY, viewW, viewH) {
    return {
      sx: ix - camIsoX + viewW * 0.5,
      sy: iy - camIsoY + viewH * 0.5
    };
  }

  function screenToWorld(sx, sy, camIsoX, camIsoY, viewW, viewH, targetZ = 0) {
    const ix = sx - viewW * 0.5 + camIsoX;
    const iy = sy - viewH * 0.5 + camIsoY;
    return isoToWorld(ix, iy, targetZ);
  }

  // Screen movement unit vectors for 2:1 isometric axes
  // W (up-screen)    -> (-0.707, -0.707)
  // S (down-screen)  -> (+0.707, +0.707)
  // A (left-screen)  -> (-0.707, +0.707)
  // D (right-screen) -> (+0.707, -0.707)
  function screenInputToWorldDelta(sxInput, syInput) {
    // sxInput: -1 left, +1 right; syInput: -1 up, +1 down
    const dwx = sxInput + syInput;
    const dwy = syInput - sxInput;
    const len = Math.hypot(dwx, dwy);
    if (len < 1e-6) return { vx: 0, vy: 0 };
    return { vx: dwx / len, vy: dwy / len };
  }

  function drawIsoDiamond(ctx, cx, cy, halfW, halfH, fill, stroke = null, lineW = 1) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - halfH);
    ctx.lineTo(cx + halfW, cy);
    ctx.lineTo(cx, cy + halfH);
    ctx.lineTo(cx - halfW, cy);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineW;
      ctx.stroke();
    }
  }

  // Draws an axis-aligned 3D box in isometric space centered/anchored at (wx0..wx0+dx, wy0..wy0+dy, z0..z0+dz)
  function drawIsoBox(ctx, wx0, wy0, z0, dx, dy, dz, camIsoX, camIsoY, viewW, viewH, colors = {}) {
    const p = (x, y, z) => {
      const iso = worldToIso(x, y, z);
      return {
        x: Math.round(iso.ix - camIsoX + viewW * 0.5),
        y: Math.round(iso.iy - camIsoY + viewH * 0.5)
      };
    };
    const tN = p(wx0, wy0, z0 + dz);
    const tE = p(wx0 + dx, wy0, z0 + dz);
    const tS = p(wx0 + dx, wy0 + dy, z0 + dz);
    const tW = p(wx0, wy0 + dy, z0 + dz);

    if (dz > 0) {
      const bE = p(wx0 + dx, wy0, z0);
      const bS = p(wx0 + dx, wy0 + dy, z0);
      const bW = p(wx0, wy0 + dy, z0);

      // Left-front face (wy = wy0 + dy)
      ctx.beginPath();
      ctx.moveTo(tW.x, tW.y);
      ctx.lineTo(tS.x, tS.y);
      ctx.lineTo(bS.x, bS.y);
      ctx.lineTo(bW.x, bW.y);
      ctx.closePath();
      ctx.fillStyle = colors.left || '#25303b';
      ctx.fill();
      if (colors.edge) {
        ctx.strokeStyle = colors.edge;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Right-front face (wx = wx0 + dx)
      ctx.beginPath();
      ctx.moveTo(tE.x, tE.y);
      ctx.lineTo(tS.x, tS.y);
      ctx.lineTo(bS.x, bS.y);
      ctx.lineTo(bE.x, bE.y);
      ctx.closePath();
      ctx.fillStyle = colors.right || '#1b242d';
      ctx.fill();
      if (colors.edge) {
        ctx.strokeStyle = colors.edge;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Top face
    ctx.beginPath();
    ctx.moveTo(tN.x, tN.y);
    ctx.lineTo(tE.x, tE.y);
    ctx.lineTo(tS.x, tS.y);
    ctx.lineTo(tW.x, tW.y);
    ctx.closePath();
    ctx.fillStyle = colors.top || '#3a4a59';
    ctx.fill();
    if (colors.topEdge || colors.edge) {
      ctx.strokeStyle = colors.topEdge || colors.edge;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // Draws a weathered post-apocalyptic survival building with multi-material walls, patched corrugated roofs, foundations & rooftop gear
  function drawIsoBuilding(ctx, cfg, camIsoX, camIsoY, viewW, viewH, timeSec = 0) {
    const {
      wx, wy, wz = 0, dx = 84, dy = 68, wallH = 54, roofH = 22,
      wallL = '#7c7368', wallR = '#595249', wallTrim = '#3d3934',
      roofL = '#6e3a32', roofR = '#4a2621', roofRidge = '#8f5246',
      winCol = '#f2b85c', awningCol = null, awningAlt = '#c9bca6',
      signCol = null, pipeCol = '#5c4638', hasChimney = false, chimneyHot = false,
      activeHighlight = false, level = 1, archedDoor = false, hasPlanters = false,
      halfTimber = false, stoneKeep = false, crenellated = false,
      timberCol = '#3b332c', leadedGlass = false, gothicArch = false, bannerCol = null,
      seed = 0, roofPatchCol = '#47575e', hasWaterTank = false, hasAcUnit = true,
      boardedWindows = true
    } = cfg;

    const toS = (x, y, z) => {
      const iso = worldToIso(x, y, z);
      return {
        x: Math.round(iso.ix - camIsoX + viewW * 0.5),
        y: Math.round(iso.iy - camIsoY + viewH * 0.5)
      };
    };

    const hSeed = Math.abs(Math.round(seed || (wx * 13 + wy * 29)));
    const tier = level >= 50 ? 5 : level >= 35 ? 4 : level >= 20 ? 3 : level >= 10 ? 2 : level >= 1 ? 1 : 0;
    const effWallH = wallH + (tier >= 5 ? 20 : tier === 4 ? 14 : tier === 3 ? 9 : tier === 2 ? 4 : 0);
    const effRoofH = roofH + (tier >= 5 ? 8 : tier === 4 ? 5 : tier === 3 ? 3 : 0);
    const trimAccent = tier >= 5 ? '#f0b854' : tier >= 4 ? '#c98842' : tier >= 3 ? '#9e7044' : '#5e564c';
    const rustCol = '#6e3a28';
    const rustDark = '#47251a';
    const sootCol = 'rgba(14, 15, 18, 0.42)';

    // Grounded ambient occlusion & directional contact shadow under foundation
    const sh = toS(wx + dx * 0.52, wy + dy * 0.54, wz);
    ctx.fillStyle = tier >= 4 ? 'rgba(6, 7, 10, 0.58)' : 'rgba(6, 7, 10, 0.48)';
    ctx.beginPath();
    ctx.ellipse(sh.x + 4, sh.y + 5, (dx + dy) * (tier >= 3 ? 0.62 : 0.58), (dx + dy) * 0.27, 0, 0, Math.PI * 2);
    ctx.fill();

    // Thick cracked concrete foundation plinth with damp ground grime
    const plinthH = tier >= 2 ? 10 : 8;
    drawIsoBox(ctx, wx - 4, wy - 4, wz, dx + 8, dy + 8, plinthH, camIsoX, camIsoY, viewW, viewH, {
      top: tier >= 4 ? '#63666b' : '#525559',
      left: '#383a3d',
      right: '#26282b',
      edge: '#101114',
      topEdge: tier >= 3 ? trimAccent : '#6e7278'
    });
    // Moss/grime seam along plinth bottom edge
    {
      const g0 = toS(wx - 4, wy + dy + 4, wz);
      const g1 = toS(wx + dx + 4, wy + dy + 4, wz);
      const g2 = toS(wx + dx + 4, wy - 4, wz);
      ctx.strokeStyle = 'rgba(28, 38, 26, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(g0.x, g0.y); ctx.lineTo(g1.x, g1.y); ctx.lineTo(g2.x, g2.y); ctx.stroke();
    }

    if (tier >= 3) {
      // Reinforced steel/concrete corner buttress columns at Lv.20+
      const bSz = tier >= 4 ? 8 : 6;
      drawIsoBox(ctx, wx - 5, wy + dy - bSz + 3, wz + plinthH - 2, bSz, bSz, effWallH * 0.68, camIsoX, camIsoY, viewW, viewH, {
        top: trimAccent, left: '#4a4e54', right: '#313438', edge: '#111317'
      });
      drawIsoBox(ctx, wx + dx - bSz + 3, wy + dy - bSz + 3, wz + plinthH - 2, bSz, bSz, effWallH * 0.68, camIsoX, camIsoY, viewW, viewH, {
        top: trimAccent, left: '#4a4e54', right: '#313438', edge: '#111317'
      });
    }

    // Chipped concrete doorway step & threshold
    const doorW = Math.min(22, dx * 0.28);
    drawIsoBox(ctx, wx + dx * 0.22 - 2, wy + dy + 2, wz, doorW + 4, 8, 5, camIsoX, camIsoY, viewW, viewH, {
      top: '#636669', left: '#424547', right: '#2d3033', edge: '#121317'
    });

    // Main weathered building walls
    drawIsoBox(ctx, wx, wy, wz + 8, dx, dy, effWallH, camIsoX, camIsoY, viewW, viewH, {
      top: wallTrim,
      left: wallL,
      right: wallR,
      edge: activeHighlight ? '#f5c258' : (tier >= 5 ? '#d99e42' : '#141212')
    });

    const drawWallFaceStrip = (u0, u1, zLow, zHigh, face, col) => {
      const p0 = face === 'L' ? toS(wx + u0, wy + dy, wz + 8 + zLow) : toS(wx + dx, wy + u0, wz + 8 + zLow);
      const p1 = face === 'L' ? toS(wx + u1, wy + dy, wz + 8 + zLow) : toS(wx + dx, wy + u1, wz + 8 + zLow);
      const p2 = face === 'L' ? toS(wx + u1, wy + dy, wz + 8 + zHigh) : toS(wx + dx, wy + u1, wz + 8 + zHigh);
      const p3 = face === 'L' ? toS(wx + u0, wy + dy, wz + 8 + zHigh) : toS(wx + dx, wy + u0, wz + 8 + zHigh);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
    };

    const drawWallFaceLine = (u0, z0, u1, z1, face, col, lw = 1.5) => {
      const p0 = face === 'L' ? toS(wx + u0, wy + dy, wz + 8 + z0) : toS(wx + dx, wy + u0, wz + 8 + z0);
      const p1 = face === 'L' ? toS(wx + u1, wy + dy, wz + 8 + z1) : toS(wx + dx, wy + u1, wz + 8 + z1);
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    };

    const frameDark = timberCol || '#36312d';
    const frameShade = '#25221f';

    // Multi-material wall weathering: concrete base dado, exposed brick patches, peeling paint, cracks, rust streaks
    // Lower damp/soot concrete wainscot
    drawWallFaceStrip(0, dx, 0, Math.min(13, effWallH * 0.28), 'L', 'rgba(34, 36, 38, 0.45)');
    drawWallFaceStrip(0, dy, 0, Math.min(13, effWallH * 0.28), 'R', 'rgba(20, 22, 24, 0.52)');
    // Under-eave shadow band at top of wall
    drawWallFaceStrip(0, dx, Math.max(4, effWallH - 7), effWallH, 'L', sootCol);
    drawWallFaceStrip(0, dy, Math.max(4, effWallH - 7), effWallH, 'R', sootCol);

    if (stoneKeep) {
      // Heavy weathered reinforced-concrete bunker blocks + rusted steel girder ribs
      for (let qz = 6; qz < effWallH - 4; qz += 12) {
        drawWallFaceLine(2, qz, dx - 2, qz, 'L', 'rgba(10, 11, 14, 0.38)', 1);
        drawWallFaceLine(2, qz + 0.9, dx - 2, qz + 0.9, 'L', 'rgba(210, 205, 195, 0.08)', 0.6);
        drawWallFaceLine(2, qz, dy - 2, qz, 'R', 'rgba(10, 11, 14, 0.38)', 1);
        const shift = ((qz / 12) | 0) % 2 === 0 ? 12 : 20;
        for (let xu = shift; xu < dx - 6; xu += 18) {
          drawWallFaceLine(xu, qz, xu, Math.min(effWallH - 2, qz + 12), 'L', 'rgba(10, 11, 14, 0.28)', 0.8);
        }
        for (let yu = shift; yu < dy - 6; yu += 18) {
          drawWallFaceLine(yu, qz, yu, Math.min(effWallH - 2, qz + 12), 'R', 'rgba(10, 11, 14, 0.28)', 0.8);
        }
      }
      // Corner steel armor / concrete pilasters + hazard rust streaks
      drawWallFaceStrip(0, 4, 0, effWallH, 'L', '#484c52');
      drawWallFaceStrip(dx - 4, dx, 0, effWallH, 'L', '#484c52');
      drawWallFaceStrip(dy - 4, dy, 0, effWallH, 'R', '#303438');
      drawWallFaceStrip(dx * 0.12, dx * 0.18, effWallH - 18, effWallH - 3, 'L', 'rgba(110, 58, 40, 0.55)');
      drawWallFaceStrip(dy * 0.7, dy * 0.78, 8, 22, 'R', 'rgba(110, 58, 40, 0.55)');
    } else {
      // Salvaged mixed siding: corrugated metal lower panel / patched sheet metal / exposed brickwork + timber framing
      drawWallFaceStrip(0, 3.5, 0, effWallH, 'L', frameDark);
      drawWallFaceStrip(dx - 3.5, dx, 0, effWallH, 'L', frameDark);
      drawWallFaceStrip(0, 3.5, 0, effWallH, 'R', frameShade);
      drawWallFaceStrip(dy - 3.5, dy, 0, effWallH, 'R', frameShade);
      const midZ = effWallH > 38 ? effWallH * 0.48 : effWallH * 0.52;
      drawWallFaceStrip(2, dx - 2, midZ, midZ + 3, 'L', frameDark);
      drawWallFaceStrip(2, dy - 2, midZ, midZ + 3, 'R', frameShade);

      // Patched corrugated sheet / brick patch on left & right walls
      const patchU = 8 + (hSeed % 12);
      if (dx > 52) {
        drawWallFaceStrip(patchU, patchU + 16, 4, Math.min(midZ - 1, 18), 'L', (hSeed & 1) ? '#5e3a30' : '#4a5459');
        for (let xu = patchU + 3; xu < patchU + 15; xu += 3) {
          drawWallFaceLine(xu, 4, xu, Math.min(midZ - 1, 18), 'L', 'rgba(0,0,0,0.28)', 0.8);
        }
        // Exposed brickwork scar above mid-beam
        drawWallFaceStrip(dx * 0.44, dx * 0.57, midZ + 4, Math.min(effWallH - 4, midZ + 16), 'L', '#6b4238');
        drawWallFaceLine(dx * 0.44, midZ + 8, dx * 0.57, midZ + 8, 'L', 'rgba(20,14,12,0.4)', 0.8);
        drawWallFaceLine(dx * 0.44, midZ + 12, dx * 0.57, midZ + 12, 'L', 'rgba(20,14,12,0.4)', 0.8);
      }
      // Vertical corrugated ribs or siding boards on right wall
      for (let yu = 8; yu < dy - 6; yu += 8) {
        drawWallFaceLine(yu, 4, yu, effWallH - 4, 'R', 'rgba(0,0,0,0.22)', 0.8);
      }
      // Peeling plaster & structural cracks
      drawWallFaceLine(dx * 0.14, 14, dx * 0.21, 26, 'L', 'rgba(18, 16, 15, 0.55)', 1.1);
      drawWallFaceLine(dx * 0.21, 26, dx * 0.18, 33, 'L', 'rgba(18, 16, 15, 0.45)', 0.9);
      drawWallFaceLine(dy * 0.42, 10, dy * 0.51, 25, 'R', 'rgba(15, 14, 14, 0.50)', 1.0);
      // Rust stain drips below roof line
      drawWallFaceStrip(dx * 0.68, dx * 0.73, effWallH - 14, effWallH - 2, 'L', 'rgba(110, 56, 36, 0.48)');
      drawWallFaceStrip(dy * 0.25, dy * 0.30, effWallH - 12, effWallH - 2, 'R', 'rgba(98, 50, 32, 0.45)');
    }

    if (tier >= 2) {
      drawWallFaceStrip(0, dx, effWallH - 3, effWallH, 'L', trimAccent);
      drawWallFaceStrip(0, dy, effWallH - 3, effWallH, 'R', trimAccent);
    }

    // Weathered reinforced doorway with steel lintel & warm interior spill
    const d0 = dx * 0.22;
    const d1 = d0 + doorW;
    drawWallFaceStrip(d0 - 2.5, d1 + 2.5, 0, 26, 'L', '#33363b');
    drawWallFaceStrip(d0 - 1, d1 + 1, 23, 27, 'L', '#4f545c');
    drawWallFaceStrip(d0, d1, 0, 24, 'L', '#151210');
    drawWallFaceStrip(d0 + 2, d1 - 2, 1, 22, 'L', '#4d3524');
    // Warm amber interior doorway window/slit + steel brace bar
    drawWallFaceStrip(d0 + 4, d1 - 4, 10, 20, 'L', winCol);
    drawWallFaceStrip(d0 + 3, d1 - 3, 14, 16, 'L', '#382518');
    drawWallFaceStrip(d0 + 3, d1 - 3, 5, 7, 'L', '#2d3136');

    // Windows: mix of warm amber lit panes, cracked dark panes, and wooden plank boarding
    const flicker = 0.85 + Math.sin(timeSec * 3.8 + wx * 0.1) * 0.15;
    if (dx > 50) {
      // Lower right facade window
      drawWallFaceStrip(dx * 0.60, dx * 0.84, 13, 29, 'L', '#181617');
      ctx.save();
      ctx.globalAlpha = flicker;
      drawWallFaceStrip(dx * 0.62, dx * 0.82, 15, 27, 'L', winCol);
      ctx.restore();
      drawWallFaceStrip(dx * 0.71, dx * 0.73, 15, 27, 'L', '#2b2622');
      drawWallFaceStrip(dx * 0.62, dx * 0.82, 20, 22, 'L', '#2b2622');
      // Window sill & rusty drip stain below sill
      drawWallFaceStrip(dx * 0.58, dx * 0.86, 11, 13.5, 'L', '#484b50');
      drawWallFaceStrip(dx * 0.62, dx * 0.68, 5, 11, 'L', 'rgba(84, 44, 28, 0.45)');

      if (effWallH > 40) {
        const upWinLow = Math.max(33, effWallH - 22);
        const upWinHigh = effWallH - 8;
        drawWallFaceStrip(dx * 0.18, dx * 0.40, upWinLow, upWinHigh, 'L', '#161416');
        drawWallFaceStrip(dx * 0.59, dx * 0.81, upWinLow, upWinHigh, 'L', '#161416');
        if (boardedWindows && (hSeed % 3 !== 0)) {
          // Left upper window boarded with salvaged timber planks
          drawWallFaceStrip(dx * 0.20, dx * 0.38, upWinLow + 2, upWinHigh - 2, 'L', '#1f2228');
          drawWallFaceLine(dx * 0.19, upWinLow + 4, dx * 0.39, upWinLow + 6, 'L', '#7d5738', 2.2);
          drawWallFaceLine(dx * 0.19, upWinHigh - 4, dx * 0.39, upWinHigh - 6, 'L', '#634329', 2.2);
        } else {
          ctx.save();
          ctx.globalAlpha = flicker;
          drawWallFaceStrip(dx * 0.20, dx * 0.38, upWinLow + 2, upWinHigh - 2, 'L', winCol);
          ctx.restore();
          drawWallFaceStrip(dx * 0.28, dx * 0.30, upWinLow + 2, upWinHigh - 2, 'L', '#292420');
        }
        ctx.save();
        ctx.globalAlpha = flicker * 0.92;
        drawWallFaceStrip(dx * 0.61, dx * 0.79, upWinLow + 2, upWinHigh - 2, 'L', winCol);
        ctx.restore();
        drawWallFaceStrip(dx * 0.69, dx * 0.71, upWinLow + 2, upWinHigh - 2, 'L', '#292420');
      }
    }
    if (dy > 46) {
      drawWallFaceStrip(dy * 0.22, dy * 0.44, 15, 29, 'R', '#151416');
      drawWallFaceStrip(dy * 0.58, dy * 0.80, 15, 29, 'R', '#151416');
      ctx.save();
      ctx.globalAlpha = flicker * 0.84;
      drawWallFaceStrip(dy * 0.24, dy * 0.42, 17, 27, 'R', winCol);
      ctx.restore();
      if (boardedWindows && (hSeed % 2 === 0)) {
        drawWallFaceStrip(dy * 0.60, dy * 0.78, 17, 27, 'R', '#1d2026');
        drawWallFaceLine(dy * 0.59, 19, dy * 0.79, 22, 'R', '#6b492e', 2.0);
        drawWallFaceLine(dy * 0.59, 25, dy * 0.79, 24, 'R', '#523721', 2.0);
      } else {
        ctx.save();
        ctx.globalAlpha = flicker * 0.8;
        drawWallFaceStrip(dy * 0.60, dy * 0.78, 17, 27, 'R', winCol);
        ctx.restore();
      }
    }

    // Tattered survivor emblem banner / stencil wall sigil
    const activeBannerCol = bannerCol || (tier >= 3 ? (signCol || '#8c3d32') : null);
    if (activeBannerCol) {
      for (const bu of [d0 - 8, d1 + 4]) {
        if (bu > 2 && bu < dx - 6) {
          const bTop = toS(wx + bu, wy + dy + 1.5, wz + 8 + effWallH - 8);
          const bBot = toS(wx + bu, wy + dy + 1.5, wz + 8 + effWallH - 28);
          ctx.fillStyle = '#2d2a28';
          ctx.fillRect(bTop.x - 4, bTop.y - 1, 8, 2);
          ctx.fillStyle = activeBannerCol;
          ctx.fillRect(bTop.x - 3, bTop.y + 1, 6, Math.max(9, bBot.y - bTop.y));
          // Gear/wheel survivor emblem stencil
          ctx.fillStyle = '#e0cfb1';
          ctx.fillRect(bTop.x - 1, bTop.y + 4, 2, 4);
          ctx.fillRect(bTop.x - 2, bTop.y + 5, 4, 2);
        }
      }
    }

    // Industrial caged doorway bulkhead lantern
    const lantPos = toS(wx + d1 + 4, wy + dy + 3, wz + 8 + 22);
    const lGlow = 0.74 + 0.26 * Math.sin(timeSec * 5.1 + wx * 0.07);
    ctx.fillStyle = '#24262b';
    ctx.fillRect(lantPos.x - 2, lantPos.y - 3, 4, 3);
    ctx.fillStyle = `rgba(245, 178, 76, ${(0.28 * lGlow).toFixed(2)})`;
    ctx.beginPath(); ctx.ellipse(lantPos.x, lantPos.y + 2, 9, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffcf70';
    ctx.fillRect(lantPos.x - 2, lantPos.y, 4, 4);
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(lantPos.x - 1, lantPos.y + 1, 2, 2);

    // Patched & frayed corrugated/canvas shop awning
    if (awningCol) {
      const steps = 4;
      for (let s = 0; s < steps; s++) {
        const u0 = 8 + s * ((dx - 16) / steps);
        const u1 = u0 + ((dx - 16) / steps);
        const a0 = toS(wx + u0, wy + dy, wz + 8 + 26);
        const a1 = toS(wx + u1, wy + dy, wz + 8 + 26);
        const a2 = toS(wx + u1, wy + dy + 12, wz + 8 + 19);
        const a3 = toS(wx + u0, wy + dy + 12, wz + 8 + 19);
        ctx.beginPath();
        ctx.moveTo(a0.x, a0.y);
        ctx.lineTo(a1.x, a1.y);
        ctx.lineTo(a2.x, a2.y);
        ctx.lineTo(a3.x, a3.y);
        ctx.closePath();
        ctx.fillStyle = (s % 2 === 0) ? awningCol : awningAlt;
        ctx.fill();
        ctx.strokeStyle = '#1b1714';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      // Rust/soot fringe under awning
      const eL = toS(wx + 8, wy + dy + 12, wz + 8 + 19);
      const eR = toS(wx + dx - 8, wy + dy + 12, wz + 8 + 19);
      ctx.strokeStyle = 'rgba(18, 14, 12, 0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(eL.x, eL.y + 1); ctx.lineTo(eR.x, eR.y + 1); ctx.stroke();
    }

    // Salvaged metal/wood shop signboard with stencil badge
    if (signCol) {
      drawIsoBox(ctx, wx + dx * 0.56, wy + dy, wz + 8 + 30, 15, 3, 10, camIsoX, camIsoY, viewW, viewH, {
        top: '#4a3d33', left: '#382f27', right: '#241e19', edge: '#0e0c10', topEdge: signCol
      });
      const sg = toS(wx + dx * 0.56 + 7.5, wy + dy + 3, wz + 8 + 35);
      ctx.fillStyle = signCol;
      ctx.fillRect(sg.x - 3, sg.y - 2, 6, 4);
    }

    // Roof: Reinforced concrete parapet deck (crenellated) OR Patched Corrugated Tin Pitched Roof
    const rBaseZ = wz + 8 + effWallH;
    if (crenellated) {
      // Flat concrete bastion roof with chipped parapets, sandbags, water tank & comms mast
      drawIsoBox(ctx, wx - 3, wy - 3, rBaseZ, dx + 6, dy + 6, 5, camIsoX, camIsoY, viewW, viewH, {
        top: '#4b4e54', left: '#383b40', right: '#272a2e', edge: '#111317', topEdge: tier >= 3 ? trimAccent : '#6e737a'
      });
      const segW = 13;
      for (let mx = wx - 2; mx < wx + dx - 4; mx += 18) {
        drawIsoBox(ctx, mx, wy + dy - 4, rBaseZ + 5, segW, 5, 7, camIsoX, camIsoY, viewW, viewH, {
          top: '#5d6169', left: '#44484f', right: '#2f3238', edge: '#131519'
        });
        drawIsoBox(ctx, mx, wy - 2, rBaseZ + 5, segW, 5, 7, camIsoX, camIsoY, viewW, viewH, {
          top: '#5d6169', left: '#44484f', right: '#2f3238', edge: '#131519'
        });
      }
      for (let my = wy + 12; my < wy + dy - 10; my += 18) {
        drawIsoBox(ctx, wx + dx - 4, my, rBaseZ + 5, 5, segW, 7, camIsoX, camIsoY, viewW, viewH, {
          top: '#5d6169', left: '#44484f', right: '#2f3238', edge: '#131519'
        });
      }
      // Rooftop rusty water tank / communications shack
      const tw = dx * 0.44;
      const td = dy * 0.44;
      const tx = wx + (dx - tw) * 0.5;
      const ty = wy + (dy - td) * 0.5;
      drawIsoBox(ctx, tx, ty, rBaseZ + 5, tw, td, 14 + Math.min(10, tier * 2), camIsoX, camIsoY, viewW, viewH, {
        top: roofL, left: wallL, right: wallR, edge: '#121317', topEdge: trimAccent
      });
      // Radio antenna mast + blinking amber beacon
      const ant = toS(tx + tw * 0.72, ty + td * 0.28, rBaseZ + 19 + Math.min(10, tier * 2));
      ctx.strokeStyle = '#6d7580';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(ant.x, ant.y); ctx.lineTo(ant.x, ant.y - 22 - tier * 2); ctx.stroke();
      ctx.fillStyle = Math.floor(timeSec * 3) % 2 === 0 ? '#ff9442' : '#8a3520';
      ctx.fillRect(ant.x - 1, ant.y - 24 - tier * 2, 3, 3);
    } else {
      // Patched corrugated sheet-metal pitched roof with mismatched repair panels & rust
      const eave = 5;
      const rN = toS(wx - eave, wy - eave, rBaseZ);
      const rE = toS(wx + dx + eave, wy - eave, rBaseZ);
      const rS = toS(wx + dx + eave, wy + dy + eave, rBaseZ);
      const rW = toS(wx - eave, wy + dy + eave, rBaseZ);
      const ridgeW = toS(wx - eave, wy + dy * 0.5, rBaseZ + effRoofH);
      const ridgeE = toS(wx + dx + eave, wy + dy * 0.5, rBaseZ + effRoofH);

      // Back slope
      ctx.beginPath();
      ctx.moveTo(rN.x, rN.y);
      ctx.lineTo(rE.x, rE.y);
      ctx.lineTo(ridgeE.x, ridgeE.y);
      ctx.lineTo(ridgeW.x, ridgeW.y);
      ctx.closePath();
      ctx.fillStyle = roofR;
      ctx.fill();
      ctx.strokeStyle = '#141110';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Front slope
      ctx.beginPath();
      ctx.moveTo(rW.x, rW.y);
      ctx.lineTo(rS.x, rS.y);
      ctx.lineTo(ridgeE.x, ridgeE.y);
      ctx.lineTo(ridgeW.x, ridgeW.y);
      ctx.closePath();
      ctx.fillStyle = roofL;
      ctx.fill();
      ctx.stroke();

      // Salvaged mismatched repair sheet patch on front slope
      {
        const pt0 = (hSeed % 3) * 0.18 + 0.16;
        const pt1 = Math.min(0.86, pt0 + 0.28);
        const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        const bL = lerp(rW, rS, pt0);
        const bR = lerp(rW, rS, pt1);
        const uL = lerp(ridgeW, ridgeE, pt0);
        const uR = lerp(ridgeW, ridgeE, pt1);
        const mL = lerp(bL, uL, 0.72);
        const mR = lerp(bR, uR, 0.72);
        ctx.beginPath();
        ctx.moveTo(bL.x, bL.y); ctx.lineTo(bR.x, bR.y); ctx.lineTo(mR.x, mR.y); ctx.lineTo(mL.x, mL.y);
        ctx.closePath();
        ctx.fillStyle = roofPatchCol || '#47575e';
        ctx.fill();
        ctx.strokeStyle = 'rgba(16, 14, 14, 0.6)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }

      // Gable side wall with salvaged plywood/metal bracing
      ctx.beginPath();
      ctx.moveTo(rE.x, rE.y);
      ctx.lineTo(rS.x, rS.y);
      ctx.lineTo(ridgeE.x, ridgeE.y);
      ctx.closePath();
      ctx.fillStyle = wallR;
      ctx.fill();
      ctx.stroke();

      // Corrugated metal vertical seam ribs along front roof slope
      ctx.strokeStyle = 'rgba(14, 12, 12, 0.34)';
      ctx.lineWidth = 1;
      for (let s = 0.14; s < 0.92; s += 0.14) {
        const bPt = { x: rW.x + (rS.x - rW.x) * s, y: rW.y + (rS.y - rW.y) * s };
        const tPt = { x: ridgeW.x + (ridgeE.x - ridgeW.x) * s, y: ridgeW.y + (ridgeE.y - ridgeW.y) * s };
        ctx.beginPath(); ctx.moveTo(bPt.x, bPt.y); ctx.lineTo(tPt.x, tPt.y); ctx.stroke();
      }
      // Horizontal purlin seam
      for (let t = 0.35; t < 0.8; t += 0.35) {
        const pA = { x: rW.x + (ridgeW.x - rW.x) * t, y: rW.y + (ridgeW.y - rW.y) * t };
        const pB = { x: rS.x + (ridgeE.x - rS.x) * t, y: rS.y + (ridgeE.y - rS.y) * t };
        ctx.beginPath(); ctx.moveTo(pA.x, pA.y); ctx.lineTo(pB.x, pB.y); ctx.stroke();
      }

      // Rust-streaked roof ridge cap
      ctx.strokeStyle = tier >= 3 ? trimAccent : roofRidge;
      ctx.lineWidth = tier >= 3 ? 2.5 : 2;
      ctx.beginPath();
      ctx.moveTo(ridgeW.x, ridgeW.y);
      ctx.lineTo(ridgeE.x, ridgeE.y);
      ctx.stroke();

      // Rooftop AC duct / vent / water barrel or comms dish at Lv.20+
      if (hasWaterTank || tier >= 3) {
        drawIsoBox(ctx, wx + dx * 0.62, wy + dy * 0.34, rBaseZ + effRoofH * 0.5, 16, 16, 16, camIsoX, camIsoY, viewW, viewH, {
          top: '#636c73', left: '#4a5259', right: '#33393d', edge: '#111417', topEdge: rustCol
        });
      } else if (hasAcUnit && dx > 56) {
        drawIsoBox(ctx, wx + dx * 0.66, wy + dy * 0.38, rBaseZ + effRoofH * 0.45, 12, 10, 8, camIsoX, camIsoY, viewW, viewH, {
          top: '#787b7d', left: '#545759', right: '#3b3d40', edge: '#131517'
        });
      }

      if (tier >= 4) {
        const spX = (ridgeW.x + ridgeE.x) * 0.5;
        const spY = (ridgeW.y + ridgeE.y) * 0.5;
        const mastH = tier >= 5 ? 18 : 12;
        ctx.strokeStyle = trimAccent;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(spX, spY); ctx.lineTo(spX, spY - mastH); ctx.stroke();
        ctx.fillStyle = tier >= 5 ? '#8ce8f5' : '#f0b354';
        ctx.fillRect((spX - 2) | 0, (spY - mastH - 3) | 0, 4, 4);
      }
    }

    // Rusted stovepipe / industrial exhaust stack
    if (hasChimney) {
      drawIsoBox(ctx, wx + dx * 0.18, wy + dy * 0.25, rBaseZ + effRoofH * 0.55, 10, 10, 20, camIsoX, camIsoY, viewW, viewH, {
        top: chimneyHot ? '#ff7842' : '#3a3d42',
        left: '#5c4138',
        right: '#3d2a24',
        edge: '#121011',
        topEdge: rustCol
      });
      if (tier >= 3) {
        drawIsoBox(ctx, wx + dx * 0.72, wy + dy * 0.25, rBaseZ + effRoofH * 0.5, 9, 9, 17, camIsoX, camIsoY, viewW, viewH, {
          top: chimneyHot ? '#ff9642' : '#4a4e54',
          left: '#5e463d',
          right: '#402f29',
          edge: '#121011'
        });
      }
    }

    // Exposed rusted external drainage / steam pipe & bracket clamps
    if (pipeCol) {
      const pTop = toS(wx + dx + 1.5, wy + 12, wz + 8 + effWallH - 4);
      const pBot = toS(wx + dx + 1.5, wy + 12, wz + 2);
      ctx.strokeStyle = '#141212';
      ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.moveTo(pTop.x, pTop.y); ctx.lineTo(pBot.x, pBot.y); ctx.stroke();
      ctx.strokeStyle = pipeCol;
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(pTop.x, pTop.y); ctx.lineTo(pBot.x, pBot.y); ctx.stroke();
      // Pipe flange clamps
      ctx.fillStyle = rustDark;
      ctx.fillRect(pTop.x - 2, pTop.y + 8, 5, 2);
      ctx.fillRect(pTop.x - 2, pBot.y - 10, 5, 2);
    }

    // Compact Lv.N crest badge above upgraded colony buildings (clean up to Lv.50)
    if (level > 0 && cfg.buildingId) {
      const topLabel = toS(wx + dx * 0.5, wy + dy * 0.5, rBaseZ + effRoofH + (tier >= 5 ? 24 : 14));
      const bw = level >= 10 ? 28 : 24;
      const bh = 11;
      const bx = Math.round(topLabel.x - bw * 0.5);
      const by = Math.round(topLabel.y - bh * 0.5);
      ctx.fillStyle = 'rgba(10, 13, 20, 0.90)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = tier >= 5 ? '#ffe787' : tier >= 4 ? '#c06bff' : tier >= 3 ? '#8ce8f5' : tier >= 2 ? '#4ae396' : '#f0b354';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
      ctx.fillStyle = tier >= 5 ? '#fff1ad' : tier >= 4 ? '#e8bfff' : tier >= 3 ? '#b5f6ff' : '#ffe099';
      ctx.font = 'bold 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`Lv.${level}`, topLabel.x, topLabel.y + 0.5);
    }
  }

  // Draws weathered post-apocalyptic survival props (wood crates, steel cases, rusty drums, vehicles, generators, workbenches, barricades, water tanks, pipes, fences, tents, campfires)
  function drawIsoProp(ctx, prop, camIsoX, camIsoY, viewW, viewH, timeSec = 0) {
    const { kind, wx, wy, wz = 0 } = prop;
    const toS = (x, y, z) => {
      const iso = worldToIso(x, y, z);
      return {
        x: Math.round(iso.ix - camIsoX + viewW * 0.5),
        y: Math.round(iso.iy - camIsoY + viewH * 0.5)
      };
    };

    if (kind === 'bench') {
      drawIsoBox(ctx, wx - 12, wy - 5, wz, 24, 10, 5, camIsoX, camIsoY, viewW, viewH, {
        top: '#7d5a3c', left: '#593e28', right: '#3d2a1b', edge: '#140f0b', topEdge: '#9e744e'
      });
      drawIsoBox(ctx, wx - 11, wy - 5, wz + 5, 22, 3, 6, camIsoX, camIsoY, viewW, viewH, {
        top: '#8c6544', left: '#61442c', right: '#45301e', edge: '#140f0b'
      });
      const bp = toS(wx, wy, wz + 5);
      ctx.fillStyle = '#2d3238';
      ctx.fillRect(bp.x - 6, bp.y - 1, 2, 2);
      ctx.fillRect(bp.x + 4, bp.y - 1, 2, 2);
    } else if (kind === 'table') {
      drawIsoBox(ctx, wx - 11, wy - 8, wz, 22, 16, 8, camIsoX, camIsoY, viewW, viewH, {
        top: '#785a42', left: '#523c2b', right: '#38291d', edge: '#14100d', topEdge: '#9c785a'
      });
      const tp = toS(wx, wy, wz + 10);
      // Tin mugs, ration tin, lantern
      ctx.fillStyle = '#6c7680';
      ctx.fillRect(tp.x - 5.5, tp.y - 3.5, 4, 4);
      ctx.fillStyle = '#a4b2bf';
      ctx.fillRect(tp.x - 5, tp.y - 3, 2, 1);
      ctx.fillStyle = '#8a6b43';
      ctx.fillRect(tp.x + 1, tp.y - 2, 5, 3);
      ctx.fillStyle = '#ffcf70';
      ctx.fillRect(tp.x - 1, tp.y - 5, 2, 4);
      ctx.fillStyle = '#ff8c38';
      ctx.fillRect(tp.x - 1, tp.y - 7, 2, 2);
    } else if (kind === 'barrel_pair') {
      // One rusted steel oil drum + one weathered slate-blue chemical drum
      drawIsoBox(ctx, wx - 9, wy - 6, wz, 10, 10, 15, camIsoX, camIsoY, viewW, viewH, {
        top: '#7a4532', left: '#663424', right: '#472217', edge: '#140c0a', topEdge: '#9c5c42'
      });
      drawIsoBox(ctx, wx + 2, wy - 3, wz, 10, 10, 14, camIsoX, camIsoY, viewW, viewH, {
        top: '#3e5461', left: '#2f434f', right: '#212f38', edge: '#0d1317', topEdge: '#587485'
      });
      const b1 = toS(wx - 4, wy - 1, wz + 9);
      const b2 = toS(wx + 7, wy + 2, wz + 8);
      ctx.fillStyle = '#2d1c16';
      ctx.fillRect(b1.x - 4.5, b1.y - 1, 9, 1.5);
      ctx.fillRect(b1.x - 4.5, b1.y + 4, 9, 1.5);
      ctx.fillStyle = '#526069';
      ctx.fillRect(b2.x - 4.5, b2.y - 1, 9, 1.5);
      ctx.fillStyle = '#c4783e';
      ctx.fillRect(b1.x - 2, b1.y - 5, 4, 1);
    } else if (kind === 'keg_stack') {
      // Stacked salvaged fuel/supply drums & olive jerrycan
      drawIsoBox(ctx, wx - 11, wy - 6, wz, 10, 11, 13, camIsoX, camIsoY, viewW, viewH, {
        top: '#6e3b2b', left: '#572d20', right: '#3b1d14', edge: '#120b09', topEdge: '#8f523e'
      });
      drawIsoBox(ctx, wx + 1, wy - 6, wz, 10, 11, 13, camIsoX, camIsoY, viewW, viewH, {
        top: '#4f5d48', left: '#3c4736', right: '#2b3327', edge: '#0e120c', topEdge: '#6c8062'
      });
      drawIsoBox(ctx, wx - 4, wy - 4, wz + 13, 9, 9, 9, camIsoX, camIsoY, viewW, viewH, {
        top: '#495e6b', left: '#364652', right: '#243038', edge: '#0d1114', topEdge: '#c9883e'
      });
    } else if (kind === 'sacks') {
      // Sandbags & tarp-wrapped supply bundles
      drawIsoBox(ctx, wx - 10, wy - 6, wz, 11, 10, 8, camIsoX, camIsoY, viewW, viewH, {
        top: '#9e8f75', left: '#786c57', right: '#595040', edge: '#1b1812', topEdge: '#b8a88c'
      });
      drawIsoBox(ctx, wx + 1, wy - 4, wz, 10, 10, 10, camIsoX, camIsoY, viewW, viewH, {
        top: '#8c7e65', left: '#6b5f4b', right: '#4f4637', edge: '#1b1812', topEdge: '#a8997c'
      });
      drawIsoBox(ctx, wx - 5, wy - 2, wz + 8, 9, 8, 6, camIsoX, camIsoY, viewW, viewH, {
        top: '#4c5c4a', left: '#384536', right: '#273026', edge: '#121712'
      });
    } else if (kind === 'crates') {
      // Weathered wooden crate + reinforced steel cargo case
      drawIsoBox(ctx, wx - 10, wy - 7, wz, 14, 14, 13, camIsoX, camIsoY, viewW, viewH, {
        top: '#8a623f', left: '#61432a', right: '#452f1c', edge: '#140e09', topEdge: '#ab7c52'
      });
      drawIsoBox(ctx, wx + 2, wy - 2, wz, 11, 11, 10, camIsoX, camIsoY, viewW, viewH, {
        top: '#525b63', left: '#3b4248', right: '#292e33', edge: '#101214', topEdge: '#78848f'
      });
      const cp = toS(wx - 3, wy, wz + 7);
      ctx.fillStyle = '#382414';
      ctx.fillRect(cp.x - 4, cp.y - 1, 8, 1);
      ctx.fillStyle = '#8c7a62';
      ctx.fillRect(cp.x - 4, cp.y - 4, 2, 1.5);
      ctx.fillRect(cp.x + 2, cp.y - 4, 2, 1.5);
    } else if (kind === 'cart') {
      // Salvaged industrial hand-trolley loaded with scrap & crates
      drawIsoBox(ctx, wx - 14, wy - 9, wz + 4, 28, 18, 8, camIsoX, camIsoY, viewW, viewH, {
        top: '#595e63', left: '#404448', right: '#2c2f33', edge: '#111214', topEdge: '#80878f'
      });
      drawIsoBox(ctx, wx - 10, wy - 5, wz + 12, 10, 10, 9, camIsoX, camIsoY, viewW, viewH, {
        top: '#8a623f', left: '#61432a', right: '#452f1c', edge: '#140e09'
      });
      drawIsoBox(ctx, wx + 2, wy - 5, wz + 12, 9, 10, 10, camIsoX, camIsoY, viewW, viewH, {
        top: '#6e3b2b', left: '#4f281d', right: '#381b13', edge: '#120a08', topEdge: '#8f523e'
      });
      const whL = toS(wx - 4, wy + 10, wz + 4);
      const whR = toS(wx + 8, wy + 10, wz + 4);
      ctx.strokeStyle = '#1f2226'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(whL.x, whL.y, 4, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(whR.x, whR.y, 4, 0, Math.PI * 2); ctx.stroke();
    } else if (kind === 'well' || kind === 'water_tank') {
      // Rusted corrugated cylindrical water cistern on steel tripod/frame (from prop sheet)
      drawIsoBox(ctx, wx - 12, wy - 12, wz, 24, 24, 6, camIsoX, camIsoY, viewW, viewH, {
        top: '#474a4f', left: '#34373b', right: '#242629', edge: '#101114', topEdge: '#666b73'
      });
      drawIsoBox(ctx, wx - 10, wy - 10, wz + 6, 3, 3, 10, camIsoX, camIsoY, viewW, viewH, {
        top: '#524038', left: '#3b2d27', right: '#291f1b', edge: '#120d0b'
      });
      drawIsoBox(ctx, wx + 7, wy - 10, wz + 6, 3, 3, 10, camIsoX, camIsoY, viewW, viewH, {
        top: '#524038', left: '#3b2d27', right: '#291f1b', edge: '#120d0b'
      });
      drawIsoBox(ctx, wx - 10, wy - 10, wz + 14, 20, 20, 22, camIsoX, camIsoY, viewW, viewH, {
        top: '#596973', left: '#47555e', right: '#323d45', edge: '#11161a', topEdge: '#8094a1'
      });
      const wt = toS(wx, wy + 10, wz + 25);
      ctx.fillStyle = '#7a422b';
      ctx.fillRect(wt.x - 7, wt.y - 3, 14, 3);
      ctx.fillStyle = '#d9c6a3';
      ctx.fillRect(wt.x - 2, wt.y - 8, 4, 4);
    } else if (kind === 'weapon_rack') {
      // Salvaged scrap-iron gear/workbench rack
      drawIsoBox(ctx, wx - 12, wy - 5, wz, 24, 10, 4, camIsoX, camIsoY, viewW, viewH, {
        top: '#52565c', left: '#3b3e42', right: '#292b2e', edge: '#101114'
      });
      const wr = toS(wx, wy, wz + 4);
      ctx.fillStyle = '#47362b';
      ctx.fillRect(wr.x - 10, wr.y - 16, 2, 16);
      ctx.fillRect(wr.x + 8, wr.y - 16, 2, 16);
      ctx.fillRect(wr.x - 10, wr.y - 14, 20, 2);
      ctx.fillStyle = '#8fa0b0';
      ctx.fillRect(wr.x - 6, wr.y - 19, 2, 14);
      ctx.fillRect(wr.x - 1, wr.y - 21, 2, 16);
      ctx.fillStyle = '#6e4532';
      ctx.fillRect(wr.x + 2, wr.y - 13, 6, 7);
      ctx.fillStyle = '#e6b25c';
      ctx.fillRect(wr.x + 4, wr.y - 11, 2, 3);
    } else if (kind === 'banner' || kind === 'sign_post') {
      // Survivor wooden/pipe sign & tattered emblem banner
      const bp = toS(wx, wy, wz);
      const sway = Math.sin(timeSec * 3.0 + wx * 0.1) > 0 ? 1 : 0;
      ctx.fillStyle = '#3b342e';
      ctx.fillRect(bp.x - 2, bp.y - 34, 3, 34);
      ctx.fillStyle = '#5c524a';
      ctx.fillRect(bp.x - 3, bp.y - 35, 14, 2);
      ctx.fillStyle = prop.bannerCol || '#7a352e';
      ctx.fillRect(bp.x + 1, bp.y - 32, 10 + sway, 14);
      ctx.fillStyle = '#d9c6a3';
      ctx.fillRect(bp.x + 4, bp.y - 28, 4, 4);
      ctx.fillStyle = prop.bannerCol || '#7a352e';
      ctx.fillRect(bp.x + 5, bp.y - 27, 2, 2);
    } else if (kind === 'planter') {
      // Cracked concrete tub overgrown with weeds & wild shrubs
      drawIsoBox(ctx, wx - 10, wy - 7, wz, 20, 14, 7, camIsoX, camIsoY, viewW, viewH, {
        top: '#473e34', left: '#5c5f63', right: '#404245', edge: '#151618', topEdge: '#73767a'
      });
      const ps = toS(wx, wy, wz + 9);
      ctx.fillStyle = '#2d4f31';
      ctx.fillRect(ps.x - 9, ps.y - 6, 18, 7);
      ctx.fillStyle = '#4a7542';
      ctx.fillRect(ps.x - 7, ps.y - 8, 14, 5);
      ctx.fillStyle = '#739954';
      ctx.fillRect(ps.x - 4, ps.y - 9, 4, 3);
      ctx.fillRect(ps.x + 2, ps.y - 7, 4, 2);
    } else if (kind === 'brazier' || kind === 'campfire') {
      // Burn barrel / campfire pit with glowing embers & warm ground bounce
      drawIsoBox(ctx, wx - 7, wy - 7, wz, 14, 14, 10, camIsoX, camIsoY, viewW, viewH, {
        top: '#2e2b29', left: '#573224', right: '#3d2218', edge: '#100c0a', topEdge: '#e67e35'
      });
      const bs = toS(wx, wy, wz + 11);
      const flk = Math.sin(timeSec * 12 + wx) > 0 ? 1 : 0;
      ctx.fillStyle = 'rgba(245, 146, 54, 0.28)';
      ctx.beginPath(); ctx.ellipse(bs.x, bs.y + 4, 28, 14, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e86223';
      ctx.fillRect(bs.x - 4, bs.y - 7 - flk, 8, 8);
      ctx.fillStyle = '#ffcf5c';
      ctx.fillRect(bs.x - 2, bs.y - 6 - flk, 4, 5);
      ctx.fillStyle = '#fff5bd';
      ctx.fillRect(bs.x - 1, bs.y - 4 - flk, 2, 2);
    } else if (kind === 'stall') {
      // Salvaged street market booth with patched striped tarp
      drawIsoBox(ctx, wx - 16, wy - 9, wz, 32, 18, 11, camIsoX, camIsoY, viewW, viewH, {
        top: '#785a40', left: '#523b29', right: '#3b291c', edge: '#140e0a'
      });
      drawIsoBox(ctx, wx - 15, wy - 8, wz + 11, 2, 2, 15, camIsoX, camIsoY, viewW, viewH, {
        top: '#524438', left: '#3b3027', right: '#29211b', edge: '#100c09'
      });
      drawIsoBox(ctx, wx + 13, wy - 8, wz + 11, 2, 2, 15, camIsoX, camIsoY, viewW, viewH, {
        top: '#524438', left: '#3b3027', right: '#29211b', edge: '#100c09'
      });
      const gd = toS(wx, wy, wz + 12);
      ctx.fillStyle = '#b57b42'; ctx.fillRect(gd.x - 9, gd.y - 3, 5, 3);
      ctx.fillStyle = '#5c784e'; ctx.fillRect(gd.x - 2, gd.y - 4, 4, 4);
      ctx.fillStyle = '#99473d'; ctx.fillRect(gd.x + 4, gd.y - 3, 4, 3);
      const colA = prop.awningCol || '#7a3b32';
      const colB = prop.awningAlt || '#bfb299';
      for (let st = 0; st < 4; st++) {
        const u0 = -16 + st * 8;
        const u1 = u0 + 8;
        const s0 = toS(wx + u0, wy - 9, wz + 27);
        const s1 = toS(wx + u1, wy - 9, wz + 27);
        const s2 = toS(wx + u1, wy + 11, wz + 21);
        const s3 = toS(wx + u0, wy + 11, wz + 21);
        ctx.fillStyle = (st % 2 === 0) ? colA : colB;
        ctx.beginPath();
        ctx.moveTo(s0.x, s0.y); ctx.lineTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.lineTo(s3.x, s3.y);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#181310'; ctx.lineWidth = 1; ctx.stroke();
      }
    } else if (kind === 'car_wreck') {
      // Abandoned rusted post-apocalyptic SUV / van hull
      const colBody = prop.carCol || '#3d4f57';
      const colSide = prop.carSide || '#2b383d';
      const colRoof = prop.carRoof || '#4e636b';
      const sh = toS(wx, wy, wz);
      ctx.fillStyle = 'rgba(0,0,0,0.44)';
      ctx.beginPath(); ctx.ellipse(sh.x, sh.y + 3, 26, 13, 0, 0, Math.PI * 2); ctx.fill();
      // Lower chassis
      drawIsoBox(ctx, wx - 22, wy - 12, wz + 3, 44, 24, 11, camIsoX, camIsoY, viewW, viewH, {
        top: colRoof, left: colBody, right: colSide, edge: '#101214', topEdge: '#7a4532'
      });
      // Cabin upper shell
      drawIsoBox(ctx, wx - 12, wy - 10, wz + 14, 24, 20, 9, camIsoX, camIsoY, viewW, viewH, {
        top: colRoof, left: colBody, right: colSide, edge: '#101214'
      });
      // Broken dark windshields + rust hood patch + flat tires
      const cp = toS(wx - 2, wy + 10, wz + 18);
      ctx.fillStyle = '#161b21';
      ctx.fillRect(cp.x - 8, cp.y - 3, 7, 5);
      ctx.fillRect(cp.x + 2, cp.y - 3, 7, 5);
      const hood = toS(wx + 16, wy, wz + 14);
      ctx.fillStyle = '#6e3a28';
      ctx.fillRect(hood.x - 5, hood.y - 2, 10, 4);
      const t1 = toS(wx - 12, wy + 12, wz + 3);
      const t2 = toS(wx + 12, wy + 12, wz + 3);
      ctx.fillStyle = '#141517';
      ctx.beginPath(); ctx.arc(t1.x, t1.y, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(t2.x, t2.y, 4.5, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'generator') {
      // Portable red/steel survival fuel generator with exhaust & control panel
      drawIsoBox(ctx, wx - 11, wy - 8, wz, 22, 16, 13, camIsoX, camIsoY, viewW, viewH, {
        top: '#8c352d', left: '#752b24', right: '#521d18', edge: '#140c0b', topEdge: '#474c52'
      });
      drawIsoBox(ctx, wx - 12, wy - 9, wz + 12, 24, 18, 2, camIsoX, camIsoY, viewW, viewH, {
        top: '#383c42', left: '#282b30', right: '#1d1f24', edge: '#0e0f12'
      });
      const gp = toS(wx, wy + 8, wz + 7);
      const vib = Math.sin(timeSec * 36 + wx) > 0 ? 0 : 1;
      ctx.fillStyle = '#1c2026';
      ctx.fillRect(gp.x - 6, gp.y - 4 + vib, 10, 6);
      ctx.fillStyle = '#4ae396';
      ctx.fillRect(gp.x - 4, gp.y - 2 + vib, 2, 2);
      ctx.fillStyle = '#ffb347';
      ctx.fillRect(gp.x, gp.y - 2 + vib, 2, 2);
    } else if (kind === 'workbench') {
      // Cluttered survival repair workbench with vise, tools & lamp
      drawIsoBox(ctx, wx - 15, wy - 8, wz, 30, 16, 10, camIsoX, camIsoY, viewW, viewH, {
        top: '#75563b', left: '#543d29', right: '#3b2a1c', edge: '#140e09', topEdge: '#99724f'
      });
      const wb = toS(wx, wy, wz + 11);
      ctx.fillStyle = '#323840'; ctx.fillRect(wb.x - 9, wb.y - 3, 5, 3);
      ctx.fillStyle = '#8fa0b0'; ctx.fillRect(wb.x - 2, wb.y - 2, 7, 2);
      ctx.fillStyle = '#c47b3b'; ctx.fillRect(wb.x + 6, wb.y - 3, 4, 3);
      ctx.fillStyle = '#ffd266'; ctx.fillRect(wb.x - 10, wb.y - 6, 3, 3);
    } else if (kind === 'barricade') {
      // Striped hazard roadblock sawhorse
      drawIsoBox(ctx, wx - 14, wy - 4, wz, 28, 8, 4, camIsoX, camIsoY, viewW, viewH, {
        top: '#4a4e54', left: '#34373b', right: '#25272b', edge: '#101114'
      });
      drawIsoBox(ctx, wx - 13, wy - 3, wz + 8, 26, 6, 7, camIsoX, camIsoY, viewW, viewH, {
        top: '#8c532b', left: '#9e472d', right: '#692d1c', edge: '#140d0a', topEdge: '#d99e42'
      });
      const br = toS(wx, wy + 3, wz + 11);
      ctx.fillStyle = '#e0cfb1';
      ctx.fillRect(br.x - 8, br.y - 2, 4, 4);
      ctx.fillRect(br.x, br.y - 2, 4, 4);
      ctx.fillRect(br.x + 7, br.y - 2, 3, 4);
    } else if (kind === 'cone') {
      const cp = toS(wx, wy, wz);
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath(); ctx.ellipse(cp.x, cp.y + 1, 6, 3, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2a2d33'; ctx.fillRect(cp.x - 4, cp.y - 2, 8, 3);
      ctx.fillStyle = '#c4522b'; ctx.fillRect(cp.x - 3, cp.y - 8, 6, 7);
      ctx.fillStyle = '#e0d6c5'; ctx.fillRect(cp.x - 2, cp.y - 6, 4, 2);
      ctx.fillStyle = '#d96b3b'; ctx.fillRect(cp.x - 1, cp.y - 10, 2, 3);
    } else if (kind === 'pipe_run') {
      // Heavy flanged industrial steel/rust pipeline segment with mossy concrete cradle
      const len = prop.len || 38;
      drawIsoBox(ctx, wx - len * 0.5, wy - 5, wz, 8, 10, 6, camIsoX, camIsoY, viewW, viewH, {
        top: '#525559', left: '#3a3d40', right: '#292b2e', edge: '#111214'
      });
      drawIsoBox(ctx, wx + len * 0.5 - 8, wy - 5, wz, 8, 10, 6, camIsoX, camIsoY, viewW, viewH, {
        top: '#525559', left: '#3a3d40', right: '#292b2e', edge: '#111214'
      });
      drawIsoBox(ctx, wx - len * 0.5 - 2, wy - 4, wz + 5, len + 4, 8, 9, camIsoX, camIsoY, viewW, viewH, {
        top: '#6e5245', left: '#593e32', right: '#3d2a22', edge: '#140e0b', topEdge: '#8a6857'
      });
    } else if (kind === 'tent') {
      // Patched canvas lean-to / survivor shelter tarp over wood crates
      drawIsoBox(ctx, wx - 16, wy - 12, wz, 32, 24, 14, camIsoX, camIsoY, viewW, viewH, {
        top: '#59634c', left: '#474f3d', right: '#343b2d', edge: '#131611', topEdge: '#788568'
      });
      const tp = toS(wx, wy + 12, wz + 7);
      ctx.fillStyle = '#181a1c';
      ctx.fillRect(tp.x - 6, tp.y - 6, 12, 10);
      ctx.fillStyle = '#8a623f';
      ctx.fillRect(tp.x - 12, tp.y - 1, 5, 5);
    } else if (kind === 'laundry') {
      // Clothesline strung between two crooked iron poles
      const pL = toS(wx - 18, wy, wz);
      const pR = toS(wx + 18, wy, wz);
      ctx.strokeStyle = '#3b3632'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(pL.x, pL.y); ctx.lineTo(pL.x, pL.y - 26); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(pR.x, pR.y); ctx.lineTo(pR.x, pR.y - 26); ctx.stroke();
      ctx.strokeStyle = '#8f8474'; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pL.x, pL.y - 24);
      ctx.quadraticCurveTo((pL.x + pR.x) * 0.5, (pL.y + pR.y) * 0.5 - 19, pR.x, pR.y - 24);
      ctx.stroke();
      const sway = Math.sin(timeSec * 2.5 + wx) * 1.2;
      const clothes = ['#7a5248', '#526370', '#8c7d5e'];
      for (let ci = 0; ci < 3; ci++) {
        const t = 0.24 + ci * 0.26;
        const cx = pL.x + (pR.x - pL.x) * t;
        const cy = pL.y + (pR.y - pL.y) * t - 22;
        ctx.fillStyle = clothes[ci];
        ctx.fillRect((cx - 3 + sway) | 0, cy | 0, 6, 8);
      }
    } else if (kind === 'scrap_pile') {
      drawIsoBox(ctx, wx - 11, wy - 7, wz, 14, 12, 6, camIsoX, camIsoY, viewW, viewH, {
        top: '#524942', left: '#3d3631', right: '#292421', edge: '#110f0e'
      });
      drawIsoBox(ctx, wx - 4, wy - 5, wz + 5, 11, 9, 5, camIsoX, camIsoY, viewW, viewH, {
        top: '#6e4532', left: '#523224', right: '#382218', edge: '#120b09'
      });
    } else if (kind === 'chain_fence') {
      // Rusted chain-link perimeter fence segment with concrete footing & hazard sign
      const len = prop.len || 44;
      drawIsoBox(ctx, wx - len * 0.5, wy - 3, wz, len, 6, 3, camIsoX, camIsoY, viewW, viewH, {
        top: '#4e5257', left: '#383b40', right: '#26282b', edge: '#111214'
      });
      const pL = toS(wx - len * 0.5 + 2, wy, wz + 3);
      const pM = toS(wx, wy, wz + 3);
      const pR = toS(wx + len * 0.5 - 2, wy, wz + 3);
      ctx.strokeStyle = '#5c626b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pL.x, pL.y); ctx.lineTo(pL.x, pL.y - 22);
      ctx.moveTo(pM.x, pM.y); ctx.lineTo(pM.x, pM.y - 22);
      ctx.moveTo(pR.x, pR.y); ctx.lineTo(pR.x, pR.y - 22);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(130, 140, 152, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pL.x, pL.y - 20); ctx.lineTo(pR.x, pR.y - 20);
      ctx.moveTo(pL.x, pL.y - 10); ctx.lineTo(pR.x, pR.y - 10);
      ctx.stroke();
      for (let t = 0.14; t < 0.92; t += 0.14) {
        const mx = pL.x + (pR.x - pL.x) * t;
        const my = pL.y + (pR.y - pL.y) * t;
        ctx.beginPath(); ctx.moveTo(mx - 2, my - 2); ctx.lineTo(mx + 2, my - 19); ctx.stroke();
      }
      if (prop.hasSign) {
        ctx.fillStyle = '#c4983d';
        ctx.fillRect((pM.x - 3) | 0, (pM.y - 16) | 0, 7, 7);
        ctx.fillStyle = '#181410';
        ctx.fillRect((pM.x - 1) | 0, (pM.y - 14) | 0, 3, 3);
      }
    }
  }

  // Draws chipped concrete & rusted iron staircase connecting two vertical levels cleanly
  function drawIsoStairs(ctx, wx, wy, zStart, zEnd, dx, dy, axis, steps, camIsoX, camIsoY, viewW, viewH) {
    const stepH = (zEnd - zStart) / steps;
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const sz = zStart + i * stepH;
      const nextZ = zStart + (i + 1) * stepH;
      const sx = axis === 'x' ? wx + dx * t : wx;
      const sy = axis === 'y' ? wy + dy * t : wy;
      const sdx = axis === 'x' ? (dx / steps) + 0.5 : dx;
      const sdy = axis === 'y' ? (dy / steps) + 0.5 : dy;
      const baseZ = Math.min(zStart, zEnd) - 6;
      const boxH = Math.max(4, Math.max(sz, nextZ) - baseZ);
      drawIsoBox(ctx, sx, sy, baseZ, sdx, sdy, boxH, camIsoX, camIsoY, viewW, viewH, {
        top: (i % 2 === 0) ? '#5e6266' : '#505458',
        left: '#3a3d40',
        right: '#26292c',
        edge: '#111317',
        topEdge: '#7b8085'
      });
    }
  }

  // =========================================================================
  // IsoCavernRenderer: Chunk-cached floor + depth-sorted destructible walls
  // and live Noita per-pixel Water/Lava/Sand/Obsidian/Fire/Gas/Steam
  // =========================================================================
  class IsoCavernRenderer {
    constructor(sim, biome, opts = {}) {
      this.sim = sim;
      this.biome = biome || {};
      this.cellSize = sim.cellSize;
      // Ensure cellTag exists on MatterSim for structured stone tiles / stairs / bridges / rune inlays
      if (!sim.cellTag) {
        sim.cellTag = new Uint8Array(sim.cols * sim.rows);
      }
      this.chunkSize = sim.chunkSize;
      this.pixelScale = Math.max(1, opts.pixelScale || 2);
      this.floorCanvases = new Array(sim.chunkCols * sim.chunkRows);
      this.chunkPxW = this.chunkSize * this.cellSize * 2 + 12;
      this.chunkPxH = this.chunkSize * this.cellSize + 116;
      this.chunkOriginX = this.chunkPxW * 0.5;
      this.chunkOriginY = 58;
    }

    setBiome(biome) {
      if (this.biome !== biome) {
        this.biome = biome || {};
        this.sim.chunkRenderDirty.fill(1);
      }
    }

    bakeFloorChunk(cx, cy) {
      const sim = this.sim;
      const cs = this.chunkSize;
      const ps = this.pixelScale;
      const cIdx = cy * sim.chunkCols + cx;
      let canvas = this.floorCanvases[cIdx];
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.width = Math.ceil(this.chunkPxW * ps);
        canvas.height = Math.ceil(this.chunkPxH * ps);
        this.floorCanvases[cIdx] = canvas;
      }
      const g = canvas.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.save();
      g.scale(ps, ps);

      const gxStart = cx * cs;
      const gyStart = cy * cs;
      const gxEnd = Math.min(sim.cols - 1, gxStart + cs - 1);
      const gyEnd = Math.min(sim.rows - 1, gyStart + cs - 1);
      const halfW = this.cellSize;
      const halfH = this.cellSize * 0.5;
      const MAT = EchoMatter.MAT;

      const b = this.biome || {};
      const baseDark = b.floorDark || '#101720';
      const baseMid = b.floorMid || '#1a2430';
      const baseHi = b.floorHi || '#293748';
      const baseDeep = b.floorDeep || '#0b1017';
      const masTopA = b.floorMasonryA || baseMid;
      const masTopB = b.floorMasonryB || baseDark;
      const masMidA = b.floorMid || '#1a2430';
      const masMidB = b.floorDark || '#121922';
      const stairTopA = b.stairTopA || '#43586e';
      const stairTopB = b.stairTopB || '#354659';
      const stairLeftCol = b.stairLeft || '#293747';
      const stairRightCol = b.stairRight || '#1f2a38';
      const stairHiCol = b.stairHighlight || '#7391b0';
      const bridgeTopA = b.bridgeTopA || '#5c4d3e';
      const bridgeTopB = b.bridgeTopB || '#4a3d31';
      const bridgeLeftCol = b.bridgeLeft || '#3b2e22';
      const bridgeRightCol = b.bridgeRight || '#2b2118';
      const bridgeTrimCol = b.bridgeTrim || '#75624d';
      const runeFloorA = b.runeFloorA || '#1e424f';
      const runeFloorB = b.runeFloorB || '#25525e';
      const runeGlowCol = b.runeGlow || '#5ef2d6';
      const frostTopA = b.frostTopA || '#7be6ff';
      const frostTopB = b.frostTopB || '#58c4e6';
      const skirtLeft = b.skirtLeft || '#121922';
      const skirtRight = b.skirtRight || '#0b1017';
      const tags = sim.cellTag;

      // Draw in back-to-front isometric order within chunk at 2x native resolution
      for (let gy = gyStart; gy <= gyEnd; gy++) {
        for (let gx = gxStart; gx <= gxEnd; gx++) {
          const lx = gx - gxStart;
          const ly = gy - gyStart;
          const i = gy * sim.cols + gx;
          const m = sim.mat[i];
          const fz = sim.floorZ[i];
          const v = sim.variant[i];
          const tag = tags ? tags[i] : 0;

          const localIx = (lx - ly) * this.cellSize;
          const localIy = (lx + ly) * this.cellSize * 0.5 - fz;
          const px = Math.round(this.chunkOriginX + localIx);
          const py = Math.round(this.chunkOriginY + localIy);

          const blockChecker = ((gx >> 1) + (gy >> 1)) & 1;

          let topCol = baseDark;
          if (m === MAT.BEDROCK) {
            topCol = '#0b0e14';
          } else if (m === MAT.OBSIDIAN) {
            topCol = (v & 1) ? '#20192e' : '#291f3b';
          } else if (m === MAT.ICE) {
            topCol = (v & 1) ? '#7ce8ff' : '#5cc8e6';
          } else if (tag === 6) {
            topCol = ((gx + gy) & 1) ? frostTopA : frostTopB;
          } else if (tag === 3) {
            topCol = ((gx + gy) & 1) ? bridgeTopA : bridgeTopB;
          } else if (tag === 2) {
            topCol = ((gx + gy) & 1) ? stairTopA : stairTopB;
          } else if (tag === 4) {
            topCol = ((gx ^ gy) & 1) ? runeFloorA : runeFloorB;
          } else if (tag === 1) {
            if (fz >= 10) {
              topCol = blockChecker ? masTopA : masTopB;
            } else if (fz <= -8) {
              topCol = blockChecker ? baseDeep : baseDark;
            } else {
              topCol = blockChecker ? masMidA : masMidB;
            }
          } else if (fz >= 12) {
            topCol = (v & 3) === 0 ? baseHi : baseMid;
          } else if (fz <= -10) {
            topCol = baseDeep;
          } else {
            topCol = (v & 7) === 0 ? baseMid : ((v & 1) ? masMidB : baseDark);
          }

          // Elevation step skirt on front edges if neighbor floorZ is lower
          const nxRight = gx + 1 < sim.cols ? sim.floorZ[gy * sim.cols + gx + 1] : fz;
          const nyDown = gy + 1 < sim.rows ? sim.floorZ[(gy + 1) * sim.cols + gx] : fz;
          const dropR = Math.max(0, fz - nxRight);
          const dropD = Math.max(0, fz - nyDown);
          if (dropD > 1.5) {
            g.fillStyle = tag === 2 ? stairLeftCol : tag === 3 ? bridgeLeftCol : skirtLeft;
            g.beginPath();
            g.moveTo(px - halfW, py);
            g.lineTo(px, py + halfH);
            g.lineTo(px, py + halfH + dropD);
            g.lineTo(px - halfW, py + dropD);
            g.closePath();
            g.fill();
            if (tag === 2 || dropD >= 4) {
              g.strokeStyle = tag === 2 ? stairHiCol : 'rgba(148, 188, 224, 0.34)';
              g.lineWidth = 0.75;
              g.beginPath();
              g.moveTo(px - halfW, py);
              g.lineTo(px, py + halfH);
              g.stroke();
            }
            if (dropD >= 7 && (v & 1)) {
              g.fillStyle = 'rgba(0,0,0,0.22)';
              g.fillRect(px - halfW + 1, py + 3, 2, Math.max(1, dropD - 4));
            }
          }
          if (dropR > 1.5) {
            g.fillStyle = tag === 2 ? stairRightCol : tag === 3 ? bridgeRightCol : skirtRight;
            g.beginPath();
            g.moveTo(px, py + halfH);
            g.lineTo(px + halfW, py);
            g.lineTo(px + halfW, py + dropR);
            g.lineTo(px, py + halfH + dropR);
            g.closePath();
            g.fill();
            if (tag === 2 || dropR >= 4) {
              g.strokeStyle = tag === 2 ? stairHiCol : 'rgba(118, 158, 194, 0.25)';
              g.lineWidth = 0.75;
              g.beginPath();
              g.moveTo(px, py + halfH);
              g.lineTo(px + halfW, py);
              g.stroke();
            }
          }

          // Draw top diamond
          g.beginPath();
          g.moveTo(px, py - halfH);
          g.lineTo(px + halfW + 0.5, py);
          g.lineTo(px, py + halfH + 0.5);
          g.lineTo(px - halfW - 0.5, py);
          g.closePath();
          g.fillStyle = topCol;
          g.fill();

          // High-density 0.5-logical (1px backing-pixel) floor details & stone texture
          if (m === MAT.AIR) {
            if (tag === 1) {
              if (((gx & 1) === 0 && (gy & 1) === 0)) {
                g.strokeStyle = 'rgba(8, 12, 20, 0.44)';
                g.lineWidth = 0.65;
                g.beginPath();
                g.moveTo(px, py - halfH);
                g.lineTo(px + halfW, py);
                g.lineTo(px, py + halfH);
                g.stroke();
              }
              if ((v & 7) === 1) {
                g.fillStyle = 'rgba(255, 255, 255, 0.08)';
                g.fillRect(px - 2, py - 1, 1.5, 1);
                g.fillRect(px + 1, py + 0.5, 1, 0.5);
              } else if ((v & 7) === 5) {
                g.fillStyle = 'rgba(0, 0, 0, 0.22)';
                g.fillRect(px - 1, py - 0.5, 2.5, 0.5);
              }
            } else if (tag === 2) {
              g.fillStyle = 'rgba(218, 240, 255, 0.30)';
              g.fillRect(px - 2.5, py - 1, 4.5, 0.75);
              g.fillStyle = 'rgba(12, 18, 28, 0.32)';
              g.fillRect(px - 2, py + 0.5, 4, 0.5);
            } else if (tag === 3) {
              // Plank grain & iron nail rivets
              g.fillStyle = bridgeTrimCol;
              g.fillRect(px - 3, py - 1, 6, 0.75);
              if (((gx + gy) & 1) === 0) {
                g.fillStyle = '#241a12';
                g.fillRect(px - 2, py + 0.5, 1, 0.75);
                g.fillRect(px + 1.5, py - 0.5, 1, 0.75);
              }
            } else if (tag === 4) {
              g.fillStyle = runeGlowCol;
              g.fillRect(px - 2, py - 1, 4, 1.5);
              g.fillStyle = '#ffffff';
              g.fillRect(px - 0.5, py - 0.5, 1, 0.5);
            } else if (tag === 6) {
              if (((gx + gy) & 3) === 0) {
                g.fillStyle = '#e3fbff';
                g.fillRect(px - 2, py - 1, 3.5, 0.75);
              } else if ((v & 7) === 2) {
                g.fillStyle = 'rgba(16, 64, 92, 0.28)';
                g.fillRect(px - 1.5, py, 3, 0.5);
              }
            } else {
              // Cracked concrete slabs, grit clusters, dark puddle spots & mossy weeds
              if ((v & 15) === 3) {
                g.fillStyle = b.vineDark || '#2f452d';
                g.fillRect(px - 2, py - 1, 3, 1.2);
                g.fillStyle = b.vineLight || '#55784c';
                g.fillRect(px - 0.5, py - 1.2, 1.2, 0.75);
              } else if ((v & 15) === 9) {
                g.fillStyle = 'rgba(220, 210, 195, 0.08)';
                g.fillRect(px - 1.5, py - 0.5, 1.5, 0.6);
                g.fillRect(px + 1, py + 0.5, 1, 0.6);
              } else if ((v & 31) === 17) {
                // Hairline fracture across floor slab
                g.fillStyle = 'rgba(4, 6, 10, 0.46)';
                g.fillRect(px - 2.5, py - 0.5, 3, 0.6);
                g.fillRect(px, py, 2, 0.6);
              } else if ((v & 63) === 42) {
                // Subtle damp oil/water puddle glint or drain grate slat
                g.fillStyle = 'rgba(18, 30, 38, 0.55)';
                g.fillRect(px - 2, py - 0.8, 4, 1.6);
                g.fillStyle = 'rgba(130, 175, 195, 0.14)';
                g.fillRect(px - 1, py - 0.4, 2, 0.6);
              }
            }
          }
        }
      }
      g.restore();
      sim.clearChunkRenderDirty(cx, cy);
      return canvas;
    }

    renderFloorChunks(ctx, camIsoX, camIsoY, viewW, viewH) {
      const sim = this.sim;
      const cs = this.chunkSize;
      const cell = this.cellSize;
      let rebaked = 0;

      // Viewport chunk bounds culling (essential for smooth 60fps on 20x larger maps)
      const cTL = screenToWorld(-140, -140, camIsoX, camIsoY, viewW, viewH, 48);
      const cTR = screenToWorld(viewW + 140, -140, camIsoX, camIsoY, viewW, viewH, 48);
      const cBL = screenToWorld(-140, viewH + 140, camIsoX, camIsoY, viewW, viewH, -48);
      const cBR = screenToWorld(viewW + 140, viewH + 140, camIsoX, camIsoY, viewW, viewH, -48);
      const chunkWorld = cs * cell;
      const minCx = Math.max(0, Math.floor(Math.min(cTL.wx, cTR.wx, cBL.wx, cBR.wx) / chunkWorld) - 1);
      const maxCx = Math.min(sim.chunkCols - 1, Math.ceil(Math.max(cTL.wx, cTR.wx, cBL.wx, cBR.wx) / chunkWorld) + 1);
      const minCy = Math.max(0, Math.floor(Math.min(cTL.wy, cTR.wy, cBL.wy, cBR.wy) / chunkWorld) - 1);
      const maxCy = Math.min(sim.chunkRows - 1, Math.ceil(Math.max(cTL.wy, cTR.wy, cBL.wy, cBR.wy) / chunkWorld) + 1);

      for (let cy = minCy; cy <= maxCy; cy++) {
        for (let cx = minCx; cx <= maxCx; cx++) {
          const originWx = cx * chunkWorld;
          const originWy = cy * chunkWorld;
          const iso = worldToIso(originWx, originWy, 0);
          const drawX = Math.round(iso.ix - camIsoX + viewW * 0.5 - this.chunkOriginX);
          const drawY = Math.round(iso.iy - camIsoY + viewH * 0.5 - this.chunkOriginY);

          if (drawX + this.chunkPxW < -32 || drawX > viewW + 32 ||
              drawY + this.chunkPxH < -32 || drawY > viewH + 32) {
            continue;
          }

          const cIdx = cy * sim.chunkCols + cx;
          if (sim.chunkRenderDirty[cIdx] && rebaked < 18) {
            this.bakeFloorChunk(cx, cy);
            rebaked++;
          } else if (!this.floorCanvases[cIdx]) {
            this.bakeFloorChunk(cx, cy);
          }

          const bmp = this.floorCanvases[cIdx];
          if (bmp) {
            ctx.drawImage(bmp, drawX, drawY, this.chunkPxW, this.chunkPxH);
          }
        }
      }
    }

    // Collects visible MatterSim depth items (walls, sand, water, lava, fire, gas, steam) and merges with dynamic actors
    renderDepthSortedWorld(ctx, camIsoX, camIsoY, viewW, viewH, timeSec, actors = []) {
      const sim = this.sim;
      const cell = this.cellSize;
      const halfW = cell;
      const halfH = cell * 0.5;
      const MAT = EchoMatter.MAT;
      const AIR_MAT = EchoMatter.AIR_MAT;
      const tags = sim.cellTag;

      const cTL = screenToWorld(-48, -48, camIsoX, camIsoY, viewW, viewH, 48);
      const cTR = screenToWorld(viewW + 48, -48, camIsoX, camIsoY, viewW, viewH, 48);
      const cBL = screenToWorld(-48, viewH + 96, camIsoX, camIsoY, viewW, viewH, -48);
      const cBR = screenToWorld(viewW + 48, viewH + 96, camIsoX, camIsoY, viewW, viewH, -48);

      const minWx = Math.min(cTL.wx, cTR.wx, cBL.wx, cBR.wx);
      const maxWx = Math.max(cTL.wx, cTR.wx, cBL.wx, cBR.wx);
      const minWy = Math.min(cTL.wy, cTR.wy, cBL.wy, cBR.wy);
      const maxWy = Math.max(cTL.wy, cTR.wy, cBL.wy, cBR.wy);

      const minGx = Math.max(0, Math.floor(minWx / cell));
      const maxGx = Math.min(sim.cols - 1, Math.ceil(maxWx / cell));
      const minGy = Math.max(0, Math.floor(minWy / cell));
      const maxGy = Math.min(sim.rows - 1, Math.ceil(maxWy / cell));

      const actorBuckets = new Map();
      for (let k = 0; k < actors.length; k++) {
        const a = actors[k];
        if (!a || typeof a.draw !== 'function') continue;
        const depthIdx = Math.max(minGx + minGy, Math.min(maxGx + maxGy, Math.round((a.wx + a.wy) / cell)));
        let list = actorBuckets.get(depthIdx);
        if (!list) {
          list = [];
          actorBuckets.set(depthIdx, list);
        }
        list.push(a);
      }

      const b = this.biome || {};
      const rockTop = b.wallHi || '#495870';
      const rockMid = b.wallMid || '#2c374a';
      const rockDark = b.wallDark || '#1b2230';
      const waterColA = b.waterColA || 'rgba(54, 168, 224, 0.86)';
      const waterColB = b.waterColB || 'rgba(38, 138, 198, 0.86)';
      const waterFoam = b.waterFoam || '#c8f5ff';
      const lavaColA = b.lavaColA || '#ff6a26';
      const lavaColB = b.lavaColB || '#e03c18';
      const lavaColC = b.lavaColC || '#a82210';
      const lavaCrust = b.lavaCrust || '#ffe275';
      const gasColA = b.gasColA || 'rgba(138, 224, 92, 0.42)';
      const gasColB = b.gasColB || 'rgba(202, 245, 118, 0.55)';
      const masTopA = b.masonryTopA || '#485a73';
      const masTopB = b.masonryTopB || '#3e4e63';
      const masLeftA = b.masonryLeftA || b.wallMid || '#2c394d';
      const masLeftB = b.masonryLeftB || '#263142';
      const masRightA = b.masonryRightA || b.wallDark || '#1c2433';
      const masRightB = b.masonryRightB || '#181e2b';
      const masTrim = b.masonryTrim || 'rgba(176, 212, 255, 0.22)';
      const altRockTop = b.altRockTop || '#5a5042';
      const minD = minGx + minGy;
      const maxD = maxGx + maxGy;
      const cxOff = viewW * 0.5 - camIsoX;
      const cyOff = viewH * 0.5 - camIsoY;

      for (let d = minD; d <= maxD; d++) {
        const gxStart = Math.max(minGx, d - maxGy);
        const gxEnd = Math.min(maxGx, d - minGy);
        for (let gx = gxStart; gx <= gxEnd; gx++) {
          const gy = d - gx;
          const i = gy * sim.cols + gx;
          const m = sim.mat[i];
          const am = sim.airMat[i];
          if (m === MAT.AIR && am === AIR_MAT.NONE) continue;

          const wx = (gx + 0.5) * cell;
          const wy = (gy + 0.5) * cell;
          const fz = sim.floorZ[i];
          const sx = Math.round((wx - wy) + cxOff);
          const sy = Math.round((wx + wy) * 0.5 - fz + cyOff);

          if (sx < -24 || sx > viewW + 24 || sy < -76 || sy > viewH + 56) continue;

          if (m === MAT.WATER) {
            const wave = Math.sin(timeSec * 4.5 + gx * 0.5 + gy * 0.3) * 0.5;
            ctx.fillStyle = ((gx + gy) & 1) ? waterColA : waterColB;
            drawIsoDiamond(ctx, sx, sy + wave, halfW, halfH);
            if (((sim.variant[i] + Math.floor(timeSec * 6)) & 7) === 0) {
              ctx.fillStyle = waterFoam;
              ctx.fillRect(sx - 2, sy - 1 + wave, 3.5, 0.75);
            } else if (((gx + gy + Math.floor(timeSec * 4)) & 11) === 0) {
              ctx.fillStyle = 'rgba(255,255,255,0.22)';
              ctx.fillRect(sx - 1, sy + 0.5 + wave, 2, 0.5);
            }
          } else if (m === MAT.LAVA) {
            const pulse = Math.sin(timeSec * 3.4 + gx * 0.6 + gy * 0.4);
            ctx.fillStyle = pulse > 0.2 ? lavaColA : (pulse > -0.3 ? lavaColB : lavaColC);
            drawIsoDiamond(ctx, sx, sy, halfW, halfH);
            if (((sim.variant[i] + Math.floor(timeSec * 4)) & 5) === 0) {
              ctx.fillStyle = lavaCrust;
              ctx.fillRect(sx - 1.5, sy - 1, 2.5, 1.5);
              ctx.fillStyle = '#fff9c4';
              ctx.fillRect(sx - 0.5, sy - 0.5, 1, 0.5);
            }
          } else if (m === MAT.SAND) {
            const sandH = 5;
            ctx.fillStyle = (sim.variant[i] & 1) ? '#d1b069' : '#bfa05a';
            drawIsoDiamond(ctx, sx, sy - sandH, halfW, halfH);
            ctx.fillStyle = '#8f723a';
            ctx.fillRect(sx - halfW, sy - sandH, halfW, sandH);
            ctx.fillStyle = '#73592a';
            ctx.fillRect(sx, sy - sandH, halfW, sandH);
            ctx.fillStyle = '#f2d999';
            ctx.fillRect(sx - 1, sy - sandH - 0.5, 2, 0.5);
          } else if (m === MAT.FIRE) {
            const fh = 8 + ((Math.sin(timeSec * 18 + gx + gy) + 1) * 5);
            ctx.fillStyle = Math.random() > 0.4 ? '#ff7d26' : '#ffe35c';
            ctx.fillRect(sx - 3, sy - fh, 6, fh);
            ctx.fillStyle = '#fff5b8';
            ctx.fillRect(sx - 1, sy - fh * 0.55, 2, fh * 0.4);
          } else if (EchoMatter.isBlockingMat(m)) {
            const wh = sim.wallH[i] || 30;
            const v = sim.variant[i];
            const tag = tags ? tags[i] : 0;
            const frontRightAir = gx + 1 >= sim.cols || !EchoMatter.isBlockingMat(sim.mat[gy * sim.cols + gx + 1]);
            const frontLeftAir = gy + 1 >= sim.rows || !EchoMatter.isBlockingMat(sim.mat[(gy + 1) * sim.cols + gx]);
            const syTop = sy - wh;

            let topFill = rockTop;
            let leftFill = rockMid;
            let rightFill = rockDark;
            if (m === MAT.BEDROCK) {
              topFill = '#222836'; leftFill = '#141822'; rightFill = '#0d1017';
            } else if (m === MAT.OBSIDIAN) {
              topFill = '#3b2c52'; leftFill = '#261b38'; rightFill = '#191126';
            } else if (m === MAT.ICE) {
              topFill = '#a8f4ff'; leftFill = '#6bcce6'; rightFill = '#4a9eb8';
            } else if (m === MAT.ORE_IRON) {
              topFill = '#9c7858'; leftFill = '#70533b'; rightFill = '#4f3a29';
            } else if (m === MAT.ORE_GOLD) {
              topFill = '#f0c44d'; leftFill = '#b38929'; rightFill = '#82611b';
            } else if (m === MAT.ORE_CORE) {
              topFill = '#6df5ff'; leftFill = '#3aa4bd'; rightFill = '#257085';
            } else if (tag === 5) {
              const chk = ((gx + gy) & 1);
              topFill = chk ? masTopA : masTopB;
              leftFill = chk ? masLeftA : masLeftB;
              rightFill = chk ? masRightA : masRightB;
            } else if ((v & 3) === 0) {
              topFill = altRockTop;
            }

            if (frontLeftAir) {
              ctx.beginPath();
              ctx.moveTo(sx - halfW, syTop);
              ctx.lineTo(sx, syTop + halfH);
              ctx.lineTo(sx, sy + halfH);
              ctx.lineTo(sx - halfW, sy);
              ctx.closePath();
              ctx.fillStyle = leftFill;
              ctx.fill();
              // Dark ambient occlusion line where the wall meets the floor
              ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.moveTo(sx - halfW, sy);
              ctx.lineTo(sx, sy + halfH);
              ctx.stroke();
              if (tag === 5 || (v & 3) === 1) {
                ctx.fillStyle = 'rgba(235, 225, 210, 0.12)';
                ctx.fillRect(sx - halfW, syTop + 0.5, halfW, 0.75);
                if (wh >= 18) {
                  ctx.fillStyle = 'rgba(6, 10, 16, 0.44)';
                  ctx.fillRect(sx - halfW, syTop + Math.round(wh * 0.48), halfW, 0.8);
                  if (tag === 5) {
                    ctx.fillRect(sx - halfW, syTop + Math.round(wh * 0.78), halfW, 0.6);
                    ctx.fillRect(sx - ((gx & 1) ? 3 : 4.5), syTop + 2, 0.6, Math.round(wh * 0.44));
                  }
                }
              }
              if ((v & 7) === 3 && wh >= 14) {
                ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
                ctx.fillRect(sx - 4, syTop + 6, 3, 1.5);
                ctx.fillStyle = 'rgba(118, 62, 38, 0.32)';
                ctx.fillRect(sx - 2, syTop + 3, 1.2, 5);
              }
            }
            if (frontRightAir) {
              ctx.beginPath();
              ctx.moveTo(sx, syTop + halfH);
              ctx.lineTo(sx + halfW, syTop);
              ctx.lineTo(sx + halfW, sy);
              ctx.lineTo(sx, sy + halfH);
              ctx.closePath();
              ctx.fillStyle = rightFill;
              ctx.fill();
              ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.moveTo(sx, sy + halfH);
              ctx.lineTo(sx + halfW, sy);
              ctx.stroke();
              if (tag === 5 && wh >= 18) {
                ctx.fillStyle = 'rgba(6, 10, 16, 0.38)';
                ctx.fillRect(sx, syTop + Math.round(wh * 0.48), halfW, 0.8);
              }
              if ((v & 7) === 5 && wh >= 16) {
                ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
                ctx.fillRect(sx + 2, syTop + 8, 2.5, 1.5);
              }
            }

            ctx.beginPath();
            ctx.moveTo(sx, syTop - halfH);
            ctx.lineTo(sx + halfW + 0.5, syTop);
            ctx.lineTo(sx, syTop + halfH + 0.5);
            ctx.lineTo(sx - halfW - 0.5, syTop);
            ctx.closePath();
            ctx.fillStyle = topFill;
            ctx.fill();

            if ((frontLeftAir || frontRightAir)) {
              // Crisp upper bevel outline separating wall crest from surrounding floor tiles
              ctx.strokeStyle = m === MAT.BEDROCK ? 'rgba(130, 148, 176, 0.22)' : 'rgba(255, 255, 255, 0.16)';
              ctx.lineWidth = 0.7;
              ctx.beginPath();
              if (frontLeftAir) {
                ctx.moveTo(sx - halfW, syTop);
                ctx.lineTo(sx, syTop + halfH);
              }
              if (frontRightAir) {
                ctx.moveTo(sx, syTop + halfH);
                ctx.lineTo(sx + halfW, syTop);
              }
              ctx.stroke();

              if (tag === 5) {
                ctx.fillStyle = masTrim;
                ctx.fillRect(sx - 2, syTop - 1, 4, 0.75);
              } else if (m === MAT.OBSIDIAN) {
                ctx.fillStyle = 'rgba(182, 134, 255, 0.35)';
                ctx.fillRect(sx - 2, syTop - 0.5, 3, 0.5);
              } else if (m === MAT.ICE) {
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(sx - 2, syTop - 0.5, 3, 0.75);
              } else if ((v & 3) === 2) {
                ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
                ctx.fillRect(sx - 1.5, syTop - 0.5, 2.5, 0.5);
              }
            }

            if (EchoMatter.isOreMat(m)) {
              ctx.fillStyle = m === MAT.ORE_CORE ? '#ffffff' : m === MAT.ORE_GOLD ? '#fff3a8' : '#e0ba94';
              ctx.fillRect(sx - 2, syTop - 1, 3, 1.5);
              if (frontLeftAir) {
                ctx.fillRect(sx - 4, syTop + 7, 2.5, 2.5);
                ctx.fillRect(sx - 2, syTop + 12, 1.5, 1.5);
              }
            }
          }

          if (am === AIR_MAT.GAS) {
            const bob = Math.sin(timeSec * 3.5 + gx + gy) * 3;
            ctx.fillStyle = gasColA;
            ctx.fillRect(sx - 4, sy - 16 + bob, 8, 6);
            ctx.fillStyle = gasColB;
            ctx.fillRect(sx - 2, sy - 15 + bob, 4, 3);
          } else if (am === AIR_MAT.STEAM) {
            const rise = (255 - sim.airLife[i]) * 0.18;
            ctx.fillStyle = 'rgba(220, 238, 248, 0.40)';
            ctx.fillRect(sx - 4, sy - 14 - rise, 8, 5);
          }
        }

        const bucket = actorBuckets.get(d);
        if (bucket) {
          if (bucket.length > 1) {
            bucket.sort((a, b) => ((a.wx + a.wy) - (b.wx + b.wy)) || ((a.wz || 0) - (b.wz || 0)));
          }
          for (let bi = 0; bi < bucket.length; bi++) {
            bucket[bi].draw(ctx);
          }
        }
      }
    }
  }

  return {
    worldToIso,
    isoToWorld,
    isoToScreen,
    screenToWorld,
    screenInputToWorldDelta,
    drawIsoDiamond,
    drawIsoBox,
    drawIsoBuilding,
    drawIsoProp,
    drawIsoStairs,
    IsoCavernRenderer
  };
}));
