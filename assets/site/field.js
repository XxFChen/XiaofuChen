/* ==========================================================================
   Xiaofu Chen — Evaluation Landscape × Calibration Field (WebGL1 + 2D Fallback)
   Pure GPU Gaussian-disc point cloud + architectural calibration hairlines
   ========================================================================== */
(function () {
  'use strict';

  var TWO_PI = Math.PI * 2;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    var t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Minimal column-major 4x4 matrix math for 3D camera projection */
  function mat4Perspective(out, fovRad, aspect, near, far) {
    var f = 1.0 / Math.tan(fovRad * 0.5);
    var nf = 1.0 / (near - far);
    out[0] = f / aspect; out[1] = 0; out[2] = 0; out[3] = 0;
    out[4] = 0; out[5] = f; out[6] = 0; out[7] = 0;
    out[8] = 0; out[9] = 0; out[10] = (far + near) * nf; out[11] = -1;
    out[12] = 0; out[13] = 0; out[14] = 2 * far * near * nf; out[15] = 0;
  }

  function mat4LookAt(out, eye, target, up) {
    var zx = eye[0] - target[0];
    var zy = eye[1] - target[1];
    var zz = eye[2] - target[2];
    var zLen = Math.hypot(zx, zy, zz) || 1;
    zx /= zLen; zy /= zLen; zz /= zLen;

    var xx = up[1] * zz - up[2] * zy;
    var xy = up[2] * zx - up[0] * zz;
    var xz = up[0] * zy - up[1] * zx;
    var xLen = Math.hypot(xx, xy, xz) || 1;
    xx /= xLen; xy /= xLen; xz /= xLen;

    var yx = zy * xz - zz * xy;
    var yy = zz * xx - zx * xz;
    var yz = zx * xy - zy * xx;

    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    out[15] = 1;
  }

  function mat4Mul(out, a, b) {
    for (var col = 0; col < 4; col += 1) {
      var b0 = b[col * 4];
      var b1 = b[col * 4 + 1];
      var b2 = b[col * 4 + 2];
      var b3 = b[col * 4 + 3];
      out[col * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
      out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
      out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
  }

  /* Evaluation Landscape height function (twin capability peaks + contour harmonics) */
  function terrainHeight(x, z) {
    var d1 = (x - 0.35) * (x - 0.35) * 0.58 + (z + 0.2) * (z + 0.2) * 0.72;
    var d2 = (x + 1.05) * (x + 1.05) * 0.75 + (z - 0.55) * (z - 0.55) * 0.65;
    var d3 = (x - 1.55) * (x - 1.55) * 0.9 + (z - 0.75) * (z - 0.75) * 0.85;
    var peaks = 1.48 * Math.exp(-d1) + 0.96 * Math.exp(-d2) + 0.68 * Math.exp(-d3);
    var ridge = 0.2 * Math.sin(x * 1.45 + z * 0.85) * Math.exp(-0.14 * (x * x + z * z));
    var ripple = 0.08 * Math.cos(x * 3.1 - z * 2.4) * Math.exp(-0.12 * (x * x + z * z));
    return peaks + ridge + ripple - 0.48;
  }

  /* Build particle morph attributes for 5 chapters */
  function generateSceneData(count) {
    var rand = mulberry32(20260407);
    var pos0 = new Float32Array(count * 3);
    var pos1 = new Float32Array(count * 3);
    var pos2 = new Float32Array(count * 3);
    var pos3 = new Float32Array(count * 3);
    var pos4 = new Float32Array(count * 3);
    var seed = new Float32Array(count * 2);
    var signal = new Float32Array(count);

    var cols = Math.round(Math.sqrt(count * 0.78 * 1.25));
    var rows = Math.max(1, Math.round((count * 0.78) / cols));
    var latticeN = cols * rows;

    var clusters = [
      [-2.95,  1.42, -0.35, 0.42],
      [ 2.95,  1.38, -0.15, 0.44],
      [-2.85, -1.35,  0.38, 0.42],
      [ 2.95, -1.32,  0.32, 0.44],
      [ 2.35,  0.02, -0.95, 0.38]
    ];

    var gateX = [-1.05, 0.0, 1.05];

    for (var i = 0; i < count; i += 1) {
      var i3 = i * 3;
      var i2 = i * 2;
      var rA = rand();
      var rB = rand();
      var rC = rand();
      var rD = rand();

      seed[i2] = rA;
      seed[i2 + 1] = rB;

      /* ---------- Stage 0: TOPOGRAPHY (Lidar Contour Point-Cloud + Mist) ---------- */
      var x0, y0, z0, hVal;
      if (i < latticeN) {
        var gx = (i % cols) / Math.max(1, cols - 1) * 2 - 1;
        var gz = Math.floor(i / cols) / Math.max(1, rows - 1) * 2 - 1;
        x0 = gx * 3.15 + (rC - 0.5) * 0.065;
        z0 = gz * 2.45 + (rD - 0.5) * 0.065;
        hVal = terrainHeight(x0, z0);
        // Quantized iso-elevation contour ridges like lidar topography
        var level = Math.round(hVal * 12.0) / 12.0;
        var isoFrac = 1.0 - clamp(Math.abs(hVal - level) * 12.0, 0, 1);
        y0 = lerp(hVal, level, isoFrac * 0.62);
        var radialFade = Math.exp(-0.08 * (x0 * x0 + z0 * z0));
        signal[i] = clamp(((hVal + 0.52) / 1.52) * 0.76 + isoFrac * 0.34 * radialFade, 0.06, 1.0);
      } else if (rC < 0.55) {
        // Outer calibration ring datum
        var ang0 = rD * TWO_PI;
        var rad0 = 2.45 + (rA - 0.5) * 0.55;
        x0 = Math.cos(ang0) * rad0 * 1.12;
        z0 = Math.sin(ang0) * rad0 * 0.86;
        y0 = -0.5 + (rB - 0.5) * 0.045;
        signal[i] = 0.34 + 0.22 * rB;
      } else {
        // Suspended atmospheric dust above peaks (pre-calibration signal mist)
        var angM = rD * TWO_PI;
        var radM = Math.sqrt(rA) * 3.0;
        x0 = Math.cos(angM) * radM;
        z0 = Math.sin(angM) * radM * 0.82;
        y0 = terrainHeight(x0, z0) + 0.35 + rB * 1.35;
        signal[i] = 0.08 + rB * 0.16;
      }
      pos0[i3] = x0;
      pos0[i3 + 1] = y0;
      pos0[i3 + 2] = z0;

      var sig = signal[i];

      /* ---------- Stage 1: QUALITY GATE (3 Crisp Angled Aperture Planes + Beam) ---------- */
      var x1, y1, z1;
      if (sig > 0.42 && rC < 0.52) {
        // Focused high-signal collimated beam passing cleanly through gate centers
        var tBeam = (rD - 0.5) * 4.2;
        var radius = (0.045 + 0.16 * (1.0 - sig)) * (0.68 + 0.32 * Math.cos(tBeam * 0.85));
        var theta1 = tBeam * 3.1 + rA * TWO_PI;
        x1 = tBeam * 0.92;
        y1 = Math.cos(theta1) * radius + Math.sin(tBeam * 0.65) * 0.10;
        z1 = Math.sin(theta1) * radius;
      } else if (rB < 0.72) {
        // Three calibrated optical measurement gate planes angled cleanly for 3D depth reading
        var gIdx = i % 3;
        var gxCenter = gateX[gIdx];
        var halfSize = 0.92;
        var gy, gz;
        if (rC < 0.52) {
          var side = Math.floor(rA * 4);
          var posEdge = (rD * 2 - 1) * halfSize;
          if (side === 0) { gy = halfSize; gz = posEdge; }
          else if (side === 1) { gy = -halfSize; gz = posEdge; }
          else if (side === 2) { gy = posEdge; gz = halfSize; }
          else { gy = posEdge; gz = -halfSize; }
          gy += (rand() - 0.5) * 0.025;
          gz += (rand() - 0.5) * 0.025;
        } else {
          var ringAng = rA * TWO_PI;
          var ringRad = rD < 0.55 ? 0.38 : 0.66;
          gy = Math.cos(ringAng) * ringRad + (rand() - 0.5) * 0.02;
          gz = Math.sin(ringAng) * ringRad + (rand() - 0.5) * 0.02;
        }
        x1 = gxCenter - gz * 0.24;
        y1 = gy;
        z1 = gz * 0.97;
      } else {
        // Low-signal noise rejected outside aperture gates
        var outAng = rA * TWO_PI;
        var outR = 1.05 + rD * 0.95;
        x1 = (rC - 0.65) * 2.8;
        y1 = Math.cos(outAng) * outR;
        z1 = Math.sin(outAng) * outR;
      }
      pos1[i3] = x1;
      pos1[i3 + 1] = y1;
      pos1[i3 + 2] = z1;

      /* ---------- Stage 2: LATENT CLUSTERS (5 Multimodal Semantic Vector Manifolds) ---------- */
      var cObj = clusters[i % clusters.length];
      var u2 = rA * TWO_PI;
      var v2 = Math.acos(clamp(2 * rB - 1, -1, 1));
      var shell = lerp(0.18, 1.0, Math.pow(rC, 0.55)) * cObj[3] * (1.25 - sig * 0.45);
      pos2[i3]     = cObj[0] + shell * Math.sin(v2) * Math.cos(u2);
      pos2[i3 + 1] = cObj[1] + shell * Math.cos(v2) * 0.86;
      pos2[i3 + 2] = cObj[2] + shell * Math.sin(v2) * Math.sin(u2);

      /* ---------- Stage 3: TRAJECTORIES (7 Braided Parametric Policy Rollout Streams) ---------- */
      var sIdx = i % 7;
      var u3 = rA; // 0..1 along ribbon
      var phase = (sIdx / 7) * TWO_PI;
      var env = 1.18 * (1.0 - smoothstep(0.15, 0.96, u3) * 0.78);
      var wave = 0.24 * Math.sin(u3 * 5.2 + phase);
      var ribbonSpread = (rC - 0.5) * (0.045 + (1.0 - sig) * 0.08);
      var x3 = (u3 - 0.48) * 3.9;
      var y3 = Math.sin(u3 * 3.6 + phase) * env * 0.62 + Math.cos(phase * 2.0) * 0.14 + ribbonSpread;
      var z3 = Math.cos(u3 * 3.4 + phase) * env * 0.58 + wave + (rD - 0.5) * 0.07;
      pos3[i3] = x3;
      pos3[i3 + 1] = y3;
      pos3[i3 + 2] = z3;

      /* ---------- Stage 4: HORIZON (Tranquil Calibrated Plane & Gentle Atmospheric Mist) ---------- */
      if (rC < 0.82) {
        var hx = (rA * 2 - 1) * 4.4;
        var hz = (rB * 2 - 1) * 3.2;
        var hy = -0.62 + 0.14 * Math.sin(hx * 0.72 + hz * 0.45) + 0.06 * Math.cos(hx * 1.4 - hz);
        pos4[i3] = hx;
        pos4[i3 + 1] = hy;
        pos4[i3 + 2] = hz;
      } else {
        pos4[i3] = (rA * 2 - 1) * 4.0;
        pos4[i3 + 1] = -0.35 + rD * 1.75;
        pos4[i3 + 2] = (rB * 2 - 1) * 2.8;
      }
    }

    return {
      pos0: pos0, pos1: pos1, pos2: pos2, pos3: pos3, pos4: pos4,
      seed: seed, signal: signal, count: count
    };
  }

  /* Build crisp 3D architectural calibration hairlines (second WebGL pass) */
  function generateLineSets() {
    var sets = [];
    var i, j, a, b, rad, arr, s, x, z, y, px, py, pz, nx, ny, nz;

    /* Set 0: Draped 3D topographic contour meridians + elevated peak reticle + datum ring */
    arr = [];
    var xSlices = 10;
    var zSteps = 26;
    for (i = 0; i < xSlices; i += 1) {
      x = -2.85 + (i / (xSlices - 1)) * 5.7;
      for (j = 0; j < zSteps; j += 1) {
        var z0 = -2.2 + (j / zSteps) * 4.4;
        var z1 = -2.2 + ((j + 1) / zSteps) * 4.4;
        arr.push(x, terrainHeight(x, z0) + 0.015, z0);
        arr.push(x, terrainHeight(x, z1) + 0.015, z1);
      }
    }
    var zSlices = 8;
    var xSteps = 28;
    for (i = 0; i < zSlices; i += 1) {
      z = -2.1 + (i / (zSlices - 1)) * 4.2;
      for (j = 0; j < xSteps; j += 1) {
        var x0 = -2.9 + (j / xSteps) * 5.8;
        var x1 = -2.9 + ((j + 1) / xSteps) * 5.8;
        arr.push(x0, terrainHeight(x0, z) + 0.015, z);
        arr.push(x1, terrainHeight(x1, z) + 0.015, z);
      }
    }
    // Base datum ring & crosshairs
    rad = 2.65;
    for (i = 0; i < 64; i += 1) {
      a = (i / 64) * TWO_PI;
      b = ((i + 1) / 64) * TWO_PI;
      arr.push(Math.cos(a) * rad * 1.12, -0.5, Math.sin(a) * rad * 0.86);
      arr.push(Math.cos(b) * rad * 1.12, -0.5, Math.sin(b) * rad * 0.86);
    }
    arr.push(-3.1, -0.5, 0,  3.1, -0.5, 0);
    arr.push(0, -0.5, -2.5,  0, -0.5, 2.5);
    // Floating optical calibration reticle over main capability peak
    var rPeak = 0.72;
    for (i = 0; i < 48; i += 1) {
      a = (i / 48) * TWO_PI;
      b = ((i + 1) / 48) * TWO_PI;
      arr.push(0.35 + Math.cos(a) * rPeak, 0.86, -0.2 + Math.sin(a) * rPeak);
      arr.push(0.35 + Math.cos(b) * rPeak, 0.86, -0.2 + Math.sin(b) * rPeak);
    }
    arr.push(0.35 - rPeak * 0.25, 0.86, -0.2,  0.35 + rPeak * 0.25, 0.86, -0.2);
    arr.push(0.35, 0.86, -0.2 - rPeak * 0.25,  0.35, 0.86, -0.2 + rPeak * 0.25);
    sets.push(new Float32Array(arr));

    /* Set 1: Quality Gate angled frames + inner concentric circles + central optical axis */
    arr = [];
    var gx = [-1.05, 0.0, 1.05];
    var h = 0.92;
    var rings = [0.38, 0.66];
    for (i = 0; i < gx.length; i += 1) {
      x = gx[i];
      var zFront = h * 0.97;
      var dxFront = zFront * 0.24;
      arr.push(x + dxFront, -h, -zFront,  x + dxFront,  h, -zFront);
      arr.push(x + dxFront,  h, -zFront,  x - dxFront,  h,  zFront);
      arr.push(x - dxFront,  h,  zFront,  x - dxFront, -h,  zFront);
      arr.push(x - dxFront, -h,  zFront,  x + dxFront, -h, -zFront);
      for (var ri = 0; ri < rings.length; ri += 1) {
        rad = rings[ri];
        for (j = 0; j < 40; j += 1) {
          a = (j / 40) * TWO_PI;
          b = ((j + 1) / 40) * TWO_PI;
          var za = Math.sin(a) * rad * 0.97;
          var zb = Math.sin(b) * rad * 0.97;
          arr.push(x - Math.sin(a) * rad * 0.24, Math.cos(a) * rad, za);
          arr.push(x - Math.sin(b) * rad * 0.24, Math.cos(b) * rad, zb);
        }
      }
    }
    arr.push(-2.2, 0, 0,  2.2, 0, 0);
    sets.push(new Float32Array(arr));

    /* Set 2: Latent Cluster peripheral metric bridges + orbital rings */
    arr = [];
    var cl = [
      [-2.95,  1.42, -0.35, 0.50],
      [ 2.95,  1.38, -0.15, 0.52],
      [-2.85, -1.35,  0.38, 0.50],
      [ 2.95, -1.32,  0.32, 0.52],
      [ 2.35,  0.02, -0.95, 0.44]
    ];
    for (i = 0; i < cl.length; i += 1) {
      var n1 = cl[i];
      var n2 = cl[(i + 1) % cl.length];
      arr.push(n1[0], n1[1], n1[2], n2[0], n2[1], n2[2]);
      rad = n1[3];
      for (j = 0; j < 32; j += 1) {
        a = (j / 32) * TWO_PI;
        b = ((j + 1) / 32) * TWO_PI;
        arr.push(n1[0] + Math.cos(a) * rad, n1[1], n1[2] + Math.sin(a) * rad);
        arr.push(n1[0] + Math.cos(b) * rad, n1[1], n1[2] + Math.sin(b) * rad);
      }
    }
    arr.push(cl[0][0], cl[0][1], cl[0][2], cl[2][0], cl[2][1], cl[2][2]);
    arr.push(cl[1][0], cl[1][1], cl[1][2], cl[3][0], cl[3][1], cl[3][2]);
    sets.push(new Float32Array(arr));

    /* Set 3: 7 Braided continuous trajectory spline curves + double convergence reticle */
    arr = [];
    arr.push(-2.0, 0, 0,  2.05, 0, 0);
    var tSegs = 36;
    for (s = 0; s < 7; s += 1) {
      var phase = (s / 7) * TWO_PI;
      for (j = 0; j < tSegs; j += 1) {
        var u0 = j / tSegs;
        var u1 = (j + 1) / tSegs;
        var e0 = 1.18 * (1.0 - smoothstep(0.15, 0.96, u0) * 0.78);
        var e1 = 1.18 * (1.0 - smoothstep(0.15, 0.96, u1) * 0.78);
        px = (u0 - 0.48) * 3.9;
        py = Math.sin(u0 * 3.6 + phase) * e0 * 0.62 + Math.cos(phase * 2.0) * 0.14;
        pz = Math.cos(u0 * 3.4 + phase) * e0 * 0.58 + 0.24 * Math.sin(u0 * 5.2 + phase);
        nx = (u1 - 0.48) * 3.9;
        ny = Math.sin(u1 * 3.6 + phase) * e1 * 0.62 + Math.cos(phase * 2.0) * 0.14;
        nz = Math.cos(u1 * 3.4 + phase) * e1 * 0.58 + 0.24 * Math.sin(u1 * 5.2 + phase);
        arr.push(px, py, pz, nx, ny, nz);
      }
    }
    var convR = [0.44, 0.24];
    for (j = 0; j < convR.length; j += 1) {
      rad = convR[j];
      for (i = 0; i < 36; i += 1) {
        a = (i / 36) * TWO_PI;
        b = ((i + 1) / 36) * TWO_PI;
        arr.push(1.72, Math.cos(a) * rad, Math.sin(a) * rad);
        arr.push(1.72, Math.cos(b) * rad, Math.sin(b) * rad);
      }
    }
    sets.push(new Float32Array(arr));

    /* Set 4: 5 Horizon undulating latitude contour waves + cross datum axis */
    arr = [];
    var hzVals = [-2.2, -1.1, 0.0, 1.1, 2.2];
    var hSegs = 40;
    for (i = 0; i < hzVals.length; i += 1) {
      z = hzVals[i];
      for (j = 0; j < hSegs; j += 1) {
        px = -4.5 + (j / hSegs) * 9.0;
        nx = -4.5 + ((j + 1) / hSegs) * 9.0;
        py = -0.62 + 0.14 * Math.sin(px * 0.72 + z * 0.45) + 0.06 * Math.cos(px * 1.4 - z);
        ny = -0.62 + 0.14 * Math.sin(nx * 0.72 + z * 0.45) + 0.06 * Math.cos(nx * 1.4 - z);
        arr.push(px, py, z, nx, ny, z);
      }
    }
    arr.push(0, -0.62, -3.2,  0, -0.62, 3.2);
    sets.push(new Float32Array(arr));

    return sets;
  }

  /* Camera & per-chapter text-safe feather mask keyframes */
  var CAM_KEYS = [
    { eye: [-0.95, 1.35, 5.10], target: [-0.82, -0.04, 0.00], fov: 44, textZone: [-0.54,  0.04, 0.62, 0.62], textDim: 0.74 }, // 0: Overview
    { eye: [-1.42, 0.85, 5.00], target: [-1.06,  0.02, 0.00], fov: 42, textZone: [-0.48, -0.02, 0.60, 0.74], textDim: 0.78 }, // 1: Experience
    { eye: [-0.15, 0.45, 5.95], target: [ 0.00, -0.02, 0.00], fov: 46, textZone: [ 0.00, -0.02, 1.05, 0.64], textDim: 0.82 }, // 2: Publications
    { eye: [-1.72, 0.88, 5.15], target: [-1.36,  0.00, 0.00], fov: 44, textZone: [-0.42, -0.02, 0.70, 0.66], textDim: 0.84 }, // 3: Education
    { eye: [ 0.00, 0.68, 5.65], target: [ 0.00, -0.22, 0.00], fov: 46, textZone: [-0.46, -0.08, 0.62, 0.62], textDim: 0.72 }  // 4: Contact
  ];

  var VERT_SRC = [
    'precision highp float;',
    'attribute vec3 aPos0;',
    'attribute vec3 aPos1;',
    'attribute vec3 aPos2;',
    'attribute vec3 aPos3;',
    'attribute vec3 aPos4;',
    'attribute vec2 aSeed;',
    'attribute float aSignal;',
    'uniform mat4 uMvp;',
    'uniform float uChapter;',
    'uniform float uTime;',
    'uniform float uVelocity;',
    'uniform float uDpr;',
    'uniform vec2 uMouse;',
    'uniform float uMouseActive;',
    'uniform float uAspect;',
    'uniform vec4 uTextZone;',
    'uniform float uTextDim;',
    'varying float vAlpha;',
    'varying float vSignal;',
    'varying float vScan;',
    'void main() {',
    '  float seg = floor(clamp(uChapter, 0.0, 3.9999));',
    '  float f = clamp(uChapter - seg, 0.0, 1.0);',
    '  float localF = smoothstep(0.0, 1.0, clamp((f - aSeed.x * 0.24) / 0.76, 0.0, 1.0));',
    '  vec3 pA = aPos0; vec3 pB = aPos1;',
    '  if (seg > 0.5 && seg < 1.5) { pA = aPos1; pB = aPos2; }',
    '  else if (seg > 1.5 && seg < 2.5) { pA = aPos2; pB = aPos3; }',
    '  else if (seg > 2.5) { pA = aPos3; pB = aPos4; }',
    '  vec3 pos = mix(pA, pB, localF);',
    '  float breath = sin(uTime * 0.65 + aSeed.x * 6.2831 + pos.x * 0.9) * (0.025 + (1.0 - aSignal) * 0.03);',
    '  pos.y += breath;',
    '  pos.z += cos(uTime * 0.45 + aSeed.y * 6.2831) * 0.02;',
    '  pos.z -= uVelocity * (0.28 + (1.0 - aSignal) * 0.32);',
    '  vec4 clip = uMvp * vec4(pos, 1.0);',
    '  vec2 ndc = clip.xy / max(0.001, clip.w);',
    '  vec2 diff = (ndc - uMouse) * vec2(uAspect, 1.0);',
    '  float dist = length(diff);',
    '  float mForce = exp(-dist * dist * 16.0) * uMouseActive;',
    '  vec2 push = normalize(diff + vec2(0.0001, 0.0002)) * mForce * 0.065;',
    '  clip.xy += push * clip.w;',
    '  clip.z -= mForce * 0.04;',
    '  float diag = pos.x * 0.78 + pos.z * 0.52;',
    '  float scanCoord = sin(uTime * 0.42) * 2.9;',
    '  float scan = exp(-pow((diag - scanCoord) / 0.44, 2.0));',
    '  float flowPulse = 0.0;',
    '  if (uChapter > 2.2 && uChapter < 3.8) {',
    '    float fw = sin(pos.x * 2.2 - uTime * 2.4 + aSeed.x * 1.5) * 0.5 + 0.5;',
    '    flowPulse = pow(fw, 4.0) * (1.0 - abs(uChapter - 3.0) * 1.1);',
    '  }',
    '  vec2 tz = (ndc - uTextZone.xy) / max(vec2(0.05), uTextZone.zw);',
    '  float textMask = 1.0 - uTextDim * exp(-dot(tz, tz) * 1.45);',
    '  float aspectScale = smoothstep(0.6, 1.15, uAspect) * 0.22 + 0.78;',
    '  float mobileSoft = mix(0.76, 1.0, smoothstep(0.65, 1.1, uAspect));',
    '  float depthAtten = clamp(7.0 / max(1.8, clip.w), 0.34, 1.4);',
    '  float baseSize = mix(1.75, 3.85, aSignal) + aSeed.y * 1.05 + scan * 1.35 + flowPulse * 1.15 + mForce * 1.2;',
    '  gl_PointSize = clamp(baseSize * depthAtten * aspectScale * uDpr, 1.5, 10.8);',
    '  float alpha = mix(0.28, 0.88, aSignal) + scan * 0.28 + flowPulse * 0.26 + mForce * 0.22;',
    '  vAlpha = clamp(alpha * textMask * mobileSoft, 0.04, 0.95);',
    '  vSignal = aSignal;',
    '  vScan = clamp(scan + flowPulse * 0.85 + mForce * 0.75, 0.0, 1.0);',
    '  gl_Position = clip;',
    '}'
  ].join('\n');

  var FRAG_SRC = [
    'precision mediump float;',
    'varying float vAlpha;',
    'varying float vSignal;',
    'varying float vScan;',
    'void main() {',
    '  vec2 uv = gl_PointCoord * 2.0 - 1.0;',
    '  float r2 = dot(uv, uv);',
    '  if (r2 > 1.0) discard;',
    '  float edge = smoothstep(1.0, 0.24, r2);',
    '  float core = exp(-r2 * 3.1);',
    '  float a = vAlpha * mix(edge * 0.65, core, 0.52);',
    '  if (a < 0.004) discard;',
    '  vec3 mistCol = vec3(0.32, 0.57, 0.96);',
    '  vec3 ridgeCol = vec3(0.14, 0.34, 0.96);',
    '  vec3 cobaltCol = vec3(0.055, 0.145, 0.96);',
    '  vec3 col = mix(mistCol, ridgeCol, smoothstep(0.15, 0.72, vSignal));',
    '  col = mix(col, cobaltCol, clamp(vScan * 0.85 + max(0.0, vSignal - 0.70) * 1.7, 0.0, 1.0));',
    '  gl_FragColor = vec4(col * a, a);',
    '}'
  ].join('\n');

  var LINE_VERT_SRC = [
    'precision highp float;',
    'attribute vec3 aPos;',
    'uniform mat4 uMvp;',
    'varying vec2 vNdc;',
    'void main() {',
    '  vec4 clip = uMvp * vec4(aPos, 1.0);',
    '  vNdc = clip.xy / max(0.001, clip.w);',
    '  gl_Position = clip;',
    '}'
  ].join('\n');

  var LINE_FRAG_SRC = [
    'precision mediump float;',
    'uniform float uLineAlpha;',
    'uniform vec4 uTextZone;',
    'uniform float uTextDim;',
    'varying vec2 vNdc;',
    'void main() {',
    '  vec2 tz = (vNdc - uTextZone.xy) / max(vec2(0.05), uTextZone.zw);',
    '  float textMask = 1.0 - uTextDim * exp(-dot(tz, tz) * 1.45);',
    '  float a = uLineAlpha * textMask;',
    '  vec3 col = vec3(0.10, 0.22, 0.96);',
    '  gl_FragColor = vec4(col * a, a);',
    '}'
  ].join('\n');

  function compileShader(gl, type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function linkProgram(gl, vsSrc, fsSrc) {
    var vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    var fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  function createBuffer(gl, typedArray) {
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, typedArray, gl.STATIC_DRAW);
    return buf;
  }

  function init() {
    var canvas = document.getElementById('eval-field');
    if (!canvas) {
      window.EvalField = { setScroll: function () {}, mode: 'none', resize: function () {} };
      return;
    }

    var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var finePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    var isMobile = (window.innerWidth || 1280) < 768;
    var particleCount = isMobile ? 4200 : 11200;
    var data = generateSceneData(particleCount);
    var lineSets = generateLineSets();

    var width = 1280;
    var height = 820;
    var dpr = 1;
    var aspect = 1.56;

    var targetChapter = 0;
    var smoothChapter = 0;
    var velocity = 0;
    var targetMouseX = 0;
    var targetMouseY = 0;
    var mouseX = 0;
    var mouseY = 0;
    var targetMouseActive = 0;
    var mouseActive = 0;

    if (finePointer && !reducedMotion) {
      window.addEventListener('pointermove', function (e) {
        if (!width || !height) return;
        targetMouseX = (e.clientX / width) * 2 - 1;
        targetMouseY = 1 - (e.clientY / height) * 2;
        targetMouseActive = 1;
      }, { passive: true });
      window.addEventListener('pointerleave', function () {
        targetMouseActive = 0;
      }, { passive: true });
    }

    var projMat = new Float32Array(16);
    var viewMat = new Float32Array(16);
    var mvpMat = new Float32Array(16);
    var eye = [0, 0, 5];
    var look = [0, 0, 0];
    var up = [0, 1, 0];

    function computeCamera(chap, tSec) {
      var seg = Math.floor(clamp(chap, 0, 3.9999));
      var f = smoothstep(0, 1, chap - seg);
      var k0 = CAM_KEYS[seg];
      var k1 = CAM_KEYS[seg + 1];
      var dBias = smoothstep(0.75, 1.15, aspect);

      var swayX = reducedMotion ? 0 : Math.sin(tSec * 0.22) * 0.08;
      var swayY = reducedMotion ? 0 : Math.cos(tSec * 0.18) * 0.04;

      eye[0] = lerp(k0.eye[0], k1.eye[0], f) * dBias + swayX - mouseX * 0.18;
      eye[1] = lerp(k0.eye[1], k1.eye[1], f) + swayY - mouseY * 0.10 + (1.0 - dBias) * 0.38;
      eye[2] = lerp(k0.eye[2], k1.eye[2], f) + (1.0 - dBias) * 1.15;

      look[0] = lerp(k0.target[0], k1.target[0], f) * dBias;
      look[1] = lerp(k0.target[1], k1.target[1], f) + (1.0 - dBias) * 0.28;
      look[2] = lerp(k0.target[2], k1.target[2], f);

      var fov = lerp(k0.fov, k1.fov, f) * (Math.PI / 180);
      var tzX = lerp(0.0, lerp(k0.textZone[0], k1.textZone[0], f), dBias);
      var tzY = lerp(0.08, lerp(k0.textZone[1], k1.textZone[1], f), dBias);
      var tzRx = lerp(0.95, lerp(k0.textZone[2], k1.textZone[2], f), dBias);
      var tzRy = lerp(0.68, lerp(k0.textZone[3], k1.textZone[3], f), dBias);
      var textDim = lerp(0.74, lerp(k0.textDim, k1.textDim, f), dBias);

      mat4Perspective(projMat, fov, aspect, 0.2, 40.0);
      mat4LookAt(viewMat, eye, look, up);
      mat4Mul(mvpMat, projMat, viewMat);
      return {
        textZone: [tzX, tzY, tzRx, tzRy],
        textDim: textDim
      };
    }

    var gl = null;
    try {
      gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' })
        || canvas.getContext('experimental-webgl', { alpha: true, antialias: true, premultipliedAlpha: true });
    } catch (e) {
      gl = null;
    }

    var pointProg = gl ? linkProgram(gl, VERT_SRC, FRAG_SRC) : null;
    var lineProg = gl ? linkProgram(gl, LINE_VERT_SRC, LINE_FRAG_SRC) : null;

    if (gl && pointProg && lineProg) {
      var bufs = [
        createBuffer(gl, data.pos0),
        createBuffer(gl, data.pos1),
        createBuffer(gl, data.pos2),
        createBuffer(gl, data.pos3),
        createBuffer(gl, data.pos4)
      ];
      var seedBuf = createBuffer(gl, data.seed);
      var sigBuf = createBuffer(gl, data.signal);

      var lineBufs = lineSets.map(function (ls) {
        return { buf: createBuffer(gl, ls), vertCount: Math.floor(ls.length / 3) };
      });

      var pAttr = {
        pos0: gl.getAttribLocation(pointProg, 'aPos0'),
        pos1: gl.getAttribLocation(pointProg, 'aPos1'),
        pos2: gl.getAttribLocation(pointProg, 'aPos2'),
        pos3: gl.getAttribLocation(pointProg, 'aPos3'),
        pos4: gl.getAttribLocation(pointProg, 'aPos4'),
        seed: gl.getAttribLocation(pointProg, 'aSeed'),
        sig:  gl.getAttribLocation(pointProg, 'aSignal')
      };
      var pUni = {
        mvp: gl.getUniformLocation(pointProg, 'uMvp'),
        chapter: gl.getUniformLocation(pointProg, 'uChapter'),
        time: gl.getUniformLocation(pointProg, 'uTime'),
        vel: gl.getUniformLocation(pointProg, 'uVelocity'),
        dpr: gl.getUniformLocation(pointProg, 'uDpr'),
        mouse: gl.getUniformLocation(pointProg, 'uMouse'),
        mouseActive: gl.getUniformLocation(pointProg, 'uMouseActive'),
        aspect: gl.getUniformLocation(pointProg, 'uAspect'),
        textZone: gl.getUniformLocation(pointProg, 'uTextZone'),
        textDim: gl.getUniformLocation(pointProg, 'uTextDim')
      };
      var lAttrPos = gl.getAttribLocation(lineProg, 'aPos');
      var lUniMvp = gl.getUniformLocation(lineProg, 'uMvp');
      var lUniAlpha = gl.getUniformLocation(lineProg, 'uLineAlpha');
      var lUniTextZone = gl.getUniformLocation(lineProg, 'uTextZone');
      var lUniTextDim = gl.getUniformLocation(lineProg, 'uTextDim');

      var resize = function () {
        width = canvas.clientWidth || window.innerWidth || 1280;
        height = canvas.clientHeight || window.innerHeight || 820;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        aspect = width / Math.max(1, height);
        canvas.width = Math.max(1, Math.round(width * dpr));
        canvas.height = Math.max(1, Math.round(height * dpr));
        gl.viewport(0, 0, canvas.width, canvas.height);
      };
      resize();
      window.addEventListener('resize', resize, { passive: true });

      var startMs = performance.now();
      var prevMs = startMs;
      var drawGlFrame = function (nowMs) {
        if (document.hidden) {
          prevMs = nowMs;
          window.requestAnimationFrame(drawGlFrame);
          return;
        }
        var dt = clamp((nowMs - prevMs) * 0.001, 0.001, 0.08);
        prevMs = nowMs;
        var damp = 1.0 - Math.exp(-8.5 * dt);
        var mDamp = 1.0 - Math.exp(-6.5 * dt);
        var tSec = reducedMotion ? 1.4 : (nowMs - startMs) * 0.001;
        smoothChapter += (targetChapter - smoothChapter) * (reducedMotion ? 1.0 : damp);
        if (Math.abs(targetChapter - smoothChapter) < 0.0005) smoothChapter = targetChapter;
        velocity *= Math.exp(-7.0 * dt);
        mouseX += (targetMouseX - mouseX) * mDamp;
        mouseY += (targetMouseY - mouseY) * mDamp;
        mouseActive += (targetMouseActive - mouseActive) * mDamp;

        var camInfo = computeCamera(smoothChapter, tSec);

        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        /* Pass 1: Architectural Calibration Hairlines */
        var seg = Math.floor(clamp(smoothChapter, 0, 3.9999));
        var lf = smoothstep(0.0, 1.0, smoothChapter - seg);
        var stageAlphas = [0.24, 0.24, 0.15, 0.24, 0.15];
        var lineBaseAlpha = lerp(stageAlphas[seg], stageAlphas[seg + 1], lf);

        gl.useProgram(lineProg);
        gl.uniformMatrix4fv(lUniMvp, false, mvpMat);
        gl.uniform4fv(lUniTextZone, camInfo.textZone);
        gl.uniform1f(lUniTextDim, camInfo.textDim);

        var linePairs = [
          { item: lineBufs[seg], alpha: lineBaseAlpha * (1.0 - lf) },
          { item: lineBufs[seg + 1], alpha: lineBaseAlpha * lf }
        ];
        for (var li = 0; li < linePairs.length; li += 1) {
          var lp = linePairs[li];
          if (lp.alpha < 0.006) continue;
          gl.bindBuffer(gl.ARRAY_BUFFER, lp.item.buf);
          gl.enableVertexAttribArray(lAttrPos);
          gl.vertexAttribPointer(lAttrPos, 3, gl.FLOAT, false, 0, 0);
          gl.uniform1f(lUniAlpha, lp.alpha);
          gl.drawArrays(gl.LINES, 0, lp.item.vertCount);
        }
        gl.disableVertexAttribArray(lAttrPos);

        /* Pass 2: GPU Soft Gaussian Point Cloud */
        gl.useProgram(pointProg);
        var bindVec3 = function (loc, buf) {
          if (loc < 0) return;
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.enableVertexAttribArray(loc);
          gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
        };
        bindVec3(pAttr.pos0, bufs[0]);
        bindVec3(pAttr.pos1, bufs[1]);
        bindVec3(pAttr.pos2, bufs[2]);
        bindVec3(pAttr.pos3, bufs[3]);
        bindVec3(pAttr.pos4, bufs[4]);

        if (pAttr.seed >= 0) {
          gl.bindBuffer(gl.ARRAY_BUFFER, seedBuf);
          gl.enableVertexAttribArray(pAttr.seed);
          gl.vertexAttribPointer(pAttr.seed, 2, gl.FLOAT, false, 0, 0);
        }
        if (pAttr.sig >= 0) {
          gl.bindBuffer(gl.ARRAY_BUFFER, sigBuf);
          gl.enableVertexAttribArray(pAttr.sig);
          gl.vertexAttribPointer(pAttr.sig, 1, gl.FLOAT, false, 0, 0);
        }

        gl.uniformMatrix4fv(pUni.mvp, false, mvpMat);
        gl.uniform1f(pUni.chapter, smoothChapter);
        gl.uniform1f(pUni.time, tSec);
        gl.uniform1f(pUni.vel, clamp(velocity, -0.35, 0.35));
        gl.uniform1f(pUni.dpr, dpr);
        gl.uniform2f(pUni.mouse, mouseX, mouseY);
        gl.uniform1f(pUni.mouseActive, mouseActive);
        gl.uniform1f(pUni.aspect, aspect);
        gl.uniform4fv(pUni.textZone, camInfo.textZone);
        gl.uniform1f(pUni.textDim, camInfo.textDim);

        gl.drawArrays(gl.POINTS, 0, data.count);

        window.requestAnimationFrame(drawGlFrame);
      };

      window.EvalField = {
        mode: 'webgl',
        resize: resize,
        setScroll: function (progress01, vel, instant) {
          targetChapter = clamp(progress01, 0, 1) * 4.0;
          if (instant) {
            smoothChapter = targetChapter;
            velocity = 0;
          } else if (typeof vel === 'number') {
            velocity = clamp(velocity * 0.5 + vel * 6.0, -0.35, 0.35);
          }
        }
      };

      window.requestAnimationFrame(drawGlFrame);
      return;
    }

    /* ---------- Graceful Canvas 2D Fallback (Subset Projection) ---------- */
    var ctx = canvas.getContext('2d');
    if (!ctx) {
      window.EvalField = { setScroll: function () {}, mode: 'none', resize: function () {} };
      return;
    }

    var fallbackCount = Math.min(1800, particleCount);
    var resize2d = function () {
      width = canvas.clientWidth || window.innerWidth || 1280;
      height = canvas.clientHeight || window.innerHeight || 820;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      aspect = width / Math.max(1, height);
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
    };
    resize2d();
    window.addEventListener('resize', resize2d, { passive: true });

    var start2d = performance.now();
    var posArrays = [data.pos0, data.pos1, data.pos2, data.pos3, data.pos4];

    function draw2d(nowMs) {
      if (document.hidden) {
        window.requestAnimationFrame(draw2d);
        return;
      }
      var tSec = reducedMotion ? 1.4 : (nowMs - start2d) * 0.001;
      smoothChapter += (targetChapter - smoothChapter) * (reducedMotion ? 1.0 : 0.14);
      var camInfo2d = computeCamera(smoothChapter, tSec);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      var seg = Math.floor(clamp(smoothChapter, 0, 3.9999));
      var f = smoothstep(0, 1, smoothChapter - seg);
      var arrA = posArrays[seg];
      var arrB = posArrays[seg + 1];

      for (var i = 0; i < fallbackCount; i += 1) {
        var idx = Math.floor((i / fallbackCount) * data.count);
        var i3 = idx * 3;
        var px = lerp(arrA[i3], arrB[i3], f);
        var py = lerp(arrA[i3 + 1], arrB[i3 + 1], f);
        var pz = lerp(arrA[i3 + 2], arrB[i3 + 2], f);
        var cw = mvpMat[3] * px + mvpMat[7] * py + mvpMat[11] * pz + mvpMat[15];
        if (cw <= 0.1) continue;
        var nx = (mvpMat[0] * px + mvpMat[4] * py + mvpMat[8] * pz + mvpMat[12]) / cw;
        var ny = (mvpMat[1] * px + mvpMat[5] * py + mvpMat[9] * pz + mvpMat[13]) / cw;
        var sx = (nx * 0.5 + 0.5) * width;
        var sy = (0.5 - ny * 0.5) * height;
        var sig = data.signal[idx];
        var alpha = clamp((0.28 + sig * 0.54) * (1 - camInfo2d.textDim * 0.45), 0.05, 0.82);
        ctx.fillStyle = sig > 0.68 ? 'rgba(26,47,251,' + alpha.toFixed(2) + ')' : 'rgba(62,115,245,' + alpha.toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(sx, sy, 1.1 + sig * 1.1, 0, TWO_PI);
        ctx.fill();
      }
      window.requestAnimationFrame(draw2d);
    }

    window.EvalField = {
      mode: '2d',
      resize: resize2d,
      setScroll: function (progress01, vel, instant) {
        targetChapter = clamp(progress01, 0, 1) * 4.0;
        if (instant) smoothChapter = targetChapter;
      }
    };
    window.requestAnimationFrame(draw2d);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
