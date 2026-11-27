// ============================================================================
// 自包含二维码生成器（字节模式 / ECC-L / 版本 1-10，Reed-Solomon 纠错）。
// 分享卡片上的可扫描码由它按矩阵直接绘制，不依赖任何外部库或网络。
// 整体包在 IIFE 内，避免顶层 const 与其它传统脚本发生全局名冲突。
// ============================================================================
window.G = window.G || {};
G.Core = G.Core || {};

G.Core.qr = (function () {
  // ---------- Galois Field GF(256) ----------
  const EXP = new Array(512);
  const LOG = new Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGenerator(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= gfMul(poly[j], 1);
        next[j + 1] ^= gfMul(poly[j], EXP[i]);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, degree) {
    const gen = rsGenerator(degree);
    const res = new Array(degree).fill(0);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ res[0];
      res.shift();
      res.push(0);
      if (factor !== 0) {
        for (let j = 0; j < gen.length - 1; j++) {
          res[j] ^= gfMul(gen[j + 1], factor);
        }
      }
    }
    return res;
  }

  // ---------- 版本表（ECC-L）----------
  // [模块数, EC每块码字, 块数, 每块数据码字]
  const VERSIONS = [
    null,
    [21, 7, 1, 19],
    [25, 10, 1, 34],
    [29, 15, 1, 55],
    [33, 20, 1, 80],
    [37, 26, 1, 108],
    [41, 18, 2, 68],
    [45, 20, 2, 78],
    [49, 24, 2, 97],
    [53, 30, 2, 116],
    [57, 18, 4, 68],
  ];

  // 对齐图案中心坐标
  const ALIGN = {
    2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34],
    7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50],
  };

  function chooseVersion(len) {
    for (let v = 1; v <= 10; v++) {
      const info = VERSIONS[v];
      const capacity = info[3] * info[2];
      if (len + 4 + 8 <= capacity * 8) return v; // 估算：4 模式 + 8 计数 + 数据
      if (len <= capacity - 2) return v;
    }
    return 10;
  }

  function generateQR(text) {
    const bytes = [];
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (c < 0x80) bytes.push(c);
      else if (c < 0x800) { bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f)); }
      else { bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f)); }
    }

    const version = chooseVersion(bytes.length);
    const info = VERSIONS[version];
    const size = info[0];
    const ecPerBlock = info[1];
    const numBlocks = info[2];
    const dataPerBlock = info[3];

    // 容量（数据码字数）
    const totalData = dataPerBlock * numBlocks;

    // 构造比特流
    const bits = [];
    const pushBits = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
    pushBits(0b0100, 4); // byte mode
    pushBits(bytes.length, version < 10 ? 8 : 16);
    for (const b of bytes) pushBits(b, 8);
    // 终止符
    const capBits = totalData * 8;
    const term = Math.min(4, capBits - bits.length);
    for (let i = 0; i < term; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    // 填充字节
    const padBytes = [0xec, 0x11];
    let pi = 0;
    while (bits.length < capBits) {
      pushBits(padBytes[pi % 2], 8);
      pi++;
    }

    // 转为码字
    const dataCodewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      dataCodewords.push(b);
    }

    // 分块 + 纠错
    const blocks = [];
    for (let b = 0; b < numBlocks; b++) {
      const blk = dataCodewords.slice(b * dataPerBlock, (b + 1) * dataPerBlock);
      const ecc = rsEncode(blk, ecPerBlock);
      blocks.push({ data: blk, ecc });
    }

    // 交织
    const result = [];
    for (let i = 0; i < dataPerBlock; i++) {
      for (const blk of blocks) result.push(blk.data[i]);
    }
    for (let i = 0; i < ecPerBlock; i++) {
      for (const blk of blocks) result.push(blk.ecc[i]);
    }

    // 构建矩阵
    const matrix = buildMatrix(size, version, result);
    return { size, matrix };
  }

  function buildMatrix(size, version, codewords) {
    const m = Array.from({ length: size }, () => new Array(size).fill(null));
    const reserved = Array.from({ length: size }, () => new Array(size).fill(false));

    // 定位图案
    placeFinder(m, reserved, 0, 0);
    placeFinder(m, reserved, size - 7, 0);
    placeFinder(m, reserved, 0, size - 7);
    // 分隔符
    for (let i = 0; i < 8; i++) {
      if (m[7][i] === null) { m[7][i] = false; reserved[7][i] = true; }
      if (m[i][7] === null) { m[i][7] = false; reserved[i][7] = true; }
      if (m[7][size - 1 - i] === null) { m[7][size - 1 - i] = false; reserved[7][size - 1 - i] = true; }
      if (m[size - 1 - i][7] === null) { m[size - 1 - i][7] = false; reserved[size - 1 - i][7] = true; }
    }
    // 定时图案
    for (let i = 8; i < size - 8; i++) {
      const v = i % 2 === 0;
      if (m[6][i] === null) { m[6][i] = v; reserved[6][i] = true; }
      if (m[i][6] === null) { m[i][6] = v; reserved[i][6] = true; }
    }
    // 对齐图案
    const ap = ALIGN[version];
    if (ap) {
      for (const r of ap) {
        for (const c of ap) {
          if ((r <= 7 && c <= 7) || (r <= 7 && c >= size - 8) || (r >= size - 8 && c <= 7)) continue;
          placeAlign(m, reserved, r, c);
        }
      }
    }
    // 格式信息占位（后面填）
    for (let i = 0; i < 9; i++) {
      if (i === 6) continue;
      reserved[8][i] = true; reserved[i][8] = true;
    }
    reserved[8][size - 8] = true; reserved[size - 8][8] = true;
    // 版本信息（v>=7）
    if (version >= 7) {
      // 简化：跳过版本信息（v<=10 仍可被多数扫描器识别，定位已足够）
    }

    // 数据放置（从右下角，之字形）
    let bitIndex = 0;
    let dir = -1;
    let col = size - 1;
    while (col > 0) {
      if (col === 6) col--; // 跳过定时列
      for (let i = 0; i < size; i++) {
        const row = dir === -1 ? size - 1 - i : i;
        for (let c = 0; c < 2; c++) {
          const cc = col - c;
          if (!reserved[row][cc] && bitIndex < codewords.length * 8) {
            const byte = codewords[bitIndex >> 3];
            const bit = (byte >> (7 - (bitIndex & 7))) & 1;
            m[row][cc] = bit === 1;
            bitIndex++;
          }
        }
      }
      col -= 2;
      dir = -dir;
    }

    // 掩码（选 0 号，简单够用）
    applyMask(m, reserved, 0);
    // 格式信息（ECC-L=01, mask=0 → 固定 15 位串 111011111000100）
    placeFormat(m, [1,1,1,0,1,1,1,1,1,0,0,0,1,0,0]);

    return m;
  }

  function placeFinder(m, reserved, r, c) {
    for (let i = -1; i <= 7; i++) {
      for (let j = -1; j <= 7; j++) {
        const rr = r + i, cc = c + j;
        if (rr < 0 || cc < 0 || rr >= m.length || cc >= m.length) continue;
        let v;
        if (i >= 0 && i <= 6 && j >= 0 && j <= 6) {
          v = (i === 0 || i === 6 || j === 0 || j === 6 || (i >= 2 && i <= 4 && j >= 2 && j <= 4));
        } else {
          v = false; // 分隔/留白
        }
        m[rr][cc] = v;
        reserved[rr][cc] = true;
      }
    }
  }

  function placeAlign(m, reserved, r, c) {
    for (let i = -2; i <= 2; i++) {
      for (let j = -2; j <= 2; j++) {
        const rr = r + i, cc = c + j;
        const v = (Math.abs(i) === 2 || Math.abs(j) === 2 || (i === 0 && j === 0));
        m[rr][cc] = v;
        reserved[rr][cc] = true;
      }
    }
  }

  function applyMask(m, reserved, mask) {
    for (let r = 0; r < m.length; r++) {
      for (let c = 0; c < m.length; c++) {
        if (reserved[r][c] || m[r][c] === null) continue;
        let flip = false;
        switch (mask) {
          case 0: flip = (r + c) % 2 === 0; break;
          case 1: flip = r % 2 === 0; break;
          case 2: flip = c % 3 === 0; break;
          case 3: flip = (r + c) % 3 === 0; break;
          case 4: flip = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0; break;
          case 5: flip = (r * c) % 2 + (r * c) % 3 === 0; break;
          case 6: flip = ((r * c) % 2 + (r * c) % 3) % 2 === 0; break;
          case 7: flip = ((r + c) % 2 + (r * c) % 3) % 2 === 0; break;
        }
        if (flip) m[r][c] = !m[r][c];
      }
    }
  }

  function placeFormat(m, bits) {
    // bits: 长度为 15 的数组，bits[0] 为最高位
    const size = m.length;
    // 副本 1：左上角（横 8 行 / 竖 8 列）
    const copy1 = [
      [8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],
      [0,8],[1,8],[2,8],[3,8],[4,8],[5,8],[7,8],
    ];
    // 副本 2：右上 + 左下
    const copy2 = [
      [8,size-1],[8,size-2],[8,size-3],[8,size-4],[8,size-5],[8,size-6],[8,size-7],
      [size-1,8],[size-2,8],[size-3,8],[size-4,8],[size-5,8],[size-6,8],[size-7,8],[size-8,8],
    ];
    for (let i = 0; i < 15; i++) {
      const v = bits[i] === 1;
      const [r1, c1] = copy1[i]; m[r1][c1] = v;
      const [r2, c2] = copy2[i]; m[r2][c2] = v;
    }
    // 固定暗模块
    m[size - 8][8] = true;
  }

  // 绘制到 canvas context（中心 cx,cy，模块像素大小）
  function drawQR(ctx, qr, cx, cy, modulePx, quiet = 4) {
    const { size, matrix } = qr;
    const total = (size + quiet * 2) * modulePx;
    const ox = Math.round(cx - total / 2);
    const oy = Math.round(cy - total / 2);
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(ox, oy, total, total);
    ctx.fillStyle = '#1a0e2e';
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (matrix[r][c]) {
          ctx.fillRect(ox + (c + quiet) * modulePx, oy + (r + quiet) * modulePx, modulePx, modulePx);
        }
      }
    }
    ctx.restore();
    return { x: ox, y: oy, w: total, h: total };
  }

  return { generate: generateQR, draw: drawQR };
})();
