(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.EchoMatter = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAT = {
    AIR: 0,
    ROCK: 1,
    BEDROCK: 2,
    ORE_IRON: 3,
    ORE_GOLD: 4,
    ORE_CORE: 5,
    SAND: 6,
    WATER: 7,
    LAVA: 8,
    OBSIDIAN: 9,
    FIRE: 10,
    ICE: 11
  };

  const AIR_MAT = {
    NONE: 0,
    GAS: 1,
    STEAM: 2
  };

  const MAT_PROPS = {
    [MAT.AIR]:      { name: 'air',      solid: false, liquid: false, destructible: false, flammable: false },
    [MAT.ROCK]:     { name: 'rock',     solid: true,  liquid: false, destructible: true,  flammable: false },
    [MAT.BEDROCK]:  { name: 'bedrock',  solid: true,  liquid: false, destructible: false, flammable: false },
    [MAT.ORE_IRON]: { name: 'ore_iron', solid: true,  liquid: false, destructible: true,  flammable: false, oreValue: 1 },
    [MAT.ORE_GOLD]: { name: 'ore_gold', solid: true,  liquid: false, destructible: true,  flammable: false, oreValue: 2 },
    [MAT.ORE_CORE]: { name: 'ore_core', solid: true,  liquid: false, destructible: true,  flammable: false, oreValue: 3 },
    [MAT.SAND]:     { name: 'sand',     solid: false, liquid: false, destructible: true,  flammable: false, powder: true },
    [MAT.WATER]:    { name: 'water',    solid: false, liquid: true,  destructible: false, flammable: false },
    [MAT.LAVA]:     { name: 'lava',     solid: false, liquid: true,  destructible: false, flammable: false, hot: true },
    [MAT.OBSIDIAN]: { name: 'obsidian', solid: true,  liquid: false, destructible: true,  flammable: false },
    [MAT.FIRE]:     { name: 'fire',     solid: false, liquid: false, destructible: false, flammable: false, hot: true },
    [MAT.ICE]:      { name: 'ice',      solid: true,  liquid: false, destructible: true,  flammable: false }
  };

  // Neighbor offsets (4-dir + 4-diag)
  const DX4 = [1, -1, 0, 0];
  const DY4 = [0, 0, 1, -1];
  const DX8 = [1, -1, 0, 0, 1, -1, 1, -1];
  const DY8 = [0, 0, 1, -1, 1, 1, -1, -1];

  function isBlockingMat(m) {
    return m === MAT.ROCK || m === MAT.BEDROCK || m === MAT.ORE_IRON ||
           m === MAT.ORE_GOLD || m === MAT.ORE_CORE || m === MAT.OBSIDIAN || m === MAT.ICE;
  }

  function isOreMat(m) {
    return m === MAT.ORE_IRON || m === MAT.ORE_GOLD || m === MAT.ORE_CORE;
  }

  function isDestructibleMat(m) {
    return m === MAT.ROCK || m === MAT.ORE_IRON || m === MAT.ORE_GOLD ||
           m === MAT.ORE_CORE || m === MAT.OBSIDIAN || m === MAT.ICE || m === MAT.SAND;
  }

  // Extensible material interaction rules
  const REACTIONS = [
    {
      name: 'water_cools_lava',
      match: (a, b) => (a === MAT.WATER && b === MAT.LAVA) || (a === MAT.LAVA && b === MAT.WATER),
      apply: (sim, idxA, idxB) => {
        const aIsLava = sim.mat[idxA] === MAT.LAVA;
        const lavaIdx = aIsLava ? idxA : idxB;
        const waterIdx = aIsLava ? idxB : idxA;
        sim.mat[lavaIdx] = MAT.OBSIDIAN;
        sim.temp[lavaIdx] = 45;
        sim.life[lavaIdx] = 0;
        sim.mat[waterIdx] = MAT.AIR;
        sim.airMat[waterIdx] = AIR_MAT.STEAM;
        sim.airLife[waterIdx] = 110;
        sim.markIdxDirty(lavaIdx, true);
        sim.markIdxDirty(waterIdx, true);
        sim.stats.obsidianFormed++;
        sim.stats.steamCreated++;
        return true;
      }
    },
    {
      name: 'water_extinguishes_fire',
      match: (a, b) => (a === MAT.WATER && b === MAT.FIRE) || (a === MAT.FIRE && b === MAT.WATER),
      apply: (sim, idxA, idxB) => {
        const fireIdx = sim.mat[idxA] === MAT.FIRE ? idxA : idxB;
        const waterIdx = fireIdx === idxA ? idxB : idxA;
        sim.mat[fireIdx] = MAT.AIR;
        sim.life[fireIdx] = 0;
        sim.temp[fireIdx] = 20;
        sim.airMat[fireIdx] = AIR_MAT.STEAM;
        sim.airLife[fireIdx] = 90;
        if (Math.random() < 0.35) {
          sim.mat[waterIdx] = MAT.AIR;
          sim.airMat[waterIdx] = AIR_MAT.STEAM;
          sim.airLife[waterIdx] = 85;
        }
        sim.markIdxDirty(fireIdx, true);
        sim.markIdxDirty(waterIdx, true);
        sim.stats.steamCreated++;
        return true;
      }
    },
    {
      name: 'water_melts_ice_slow',
      match: (a, b) => (a === MAT.LAVA && b === MAT.ICE) || (a === MAT.ICE && b === MAT.LAVA),
      apply: (sim, idxA, idxB) => {
        const iceIdx = sim.mat[idxA] === MAT.ICE ? idxA : idxB;
        sim.mat[iceIdx] = MAT.WATER;
        sim.airMat[iceIdx] = AIR_MAT.STEAM;
        sim.airLife[iceIdx] = 80;
        sim.markIdxDirty(iceIdx, true);
        return true;
      }
    }
  ];

  class MatterSim {
    constructor(cols, rows, cellSize = 6, opts = {}) {
      this.cols = Math.max(8, cols | 0);
      this.rows = Math.max(8, rows | 0);
      this.cellSize = cellSize;
      this.width = this.cols * cellSize;
      this.height = this.rows * cellSize;
      this.chunkSize = opts.chunkSize || 16;
      this.chunkCols = Math.ceil(this.cols / this.chunkSize);
      this.chunkRows = Math.ceil(this.rows / this.chunkSize);
      const total = this.cols * this.rows;
      const cTotal = this.chunkCols * this.chunkRows;

      this.mat = new Uint8Array(total);
      this.airMat = new Uint8Array(total);
      this.airLife = new Uint8Array(total);
      this.floorZ = new Int16Array(total);
      this.wallH = new Uint8Array(total);
      this.temp = new Int16Array(total);
      this.life = new Uint8Array(total);
      this.variant = new Uint8Array(total);
      this.fluidDepth = new Uint8Array(total);

      this.chunkActive = new Uint8Array(cTotal);
      this.chunkRenderDirty = new Uint8Array(cTotal);
      this.chunkNextActive = new Uint8Array(cTotal);
      this.chunkRenderDirty.fill(1);

      this.tickCount = 0;
      this.onGasIgnite = opts.onGasIgnite || null;
      this.pendingIgnitions = [];
      this.stats = {
        obsidianFormed: 0,
        steamCreated: 0,
        gasIgnited: 0,
        sandMoved: 0,
        waterMoved: 0,
        lavaMoved: 0
      };
    }

    idx(gx, gy) {
      return gy * this.cols + gx;
    }

    inBounds(gx, gy) {
      return gx >= 0 && gx < this.cols && gy >= 0 && gy < this.rows;
    }

    worldToGrid(wx, wy) {
      return {
        gx: Math.max(0, Math.min(this.cols - 1, Math.floor(wx / this.cellSize))),
        gy: Math.max(0, Math.min(this.rows - 1, Math.floor(wy / this.cellSize)))
      };
    }

    gridToWorld(gx, gy) {
      return {
        wx: (gx + 0.5) * this.cellSize,
        wy: (gy + 0.5) * this.cellSize
      };
    }

    markCellDirty(gx, gy, activateNeighbors = true) {
      if (gx < 0 || gx >= this.cols || gy < 0 || gy >= this.rows) return;
      const cs = this.chunkSize;
      const cx = (gx / cs) | 0;
      const cy = (gy / cs) | 0;
      const cIdx = cy * this.chunkCols + cx;
      this.chunkRenderDirty[cIdx] = 1;
      this.chunkActive[cIdx] = 2;
      this.chunkNextActive[cIdx] = 2;
      if (activateNeighbors) {
        const lx = gx % cs;
        const ly = gy % cs;
        if (lx <= 1 && cx > 0) this.wakeChunk(cx - 1, cy);
        if (lx >= cs - 2 && cx + 1 < this.chunkCols) this.wakeChunk(cx + 1, cy);
        if (ly <= 1 && cy > 0) this.wakeChunk(cx, cy - 1);
        if (ly >= cs - 2 && cy + 1 < this.chunkRows) this.wakeChunk(cx, cy + 1);
      }
    }

    wakeChunk(cx, cy) {
      if (cx < 0 || cx >= this.chunkCols || cy < 0 || cy >= this.chunkRows) return;
      const cIdx = cy * this.chunkCols + cx;
      this.chunkActive[cIdx] = Math.max(this.chunkActive[cIdx], 2);
      this.chunkNextActive[cIdx] = Math.max(this.chunkNextActive[cIdx], 2);
      this.chunkRenderDirty[cIdx] = 1;
    }

    markIdxDirty(i, activateNeighbors = true) {
      const gx = i % this.cols;
      const gy = (i / this.cols) | 0;
      this.markCellDirty(gx, gy, activateNeighbors);
    }

    markAllDirty() {
      this.chunkRenderDirty.fill(1);
      this.chunkActive.fill(2);
      this.chunkNextActive.fill(2);
    }

    clearChunkRenderDirty(cx, cy) {
      if (cx < 0 || cx >= this.chunkCols || cy < 0 || cy >= this.chunkRows) return;
      this.chunkRenderDirty[cy * this.chunkCols + cx] = 0;
    }

    setCell(gx, gy, material, opts = {}) {
      if (!this.inBounds(gx, gy)) return;
      const i = this.idx(gx, gy);
      this.mat[i] = material;
      if (opts.floorZ !== undefined) this.floorZ[i] = opts.floorZ;
      if (opts.wallH !== undefined) this.wallH[i] = opts.wallH;
      else if (isBlockingMat(material)) this.wallH[i] = opts.defaultWallH || 34;
      else if (material === MAT.SAND) this.wallH[i] = 10;
      else this.wallH[i] = 0;
      if (opts.variant !== undefined) this.variant[i] = opts.variant;
      else this.variant[i] = ((gx * 37 + gy * 73) & 255);
      if (opts.life !== undefined) this.life[i] = opts.life;
      if (opts.temp !== undefined) this.temp[i] = opts.temp;
      else if (material === MAT.LAVA) this.temp[i] = 420;
      else if (material === MAT.FIRE) this.temp[i] = 260;
      if (material === MAT.WATER || material === MAT.LAVA) {
        this.fluidDepth[i] = opts.depth || 4;
      } else {
        this.fluidDepth[i] = 0;
      }
      this.markCellDirty(gx, gy, true);
    }

    setAirCell(gx, gy, airType, life = 180) {
      if (!this.inBounds(gx, gy)) return;
      const i = this.idx(gx, gy);
      if (isBlockingMat(this.mat[i])) return;
      this.airMat[i] = airType;
      this.airLife[i] = Math.max(1, Math.min(255, life | 0));
      this.markCellDirty(gx, gy, true);
    }

    getMatAtWorld(wx, wy) {
      const gx = Math.floor(wx / this.cellSize);
      const gy = Math.floor(wy / this.cellSize);
      if (!this.inBounds(gx, gy)) return MAT.BEDROCK;
      return this.mat[gy * this.cols + gx];
    }

    getAirMatAtWorld(wx, wy) {
      const gx = Math.floor(wx / this.cellSize);
      const gy = Math.floor(wy / this.cellSize);
      if (!this.inBounds(gx, gy)) return AIR_MAT.NONE;
      return this.airMat[gy * this.cols + gx];
    }

    getFloorZAtWorld(wx, wy) {
      const gx = Math.max(0, Math.min(this.cols - 1, Math.floor(wx / this.cellSize)));
      const gy = Math.max(0, Math.min(this.rows - 1, Math.floor(wy / this.cellSize)));
      const i = gy * this.cols + gx;
      const m = this.mat[i];
      if (m === MAT.SAND) return this.floorZ[i] + 4;
      return this.floorZ[i];
    }

    isSolidAtWorld(wx, wy, entityZ = 0) {
      const gx = Math.floor(wx / this.cellSize);
      const gy = Math.floor(wy / this.cellSize);
      if (!this.inBounds(gx, gy)) return true;
      const i = gy * this.cols + gx;
      const m = this.mat[i];
      if (!isBlockingMat(m)) return false;
      const topZ = this.floorZ[i] + (this.wallH[i] || 32);
      return entityZ < topZ - 4;
    }

    isSolidRectWorld(wx, wy, ww, wh, entityZ = 0) {
      const minGx = Math.floor(wx / this.cellSize);
      const maxGx = Math.floor((wx + ww) / this.cellSize);
      const minGy = Math.floor(wy / this.cellSize);
      const maxGy = Math.floor((wy + wh) / this.cellSize);
      for (let gy = minGy; gy <= maxGy; gy++) {
        for (let gx = minGx; gx <= maxGx; gx++) {
          if (!this.inBounds(gx, gy)) return true;
          const i = gy * this.cols + gx;
          if (!isBlockingMat(this.mat[i])) continue;
          const topZ = this.floorZ[i] + (this.wallH[i] || 32);
          if (entityZ < topZ - 4) return true;
        }
      }
      return false;
    }

    carveCircle(wx, wy, radius, opts = {}) {
      const rCells = Math.ceil(radius / this.cellSize) + 1;
      const cGx = Math.floor(wx / this.cellSize);
      const cGy = Math.floor(wy / this.cellSize);
      const rSq = radius * radius;
      const craterDepth = opts.craterDepth !== undefined ? opts.craterDepth : 8;
      const ignite = Boolean(opts.ignite);

      const minedOres = [];
      const brokenRockPositions = [];
      let carvedCount = 0;

      for (let dy = -rCells; dy <= rCells; dy++) {
        const gy = cGy + dy;
        if (gy <= 1 || gy >= this.rows - 2) continue;
        for (let dx = -rCells; dx <= rCells; dx++) {
          const gx = cGx + dx;
          if (gx <= 1 || gx >= this.cols - 2) continue;
          const cw = (gx + 0.5) * this.cellSize;
          const ch = (gy + 0.5) * this.cellSize;
          const dSq = (cw - wx) * (cw - wx) + (ch - wy) * (ch - wy);
          if (dSq > rSq) continue;

          const i = gy * this.cols + gx;
          const m = this.mat[i];
          if (m === MAT.BEDROCK) continue;

          const falloff = 1 - Math.sqrt(dSq) / Math.max(1, radius);
          if (isDestructibleMat(m)) {
            if (isOreMat(m)) {
              minedOres.push({ type: m, wx: cw, wy: ch, floorZ: this.floorZ[i] });
            } else if (m === MAT.ROCK || m === MAT.OBSIDIAN) {
              if ((carvedCount & 3) === 0) brokenRockPositions.push({ wx: cw, wy: ch, mat: m });
            }
            this.mat[i] = MAT.AIR;
            this.wallH[i] = 0;
            this.fluidDepth[i] = 0;
            carvedCount++;
          }

          // Depress floor gently to create walkable craters that fluids pour into
          if (craterDepth > 0 && falloff > 0.25) {
            const drop = Math.round(craterDepth * falloff);
            this.floorZ[i] = Math.max(-36, this.floorZ[i] - drop);
          }

          if (m === MAT.WATER && falloff > 0.35) {
            this.airMat[i] = AIR_MAT.STEAM;
            this.airLife[i] = 85;
            this.mat[i] = MAT.AIR;
          }

          if (ignite) {
            if (this.airMat[i] === AIR_MAT.GAS) {
              this.igniteGasAt(gx, gy);
            } else if (this.mat[i] === MAT.AIR && falloff > 0.55 && Math.random() < 0.32) {
              this.mat[i] = MAT.FIRE;
              this.life[i] = 28 + ((Math.random() * 26) | 0);
              this.temp[i] = 280;
            }
          }
          this.markCellDirty(gx, gy, true);
        }
      }

      // Wake slightly larger ring so hanging water/sand/gas nearby begins spilling in
      const wakeR = rCells + 5;
      for (let gy = Math.max(1, cGy - wakeR); gy <= Math.min(this.rows - 2, cGy + wakeR); gy += 4) {
        for (let gx = Math.max(1, cGx - wakeR); gx <= Math.min(this.cols - 2, cGx + wakeR); gx += 4) {
          this.markCellDirty(gx, gy, true);
        }
      }

      return { carvedCount, minedOres, brokenRockPositions };
    }

    freezeCircle(wx, wy, radius) {
      const rCells = Math.ceil(radius / this.cellSize) + 1;
      const cGx = Math.floor(wx / this.cellSize);
      const cGy = Math.floor(wy / this.cellSize);
      const rSq = radius * radius;
      let frozen = 0;
      for (let dy = -rCells; dy <= rCells; dy++) {
        const gy = cGy + dy;
        if (gy <= 0 || gy >= this.rows - 1) continue;
        for (let dx = -rCells; dx <= rCells; dx++) {
          const gx = cGx + dx;
          if (gx <= 0 || gx >= this.cols - 1) continue;
          const cw = (gx + 0.5) * this.cellSize;
          const ch = (gy + 0.5) * this.cellSize;
          if ((cw - wx) * (cw - wx) + (ch - wy) * (ch - wy) > rSq) continue;
          const i = gy * this.cols + gx;
          const m = this.mat[i];
          if (m === MAT.WATER) {
            this.mat[i] = MAT.ICE;
            this.wallH[i] = 4;
            this.temp[i] = -20;
            frozen++;
          } else if (m === MAT.LAVA) {
            this.mat[i] = MAT.OBSIDIAN;
            this.wallH[i] = 4;
            this.temp[i] = 20;
            this.airMat[i] = AIR_MAT.STEAM;
            this.airLife[i] = 95;
            frozen++;
          } else if (m === MAT.FIRE) {
            this.mat[i] = MAT.AIR;
            this.life[i] = 0;
            frozen++;
          }
          if (this.airMat[i] === AIR_MAT.GAS) {
            this.airLife[i] = Math.min(this.airLife[i], 20);
          }
          this.markCellDirty(gx, gy, true);
        }
      }
      return frozen;
    }

    spawnStream(wx, wy, radius, matType, opts = {}) {
      const cGx = Math.floor(wx / this.cellSize);
      const cGy = Math.floor(wy / this.cellSize);
      const rCells = Math.max(1, Math.ceil(radius / this.cellSize));
      const isAir = opts.isAir === true;
      for (let dy = -rCells; dy <= rCells; dy++) {
        for (let dx = -rCells; dx <= rCells; dx++) {
          if (dx * dx + dy * dy > rCells * rCells) continue;
          const gx = cGx + dx;
          const gy = cGy + dy;
          if (!this.inBounds(gx, gy)) continue;
          const i = gy * this.cols + gx;
          if (isBlockingMat(this.mat[i])) continue;
          if (isAir) {
            this.setAirCell(gx, gy, matType, opts.life || 175);
          } else if (this.mat[i] === MAT.AIR) {
            this.setCell(gx, gy, matType, opts);
          }
        }
      }
    }

    igniteGasAt(gx, gy) {
      if (!this.inBounds(gx, gy)) return;
      const startIdx = gy * this.cols + gx;
      if (this.airMat[startIdx] !== AIR_MAT.GAS) return;
      // Flood-ignite connected gas pocket cleanly (capped per ignition burst)
      const queue = [startIdx];
      let head = 0;
      let count = 0;
      let sumX = 0;
      let sumY = 0;
      while (head < queue.length && count < 90) {
        const cur = queue[head++];
        if (this.airMat[cur] !== AIR_MAT.GAS) continue;
        this.airMat[cur] = AIR_MAT.NONE;
        this.airLife[cur] = 0;
        if (!isBlockingMat(this.mat[cur])) {
          this.mat[cur] = MAT.FIRE;
          this.life[cur] = 18 + ((Math.random() * 20) | 0);
          this.temp[cur] = 340;
        }
        const cgx = cur % this.cols;
        const cgy = (cur / this.cols) | 0;
        sumX += (cgx + 0.5) * this.cellSize;
        sumY += (cgy + 0.5) * this.cellSize;
        count++;
        this.markCellDirty(cgx, cgy, true);
        for (let d = 0; d < 4; d++) {
          const nx = cgx + DX4[d];
          const ny = cgy + DY4[d];
          if (this.inBounds(nx, ny)) {
            const ni = ny * this.cols + nx;
            if (this.airMat[ni] === AIR_MAT.GAS) queue.push(ni);
          }
        }
      }
      if (count > 0) {
        this.stats.gasIgnited += count;
        this.pendingIgnitions.push({
          wx: sumX / count,
          wy: sumY / count,
          intensity: Math.min(2.0, 0.5 + count / 28),
          cells: count
        });
      }
    }

    tryReaction(iA, iB) {
      const a = this.mat[iA];
      const b = this.mat[iB];
      if (a === b || a === MAT.AIR || b === MAT.AIR) return false;
      for (let r = 0; r < REACTIONS.length; r++) {
        if (REACTIONS[r].match(a, b)) {
          return REACTIONS[r].apply(this, iA, iB);
        }
      }
      return false;
    }

    swapCells(iA, iB) {
      const mA = this.mat[iA];
      const vA = this.variant[iA];
      const dA = this.fluidDepth[iA];
      const tA = this.temp[iA];
      const lA = this.life[iA];
      this.mat[iA] = this.mat[iB];
      this.variant[iA] = this.variant[iB];
      this.fluidDepth[iA] = this.fluidDepth[iB];
      this.temp[iA] = this.temp[iB];
      this.life[iA] = this.life[iB];
      this.mat[iB] = mA;
      this.variant[iB] = vA;
      this.fluidDepth[iB] = dA;
      this.temp[iB] = tA;
      this.life[iB] = lA;
      if (this.mat[iA] === MAT.SAND) this.wallH[iA] = 10;
      else if (this.mat[iA] === MAT.AIR) this.wallH[iA] = 0;
      if (this.mat[iB] === MAT.SAND) this.wallH[iB] = 10;
      else if (this.mat[iB] === MAT.AIR) this.wallH[iB] = 0;
      this.markIdxDirty(iA, true);
      this.markIdxDirty(iB, true);
    }

    step(dt = 1 / 60, activeWindow = null) {
      this.tickCount++;
      this.pendingIgnitions.length = 0;

      // Shift active chunk flags
      const totalChunks = this.chunkCols * this.chunkRows;
      for (let c = 0; c < totalChunks; c++) {
        this.chunkActive[c] = this.chunkNextActive[c];
        if (this.chunkNextActive[c] > 0) this.chunkNextActive[c]--;
      }

      const flipX = (this.tickCount & 1) === 1;
      const flipY = (this.tickCount & 2) === 2;
      const cs = this.chunkSize;

      let minCx = 0, maxCx = this.chunkCols - 1;
      let minCy = 0, maxCy = this.chunkRows - 1;
      if (activeWindow) {
        minCx = Math.max(0, Math.floor(activeWindow.minGx / cs));
        maxCx = Math.min(this.chunkCols - 1, Math.floor(activeWindow.maxGx / cs));
        minCy = Math.max(0, Math.floor(activeWindow.minGy / cs));
        maxCy = Math.min(this.chunkRows - 1, Math.floor(activeWindow.maxGy / cs));
      }

      for (let cyPass = 0; cyPass < this.chunkRows; cyPass++) {
        const cy = flipY ? (this.chunkRows - 1 - cyPass) : cyPass;
        if (cy < minCy || cy > maxCy) continue;
        for (let cxPass = 0; cxPass < this.chunkCols; cxPass++) {
          const cx = flipX ? (this.chunkCols - 1 - cxPass) : cxPass;
          if (cx < minCx || cx > maxCx) continue;
          const cIdx = cy * this.chunkCols + cx;
          if (this.chunkActive[cIdx] === 0) continue;

          const gxStart = cx * cs;
          const gxEnd = Math.min(this.cols - 1, gxStart + cs - 1);
          const gyStart = cy * cs;
          const gyEnd = Math.min(this.rows - 1, gyStart + cs - 1);

          for (let yOff = gyStart; yOff <= gyEnd; yOff++) {
            const gy = flipY ? (gyEnd - (yOff - gyStart)) : yOff;
            if (gy <= 0 || gy >= this.rows - 1) continue;
            for (let xOff = gxStart; xOff <= gxEnd; xOff++) {
              const gx = flipX ? (gxEnd - (xOff - gxStart)) : xOff;
              if (gx <= 0 || gx >= this.cols - 1) continue;

              const i = gy * this.cols + gx;
              const m = this.mat[i];
              const am = this.airMat[i];

              // 1. Update airborne layer (Gas & Rising Steam)
              if (am !== AIR_MAT.NONE) {
                this.stepAirCell(gx, gy, i, am);
              }

              if (m === MAT.AIR || m === MAT.ROCK || m === MAT.BEDROCK || m === MAT.OBSIDIAN ||
                  m === MAT.ICE || m === MAT.ORE_IRON || m === MAT.ORE_GOLD || m === MAT.ORE_CORE) {
                continue;
              }

              // 2. Fire combustion & decay
              if (m === MAT.FIRE) {
                this.stepFireCell(gx, gy, i);
                continue;
              }

              // 3. Sand avalanche / slope gravity
              if (m === MAT.SAND) {
                this.stepSandCell(gx, gy, i);
                continue;
              }

              // 4. Water slope flow + cooling reactions
              if (m === MAT.WATER) {
                this.stepWaterCell(gx, gy, i);
                continue;
              }

              // 5. Viscous Lava flow + ignition + reactions
              if (m === MAT.LAVA) {
                this.stepLavaCell(gx, gy, i);
              }
            }
          }
        }
      }

      if (this.pendingIgnitions.length > 0 && typeof this.onGasIgnite === 'function') {
        for (let k = 0; k < this.pendingIgnitions.length; k++) {
          this.onGasIgnite(this.pendingIgnitions[k]);
        }
      }
      return this.pendingIgnitions;
    }

    stepAirCell(gx, gy, i, am) {
      this.chunkNextActive[((gy / this.chunkSize) | 0) * this.chunkCols + ((gx / this.chunkSize) | 0)] = 2;
      if (this.airLife[i] <= 2) {
        this.airMat[i] = AIR_MAT.NONE;
        this.airLife[i] = 0;
        this.markCellDirty(gx, gy, false);
        return;
      }
      this.airLife[i] -= (am === AIR_MAT.STEAM ? 2 : 1);

      // Gas ignites on contact with fire or lava
      if (am === AIR_MAT.GAS) {
        const m = this.mat[i];
        if (m === MAT.FIRE || m === MAT.LAVA) {
          this.igniteGasAt(gx, gy);
          return;
        }
      }

      // Drift direction: steam drifts screen-up (-gx, -gy), gas drifts along local slope / gentle turbulence
      const driftRate = am === AIR_MAT.STEAM ? 0.62 : 0.22;
      if (Math.random() < driftRate) {
        const dx = am === AIR_MAT.STEAM
          ? (Math.random() < 0.7 ? -1 : (Math.random() < 0.5 ? 0 : 1))
          : ((Math.random() < 0.34) ? -1 : (Math.random() < 0.5 ? 1 : 0));
        const dy = am === AIR_MAT.STEAM
          ? (Math.random() < 0.7 ? -1 : 0)
          : ((Math.random() < 0.34) ? -1 : (Math.random() < 0.5 ? 1 : 0));
        const nx = gx + dx;
        const ny = gy + dy;
        if (this.inBounds(nx, ny)) {
          const ni = ny * this.cols + nx;
          if (!isBlockingMat(this.mat[ni]) && this.airMat[ni] === AIR_MAT.NONE) {
            this.airMat[ni] = am;
            this.airLife[ni] = this.airLife[i];
            this.airMat[i] = AIR_MAT.NONE;
            this.airLife[i] = 0;
            this.markCellDirty(gx, gy, false);
            this.markCellDirty(nx, ny, true);
          }
        }
      }
    }

    stepFireCell(gx, gy, i) {
      this.chunkNextActive[((gy / this.chunkSize) | 0) * this.chunkCols + ((gx / this.chunkSize) | 0)] = 2;
      if (this.airMat[i] === AIR_MAT.GAS) {
        this.igniteGasAt(gx, gy);
      }
      for (let d = 0; d < 4; d++) {
        const nx = gx + DX4[d];
        const ny = gy + DY4[d];
        if (!this.inBounds(nx, ny)) continue;
        const ni = ny * this.cols + nx;
        if (this.mat[ni] === MAT.WATER) {
          this.tryReaction(i, ni);
          return;
        }
        if (this.airMat[ni] === AIR_MAT.GAS) {
          this.igniteGasAt(nx, ny);
        }
      }
      if (this.life[i] <= 1) {
        this.mat[i] = MAT.AIR;
        this.life[i] = 0;
        this.temp[i] = 24;
        this.markCellDirty(gx, gy, true);
        return;
      }
      this.life[i] -= 1;
      if ((this.tickCount & 3) === 0 && Math.random() < 0.3) {
        this.markCellDirty(gx, gy, false);
      }
    }

    stepSandCell(gx, gy, i) {
      // Sand slides down elevation gradient (floorZ) or tumbles off edges into lower AIR/WATER
      const myZ = this.floorZ[i];
      let bestNi = -1;
      let bestDrop = 0;

      const startD = (this.tickCount + gx + gy) & 3;
      for (let step = 0; step < 8; step++) {
        const d = (startD + step) & 7;
        const nx = gx + DX8[d];
        const ny = gy + DY8[d];
        if (!this.inBounds(nx, ny)) continue;
        const ni = ny * this.cols + nx;
        const nm = this.mat[ni];
        if (nm === MAT.AIR || nm === MAT.WATER) {
          const drop = myZ - this.floorZ[ni] + (nm === MAT.AIR ? 1 : 0);
          if (myZ > this.floorZ[ni] && drop > bestDrop) {
            bestDrop = drop;
            bestNi = ni;
          }
        }
      }

      if (bestNi !== -1) {
        this.swapCells(i, bestNi);
        this.stats.sandMoved++;
      }
    }

    stepWaterCell(gx, gy, i) {
      const myZ = this.floorZ[i];
      let bestNi = -1;
      let bestScore = -999;
      const startD = (this.tickCount + gx * 5 + gy * 7) & 3;

      // 1. Check all 8 neighbors for Water+Lava/Fire reactions & downhill slope flow
      for (let step = 0; step < 8; step++) {
        const d = (startD + step) & 7;
        const nx = gx + DX8[d];
        const ny = gy + DY8[d];
        if (!this.inBounds(nx, ny)) continue;
        const ni = ny * this.cols + nx;
        const nm = this.mat[ni];
        if (nm === MAT.LAVA || nm === MAT.FIRE) {
          if (this.tryReaction(i, ni)) return;
        }
        if (nm === MAT.AIR) {
          const zDiff = myZ - this.floorZ[ni];
          if (zDiff > 0 && zDiff > bestScore) {
            bestScore = zDiff;
            bestNi = ni;
          }
        }
      }

      if (bestNi !== -1 && bestScore > 0) {
        this.swapCells(i, bestNi);
        this.stats.waterMoved++;
        return;
      }

      // 2. Lateral pressure diffusion on flat floor so breached pools flow out cleanly toward drops/basins
      // Prefer directions where water pressure behind pushes forward or nearby terrain drops lower
      let pushX = 0;
      let pushY = 0;
      for (let d = 0; d < 4; d++) {
        const nx = gx + DX4[d];
        const ny = gy + DY4[d];
        if (!this.inBounds(nx, ny)) continue;
        const ni = ny * this.cols + nx;
        if (this.mat[ni] === MAT.WATER) {
          pushX -= DX4[d];
          pushY -= DY4[d];
        }
      }

      let flatAirNi = -1;
      let flatBest = -999;
      for (let step = 0; step < 8; step++) {
        const d = (startD + step) & 7;
        const nx = gx + DX8[d];
        const ny = gy + DY8[d];
        if (!this.inBounds(nx, ny)) continue;
        const ni = ny * this.cols + nx;
        if (this.mat[ni] === MAT.AIR && this.floorZ[ni] <= myZ + 1) {
          const pressureAlign = DX8[d] * pushX + DY8[d] * pushY;
          // Look ahead 2 cells for steeper drop so water finds breaches/craters quickly
          const fx = Math.max(0, Math.min(this.cols - 1, nx + DX8[d] * 2));
          const fy = Math.max(0, Math.min(this.rows - 1, ny + DY8[d] * 2));
          const aheadDrop = myZ - this.floorZ[fy * this.cols + fx];
          const score = pressureAlign * 3 + (myZ - this.floorZ[ni]) * 6 + Math.max(0, aheadDrop);
          if (score > flatBest) {
            flatBest = score;
            flatAirNi = ni;
          }
        }
      }

      if (flatAirNi !== -1 && (flatBest > 0 || ((this.tickCount + gx + gy) & 3) === 0)) {
        this.swapCells(i, flatAirNi);
        this.stats.waterMoved++;
      }
    }

    stepLavaCell(gx, gy, i) {
      // Viscous lava flows slower (every 2 ticks) and hotter
      this.chunkNextActive[((gy / this.chunkSize) | 0) * this.chunkCols + ((gx / this.chunkSize) | 0)] = 2;

      // Ignite touching gas & react with touching water/ice
      if (this.airMat[i] === AIR_MAT.GAS) {
        this.igniteGasAt(gx, gy);
      }
      for (let d = 0; d < 4; d++) {
        const nx = gx + DX4[d];
        const ny = gy + DY4[d];
        if (!this.inBounds(nx, ny)) continue;
        const ni = ny * this.cols + nx;
        const nm = this.mat[ni];
        if (nm === MAT.WATER || nm === MAT.ICE) {
          if (this.tryReaction(i, ni)) return;
        }
        if (this.airMat[ni] === AIR_MAT.GAS) {
          this.igniteGasAt(nx, ny);
        }
      }

      if ((this.tickCount & 1) === 0) return;

      const myZ = this.floorZ[i];
      let bestNi = -1;
      let bestDrop = 0;
      const startD = (this.tickCount + gx + gy) & 3;
      for (let step = 0; step < 4; step++) {
        const d = (startD + step) & 3;
        const nx = gx + DX4[d];
        const ny = gy + DY4[d];
        if (!this.inBounds(nx, ny)) continue;
        const ni = ny * this.cols + nx;
        if (this.mat[ni] === MAT.AIR) {
          const drop = myZ - this.floorZ[ni];
          if (drop > bestDrop || (drop >= 0 && bestNi === -1 && Math.random() < 0.16)) {
            bestDrop = drop;
            bestNi = ni;
          }
        }
      }
      if (bestNi !== -1) {
        this.swapCells(i, bestNi);
        this.stats.lavaMoved++;
      }
    }
  }

  return {
    MAT,
    AIR_MAT,
    MAT_PROPS,
    REACTIONS,
    MatterSim,
    isBlockingMat,
    isOreMat,
    isDestructibleMat
  };
}));
