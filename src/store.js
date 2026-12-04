// 赏味志 · 6阶专业轮廓抠图引擎 (CIE Lab + 阴影不变测地线分割 + 连通域提纯 + 孔洞闭合 + 2D精确距离场SDF平滑 + 模切白边) & 数据中心
window.ShelfLifeStore = (function () {
  const STORAGE_KEY = 'shelflife_keeper_store_v4';
  const LEGACY_KEYS = ['shelflife_keeper_store_v3', 'shelflife_keeper_store_v2', 'shelflife_keeper_store_v1'];
  const SETTINGS_KEY = 'shelflife_keeper_settings_v4';

  const STORAGE_LOCATIONS = [
    {
      id: 'fridge_cold',
      zone: 'fridge',
      zoneName: '冰箱区',
      name: '冰箱冷藏室',
      shortName: '冷藏',
      tempHint: '2°C ~ 6°C',
      color: '#4A6B7C',
      bgLight: '#EBF0F2',
      iconType: 'fridge_cold'
    },
    {
      id: 'fridge_freeze',
      zone: 'fridge',
      zoneName: '冰箱区',
      name: '冰箱冷冻室',
      shortName: '冷冻',
      tempHint: '-18°C 速冻',
      color: '#3D5A6C',
      bgLight: '#E6ECEF',
      iconType: 'fridge_freeze'
    },
    {
      id: 'fridge_fresh',
      zone: 'fridge',
      zoneName: '冰箱区',
      name: '果蔬变温室',
      shortName: '果蔬室',
      tempHint: '0°C ~ 4°C 保鲜',
      color: '#5B7A5E',
      bgLight: '#EBF1EB',
      iconType: 'fridge_fresh'
    },
    {
      id: 'cabinet_room',
      zone: 'cabinet',
      zoneName: '储物柜',
      name: '常温储物柜',
      shortName: '常温柜',
      tempHint: '干燥通风',
      color: '#8C6D46',
      bgLight: '#F4EFE6',
      iconType: 'cabinet_room'
    },
    {
      id: 'cabinet_kitchen',
      zone: 'cabinet',
      zoneName: '储物柜',
      name: '厨房调料架',
      shortName: '调料架',
      tempHint: '随手取用',
      color: '#9E6240',
      bgLight: '#F6EDE8',
      iconType: 'cabinet_kitchen'
    },
    {
      id: 'cabinet_dark',
      zone: 'cabinet',
      zoneName: '储物柜',
      name: '阴凉避光处',
      shortName: '阴凉处',
      tempHint: '< 20°C 避光',
      color: '#6B705C',
      bgLight: '#F0F1EC',
      iconType: 'cabinet_dark'
    },
    {
      id: 'care_vanity',
      zone: 'care',
      zoneName: '护肤药箱',
      name: '梳妆护肤柜',
      shortName: '梳妆台',
      tempHint: '护肤/彩妆',
      color: '#8E5B66',
      bgLight: '#F5ECEE',
      iconType: 'care_vanity'
    },
    {
      id: 'care_med',
      zone: 'care',
      zoneName: '护肤药箱',
      name: '家庭医药箱',
      shortName: '医药箱',
      tempHint: '药品/保健品',
      color: '#52736B',
      bgLight: '#EAF0EE',
      iconType: 'care_med'
    },
    {
      id: 'care_bath',
      zone: 'care',
      zoneName: '护肤药箱',
      name: '洗漱浴室柜',
      shortName: '洗漱台',
      tempHint: '洗护日用',
      color: '#6D6875',
      bgLight: '#EFEFF2',
      iconType: 'care_bath'
    }
  ];

  // ==================== 6阶专业级实物轮廓抠图与模切贴纸引擎 ====================
  const StudioCutoutEngine = (function () {
    // 1. RGB 转感知均匀空间 CIE Lab (分离亮度 L 与色度 a, b，用于抵抗桌面阴影干扰)
    function rgbToLabBuffer(rgbaData, w, h) {
      const n = w * h;
      const L = new Float32Array(n);
      const A = new Float32Array(n);
      const B = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const idx = i * 4;
        let r = rgbaData[idx] / 255;
        let g = rgbaData[idx + 1] / 255;
        let b = rgbaData[idx + 2] / 255;

        r = r > 0.04045 ? Math.pow((r + 0.055) / 1.055, 2.4) : r / 12.92;
        g = g > 0.04045 ? Math.pow((g + 0.055) / 1.055, 2.4) : g / 12.92;
        b = b > 0.04045 ? Math.pow((b + 0.055) / 1.055, 2.4) : b / 12.92;

        let x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
        let y = (r * 0.2126 + g * 0.7152 + b * 0.0722) / 1.00000;
        let z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;

        x = x > 0.008856 ? Math.cbrt(x) : (7.787 * x) + 16 / 116;
        y = y > 0.008856 ? Math.cbrt(y) : (7.787 * y) + 16 / 116;
        z = z > 0.008856 ? Math.cbrt(z) : (7.787 * z) + 16 / 116;

        L[i] = (116 * y) - 16;
        A[i] = 500 * (x - y);
        B[i] = 200 * (y - z);
      }
      return { L, A, B };
    }

    // 2. 计算 Sobel 边缘梯度强度场 G(x,y) 作为物体物理轮廓屏障
    function computeGradientField(L, A, B, w, h) {
      const grad = new Float32Array(w * h);
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const p = y * w + x;
          const gxL = -L[p - w - 1] + L[p - w + 1] - 2 * L[p - 1] + 2 * L[p + 1] - L[p + w - 1] + L[p + w + 1];
          const gyL = -L[p - w - 1] - 2 * L[p - w] - L[p - w + 1] + L[p + w - 1] + 2 * L[p + w] + L[p + w + 1];
          const gxA = -A[p - 1] + A[p + 1];
          const gyA = -A[p - w] + A[p + w];
          const gxB = -B[p - 1] + B[p + 1];
          const gyB = -B[p - w] + B[p + w];
          grad[p] = Math.hypot(gxL * 0.25, gyL * 0.25) + Math.hypot(gxA, gyA) * 1.4 + Math.hypot(gxB, gyB) * 1.4;
        }
      }
      return grad;
    }

    // 3. 四周背景 K-Means 聚类建模（适应木纹、桌布、明暗渐变与阴影）
    function buildBorderClusters(L, A, B, w, h, pad, kCount = 6) {
      const samples = [];
      const x0 = pad, x1 = w - pad - 1;
      const y0 = pad, y1 = h - pad - 1;
      const band = Math.max(4, Math.round((x1 - x0) * 0.06));

      for (let y = y0; y <= y1; y += 3) {
        for (let x = x0; x <= x1; x += 3) {
          if (x - x0 < band || x1 - x < band || y - y0 < band || y1 - y < band) {
            const p = y * w + x;
            samples.push([L[p], A[p], B[p]]);
          }
        }
      }
      if (samples.length === 0) return [{ l: 95, a: 0, b: 0 }];

      const centers = [];
      for (let k = 0; k < kCount; k++) {
        const idx = Math.floor((k * samples.length) / kCount);
        centers.push({ l: samples[idx][0], a: samples[idx][1], b: samples[idx][2], count: 1 });
      }

      for (let iter = 0; iter < 5; iter++) {
        const sums = centers.map(() => ({ l: 0, a: 0, b: 0, c: 0 }));
        for (let i = 0; i < samples.length; i++) {
          const s = samples[i];
          let bestK = 0, bestD = 1e9;
          for (let k = 0; k < kCount; k++) {
            const c = centers[k];
            const d = (s[0] - c.l) * (s[0] - c.l) * 0.5 + (s[1] - c.a) * (s[1] - c.a) + (s[2] - c.b) * (s[2] - c.b);
            if (d < bestD) { bestD = d; bestK = k; }
          }
          sums[bestK].l += s[0];
          sums[bestK].a += s[1];
          sums[bestK].b += s[2];
          sums[bestK].c++;
        }
        for (let k = 0; k < kCount; k++) {
          if (sums[k].c > 0) {
            centers[k].l = sums[k].l / sums[k].c;
            centers[k].a = sums[k].a / sums[k].c;
            centers[k].b = sums[k].b / sums[k].c;
            centers[k].count = sums[k].c;
          }
        }
      }
      return centers;
    }

    // 阴影不变 Lab 距离：桌面投射阴影变暗但色度 (a,b) 不变时，降低亮度惩罚以干净剥离阴影
    function minClusterDistLab(l, a, b, clusters) {
      let minD = 1e9;
      for (let k = 0; k < clusters.length; k++) {
        const c = clusters[k];
        const dl = l - c.l;
        const da = a - c.a;
        const db = b - c.b;
        const chromaSq = da * da + db * db;
        // 若比背景略暗且色度一致（典型物体底部桌面投影），减轻亮度权重
        const lWeight = (dl < 0 && dl > -42 && chromaSq < 110) ? 0.22 : 0.65;
        const d = Math.sqrt(dl * dl * lWeight + chromaSq * 1.45);
        if (d < minD) minD = d;
      }
      return minD;
    }

    // 4. 连通域提纯（仅保留画面中心最大主体连通域，彻底清除四周孤立杂物与碎块）+ 内部孔洞闭合
    function cleanMaskTopology(fgMask, w, h, pad) {
      const n = w * h;
      const labels = new Int32Array(n);
      const queue = new Int32Array(n);
      let currentLabel = 0;
      const compStats = [];
      const cx = w * 0.5, cy = h * 0.5;
      const dirs = [-1, 1, -w, w];

      // 4A. 提取所有前景连通域，按「面积 × 中心紧密度」评分保留主物体
      for (let i = 0; i < n; i++) {
        if (!fgMask[i] || labels[i] !== 0) continue;
        currentLabel++;
        let qH = 0, qT = 0;
        queue[qT++] = i;
        labels[i] = currentLabel;
        let area = 0;
        let sumDist = 0;
        let centerHits = 0;
        const coreR = (w - pad * 2) * 0.28;

        while (qH < qT) {
          const p = queue[qH++];
          area++;
          const px = p % w, py = (p / w) | 0;
          const d = Math.hypot(px - cx, py - cy);
          sumDist += d;
          if (d < coreR) centerHits++;

          for (let dir = 0; dir < 4; dir++) {
            const np = p + dirs[dir];
            if (np >= 0 && np < n && fgMask[np] && labels[np] === 0) {
              // 防止左右跨行越界
              const nx = np % w;
              if (Math.abs(nx - px) <= 1) {
                labels[np] = currentLabel;
                queue[qT++] = np;
              }
            }
          }
        }
        const avgDist = sumDist / area;
        const score = area * (1 + (centerHits / Math.max(1, area)) * 4) / (1 + avgDist / (w * 0.35));
        compStats.push({ label: currentLabel, area, centerHits, score });
      }

      if (compStats.length > 0) {
        compStats.sort((a, b) => b.score - a.score);
        const bestLabel = compStats[0].label;
        for (let i = 0; i < n; i++) {
          fgMask[i] = labels[i] === bestLabel ? 1 : 0;
        }
      }

      // 4B. 内部孔洞100%闭合：从画布最外圈向内泛洪背景，凡未触达的内部空洞全部填实为前景！
      const extBg = new Uint8Array(n);
      let qH = 0, qT = 0;
      for (let x = 0; x < w; x++) {
        const pTop = x;
        const pBot = (h - 1) * w + x;
        if (!fgMask[pTop]) { extBg[pTop] = 1; queue[qT++] = pTop; }
        if (!fgMask[pBot]) { extBg[pBot] = 1; queue[qT++] = pBot; }
      }
      for (let y = 0; y < h; y++) {
        const pL = y * w;
        const pR = y * w + (w - 1);
        if (!fgMask[pL] && !extBg[pL]) { extBg[pL] = 1; queue[qT++] = pL; }
        if (!fgMask[pR] && !extBg[pR]) { extBg[pR] = 1; queue[qT++] = pR; }
      }
      while (qH < qT) {
        const p = queue[qH++];
        const px = p % w;
        for (let dir = 0; dir < 4; dir++) {
          const np = p + dirs[dir];
          if (np >= 0 && np < n && !fgMask[np] && !extBg[np]) {
            const nx = np % w;
            if (Math.abs(nx - px) <= 1) {
              extBg[np] = 1;
              queue[qT++] = np;
            }
          }
        }
      }
      for (let i = 0; i < n; i++) {
        fgMask[i] = extBg[i] ? 0 : 1;
      }
    }

    // 5. Felzenszwalb & Huttenlocher 精确 O(N) 二维欧氏距离变换 (2D EDT)
    function edt1d(f, d, v, z, n) {
      let k = 0;
      v[0] = 0;
      z[0] = -1e20;
      z[1] = 1e20;
      for (let q = 1; q < n; q++) {
        let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
        while (s <= z[k]) {
          k--;
          s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
        }
        k++;
        v[k] = q;
        z[k] = s;
        z[k + 1] = 1e20;
      }
      k = 0;
      for (let q = 0; q < n; q++) {
        while (z[k + 1] < q) k++;
        const dx = q - v[k];
        d[q] = dx * dx + f[v[k]];
      }
    }

    function computeEDT2D(boolMask, w, h, targetVal) {
      const INF = 1e12;
      const grid = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) {
        grid[i] = boolMask[i] === targetVal ? 0 : INF;
      }
      const maxDim = Math.max(w, h);
      const f = new Float32Array(maxDim);
      const d = new Float32Array(maxDim);
      const v = new Int32Array(maxDim);
      const z = new Float32Array(maxDim + 1);

      for (let x = 0; x < w; x++) {
        for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
        edt1d(f, d, v, z, h);
        for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
      }
      for (let y = 0; y < h; y++) {
        const rowOff = y * w;
        for (let x = 0; x < w; x++) f[x] = grid[rowOff + x];
        edt1d(f, d, v, z, w);
        for (let x = 0; x < w; x++) grid[rowOff + x] = Math.sqrt(d[x]);
      }
      return grid;
    }

    // 6. 可分离高斯平滑算子：对有符号距离场 SDF 做曲率流平滑，彻底消除阶梯锯齿与折角！
    function gaussianSmoothFloatGrid(src, w, h, radius) {
      const sigma = Math.max(1.0, radius * 0.5);
      const kernel = new Float32Array(radius * 2 + 1);
      let kSum = 0;
      for (let i = -radius; i <= radius; i++) {
        const val = Math.exp(-(i * i) / (2 * sigma * sigma));
        kernel[i + radius] = val;
        kSum += val;
      }
      for (let i = 0; i < kernel.length; i++) kernel[i] /= kSum;

      const tmp = new Float32Array(w * h);
      const dst = new Float32Array(w * h);

      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          let acc = 0;
          for (let k = -radius; k <= radius; k++) {
            const nx = Math.max(0, Math.min(w - 1, x + k));
            acc += src[row + nx] * kernel[k + radius];
          }
          tmp[row + x] = acc;
        }
      }
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          let acc = 0;
          for (let k = -radius; k <= radius; k++) {
            const ny = Math.max(0, Math.min(h - 1, y + k));
            acc += tmp[ny * w + x] * kernel[k + radius];
          }
          dst[row + x] = acc;
        }
      }
      return dst;
    }

    // 根据前景二值掩码 + 源图画布，执行 SDF 曲率平滑 + 边缘去杂色 + 截图同款 #FEFCFB 模切白边与 #DFDEDC 微立体边线渲染
    function renderStickerFromMask(outCtx, workCanvas, fgMask, size, rimWidth = 6.5) {
      const n = size * size;
      // 1. 先计算初始 SDF 并做高斯曲率平滑（消除任何像素锯齿，生成流体般圆滑的轮廓）
      const distToFg0 = computeEDT2D(fgMask, size, size, 1);
      const distToBg0 = computeEDT2D(fgMask, size, size, 0);
      const rawSdf = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        rawSdf[i] = distToFg0[i] - distToBg0[i];
      }
      // 半径 6px 的高斯曲率流平滑 + 形态学微膨胀补偿
      const smoothSdf = gaussianSmoothFloatGrid(rawSdf, size, size, 6);

      // 2. 重建平滑后的二值掩码并计算精确欧氏距离场，确保模切白边宽度处处绝对均匀
      const smoothMask = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        smoothMask[i] = smoothSdf[i] <= 0.2 ? 1 : 0;
      }
      const distOut = computeEDT2D(smoothMask, size, size, 1);
      const distIn = computeEDT2D(smoothMask, size, size, 0);
      const finalSdf = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        finalSdf[i] = distOut[i] - distIn[i];
      }
      // 轻微平滑 2px 获得丝滑亚像素抗锯齿梯度
      const sdf = gaussianSmoothFloatGrid(finalSdf, size, size, 2);

      // 3. 准备图层像素：内部主体（含边缘去污）+ #FEFCFB 纯白模切边 + #DFDEDC 1.2px 纸感外微边
      const wCtx = workCanvas.getContext('2d');
      const srcImg = wCtx.getImageData(0, 0, size, size);
      const srcD = srcImg.data;

      const stickerCanvas = document.createElement('canvas');
      stickerCanvas.width = size;
      stickerCanvas.height = size;
      const stCtx = stickerCanvas.getContext('2d');
      const outImg = stCtx.createImageData(size, size);
      const dstD = outImg.data;

      const outerEdgeEnd = rimWidth + 1.1;

      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = y * size + x;
          const d = sdf[i];
          const idx = i * 4;

          if (d > outerEdgeEnd + 0.8) {
            dstD[idx + 3] = 0;
            continue;
          }

          // 主体不透明度 (d <= 0 为物体内部)
          const fgAlpha = Math.max(0, Math.min(1, 0.5 - d));
          // 贴纸总不透明度 (包含白边与外微边)
          const totalAlpha = Math.max(0, Math.min(1, outerEdgeEnd + 0.5 - d));

          // 模切白边与 #E0DDD7 纸感细微边过渡（复刻 Screenshot_2026_1130_195724.png 边线质感）
          const outerRimMix = Math.max(0, Math.min(1, (d - (rimWidth - 0.4)) / 1.4));
          const rimR = 254 * (1 - outerRimMix) + 224 * outerRimMix;
          const rimG = 252 * (1 - outerRimMix) + 221 * outerRimMix;
          const rimB = 251 * (1 - outerRimMix) + 215 * outerRimMix;

          let objR = srcD[idx];
          let objG = srcD[idx + 1];
          let objB = srcD[idx + 2];

          // 边缘色彩去污：若处于物体抗锯齿交界处 (-1.5 < d < 0.8)，向物体内部采样纯净像素防止背景色溢色
          if (fgAlpha > 0 && fgAlpha < 0.98 && x > 2 && x < size - 3 && y > 2 && y < size - 3) {
            const gx = sdf[i + 1] - sdf[i - 1];
            const gy = sdf[i + size] - sdf[i - size];
            const gl = Math.hypot(gx, gy) || 1;
            const inX = Math.round(x - (gx / gl) * 2.5);
            const inY = Math.round(y - (gy / gl) * 2.5);
            const inIdx = (inY * size + inX) * 4;
            objR = srcD[inIdx];
            objG = srcD[inIdx + 1];
            objB = srcD[inIdx + 2];
          }

          dstD[idx] = Math.round(rimR * (1 - fgAlpha) + objR * fgAlpha);
          dstD[idx + 1] = Math.round(rimG * (1 - fgAlpha) + objG * fgAlpha);
          dstD[idx + 2] = Math.round(rimB * (1 - fgAlpha) + objB * fgAlpha);
          dstD[idx + 3] = Math.round(totalAlpha * 255);
        }
      }

      stCtx.putImageData(outImg, 0, 0);

      // 4. 绘制柔和双层环境落影 + 贴纸本体
      outCtx.clearRect(0, 0, size, size);
      outCtx.save();
      outCtx.shadowColor = 'rgba(36, 34, 30, 0.11)';
      outCtx.shadowBlur = 14;
      outCtx.shadowOffsetY = 6;
      outCtx.drawImage(stickerCanvas, 0, 0);
      outCtx.restore();

      outCtx.drawImage(stickerCanvas, 0, 0);
      return smoothMask;
    }

    // 自动分割主入口：结合 Lab 阴影不变色差 + 边缘屏障 + 中心显著性先验 + 拓扑提纯
    function segmentSubjectMask(workCanvas, size, pad, tolerance) {
      const wCtx = workCanvas.getContext('2d');
      const imgData = wCtx.getImageData(0, 0, size, size);
      const data = imgData.data;
      const n = size * size;

      // Step 0: 若输入图片本身已是透明底 PNG/WebP（如系统相册长按抠图后导入），直接采用其 Alpha 通道！
      let transparentBorderCount = 0;
      let borderTotal = 0;
      const x0 = pad, x1 = size - pad - 1;
      const y0 = pad, y1 = size - pad - 1;
      for (let x = x0; x <= x1; x += 4) {
        borderTotal += 2;
        if (data[(y0 * size + x) * 4 + 3] < 40) transparentBorderCount++;
        if (data[(y1 * size + x) * 4 + 3] < 40) transparentBorderCount++;
      }
      if (borderTotal > 0 && transparentBorderCount / borderTotal > 0.6) {
        const alphaMask = new Uint8Array(n);
        for (let i = 0; i < n; i++) {
          alphaMask[i] = data[i * 4 + 3] > 64 ? 1 : 0;
        }
        cleanMaskTopology(alphaMask, size, size, pad);
        return { fgMask: alphaMask, imgData };
      }

      // Step 1: 转换 CIE Lab 并构建「背景边缘 K-Means 模型」+「前景中心显著性模型」+「手部握持肤色剥离」
      const { L, A, B } = rgbToLabBuffer(data, size, size);
      const grad = computeGradientField(L, A, B, size, size);
      const bgClusters = buildBorderClusters(L, A, B, size, size, pad, 6);

      const mid = size * 0.5;
      const maxR = (size - pad * 2) * 0.5;

      // 检测是否属于人类手部肤色 (Lab 空间肤色椭圆簇)
      const isSkinLab = (l, a, b) => (l >= 30 && l <= 86 && a >= 6.5 && a <= 28 && b >= 8.5 && b <= 38 && (b - a) >= -4 && (b - a) <= 22);

      // 采样中心区域构建前景主色簇，并统计中心物体本身是否为肤色系
      const fgSamples = [];
      let centerSkinCount = 0;
      let centerSampleTotal = 0;
      for (let y = Math.round(mid - maxR * 0.42); y <= Math.round(mid + maxR * 0.42); y += 3) {
        for (let x = Math.round(mid - maxR * 0.42); x <= Math.round(mid + maxR * 0.42); x += 3) {
          const p = y * size + x;
          centerSampleTotal++;
          if (isSkinLab(L[p], A[p], B[p])) centerSkinCount++;
          if (minClusterDistLab(L[p], A[p], B[p], bgClusters) > 15) {
            fgSamples.push([L[p], A[p], B[p]]);
          }
        }
      }
      const centerIsNotSkin = centerSampleTotal > 0 && (centerSkinCount / centerSampleTotal) < 0.35;
      const fgClusters = [];
      if (fgSamples.length >= 8) {
        const kFg = Math.min(4, fgSamples.length);
        for (let k = 0; k < kFg; k++) {
          const s = fgSamples[Math.floor((k * fgSamples.length) / kFg)];
          fgClusters.push({ l: s[0], a: s[1], b: s[2] });
        }
      }

      const visited = new Uint8Array(n);
      const isBg = new Uint8Array(n);
      const queue = new Int32Array(n);
      let qH = 0, qT = 0;

      const pushBg = (pos) => {
        if (!visited[pos]) {
          visited[pos] = 1;
          isBg[pos] = 1;
          queue[qT++] = pos;
        }
      };

      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if (x < x0 || x > x1 || y < y0 || y > y1) {
            const p = y * size + x;
            visited[p] = 1;
            isBg[p] = 1;
          }
        }
      }

      for (let x = x0; x <= x1; x++) {
        pushBg(y0 * size + x);
        pushBg(y1 * size + x);
      }
      for (let y = y0; y <= y1; y++) {
        pushBg(y * size + x0);
        pushBg(y * size + x1);
      }

      const baseLabThresh = 10 + (tolerance - 12) * 0.52;
      const dirs = [-1, 1, -size, size];

      while (qH < qT) {
        const curr = queue[qH++];
        const cxp = curr % size;

        for (let d = 0; d < 4; d++) {
          const np = curr + dirs[d];
          if (np < 0 || np >= n || visited[np]) continue;
          const nx = np % size;
          const ny = (np / size) | 0;
          if (Math.abs(nx - cxp) > 1) continue;
          if (nx < x0 || nx > x1 || ny < y0 || ny > y1) continue;

          const distCenter = Math.hypot(nx - mid, ny - mid);
          const radialFactor = Math.min(1.12, Math.max(0.72, distCenter / maxR));
          let localThresh = baseLabThresh * radialFactor;

          const labDist = minClusterDistLab(L[np], A[np], B[np], bgClusters);
          const fgDist = fgClusters.length > 0 ? minClusterDistLab(L[np], A[np], B[np], fgClusters) : 999;

          // 若中心物品不是肤色，对从画框边缘伸入的握持手指肤色自动放宽剔除阈值
          if (centerIsNotSkin && distCenter > maxR * 0.28 && isSkinLab(L[np], A[np], B[np]) && fgDist > 16) {
            localThresh *= 1.38;
          }

          const stepDiff = Math.hypot(
            (L[np] - L[curr]) * 0.55,
            A[np] - A[curr],
            B[np] - B[curr]
          );
          const edgeBarrier = grad[np] * 0.22;

          const isCloserToBg = fgClusters.length > 0 && (labDist < fgDist * 0.72) && (edgeBarrier < 9.5) && (distCenter > maxR * 0.30);

          if ((labDist + edgeBarrier <= localThresh && stepDiff <= Math.max(14, baseLabThresh * 0.58)) || isCloserToBg) {
            visited[np] = 1;
            isBg[np] = 1;
            queue[qT++] = np;
          }
        }
      }

      const fgMask = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        fgMask[i] = isBg[i] ? 0 : 1;
      }

      // Step 3: 连通域提纯 + 内部孔洞闭合
      cleanMaskTopology(fgMask, size, size, pad);

      return { fgMask, imgData };
    }

    return {
      segmentSubjectMask,
      renderStickerFromMask,
      cleanMaskTopology
    };
  })();

  function pad2(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function todayStr() {
    const d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function parseDateLocal(ymd) {
    if (!ymd || typeof ymd !== 'string') return null;
    const parts = ymd.split('-');
    if (parts.length !== 3) return null;
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1;
    const d = parseInt(parts[2], 10);
    if (isNaN(y) || isNaN(m) || isNaN(d)) return null;
    return new Date(y, m, d, 0, 0, 0, 0);
  }

  function formatDateLocal(dt) {
    if (!dt || isNaN(dt.getTime())) return '';
    return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate());
  }

  function addDurationToDate(baseYmd, value, unit) {
    const dt = parseDateLocal(baseYmd);
    const num = parseInt(value, 10);
    if (!dt || isNaN(num) || num <= 0) return '';
    const res = new Date(dt.getTime());
    if (unit === 'days') {
      res.setDate(res.getDate() + num);
    } else if (unit === 'weeks') {
      res.setDate(res.getDate() + num * 7);
    } else if (unit === 'months') {
      res.setMonth(res.getMonth() + num);
    } else if (unit === 'years') {
      res.setFullYear(res.getFullYear() + num);
    }
    return formatDateLocal(res);
  }

  function getAllStorageLocations(storeObj) {
    const deletedSet = new Set((storeObj && Array.isArray(storeObj.deletedPresetIds)) ? storeObj.deletedPresetIds : []);
    const iconOverrides = (storeObj && storeObj.presetCustomIcons && typeof storeObj.presetCustomIcons === 'object')
      ? storeObj.presetCustomIcons
      : {};
    const activePresets = STORAGE_LOCATIONS
      .filter((loc) => !deletedSet.has(loc.id))
      .map((loc) => iconOverrides[loc.id] ? Object.assign({}, loc, { customIconDataUrl: iconOverrides[loc.id] }) : loc);
    const custom = (storeObj && Array.isArray(storeObj.customStorages)) ? storeObj.customStorages : [];
    const combined = activePresets.concat(custom);
    return combined.length > 0 ? combined : [STORAGE_LOCATIONS[0]];
  }

  function getEnabledStorageLocations(storeObj) {
    const disabled = new Set((storeObj && Array.isArray(storeObj.disabledStorageIds)) ? storeObj.disabledStorageIds : []);
    const all = getAllStorageLocations(storeObj);
    const enabled = all.filter((loc) => !disabled.has(loc.id));
    return enabled.length > 0 ? enabled : [all[0] || STORAGE_LOCATIONS[0]];
  }

  function diffDaysFromToday(targetYmd) {
    const target = parseDateLocal(targetYmd);
    if (!target) return null;
    const now = parseDateLocal(todayStr());
    return Math.round((target.getTime() - now.getTime()) / 86400000);
  }

  function diffDaysBetween(startYmd, endYmd) {
    const s = parseDateLocal(startYmd);
    const e = parseDateLocal(endYmd);
    if (!s || !e) return null;
    return Math.round((e.getTime() - s.getTime()) / 86400000);
  }

  function getStorageInfo(storageId, storeObj) {
    const all = getAllStorageLocations(storeObj);
    const found = all.find((s) => s.id === storageId);
    if (found) return found;
    const iconOverrides = (storeObj && storeObj.presetCustomIcons && typeof storeObj.presetCustomIcons === 'object')
      ? storeObj.presetCustomIcons
      : {};
    const fallback = STORAGE_LOCATIONS.find((s) => s.id === storageId) || all[0] || STORAGE_LOCATIONS[0];
    return iconOverrides[fallback.id] ? Object.assign({}, fallback, { customIconDataUrl: iconOverrides[fallback.id] }) : fallback;
  }

  function computeItemStatus(item, storeObj) {
    const isOpened = Boolean(item.isOpened);
    const activeStorageId = (isOpened && item.openedStorage) ? item.openedStorage : (item.initialStorage || 'fridge_cold');
    const activeStorage = getStorageInfo(activeStorageId, storeObj);
    const initialStorage = getStorageInfo(item.initialStorage || 'fridge_cold', storeObj);
    const openedStorage = item.openedStorage ? getStorageInfo(item.openedStorage, storeObj) : null;

    let unopenedExpiry = item.unopenedExpiryDate || '';
    if (!unopenedExpiry && item.prodDate && item.shelfLifeValue) {
      unopenedExpiry = addDurationToDate(item.prodDate, item.shelfLifeValue, item.shelfLifeUnit || 'months');
    }

    let openedExpiry = item.openedExpiryDate || '';
    if (isOpened && !openedExpiry && item.openedDate && item.openedLimitValue) {
      openedExpiry = addDurationToDate(item.openedDate, item.openedLimitValue, item.openedLimitUnit || 'days');
    }

    let effectiveExpiry = unopenedExpiry;
    let activeStage = 'unopened';
    if (isOpened && openedExpiry) {
      if (unopenedExpiry && unopenedExpiry < openedExpiry) {
        effectiveExpiry = unopenedExpiry;
        activeStage = 'opened_original_cap';
      } else {
        effectiveExpiry = openedExpiry;
        activeStage = 'opened_limit';
      }
    } else if (isOpened) {
      activeStage = 'opened_no_limit';
    }

    const daysLeft = effectiveExpiry ? diffDaysFromToday(effectiveExpiry) : null;
    const unopenedDaysLeft = unopenedExpiry ? diffDaysFromToday(unopenedExpiry) : null;
    const openedDaysLeft = openedExpiry ? diffDaysFromToday(openedExpiry) : null;

    let startBase = item.prodDate || (item.createdAt ? formatDateLocal(new Date(item.createdAt)) : todayStr());
    if (isOpened && item.openedDate && (activeStage === 'opened_limit' || activeStage === 'opened_original_cap')) {
      startBase = item.openedDate;
    }
    let totalSpan = effectiveExpiry ? diffDaysBetween(startBase, effectiveExpiry) : 30;
    if (!totalSpan || totalSpan <= 0) totalSpan = 30;
    let remainPct = 100;
    if (daysLeft !== null) {
      remainPct = Math.max(0, Math.min(100, Math.round((daysLeft / totalSpan) * 100)));
    }

    let urgency = 'good';
    let statusText = '保鲜充裕';
    if (daysLeft !== null) {
      if (daysLeft < 0) {
        urgency = 'expired';
        statusText = '已过期 ' + Math.abs(daysLeft) + ' 天';
      } else if (daysLeft === 0) {
        urgency = 'critical';
        statusText = '今天到期';
      } else if (daysLeft <= 3) {
        urgency = 'critical';
        statusText = '剩 ' + daysLeft + ' 天';
      } else if (daysLeft <= 10) {
        urgency = 'warning';
        statusText = '剩 ' + daysLeft + ' 天';
      } else {
        urgency = 'good';
        statusText = '剩 ' + daysLeft + ' 天';
      }
    } else {
      statusText = '长期保存';
    }

    const storageChangedAfterOpen = Boolean(isOpened && item.openedStorage && item.openedStorage !== item.initialStorage);

    return {
      isOpened,
      activeStorageId,
      activeStorage,
      initialStorage,
      openedStorage,
      storageChangedAfterOpen,
      unopenedExpiry,
      openedExpiry,
      effectiveExpiry,
      activeStage,
      daysLeft,
      unopenedDaysLeft,
      openedDaysLeft,
      remainPct,
      urgency,
      statusText
    };
  }

  // ==================== 使用 Canvas 3D 光影材质渲染 + 真实 SDF 模切白边管线生成拟真示例贴纸 ====================
  function drawSubjectArtworkOnCanvas(ctx, type, size) {
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size * 0.5, size * 0.52);

    if (type === 'milk') {
      // 拟真立体玻璃牛奶瓶（圆润瓶身 + 乳白渐变奶液 + 牛皮纸封口帽 + 棉麻绳结 + 极简日系贴标）
      // 1. 玻璃瓶外轮廓与内部醇厚鲜奶
      const bottleGrad = ctx.createLinearGradient(-48, -40, 52, 80);
      bottleGrad.addColorStop(0, '#FFFFFF');
      bottleGrad.addColorStop(0.55, '#FAF7F0');
      bottleGrad.addColorStop(1, '#E6E0D4');
      ctx.fillStyle = bottleGrad;
      ctx.beginPath();
      ctx.moveTo(-26, -74);
      ctx.lineTo(26, -74);
      ctx.bezierCurveTo(30, -48, 52, -26, 52, 10);
      ctx.lineTo(52, 74);
      ctx.quadraticCurveTo(52, 94, 30, 94);
      ctx.lineTo(-30, 94);
      ctx.quadraticCurveTo(-52, 94, -52, 74);
      ctx.lineTo(-52, 10);
      ctx.bezierCurveTo(-52, -26, -30, -48, -26, -74);
      ctx.closePath();
      ctx.fill();

      // 2. 顶部褶皱牛皮纸封口帽（带自然波浪下缘）
      const kraftGrad = ctx.createLinearGradient(-34, -98, 34, -64);
      kraftGrad.addColorStop(0, '#D4B48C');
      kraftGrad.addColorStop(0.5, '#BA9568');
      kraftGrad.addColorStop(1, '#967348');
      ctx.fillStyle = kraftGrad;
      ctx.beginPath();
      ctx.moveTo(-28, -94);
      ctx.quadraticCurveTo(0, -102, 28, -94);
      ctx.lineTo(34, -66);
      ctx.quadraticCurveTo(18, -60, 0, -65);
      ctx.quadraticCurveTo(-18, -60, -34, -66);
      ctx.closePath();
      ctx.fill();

      // 棉麻系绳
      ctx.strokeStyle = '#6E4F2E';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-30, -73);
      ctx.quadraticCurveTo(0, -68, 30, -73);
      ctx.stroke();

      // 3. 瓶身若竹绿与普鲁士蓝和纸腰封
      ctx.fillStyle = '#4A6B7C';
      ctx.beginPath();
      ctx.roundRect(-42, 4, 84, 52, 8);
      ctx.fill();

      ctx.fillStyle = '#FAF8F3';
      ctx.beginPath();
      ctx.roundRect(-36, 10, 72, 40, 5);
      ctx.fill();

      ctx.fillStyle = '#2B2927';
      ctx.font = '600 13px "Hiragino Sans", "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('北海道牛乳', 0, 29);
      ctx.fillStyle = '#78736A';
      ctx.font = '500 9.5px sans-serif';
      ctx.fillText('FRESH MILK', 0, 43);

      // 4. 玻璃瓶左侧柔和高光反射带
      const hlGrad = ctx.createLinearGradient(-42, -30, -28, 70);
      hlGrad.addColorStop(0, 'rgba(255,255,255,0.75)');
      hlGrad.addColorStop(1, 'rgba(255,255,255,0.15)');
      ctx.fillStyle = hlGrad;
      ctx.beginPath();
      ctx.roundRect(-41, -18, 9, 96, 4.5);
      ctx.fill();
    } else if (type === 'berry') {
      // 拟真立体红颜草莓（双果错落 + 立体凹陷果籽 + 柔光水润质感）
      // 后侧次果
      const b2Grad = ctx.createRadialGradient(22, -18, 6, 28, 6, 62);
      b2Grad.addColorStop(0, '#E05A5A');
      b2Grad.addColorStop(0.55, '#B02E2E');
      b2Grad.addColorStop(1, '#6E1414');
      ctx.fillStyle = b2Grad;
      ctx.beginPath();
      ctx.moveTo(26, -42);
      ctx.bezierCurveTo(66, -42, 74, 12, 48, 56);
      ctx.bezierCurveTo(32, 80, 10, 80, -2, 56);
      ctx.bezierCurveTo(-18, 18, -6, -42, 26, -42);
      ctx.closePath();
      ctx.fill();

      // 前侧主果
      const b1Grad = ctx.createRadialGradient(-28, -16, 8, -12, 16, 86);
      b1Grad.addColorStop(0, '#F27474');
      b1Grad.addColorStop(0.38, '#CC3333');
      b1Grad.addColorStop(0.82, '#8F1919');
      b1Grad.addColorStop(1, '#5E0E0E');
      ctx.fillStyle = b1Grad;
      ctx.beginPath();
      ctx.moveTo(-10, -52);
      ctx.bezierCurveTo(44, -52, 58, 12, 28, 68);
      ctx.bezierCurveTo(10, 98, -28, 98, -46, 68);
      ctx.bezierCurveTo(-76, 12, -62, -52, -10, -52);
      ctx.closePath();
      ctx.fill();

      // 果面立体柔光带
      const shine = ctx.createRadialGradient(-30, -8, 2, -28, -4, 34);
      shine.addColorStop(0, 'rgba(255, 240, 240, 0.52)');
      shine.addColorStop(1, 'rgba(255, 240, 240, 0)');
      ctx.fillStyle = shine;
      ctx.beginPath();
      ctx.ellipse(-28, -4, 18, 34, -0.25, 0, Math.PI * 2);
      ctx.fill();

      // 立体草莓籽（微暗果窝 + 金黄籽粒）
      const seeds = [
        [-34, -8], [-12, -16], [10, -8],
        [-42, 16], [-20, 10], [2, 14], [20, 18],
        [-32, 40], [-10, 36], [10, 42],
        [-20, 64], [-2, 66], [38, 8], [50, 28], [36, 44]
      ];
      seeds.forEach(([sx, sy]) => {
        ctx.fillStyle = 'rgba(60, 8, 8, 0.45)';
        ctx.beginPath();
        ctx.ellipse(sx, sy + 1, 2.8, 3.8, 0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#F7DC88';
        ctx.beginPath();
        ctx.ellipse(sx, sy, 1.8, 2.7, 0.1, 0, Math.PI * 2);
        ctx.fill();
      });

      // 舒展翠绿果萼与果柄
      const leafG = ctx.createLinearGradient(-40, -82, 40, -36);
      leafG.addColorStop(0, '#789E72');
      leafG.addColorStop(1, '#3E5E3C');
      ctx.fillStyle = leafG;
      ctx.beginPath();
      ctx.moveTo(-10, -48);
      ctx.quadraticCurveTo(-48, -78, -58, -42);
      ctx.quadraticCurveTo(-32, -34, -10, -48);
      ctx.moveTo(-10, -48);
      ctx.quadraticCurveTo(28, -80, 44, -44);
      ctx.quadraticCurveTo(16, -34, -10, -48);
      ctx.moveTo(-10, -48);
      ctx.quadraticCurveTo(-18, -86, 4, -76);
      ctx.quadraticCurveTo(2, -56, -10, -48);
      ctx.moveTo(26, -40);
      ctx.quadraticCurveTo(54, -68, 66, -36);
      ctx.quadraticCurveTo(44, -30, 26, -40);
      ctx.fill();

      // 果蒂小茎
      ctx.strokeStyle = '#4B6B46';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-10, -54);
      ctx.quadraticCurveTo(-6, -82, 8, -90);
      ctx.stroke();
    } else if (type === 'sauce') {
      // 拟真日式陶瓷/琥珀玻璃酿造酱油壶
      const bodyGrad = ctx.createLinearGradient(-48, -40, 52, 88);
      bodyGrad.addColorStop(0, '#59311B');
      bodyGrad.addColorStop(0.45, '#33180A');
      bodyGrad.addColorStop(1, '#1A0B04');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(-18, -64);
      ctx.lineTo(18, -64);
      ctx.bezierCurveTo(38, -36, 52, -8, 52, 28);
      ctx.lineTo(52, 74);
      ctx.quadraticCurveTo(52, 94, 32, 94);
      ctx.lineTo(-32, 94);
      ctx.quadraticCurveTo(-52, 94, -52, 74);
      ctx.lineTo(-52, 28);
      ctx.bezierCurveTo(-52, -8, -38, -36, -18, -64);
      ctx.closePath();
      ctx.fill();

      // 原木瓶塞与朱红封口带
      const woodGrad = ctx.createLinearGradient(-22, -96, 22, -64);
      woodGrad.addColorStop(0, '#D4B083');
      woodGrad.addColorStop(1, '#9E7648');
      ctx.fillStyle = woodGrad;
      ctx.beginPath();
      ctx.roundRect(-21, -94, 42, 26, 7);
      ctx.fill();

      ctx.fillStyle = '#A8423B';
      ctx.fillRect(-19, -70, 38, 10);

      // 和纸竖排风味贴标
      ctx.fillStyle = '#F7F3E9';
      ctx.beginPath();
      ctx.roundRect(-34, -8, 68, 76, 8);
      ctx.fill();

      ctx.strokeStyle = '#C9BFA8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(-29, -3, 58, 66, 5);
      ctx.stroke();

      ctx.fillStyle = '#2B2927';
      ctx.font = '600 14px "Hiragino Sans", "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('特选生抽', 0, 24);
      ctx.fillStyle = '#9E6240';
      ctx.font = '500 10px sans-serif';
      ctx.fillText('本酿造 · 零添加', 0, 44);

      // 琥珀玻璃高光弧
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.beginPath();
      ctx.roundRect(-43, 4, 5, 72, 2.5);
      ctx.fill();
    } else {
      // 拟真琥珀茶色玻璃滴管精华瓶（MUJI / Aesop 风格）
      // 1. 黑色磨砂橡胶滴管头
      const bulbG = ctx.createLinearGradient(-15, -102, 15, -66);
      bulbG.addColorStop(0, '#4A4744');
      bulbG.addColorStop(1, '#242220');
      ctx.fillStyle = bulbG;
      ctx.beginPath();
      ctx.roundRect(-14, -100, 28, 36, 13);
      ctx.fill();

      // 2. 哑光香槟金中圈
      const neckG = ctx.createLinearGradient(-24, -68, 24, -48);
      neckG.addColorStop(0, '#E5D2B5');
      neckG.addColorStop(0.5, '#C4A882');
      neckG.addColorStop(1, '#967B56');
      ctx.fillStyle = neckG;
      ctx.beginPath();
      ctx.roundRect(-23, -68, 46, 18, 4);
      ctx.fill();

      // 3. 茶珀色避光玻璃瓶身
      const glassG = ctx.createLinearGradient(-46, -50, 48, 92);
      glassG.addColorStop(0, '#8C583A');
      glassG.addColorStop(0.5, '#59331E');
      glassG.addColorStop(1, '#331B0E');
      ctx.fillStyle = glassG;
      ctx.beginPath();
      ctx.moveTo(-22, -50);
      ctx.lineTo(22, -50);
      ctx.bezierCurveTo(38, -42, 46, -28, 46, -8);
      ctx.lineTo(46, 76);
      ctx.quadraticCurveTo(46, 94, 28, 94);
      ctx.lineTo(-28, 94);
      ctx.quadraticCurveTo(-46, 94, -46, 76);
      ctx.lineTo(-46, -8);
      ctx.bezierCurveTo(-46, -28, -38, -42, -22, -50);
      ctx.closePath();
      ctx.fill();

      // 4. 极简米白医药感横纹标签
      ctx.fillStyle = '#F7F4ED';
      ctx.beginPath();
      ctx.roundRect(-38, -6, 76, 72, 6);
      ctx.fill();

      ctx.fillStyle = '#2B2927';
      ctx.font = '600 12.5px "Hiragino Sans", "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('修护精华液', 0, 20);
      ctx.fillStyle = '#78736A';
      ctx.font = '500 9.5px sans-serif';
      ctx.fillText('SERUM · 30mL', 0, 38);
      ctx.fillStyle = '#B08455';
      ctx.fillRect(-22, 48, 44, 2);

      // 玻璃瓶高光
      ctx.fillStyle = 'rgba(255,255,255,0.34)';
      ctx.beginPath();
      ctx.roundRect(-39, -22, 5, 102, 2.5);
      ctx.fill();
    }

    ctx.restore();
  }

  const _sampleStickerCache = {};
  function makeSampleStickerSvg(type) {
    if (_sampleStickerCache[type]) return _sampleStickerCache[type];
    if (typeof document === 'undefined') return '';
    const SIZE = 240;
    const work = document.createElement('canvas');
    work.width = SIZE;
    work.height = SIZE;
    const wCtx = work.getContext('2d');
    drawSubjectArtworkOnCanvas(wCtx, type, SIZE);

    const imgData = wCtx.getImageData(0, 0, SIZE, SIZE).data;
    const fgMask = new Uint8Array(SIZE * SIZE);
    for (let i = 0; i < SIZE * SIZE; i++) {
      fgMask[i] = imgData[i * 4 + 3] > 32 ? 1 : 0;
    }

    const out = document.createElement('canvas');
    out.width = SIZE;
    out.height = SIZE;
    StudioCutoutEngine.renderStickerFromMask(out.getContext('2d'), work, fgMask, SIZE, 6.5);
    const dataUrl = out.toDataURL('image/png');
    _sampleStickerCache[type] = dataUrl;
    return dataUrl;
  }

  function createSampleItems() {
    const today = todayStr();
    const parseMinus = function (daysBack) {
      const dt = parseDateLocal(today);
      dt.setDate(dt.getDate() - daysBack);
      return formatDateLocal(dt);
    };

    const prod1 = parseMinus(10);
    const exp1 = addDurationToDate(prod1, 6, 'months');

    const prod2 = parseMinus(38);
    const exp2 = addDurationToDate(prod2, 12, 'months');
    const open2 = parseMinus(3);
    const openExp2 = addDurationToDate(open2, 30, 'days');

    const prod3 = parseMinus(55);
    const exp3 = addDurationToDate(prod3, 3, 'years');
    const open3 = parseMinus(14);
    const openExp3 = addDurationToDate(open3, 6, 'months');

    const prod4 = parseMinus(3);
    const exp4 = addDurationToDate(prod4, 5, 'days');

    return [
      {
        id: 'item_demo_milk',
        name: '北海道有机纯牛奶',
        stickerDataUrl: makeSampleStickerSvg('milk'),
        prodDate: prod1,
        shelfLifeValue: 6,
        shelfLifeUnit: 'months',
        unopenedExpiryDate: exp1,
        initialStorage: 'cabinet_room',
        isOpened: false,
        openedDate: '',
        openedLimitValue: 7,
        openedLimitUnit: 'days',
        openedExpiryDate: '',
        openedStorage: 'fridge_cold',
        note: '点开此物品可添加：开封日期、开封后7天限期，并改存至冰箱冷藏室',
        status: 'active',
        createdAt: Date.now() - 3600000 * 4,
        updatedAt: Date.now() - 3600000 * 4
      },
      {
        id: 'item_demo_berry',
        name: '丹东红颜鲜草莓',
        stickerDataUrl: makeSampleStickerSvg('berry'),
        prodDate: prod4,
        shelfLifeValue: 5,
        shelfLifeUnit: 'days',
        unopenedExpiryDate: exp4,
        initialStorage: 'fridge_fresh',
        isOpened: false,
        openedDate: '',
        openedLimitValue: 3,
        openedLimitUnit: 'days',
        openedExpiryDate: '',
        openedStorage: 'fridge_fresh',
        note: '果蔬变温室保鲜，建议尽快食用',
        status: 'active',
        createdAt: Date.now() - 3600000 * 8,
        updatedAt: Date.now() - 3600000 * 8
      },
      {
        id: 'item_demo_sauce',
        name: '零添加特级生抽',
        stickerDataUrl: makeSampleStickerSvg('sauce'),
        prodDate: prod2,
        shelfLifeValue: 12,
        shelfLifeUnit: 'months',
        unopenedExpiryDate: exp2,
        initialStorage: 'cabinet_room',
        isOpened: true,
        openedDate: open2,
        openedLimitValue: 30,
        openedLimitUnit: 'days',
        openedExpiryDate: openExp2,
        openedStorage: 'fridge_cold',
        note: '原放常温储物柜，开封后已移入冰箱冷藏室并在30天内用完',
        status: 'active',
        createdAt: Date.now() - 3600000 * 24,
        updatedAt: Date.now() - 3600000 * 12
      },
      {
        id: 'item_demo_serum',
        name: '早C晚A修护精华',
        stickerDataUrl: makeSampleStickerSvg('serum'),
        prodDate: prod3,
        shelfLifeValue: 3,
        shelfLifeUnit: 'years',
        unopenedExpiryDate: exp3,
        initialStorage: 'care_vanity',
        isOpened: true,
        openedDate: open3,
        openedLimitValue: 6,
        openedLimitUnit: 'months',
        openedExpiryDate: openExp3,
        openedStorage: 'care_vanity',
        note: '开封后保质期6个月，建议在期限内用完',
        status: 'active',
        createdAt: Date.now() - 3600000 * 48,
        updatedAt: Date.now() - 3600000 * 20
      }
    ];
  }

  function loadStore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.items)) {
          parsed.items = parsed.items.filter((it) => it && !String(it.id).startsWith('item_demo_'));
          if (!Array.isArray(parsed.customStorages)) parsed.customStorages = [];
          if (!Array.isArray(parsed.disabledStorageIds)) parsed.disabledStorageIds = [];
          if (!Array.isArray(parsed.deletedPresetIds)) parsed.deletedPresetIds = [];
          if (!parsed.presetCustomIcons || typeof parsed.presetCustomIcons !== 'object') parsed.presetCustomIcons = {};
          return parsed;
        }
      }
      for (let i = 0; i < LEGACY_KEYS.length; i++) {
        const legRaw = localStorage.getItem(LEGACY_KEYS[i]);
        if (legRaw) {
          const legacy = JSON.parse(legRaw);
          if (legacy && Array.isArray(legacy.items)) {
            const customItems = legacy.items.filter((it) => it && !String(it.id).startsWith('item_demo_'));
            const initial = {
              schemaVersion: 4,
              updatedAt: Date.now(),
              storageConfigUpdatedAt: Date.now(),
              customStorages: Array.isArray(legacy.customStorages) ? legacy.customStorages : [],
              disabledStorageIds: Array.isArray(legacy.disabledStorageIds) ? legacy.disabledStorageIds : [],
              deletedPresetIds: Array.isArray(legacy.deletedPresetIds) ? legacy.deletedPresetIds : [],
              presetCustomIcons: (legacy.presetCustomIcons && typeof legacy.presetCustomIcons === 'object') ? legacy.presetCustomIcons : {},
              items: customItems
            };
            saveStore(initial);
            return initial;
          }
        }
      }
    } catch (e) {}
    const initial = {
      schemaVersion: 4,
      updatedAt: Date.now(),
      storageConfigUpdatedAt: Date.now(),
      customStorages: [],
      disabledStorageIds: [],
      deletedPresetIds: [],
      presetCustomIcons: {},
      items: []
    };
    saveStore(initial);
    return initial;
  }

  function saveStore(store) {
    store.updatedAt = Date.now();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch (e) {
      console.error('Save store failed:', e);
    }
    return store;
  }

  function loadSettings() {
    const defaults = {
      launchTab: 'camera',
      theme: 'light',
      autoCutout: true,
      cutoutTolerance: 38,
      giteeToken: '',
      gistId: '',
      serverUrl: '',
      serverToken: '',
      syncMode: 'gitee',
      lastSyncedAt: 0
    };
    try {
      const raw =
        localStorage.getItem(SETTINGS_KEY) ||
        localStorage.getItem('shelflife_keeper_settings_v3') ||
        localStorage.getItem('shelflife_keeper_settings_v2') ||
        localStorage.getItem('shelflife_keeper_settings_v1');
      if (raw) {
        return Object.assign({}, defaults, JSON.parse(raw));
      }
    } catch (e) {}
    return defaults;
  }

  function saveSettings(settings) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (e) {}
    return settings;
  }

  // ==================== iOS / 安卓全兼容纯前端条形码识别引擎 (EAN-13 / UPC-A / EAN-8) ====================
  const BarcodeEngine = (function () {
    const L_CODES = [
      [3, 2, 1, 1], [2, 2, 2, 1], [2, 1, 2, 2], [1, 4, 1, 1], [1, 1, 3, 2],
      [1, 2, 3, 1], [1, 1, 1, 4], [1, 3, 1, 2], [1, 2, 1, 3], [3, 1, 1, 2]
    ];
    const G_CODES = [
      [1, 1, 2, 3], [1, 2, 2, 2], [2, 2, 1, 2], [1, 1, 4, 1], [2, 3, 1, 1],
      [1, 3, 2, 1], [4, 1, 1, 1], [2, 1, 3, 1], [3, 1, 2, 1], [2, 1, 1, 3]
    ];
    const R_CODES = L_CODES;
    const FIRST_DIGIT_PARITY = [
      'LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG',
      'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'
    ];

    let workCanvas = null;
    let nativeDetector = null;
    let nativeChecked = false;

    function getNativeDetector() {
      if (nativeChecked) return nativeDetector;
      nativeChecked = true;
      if ('BarcodeDetector' in window) {
        try {
          nativeDetector = new window.BarcodeDetector({
            formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128']
          });
        } catch (e) {
          nativeDetector = null;
        }
      }
      return nativeDetector;
    }

    function decodeDigit4(r0, r1, r2, r3, table) {
      const sum = r0 + r1 + r2 + r3;
      if (sum <= 0) return null;
      const scale = 7 / sum;
      const n0 = r0 * scale;
      const n1 = r1 * scale;
      const n2 = r2 * scale;
      const n3 = r3 * scale;
      let bestDigit = -1;
      let bestDist = 999;
      for (let d = 0; d < 10; d++) {
        const p = table[d];
        const dist = (Math.abs(n0 - p[0]) + Math.abs(n1 - p[1]) + Math.abs(n2 - p[2]) + Math.abs(n3 - p[3])) * 0.25;
        if (dist < bestDist) {
          bestDist = dist;
          bestDigit = d;
        }
      }
      return bestDist <= 0.46 ? { digit: bestDigit, err: bestDist } : null;
    }

    function tryDecodeEAN13Slice(runs, offset) {
      let totalW = 0;
      for (let k = 0; k < 59; k++) totalW += runs[offset + k];
      const u = totalW / 95;
      if (u < 0.65) return null;

      const guardIdxs = [0, 1, 2, 27, 28, 29, 30, 31, 56, 57, 58];
      for (let i = 0; i < guardIdxs.length; i++) {
        const ratio = runs[offset + guardIdxs[i]] / u;
        if (ratio < 0.30 || ratio > 2.35) return null;
      }

      let parity = '';
      const leftDigits = [];
      let totalErr = 0;

      for (let d = 0; d < 6; d++) {
        const idx = offset + 3 + d * 4;
        const lRes = decodeDigit4(runs[idx], runs[idx + 1], runs[idx + 2], runs[idx + 3], L_CODES);
        const gRes = decodeDigit4(runs[idx], runs[idx + 1], runs[idx + 2], runs[idx + 3], G_CODES);
        if (!lRes && !gRes) return null;
        if (lRes && (!gRes || lRes.err <= gRes.err)) {
          parity += 'L';
          leftDigits.push(lRes.digit);
          totalErr += lRes.err;
        } else {
          parity += 'G';
          leftDigits.push(gRes.digit);
          totalErr += gRes.err;
        }
      }

      const firstDigit = FIRST_DIGIT_PARITY.indexOf(parity);
      if (firstDigit === -1) return null;

      const rightDigits = [];
      for (let d = 0; d < 6; d++) {
        const idx = offset + 32 + d * 4;
        const rRes = decodeDigit4(runs[idx], runs[idx + 1], runs[idx + 2], runs[idx + 3], R_CODES);
        if (!rRes) return null;
        rightDigits.push(rRes.digit);
        totalErr += rRes.err;
      }

      const all = [firstDigit, ...leftDigits, ...rightDigits];
      let sum = 0;
      for (let i = 0; i < 12; i++) {
        sum += all[i] * (i % 2 === 0 ? 1 : 3);
      }
      const check = (10 - (sum % 10)) % 10;
      if (check !== all[12]) return null;
      const avgErr = totalErr / 12;
      if (avgErr > 0.31) return null;
      return { code: all.join(''), err: avgErr };
    }

    function tryDecodeEAN8Slice(runs, offset) {
      let totalW = 0;
      for (let k = 0; k < 43; k++) totalW += runs[offset + k];
      const u = totalW / 67;
      if (u < 0.75) return null;

      const guardIdxs = [0, 1, 2, 19, 20, 21, 22, 23, 40, 41, 42];
      for (let i = 0; i < guardIdxs.length; i++) {
        const ratio = runs[offset + guardIdxs[i]] / u;
        if (ratio < 0.32 || ratio > 2.2) return null;
      }

      const digits = [];
      let totalErr = 0;
      for (let d = 0; d < 4; d++) {
        const idx = offset + 3 + d * 4;
        const lRes = decodeDigit4(runs[idx], runs[idx + 1], runs[idx + 2], runs[idx + 3], L_CODES);
        if (!lRes) return null;
        digits.push(lRes.digit);
        totalErr += lRes.err;
      }
      for (let d = 0; d < 4; d++) {
        const idx = offset + 24 + d * 4;
        const rRes = decodeDigit4(runs[idx], runs[idx + 1], runs[idx + 2], runs[idx + 3], R_CODES);
        if (!rRes) return null;
        digits.push(rRes.digit);
        totalErr += rRes.err;
      }

      let sum = 0;
      for (let i = 0; i < 7; i++) {
        sum += digits[i] * (i % 2 === 0 ? 3 : 1);
      }
      const check = (10 - (sum % 10)) % 10;
      if (check !== digits[7]) return null;
      const avgErr = totalErr / 8;
      if (avgErr > 0.27) return null;
      return { code: digits.join(''), err: avgErr };
    }

    function decode1DLineProfile(line, len, votes) {
      if (len < 110) return;
      const prefix = new Float32Array(len + 1);
      for (let i = 0; i < len; i++) prefix[i + 1] = prefix[i] + line[i];

      const windows = [20, 32, 48];
      const deltas = [3.5, 7.0];

      for (let wIdx = 0; wIdx < windows.length; wIdx++) {
        const halfW = windows[wIdx] >> 1;
        for (let dIdx = 0; dIdx < deltas.length; dIdx++) {
          const delta = deltas[dIdx];
          const runs = [];
          let firstIsBar = false;
          let curBit = -1;
          let curRun = 0;

          for (let i = 0; i < len; i++) {
            const a = Math.max(0, i - halfW);
            const b = Math.min(len, i + halfW);
            const mean = (prefix[b] - prefix[a]) / (b - a);
            const bit = line[i] < (mean - delta) ? 1 : 0;
            if (curBit === -1) {
              curBit = bit;
              firstIsBar = bit === 1;
              curRun = 1;
            } else if (bit === curBit) {
              curRun++;
            } else {
              runs.push(curRun);
              curBit = bit;
              curRun = 1;
            }
          }
          if (curRun > 0) runs.push(curRun);

          const startIdx = firstIsBar ? 0 : 1;
          // 1. 尝试 EAN-13 / UPC-A (59 段连续黑白条，支持正反双向)
          for (let offset = startIdx; offset + 59 <= runs.length; offset += 2) {
            const res = tryDecodeEAN13Slice(runs, offset);
            if (res) {
              const prev = votes.get(res.code) || { count: 0, bestErr: 99 };
              prev.count += 1;
              if (res.err < prev.bestErr) prev.bestErr = res.err;
              votes.set(res.code, prev);
            } else {
              const revSlice = runs.slice(offset, offset + 59).reverse();
              const revRes = tryDecodeEAN13Slice(revSlice, 0);
              if (revRes) {
                const prev = votes.get(revRes.code) || { count: 0, bestErr: 99 };
                prev.count += 1;
                if (revRes.err < prev.bestErr) prev.bestErr = revRes.err;
                votes.set(revRes.code, prev);
              }
            }
          }
          // 2. 尝试 EAN-8 (43 段连续黑白条)
          for (let offset = startIdx; offset + 43 <= runs.length; offset += 2) {
            const res8 = tryDecodeEAN8Slice(runs, offset);
            if (res8) {
              const prev = votes.get(res8.code) || { count: 0, bestErr: 99 };
              prev.count += 1;
              if (res8.err < prev.bestErr) prev.bestErr = res8.err;
              votes.set(res8.code, prev);
            }
          }
        }
      }
    }

    function decodeFromGrayMatrix(gray, w, h) {
      const votes = new Map();
      const rowBuf = new Float32Array(w);

      // A. 19 条水平扫描线（覆盖高度 12% ~ 88%，每条做 3 行垂直均值抑制噪点）
      for (let s = 0; s < 19; s++) {
        const y = Math.floor(h * (0.12 + (0.76 * s) / 18));
        if (y < 1 || y >= h - 1) continue;
        const r0 = (y - 1) * w;
        const r1 = y * w;
        const r2 = (y + 1) * w;
        for (let x = 0; x < w; x++) {
          rowBuf[x] = (gray[r0 + x] + gray[r1 + x] * 2 + gray[r2 + x]) * 0.25;
        }
        decode1DLineProfile(rowBuf, w, votes);
      }

      // B. 8 条斜向扫描线（±10°、±18°，应对手拿商品轻微倾斜）
      const slopes = [-0.28, -0.15, 0.15, 0.28];
      const yCenters = [Math.floor(h * 0.38), Math.floor(h * 0.50), Math.floor(h * 0.62)];
      for (let yc of yCenters) {
        for (let k of slopes) {
          for (let x = 0; x < w; x++) {
            const y = Math.round(yc + (x - w * 0.5) * k);
            const cy = Math.max(0, Math.min(h - 1, y));
            rowBuf[x] = gray[cy * w + x];
          }
          decode1DLineProfile(rowBuf, w, votes);
        }
      }

      // C. 7 条纵向扫描线（应对竖着拿条形码）
      const colBuf = new Float32Array(h);
      for (let s = 0; s < 7; s++) {
        const x = Math.floor(w * (0.24 + (0.52 * s) / 6));
        if (x < 1 || x >= w - 1) continue;
        for (let y = 0; y < h; y++) {
          const base = y * w + x;
          colBuf[y] = (gray[base - 1] + gray[base] * 2 + gray[base + 1]) * 0.25;
        }
        decode1DLineProfile(colBuf, h, votes);
      }

      let bestCode = null;
      let bestScore = -1;
      votes.forEach((info, code) => {
        if (info.count >= 2 || (info.count === 1 && info.bestErr <= 0.17)) {
          const score = info.count * 10 - info.bestErr * 15;
          if (score > bestScore) {
            bestScore = score;
            bestCode = code;
          }
        }
      });
      return bestCode;
    }

    async function scanVideoOrCanvas(source) {
      if (!source) return null;
      // 1. 若设备支持原生 BarcodeDetector，优先尝试原生硬件加速识别
      const nat = getNativeDetector();
      if (nat) {
        try {
          const codes = await nat.detect(source);
          if (codes && codes.length > 0 && codes[0].rawValue) {
            const val = String(codes[0].rawValue).trim();
            if (/^\d{8,14}$/.test(val)) return val;
          }
        } catch (e) {}
      }

      // 2. 纯 JS 多扫描线 EAN-13 / UPC-A / EAN-8 识别（专为 iOS Safari / WebKit 及静态照片打造）
      const sw = source.videoWidth || source.width || 0;
      const sh = source.videoHeight || source.height || 0;
      if (sw < 120 || sh < 120) return null;

      if (!workCanvas) workCanvas = document.createElement('canvas');
      const targetW = Math.min(720, sw);
      const targetH = Math.max(160, Math.round((sh / sw) * targetW));
      workCanvas.width = targetW;
      workCanvas.height = targetH;
      const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(source, 0, 0, targetW, targetH);

      const imgData = ctx.getImageData(0, 0, targetW, targetH).data;
      const gray = new Float32Array(targetW * targetH);
      for (let i = 0, p = 0; p < gray.length; i += 4, p++) {
        gray[p] = imgData[i] * 0.299 + imgData[i + 1] * 0.587 + imgData[i + 2] * 0.114;
      }

      return decodeFromGrayMatrix(gray, targetW, targetH);
    }

    return {
      scanVideoOrCanvas,
      decodeFromGrayMatrix
    };
  })();

  return {
    STORAGE_LOCATIONS,
    StudioCutoutEngine,
    BarcodeEngine,
    drawSubjectArtworkOnCanvas,
    todayStr,
    parseDateLocal,
    formatDateLocal,
    addDurationToDate,
    diffDaysFromToday,
    getAllStorageLocations,
    getEnabledStorageLocations,
    getStorageInfo,
    computeItemStatus,
    makeSampleStickerSvg,
    loadStore,
    saveStore,
    loadSettings,
    saveSettings
  };
})();
