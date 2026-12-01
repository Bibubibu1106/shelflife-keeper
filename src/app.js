// 物期管家 (ShelfLife Keeper) · 核心交互、相机中心抠图贴纸引擎与双阶段保质期控制器
window.ShelfLifeApp = (function () {
  const Store = window.ShelfLifeStore;
  const Sync = window.ShelfLifeSync;

  let store = Store.loadStore();
  let settings = Store.loadSettings();

  let currentTab = settings.launchTab || 'camera';
  let currentZoneFilter = 'all';
  let videoStream = null;

  // 当前拍摄/待录入的图像状态
  let rawCapturedCanvas = null; // 原始拍摄帧
  let currentStickerDataUrl = '';
  let cutoutEnabled = settings.autoCutout !== false;
  let zoomScale = 1.15;
  let cutoutTolerance = Number(settings.cutoutTolerance) || 38;
  let panX = 0; // -100 ~ 100 px
  let panY = 0;
  let isDraggingSticker = false;
  let dragStartX = 0;
  let dragStartY = 0;

  // 新建表单状态
  let newSelectedStorage = 'fridge_cold';

  // 详情弹窗编辑状态
  let editingItemId = null;
  let modalIsOpened = false;
  let modalInitialStorage = 'fridge_cold';
  let modalOpenedStorage = 'fridge_cold';

  // 删除撤销栈
  let lastDeletedItem = null;
  let toastTimer = null;

  // ==================== 专属矢量 SVG 图标集（冰箱 / 保质护盾 / 储物柜 / PAO开封罐头） ====================
  function getVectorIconSvg(type, size = 24) {
    const s = size;
    switch (type) {
      case 'fridge_cold':
        return `<svg width="${s}" height="${s}" viewBox="0 0 28 28" fill="none">
          <rect x="5" y="3" width="18" height="22" rx="4" fill="#E0F2FE" stroke="#0284C7" stroke-width="2"/>
          <line x1="5" y1="12" x2="23" y2="12" stroke="#0284C7" stroke-width="2"/>
          <line x1="8.5" y1="6.5" x2="8.5" y2="9.5" stroke="#0284C7" stroke-width="2" stroke-linecap="round"/>
          <line x1="8.5" y1="15" x2="8.5" y2="20" stroke="#0284C7" stroke-width="2" stroke-linecap="round"/>
          <circle cx="16.5" cy="18.5" r="3" fill="#38BDF8"/>
        </svg>`;
      case 'fridge_freeze':
        return `<svg width="${s}" height="${s}" viewBox="0 0 28 28" fill="none">
          <rect x="4" y="4" width="20" height="20" rx="5" fill="#DBEAFE" stroke="#2563EB" stroke-width="2"/>
          <path d="M14 7V21M7 14H21M9.5 9.5L18.5 18.5M18.5 9.5L9.5 18.5" stroke="#2563EB" stroke-width="2" stroke-linecap="round"/>
        </svg>`;
      case 'fridge_fresh':
        return `<svg width="${s}" height="${s}" viewBox="0 0 28 28" fill="none">
          <rect x="4" y="7" width="20" height="16" rx="4" fill="#CCFBF1" stroke="#0D9488" stroke-width="2"/>
          <path d="M14 20C14 14 19 10 21 10C21 15 18 19 14 20Z" fill="#10B981"/>
          <path d="M14 20C14 15 10 12 8 12C8 16 10.5 19 14 20Z" fill="#0D9488"/>
        </svg>`;
      case 'cabinet_room':
        return `<svg width="${s}" height="${s}" viewBox="0 0 28 28" fill="none">
          <rect x="4" y="4" width="20" height="20" rx="4" fill="#FEF3C7" stroke="#D97706" stroke-width="2"/>
          <line x1="4" y1="14" x2="24" y2="14" stroke="#D97706" stroke-width="2"/>
          <line x1="14" y1="4" x2="14" y2="14" stroke="#D97706" stroke-width="1.8"/>
          <rect x="11" y="17.5" width="6" height="2.5" rx="1.2" fill="#D97706"/>
        </svg>`;
      case 'cabinet_kitchen':
        return `<svg width="${s}" height="${s}" viewBox="0 0 28 28" fill="none">
          <rect x="8" y="4" width="12" height="3.5" rx="1.5" fill="#EA580C"/>
          <rect x="6" y="8" width="16" height="16" rx="4" fill="#FFEDD5" stroke="#EA580C" stroke-width="2"/>
          <rect x="9.5" y="12.5" width="9" height="7" rx="2" fill="#FDBA74"/>
        </svg>`;
      case 'cabinet_dark':
        return `<svg width="${s}" height="${s}" viewBox="0 0 28 28" fill="none">
          <rect x="4" y="6" width="20" height="17" rx="4" fill="#ECFCCB" stroke="#65A30D" stroke-width="2"/>
          <path d="M16.5 10.5C14.2 11.2 13 13.8 14 16.2C15 18.2 17.4 19 19.5 18.2C17.8 19.8 15 19.8 13.2 18C11.4 16.2 11.4 13.2 13.2 11.4C14.1 10.5 15.3 10.2 16.5 10.5Z" fill="#65A30D"/>
        </svg>`;
      case 'care_vanity':
        return `<svg width="${s}" height="${s}" viewBox="0 0 28 28" fill="none">
          <rect x="11.5" y="3.5" width="5" height="4" rx="1.5" fill="#DB2777"/>
          <rect x="9.5" y="7.5" width="9" height="3" rx="1" fill="#F472B6"/>
          <rect x="7.5" y="10.5" width="13" height="14" rx="4" fill="#FCE7F3" stroke="#DB2777" stroke-width="2"/>
          <circle cx="14" cy="17.5" r="3" fill="#F472B6"/>
        </svg>`;
      case 'care_med':
        return `<svg width="${s}" height="${s}" viewBox="0 0 28 28" fill="none">
          <rect x="10" y="4" width="8" height="3.5" rx="1.5" stroke="#059669" stroke-width="1.8"/>
          <rect x="4" y="7.5" width="20" height="16.5" rx="4" fill="#D1FAE5" stroke="#059669" stroke-width="2"/>
          <path d="M14 11.5V19.5M10 15.5H18" stroke="#059669" stroke-width="2.5" stroke-linecap="round"/>
        </svg>`;
      case 'care_bath':
        return `<svg width="${s}" height="${s}" viewBox="0 0 28 28" fill="none">
          <path d="M11 5H17M14 5V9" stroke="#7C3AED" stroke-width="2" stroke-linecap="round"/>
          <rect x="7.5" y="9" width="13" height="15" rx="4.5" fill="#EDE9FE" stroke="#7C3AED" stroke-width="2"/>
          <circle cx="14" cy="16.5" r="3" fill="#A78BFA"/>
        </svg>`;
      case 'shield_shelf':
        return `<svg width="${s}" height="${s}" viewBox="0 0 28 28" fill="none">
          <path d="M14 3L23 6.5V13.5C23 19.2 19 23.4 14 25.5C9 23.4 5 19.2 5 13.5V6.5L14 3Z" fill="#D1FAE5" stroke="#059669" stroke-width="2"/>
          <circle cx="14" cy="14" r="5.2" stroke="#059669" stroke-width="1.8"/>
          <path d="M14 11.2V14L16.2 15.4" stroke="#059669" stroke-width="1.8" stroke-linecap="round"/>
        </svg>`;
      case 'pao_jar':
        return `<svg width="${s}" height="${s}" viewBox="0 0 28 28" fill="none">
          <path d="M7 11L19 6.5L20 9L8 13.5Z" fill="#FB923C"/>
          <rect x="6" y="13" width="16" height="11" rx="3" fill="#FFEDD5" stroke="#EA580C" stroke-width="2"/>
          <text x="14" y="20.5" text-anchor="middle" font-size="6.8" font-weight="900" fill="#C2410C">6M</text>
        </svg>`;
      default:
        return `<svg width="${s}" height="${s}" viewBox="0 0 28 28" fill="none">
          <rect x="4" y="4" width="20" height="20" rx="5" fill="#CCFBF1" stroke="#0D9488" stroke-width="2"/>
        </svg>`;
    }
  }

  // ==================== Toast 提示与撤销 ====================
  function showToast(msg, actionLabel, actionCallback) {
    const bar = document.getElementById('toastBar');
    const txt = document.getElementById('toastText');
    const btn = document.getElementById('toastActionBtn');
    if (!bar || !txt || !btn) return;
    txt.textContent = msg;
    if (actionLabel && typeof actionCallback === 'function') {
      btn.textContent = actionLabel;
      btn.classList.remove('hidden');
      btn.onclick = function () {
        bar.classList.remove('show');
        actionCallback();
      };
    } else {
      btn.classList.add('hidden');
      btn.onclick = null;
    }
    bar.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      bar.classList.remove('show');
    }, 4200);
  }

  // ==================== 相机启动与中心物品智能抠图引擎 ====================
  async function startCamera() {
    const video = document.getElementById('cameraVideo');
    const hint = document.getElementById('camStatusHint');
    if (!video) return;

    if (videoStream) {
      video.srcObject = videoStream;
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (hint) hint.textContent = '支持点击下方「拍照/相册」或「模拟实拍」';
      drawLivePlaceholderOnStage();
      return;
    }

    try {
      videoStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1080 },
          height: { ideal: 810 }
        },
        audio: false
      });
      video.srcObject = videoStream;
      await video.play().catch(() => {});
      if (hint) hint.textContent = '🟢 相机已就绪 · 对准中心取景框即拍';
    } catch (err) {
      if (hint) hint.textContent = '可点「拍照/相册选图」或下方模拟实拍';
      drawLivePlaceholderOnStage();
    }
  }

  function stopCamera() {
    if (videoStream) {
      videoStream.getTracks().forEach((t) => t.stop());
      videoStream = null;
    }
  }

  function drawLivePlaceholderOnStage() {
    // 当桌面无摄像头或未授权时，自动准备一张待拍引导画布，点击「拍下物品并提取中心」也能立即体验提取中心贴纸！
    if (!rawCapturedCanvas) {
      rawCapturedCanvas = buildSimulatedSceneCanvas('milk');
    }
  }

  // 生成一张带真实桌面/厨房背景 + 中心物品的模拟实拍照片，用于检验「中心智能抠图贴纸」算法
  function buildSimulatedSceneCanvas(kind) {
    const c = document.createElement('canvas');
    c.width = 480;
    c.height = 360;
    const ctx = c.getContext('2d');

    // 1. 绘制厨房木纹/大理石台面背景（将被智能抠图算法自动剥离！）
    const bgGrad = ctx.createLinearGradient(0, 0, 480, 360);
    bgGrad.addColorStop(0, '#CBD5E1');
    bgGrad.addColorStop(1, '#94A3B8');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 480, 360);

    // 台面细微纹理
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(0, i * 60, 480, 2);
    }

    // 2. 在画面正中心绘制高饱和度立体实物主体
    ctx.save();
    ctx.translate(240, 180);

    if (kind === 'milk') {
      // 屋脊包鲜牛奶盒
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#0284C7';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-58, -55);
      ctx.lineTo(-28, -98);
      ctx.lineTo(28, -98);
      ctx.lineTo(58, -55);
      ctx.lineTo(58, 96);
      ctx.lineTo(-58, 96);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0284C7';
      ctx.beginPath();
      ctx.moveTo(-58, -55);
      ctx.lineTo(-28, -98);
      ctx.lineTo(28, -98);
      ctx.lineTo(58, -55);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#0EA5E9';
      ctx.fillRect(-46, -28, 92, 74);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('鲜牛奶', 0, 8);
      ctx.font = '700 13px sans-serif';
      ctx.fillText('FRESH MILK 1L', 0, 32);
    } else if (kind === 'sauce') {
      // 酿造生抽玻璃瓶
      ctx.fillStyle = '#DC2626';
      ctx.fillRect(-24, -106, 48, 22);
      ctx.fillStyle = '#451A03';
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-22, -84);
      ctx.lineTo(22, -84);
      ctx.lineTo(50, -35);
      ctx.lineTo(50, 96);
      ctx.lineTo(-50, 96);
      ctx.lineTo(-50, -35);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FEF3C7';
      ctx.fillRect(-38, -16, 76, 76);
      ctx.fillStyle = '#92400E';
      ctx.font = '900 19px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('特级生抽', 0, 18);
      ctx.font = '700 12px sans-serif';
      ctx.fillText('零添加头道', 0, 42);
    } else if (kind === 'serum') {
      // 护肤精华滴管瓶
      ctx.fillStyle = '#F472B6';
      ctx.fillRect(-16, -104, 32, 26);
      ctx.fillStyle = '#FBBF24';
      ctx.fillRect(-26, -78, 52, 18);
      ctx.fillStyle = '#BE185D';
      ctx.strokeStyle = '#831843';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(-48, -60, 96, 154, 20);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FCE7F3';
      ctx.fillRect(-34, -22, 68, 86);
      ctx.fillStyle = '#9D174D';
      ctx.font = '900 17px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('修护精华', 0, 14);
      ctx.font = '700 12px sans-serif';
      ctx.fillText('PAO · 6M', 0, 38);
    } else {
      // 鲜草莓保鲜盒
      ctx.fillStyle = '#ECFDF5';
      ctx.strokeStyle = '#10B981';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.roundRect(-72, -68, 144, 136, 24);
      ctx.fill();
      ctx.stroke();

      // 三颗红润草莓
      const drawBerry = (bx, by) => {
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.arc(bx, by, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#10B981';
        ctx.fillRect(bx - 10, by - 28, 20, 8);
      };
      drawBerry(-28, -8);
      drawBerry(28, -8);
      drawBerry(0, 26);
    }

    ctx.restore();
    return c;
  }

  // 从摄像头捕获当前帧，若摄像头未打开则使用模拟场景帧
  function captureFromVideo() {
    const video = document.getElementById('cameraVideo');
    const c = document.createElement('canvas');
    if (video && video.videoWidth > 0 && video.videoHeight > 0) {
      c.width = video.videoWidth;
      c.height = video.videoHeight;
      const ctx = c.getContext('2d');
      ctx.drawImage(video, 0, 0, c.width, c.height);
      rawCapturedCanvas = c;
    } else {
      rawCapturedCanvas = buildSimulatedSceneCanvas('milk');
    }
    panX = 0;
    panY = 0;
    zoomScale = 1.15;
    const zoomSlider = document.getElementById('sliderZoom');
    if (zoomSlider) zoomSlider.value = '1.15';
    showStickerPreviewStage();
    renderCutoutSticker();
    showToast('✨ 已提取中心物品贴纸！可拖动微调或直接填日期入库');
  }

  // 一键模拟实拍特定物品并提取中心贴纸
  function simulatePhotoCapture(kind) {
    rawCapturedCanvas = buildSimulatedSceneCanvas(kind);
    panX = 0;
    panY = 0;
    zoomScale = 1.15;
    const zoomSlider = document.getElementById('sliderZoom');
    if (zoomSlider) zoomSlider.value = '1.15';

    if (kind === 'milk') fillQuickName('北海道纯牛奶 1L', 'cabinet_room', 6, 'months');
    if (kind === 'sauce') fillQuickName('零添加特级生抽', 'cabinet_kitchen', 12, 'months');
    if (kind === 'serum') fillQuickName('早C晚A修护精华', 'care_vanity', 3, 'years');
    if (kind === 'berry') fillQuickName('红颜鲜草莓果盒', 'fridge_fresh', 5, 'days');

    showStickerPreviewStage();
    renderCutoutSticker();
    showToast('📸 已模拟实拍并自动抠出中心物品贴纸！');
  }

  // 从手机相册或系统相机选图
  function handleFileSelect(ev) {
    const file = ev.target && ev.target.files && ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (e) {
      const img = new Image();
      img.onload = function () {
        const c = document.createElement('canvas');
        const maxDim = 960;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        c.width = w;
        c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        rawCapturedCanvas = c;
        panX = 0;
        panY = 0;
        showStickerPreviewStage();
        renderCutoutSticker();
        showToast('🖼️ 已载入照片并提取中心物品贴纸');
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  function showStickerPreviewStage() {
    document.getElementById('liveCameraStage').classList.add('hidden');
    document.getElementById('stickerPreviewStage').classList.remove('hidden');
    document.getElementById('cutoutTunePanel').classList.remove('hidden');
    document.getElementById('btnSnapPhoto').classList.add('hidden');
    document.getElementById('btnRetakePhoto').classList.remove('hidden');
  }

  function retakePhoto() {
    document.getElementById('liveCameraStage').classList.remove('hidden');
    document.getElementById('stickerPreviewStage').classList.add('hidden');
    document.getElementById('cutoutTunePanel').classList.add('hidden');
    document.getElementById('btnSnapPhoto').classList.remove('hidden');
    document.getElementById('btnRetakePhoto').classList.add('hidden');
    startCamera();
  }

  function setCutoutMode(enableCutout) {
    cutoutEnabled = Boolean(enableCutout);
    document.getElementById('btnModeCutout').classList.toggle('active', cutoutEnabled);
    document.getElementById('btnModeSquare').classList.toggle('active', !cutoutEnabled);
    document.getElementById('toleranceRow').classList.toggle('hidden', !cutoutEnabled);
    renderCutoutSticker();
  }

  function onTuneChange() {
    const z = parseFloat(document.getElementById('sliderZoom').value) || 1.15;
    const t = parseInt(document.getElementById('sliderTolerance').value, 10) || 38;
    zoomScale = z;
    cutoutTolerance = t;
    document.getElementById('zoomValText').textContent = z.toFixed(2) + 'x';
    document.getElementById('tolValText').textContent = '' + t;
    renderCutoutSticker();
  }

  // ==================== 核心算法：中心主体提取 + 智能边缘洪泛抠图 + 手账白边贴纸渲染 ====================
  function renderCutoutSticker() {
    if (!rawCapturedCanvas) return;
    const outCanvas = document.getElementById('stickerCanvas');
    if (!outCanvas) return;
    const SIZE = 260;
    outCanvas.width = SIZE;
    outCanvas.height = SIZE;
    const outCtx = outCanvas.getContext('2d');
    outCtx.clearRect(0, 0, SIZE, SIZE);

    // 1. 将源图中心区域按 zoomScale 和 panX/panY 裁切到工作画布
    const work = document.createElement('canvas');
    work.width = SIZE;
    work.height = SIZE;
    const wCtx = work.getContext('2d');

    const srcW = rawCapturedCanvas.width;
    const srcH = rawCapturedCanvas.height;
    const baseCrop = Math.min(srcW, srcH) * 0.78;
    const cropSize = Math.max(60, baseCrop / zoomScale);

    const cx = srcW / 2 - (panX / 120) * (srcW * 0.35);
    const cy = srcH / 2 - (panY / 120) * (srcH * 0.35);
    const sx = Math.max(0, Math.min(srcW - cropSize, cx - cropSize / 2));
    const sy = Math.max(0, Math.min(srcH - cropSize, cy - cropSize / 2));

    // 留出 14px 边距给白色手账贴纸描边与投影
    const pad = 16;
    const innerSize = SIZE - pad * 2;
    wCtx.drawImage(rawCapturedCanvas, sx, sy, cropSize, cropSize, pad, pad, innerSize, innerSize);

    if (!cutoutEnabled) {
      // 圆角方形中心实拍贴纸模式（带白色贴纸框与柔和阴影）
      outCtx.save();
      outCtx.shadowColor = 'rgba(15, 23, 42, 0.22)';
      outCtx.shadowBlur = 12;
      outCtx.shadowOffsetY = 5;
      outCtx.fillStyle = '#FFFFFF';
      outCtx.beginPath();
      outCtx.roundRect(pad - 6, pad - 6, innerSize + 12, innerSize + 12, 26);
      outCtx.fill();
      outCtx.restore();

      outCtx.save();
      outCtx.beginPath();
      outCtx.roundRect(pad, pad, innerSize, innerSize, 20);
      outCtx.clip();
      outCtx.drawImage(work, 0, 0);
      outCtx.restore();
    } else {
      // 智能中心主体抠图贴纸模式：
      // (a) 采样四周边缘像素作为背景主色调参考
      const imgData = wCtx.getImageData(0, 0, SIZE, SIZE);
      const data = imgData.data;
      const samples = [];
      const x0 = pad, x1 = SIZE - pad - 1;
      const y0 = pad, y1 = SIZE - pad - 1;

      for (let x = x0; x <= x1; x += 6) {
        let idxTop = (y0 * SIZE + x) * 4;
        let idxBot = (y1 * SIZE + x) * 4;
        samples.push([data[idxTop], data[idxTop + 1], data[idxTop + 2]]);
        samples.push([data[idxBot], data[idxBot + 1], data[idxBot + 2]]);
      }
      for (let y = y0; y <= y1; y += 6) {
        let idxLeft = (y * SIZE + x0) * 4;
        let idxRight = (y * SIZE + x1) * 4;
        samples.push([data[idxLeft], data[idxLeft + 1], data[idxLeft + 2]]);
        samples.push([data[idxRight], data[idxRight + 1], data[idxRight + 2]]);
      }

      // (b) 从四周边框发起 BFS 洪泛背景剔除（同时保护正中心核心区域不被误穿）
      const visited = new Uint8Array(SIZE * SIZE);
      const isBg = new Uint8Array(SIZE * SIZE);
      const queue = new Int32Array(SIZE * SIZE);
      let qHead = 0, qTail = 0;

      const pushSeed = (px, py) => {
        const pos = py * SIZE + px;
        if (!visited[pos]) {
          visited[pos] = 1;
          isBg[pos] = 1;
          queue[qTail++] = pos;
        }
      };

      // 外圈空白区直接标记为背景
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          if (x < x0 || x > x1 || y < y0 || y > y1) {
            const p = y * SIZE + x;
            visited[p] = 1;
            isBg[p] = 1;
          }
        }
      }

      for (let x = x0; x <= x1; x++) {
        pushSeed(x, y0);
        pushSeed(x, y1);
      }
      for (let y = y0; y <= y1; y++) {
        pushSeed(x0, y);
        pushSeed(x1, y);
      }

      const tolSq = cutoutTolerance * cutoutTolerance * 3.2;
      const centerProtectRadiusSq = Math.pow(innerSize * 0.21, 2);
      const mid = SIZE / 2;

      const isCloseToBorderSamples = (r, g, b) => {
        for (let i = 0; i < samples.length; i += 2) {
          const s = samples[i];
          const dr = r - s[0], dg = g - s[1], db = b - s[2];
          if (dr * dr + dg * dg + db * db <= tolSq) return true;
        }
        return false;
      };

      const dirs = [-1, 1, -SIZE, SIZE];
      while (qHead < qTail) {
        const curr = queue[qHead++];
        const cxp = curr % SIZE;
        const cyp = (curr / SIZE) | 0;

        for (let d = 0; d < 4; d++) {
          const np = curr + dirs[d];
          if (np < 0 || np >= SIZE * SIZE || visited[np]) continue;
          const nx = np % SIZE;
          const ny = (np / SIZE) | 0;
          if (nx < x0 || nx > x1 || ny < y0 || ny > y1) continue;

          // 保护正中心主体核心
          const distCenterSq = (nx - mid) * (nx - mid) + (ny - mid) * (ny - mid);
          if (distCenterSq < centerProtectRadiusSq) continue;

          const idx = np * 4;
          const r = data[idx], g = data[idx + 1], b = data[idx + 2];
          if (isCloseToBorderSamples(r, g, b)) {
            visited[np] = 1;
            isBg[np] = 1;
            queue[qTail++] = np;
          }
        }
      }

      // 将背景像素设为透明
      for (let i = 0; i < SIZE * SIZE; i++) {
        if (isBg[i]) {
          data[i * 4 + 3] = 0;
        }
      }
      wCtx.putImageData(imgData, 0, 0);

      // (c) 绘制手账风白色贴纸外描边 + 柔和阴影
      outCtx.save();
      outCtx.shadowColor = 'rgba(15, 23, 42, 0.24)';
      outCtx.shadowBlur = 10;
      outCtx.shadowOffsetY = 4;

      const silCanvas = document.createElement('canvas');
      silCanvas.width = SIZE;
      silCanvas.height = SIZE;
      const silCtx = silCanvas.getContext('2d');
      silCtx.drawImage(work, 0, 0);
      silCtx.globalCompositeOperation = 'source-in';
      silCtx.fillStyle = '#FFFFFF';
      silCtx.fillRect(0, 0, SIZE, SIZE);

      const borderRadius = 6;
      for (let angle = 0; angle < 360; angle += 30) {
        const rad = (angle * Math.PI) / 180;
        const ox = Math.cos(rad) * borderRadius;
        const oy = Math.sin(rad) * borderRadius;
        outCtx.drawImage(silCanvas, ox, oy);
      }
      outCtx.restore();

      // (d) 叠加上层抠出的中心物品主体
      outCtx.drawImage(work, 0, 0);
    }

    // 导出轻量高画质 WebP/PNG DataURL（方便云端同步）
    try {
      currentStickerDataUrl = outCanvas.toDataURL('image/webp', 0.85);
      if (!currentStickerDataUrl.startsWith('data:image/webp')) {
        currentStickerDataUrl = outCanvas.toDataURL('image/png');
      }
    } catch (e) {
      currentStickerDataUrl = outCanvas.toDataURL('image/png');
    }
  }

  // 绑定贴纸预览画布的手指/鼠标拖拽平移微调
  function bindStickerStageDrag() {
    const stage = document.getElementById('stickerPreviewStage');
    if (!stage) return;

    const onStart = (clientX, clientY) => {
      isDraggingSticker = true;
      dragStartX = clientX - panX;
      dragStartY = clientY - panY;
    };
    const onMove = (clientX, clientY) => {
      if (!isDraggingSticker) return;
      panX = Math.max(-90, Math.min(90, clientX - dragStartX));
      panY = Math.max(-90, Math.min(90, clientY - dragStartY));
      renderCutoutSticker();
    };
    const onEnd = () => {
      isDraggingSticker = false;
    };

    stage.addEventListener('mousedown', (e) => onStart(e.clientX, e.clientY));
    window.addEventListener('mousemove', (e) => onMove(e.clientX, e.clientY));
    window.addEventListener('mouseup', onEnd);

    stage.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1) {
        onStart(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: true });
    stage.addEventListener('touchmove', (e) => {
      if (e.touches.length === 1 && isDraggingSticker) {
        e.preventDefault();
        onMove(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: false });
    stage.addEventListener('touchend', onEnd);
  }

  // ==================== 新物品录入表单联动（生产日期 + 保质期 + 存储方式） ====================
  function renderStorageGrid(containerId, selectedId, onSelectCallback) {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = Store.STORAGE_LOCATIONS.map((loc) => {
      const isSel = loc.id === selectedId;
      return `
        <div class="storage-option ${isSel ? 'selected' : ''}" onclick="window.ShelfLifeApp._onStorageGridClick('${containerId}', '${loc.id}')">
          <div class="st-icon-wrap" style="background:${loc.bgLight};">
            ${getVectorIconSvg(loc.iconType, 24)}
          </div>
          <div class="st-name">${loc.name}</div>
          <div class="st-hint">${loc.tempHint}</div>
        </div>
      `;
    }).join('');
    el._onSelectCallback = onSelectCallback;
  }

  function _onStorageGridClick(containerId, locId) {
    const el = document.getElementById(containerId);
    if (el && typeof el._onSelectCallback === 'function') {
      el._onSelectCallback(locId);
    }
  }

  function initNewItemForm() {
    const today = Store.todayStr();
    const prodInput = document.getElementById('newProdDateInput');
    if (prodInput && !prodInput.value) prodInput.value = today;
    onNewDateOrShelfChange('prod');
    renderStorageGrid('newStorageGrid', newSelectedStorage, (locId) => {
      newSelectedStorage = locId;
      renderStorageGrid('newStorageGrid', newSelectedStorage, arguments.callee);
    });
  }

  function selectNewStorage(locId) {
    newSelectedStorage = locId;
    renderStorageGrid('newStorageGrid', newSelectedStorage, selectNewStorage);
  }

  function setQuickProdDate(daysAgo) {
    const dt = Store.parseDateLocal(Store.todayStr());
    dt.setDate(dt.getDate() - daysAgo);
    document.getElementById('newProdDateInput').value = Store.formatDateLocal(dt);
    onNewDateOrShelfChange('prod');
  }

  function setQuickShelfLife(val, unit) {
    document.getElementById('newShelfValueInput').value = val;
    document.getElementById('newShelfUnitSelect').value = unit;
    onNewDateOrShelfChange('duration');
  }

  function fillQuickName(name, storageId, shelfVal, shelfUnit) {
    document.getElementById('newNameInput').value = name;
    if (storageId) selectNewStorage(storageId);
    if (shelfVal && shelfUnit) setQuickShelfLife(shelfVal, shelfUnit);
  }

  function onNewDateOrShelfChange(source) {
    const prodVal = document.getElementById('newProdDateInput').value || Store.todayStr();
    const shelfVal = parseInt(document.getElementById('newShelfValueInput').value, 10) || 0;
    const shelfUnit = document.getElementById('newShelfUnitSelect').value || 'months';
    const expiryInput = document.getElementById('newExpiryDateInput');
    const summaryEl = document.getElementById('newExpiryTextSummary');
    const remainEl = document.getElementById('newRemainDaysPreview');

    if (source === 'prod' || source === 'duration') {
      if (prodVal && shelfVal > 0) {
        const calcExp = Store.addDurationToDate(prodVal, shelfVal, shelfUnit);
        expiryInput.value = calcExp;
      }
    }

    const finalExp = expiryInput.value;
    if (summaryEl) summaryEl.textContent = finalExp || '未设置';
    if (remainEl && finalExp) {
      const dLeft = Store.diffDaysFromToday(finalExp);
      if (dLeft !== null) {
        remainEl.textContent = dLeft >= 0 ? ('距到期还有 ' + dLeft + ' 天') : ('已过期 ' + Math.abs(dLeft) + ' 天');
      }
    }
  }

  function saveNewItem() {
    // 若用户还没按快门，自动从当前取景框提取中心贴纸
    if (!currentStickerDataUrl) {
      captureFromVideo();
    }

    const locInfo = Store.getStorageInfo(newSelectedStorage);
    const rawName = (document.getElementById('newNameInput').value || '').trim();
    const prodDate = document.getElementById('newProdDateInput').value || Store.todayStr();
    const shelfLifeValue = parseInt(document.getElementById('newShelfValueInput').value, 10) || 6;
    const shelfLifeUnit = document.getElementById('newShelfUnitSelect').value || 'months';
    const unopenedExpiryDate = document.getElementById('newExpiryDateInput').value || Store.addDurationToDate(prodDate, shelfLifeValue, shelfLifeUnit);

    const itemName = rawName || (locInfo.shortName + '新物品 · ' + prodDate.slice(5));

    const newItem = {
      id: 'item_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      name: itemName,
      stickerDataUrl: currentStickerDataUrl || Store.makeSampleStickerSvg('milk'),
      prodDate,
      shelfLifeValue,
      shelfLifeUnit,
      unopenedExpiryDate,
      initialStorage: newSelectedStorage,
      isOpened: false,
      openedDate: '',
      openedLimitValue: 7,
      openedLimitUnit: 'days',
      openedExpiryDate: '',
      openedStorage: newSelectedStorage.startsWith('cabinet') ? 'fridge_cold' : newSelectedStorage,
      note: '',
      status: 'active',
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    store.items.unshift(newItem);
    Store.saveStore(store);

    // 重置输入框并跳转到储物看板展示刚录入的物品
    document.getElementById('newNameInput').value = '';
    currentStickerDataUrl = '';
    retakePhoto();

    switchTab('board');
    showToast('✅ 已存入「' + itemName + '」！后续点开可加开封期');
    triggerSilentAutoSync();
  }

  // ==================== 储物看板渲染与筛选 ====================
  function setZoneFilter(zone) {
    currentZoneFilter = zone;
    document.querySelectorAll('#boardZoneTabs .zone-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-zone') === zone);
    });
    document.getElementById('statBoxAll').classList.toggle('active', zone === 'all');
    document.getElementById('statBoxFridge').classList.toggle('active', zone === 'fridge');
    document.getElementById('statBoxCabinet').classList.toggle('active', zone === 'cabinet');
    document.getElementById('statBoxAlert').classList.toggle('active', zone === 'alert');
    renderBoard();
  }

  function renderBoard() {
    const activeItems = (store.items || []).filter((it) => it && it.status !== 'consumed');
    const consumedItems = (store.items || []).filter((it) => it && it.status === 'consumed');

    let fridgeCount = 0;
    let cabinetCount = 0;
    let alertCount = 0;

    activeItems.forEach((it) => {
      const st = Store.computeItemStatus(it);
      if (st.activeStorage.zone === 'fridge') fridgeCount++;
      if (st.activeStorage.zone === 'cabinet') cabinetCount++;
      if (st.urgency === 'expired' || st.urgency === 'critical' || st.urgency === 'warning') alertCount++;
    });

    document.getElementById('statCountAll').textContent = activeItems.length;
    document.getElementById('statCountFridge').textContent = fridgeCount;
    document.getElementById('statCountCabinet').textContent = cabinetCount;
    document.getElementById('statCountAlert').textContent = alertCount;

    const query = ((document.getElementById('boardSearchInput') || {}).value || '').trim().toLowerCase();
    const sortBy = ((document.getElementById('boardSortSelect') || {}).value) || 'expiry';

    let pool = currentZoneFilter === 'consumed' ? consumedItems : activeItems;
    pool = pool.filter((it) => {
      const st = Store.computeItemStatus(it);
      if (currentZoneFilter === 'fridge' && st.activeStorage.zone !== 'fridge') return false;
      if (currentZoneFilter === 'cabinet' && st.activeStorage.zone !== 'cabinet') return false;
      if (currentZoneFilter === 'care' && st.activeStorage.zone !== 'care') return false;
      if (currentZoneFilter === 'opened' && !st.isOpened) return false;
      if (currentZoneFilter === 'alert' && st.urgency === 'good') return false;

      if (query) {
        const hay = [it.name, it.note, st.activeStorage.name, st.initialStorage.name].join(' ').toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    pool.sort((a, b) => {
      const sa = Store.computeItemStatus(a);
      const sb = Store.computeItemStatus(b);
      if (sortBy === 'expiry') {
        const da = sa.daysLeft === null ? 99999 : sa.daysLeft;
        const db = sb.daysLeft === null ? 99999 : sb.daysLeft;
        return da - db;
      }
      if (sortBy === 'storage') {
        return sa.activeStorageId.localeCompare(sb.activeStorageId);
      }
      return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0);
    });

    const listEl = document.getElementById('boardItemsList');
    if (!listEl) return;

    if (pool.length === 0) {
      listEl.innerHTML = `
        <div class="glass-card" style="text-align:center;padding:32px 16px;">
          <div style="font-size:36px;margin-bottom:8px;">🗄️</div>
          <div style="font-size:15px;font-weight:800;margin-bottom:4px;">该分区暂无物品</div>
          <div style="font-size:12px;color:var(--text-sub);margin-bottom:14px;">拿到新东西时，点下方「📷 拍新物品」提取中心贴纸入库吧</div>
          <button type="button" class="shutter-btn" onclick="window.ShelfLifeApp.switchTab('camera')">📷 去拍新物品</button>
        </div>
      `;
      return;
    }

    listEl.innerHTML = pool.map((it) => {
      const st = Store.computeItemStatus(it);
      const unitMap = { days: '天', months: '个月', years: '年' };
      const initShelfDesc = it.shelfLifeValue ? `${it.shelfLifeValue}${unitMap[it.shelfLifeUnit] || ''}` : '';

      let storageRowHtml = `
        <span class="storage-badge" style="background:${st.activeStorage.bgLight};color:${st.activeStorage.color};">
          ${getVectorIconSvg(st.activeStorage.iconType, 15)}
          <span>${st.activeStorage.name}</span>
        </span>
      `;
      if (st.storageChangedAfterOpen) {
        storageRowHtml += `
          <span class="storage-transfer-hint">（开封前：${st.initialStorage.emoji}${st.initialStorage.shortName}）</span>
        `;
      }

      let dateMetaHtml = '';
      if (st.isOpened) {
        const openLimDesc = it.openedLimitValue ? `${it.openedLimitValue}${unitMap[it.openedLimitUnit] || ''}` : '';
        dateMetaHtml = `
          <div>✂️ <strong>已开封</strong>：${it.openedDate || '--'} 开封 · 限期 <strong>${openLimDesc}</strong> (至 ${st.effectiveExpiry || '--'})</div>
          <div style="font-size:10.5px;opacity:0.82;">📦 原保质期：生产 ${it.prodDate || '--'} · 保质 ${initShelfDesc} (至 ${st.unopenedExpiry || '--'})</div>
        `;
      } else {
        dateMetaHtml = `
          <div>🔒 <strong>未开封</strong>：生产 ${it.prodDate || '--'} · 保质期 <strong>${initShelfDesc}</strong></div>
          <div>🛡️ 到期日：<strong>${st.unopenedExpiry || '--'}</strong></div>
        `;
      }

      const openActionBtn = st.isOpened
        ? `<button type="button" class="open-Quick-btn" onclick="event.stopPropagation();window.ShelfLifeApp.openDetailModal('${it.id}', true)">⚙️ 修改开封限期/位置</button>`
        : `<button type="button" class="open-Quick-btn" onclick="event.stopPropagation();window.ShelfLifeApp.openDetailModal('${it.id}', true)">✂️ 点我添加开封日期/限期</button>`;

      return `
        <article class="item-card urgency-${st.urgency}" onclick="window.ShelfLifeApp.openDetailModal('${it.id}', false)">
          <div class="item-sticker-box">
            <img class="item-sticker-img" src="${it.stickerDataUrl}" alt="${escapeHtml(it.name)}" />
            <span class="open-state-tag ${st.isOpened ? 'opened' : 'unopened'}">
              ${st.isOpened ? '✂️ 已开封' : '🔒 未开封'}
            </span>
          </div>
          <div class="item-body">
            <div class="item-top-row">
              <h3 class="item-name">${escapeHtml(it.name)}</h3>
              <span class="urgency-pill ${st.urgency}">${st.statusText}</span>
            </div>
            <div class="item-storage-row">
              ${storageRowHtml}
            </div>
            <div class="item-dates-meta">
              ${dateMetaHtml}
            </div>
            <div class="life-bar-track">
              <div class="life-bar-fill ${st.urgency}" style="width:${st.remainPct}%;"></div>
            </div>
            <div class="card-action-row">
              ${openActionBtn}
              <button type="button" class="consume-btn" onclick="event.stopPropagation();window.ShelfLifeApp.quickToggleConsume('${it.id}')">
                ${it.status === 'consumed' ? '↩ 恢复在库' : '✓ 已用完'}
              </button>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ==================== 后续点开物品弹窗（添加开封日期、开封后限期、开封后储存方式） ====================
  function openDetailModal(itemId, autoActivateOpenStage) {
    const item = (store.items || []).find((it) => it.id === itemId);
    if (!item) return;
    editingItemId = item.id;

    document.getElementById('detailStickerImg').src = item.stickerDataUrl;
    document.getElementById('detailNameInput').value = item.name || '';
    document.getElementById('detailNoteInput').value = item.note || '';

    // 一阶段初始字段
    document.getElementById('detailProdDateInput').value = item.prodDate || Store.todayStr();
    document.getElementById('detailShelfValInput').value = item.shelfLifeValue || 6;
    document.getElementById('detailShelfUnitSelect').value = item.shelfLifeUnit || 'months';
    document.getElementById('detailUnopenedExpiryInput').value = item.unopenedExpiryDate || '';
    modalInitialStorage = item.initialStorage || 'fridge_cold';

    // 二阶段开封字段
    modalIsOpened = autoActivateOpenStage ? true : Boolean(item.isOpened);
    const defaultOpenDate = item.openedDate || Store.todayStr();
    const defaultOpenLimitVal = item.openedLimitValue || 7;
    const defaultOpenLimitUnit = item.openedLimitUnit || 'days';
    const defaultOpenExpiry = item.openedExpiryDate || Store.addDurationToDate(defaultOpenDate, defaultOpenLimitVal, defaultOpenLimitUnit);

    document.getElementById('detailOpenedDateInput').value = defaultOpenDate;
    document.getElementById('detailOpenedLimitVal').value = defaultOpenLimitVal;
    document.getElementById('detailOpenedLimitUnit').value = defaultOpenLimitUnit;
    document.getElementById('detailOpenedExpiryInput').value = defaultOpenExpiry;

    // 若初始是常温柜，默认推荐开封后放入冰箱冷藏室；否则沿用原位置
    modalOpenedStorage = item.openedStorage || (modalInitialStorage.startsWith('cabinet') ? 'fridge_cold' : modalInitialStorage);

    const consumeBtn = document.getElementById('btnToggleConsumed');
    if (consumeBtn) {
      consumeBtn.textContent = item.status === 'consumed' ? '↩ 恢复到在库看板' : '✓ 标记已用完 / 归档';
    }

    renderDetailStorageGrids();
    setModalOpenState(modalIsOpened);
    updateDetailHeroPreview();

    document.getElementById('itemDetailModal').classList.add('open');
  }

  function closeDetailModal() {
    document.getElementById('itemDetailModal').classList.remove('open');
    editingItemId = null;
  }

  function renderDetailStorageGrids() {
    renderStorageGrid('detailOpenedStorageGrid', modalOpenedStorage, (locId) => {
      modalOpenedStorage = locId;
      renderDetailStorageGrids();
      updateDetailHeroPreview();
    });
    renderStorageGrid('detailInitialStorageGrid', modalInitialStorage, (locId) => {
      modalInitialStorage = locId;
      renderDetailStorageGrids();
      updateDetailHeroPreview();
    });
  }

  function setModalOpenState(isOpened) {
    modalIsOpened = Boolean(isOpened);
    document.getElementById('btnToggleUnopened').classList.toggle('active', !modalIsOpened);
    document.getElementById('btnToggleOpened').classList.toggle('active', modalIsOpened);
    document.getElementById('openedDetailFields').classList.toggle('hidden', !modalIsOpened);
    onDetailOpenedChange('date');
    updateDetailHeroPreview();
  }

  function setDetailOpenedQuickDate(daysAgo) {
    const dt = Store.parseDateLocal(Store.todayStr());
    dt.setDate(dt.getDate() - daysAgo);
    document.getElementById('detailOpenedDateInput').value = Store.formatDateLocal(dt);
    onDetailOpenedChange('date');
  }

  function setDetailQuickOpenLimit(val, unit) {
    document.getElementById('detailOpenedLimitVal').value = val;
    document.getElementById('detailOpenedLimitUnit').value = unit;
    onDetailOpenedChange('duration');
  }

  function onDetailOpenedChange(source) {
    const oDate = document.getElementById('detailOpenedDateInput').value || Store.todayStr();
    const oVal = parseInt(document.getElementById('detailOpenedLimitVal').value, 10) || 0;
    const oUnit = document.getElementById('detailOpenedLimitUnit').value || 'days';
    const oExpInput = document.getElementById('detailOpenedExpiryInput');

    if ((source === 'date' || source === 'duration') && oDate && oVal > 0) {
      oExpInput.value = Store.addDurationToDate(oDate, oVal, oUnit);
    }
    const hintEl = document.getElementById('detailOpenedExpiryHint');
    if (hintEl && oExpInput.value) {
      const dl = Store.diffDaysFromToday(oExpInput.value);
      hintEl.textContent = dl !== null ? (dl >= 0 ? `开封后还剩 ${dl} 天` : `已超开封限期 ${Math.abs(dl)} 天`) : '';
    }
    updateDetailHeroPreview();
  }

  function onDetailBaseChange(source) {
    const pDate = document.getElementById('detailProdDateInput').value || Store.todayStr();
    const sVal = parseInt(document.getElementById('detailShelfValInput').value, 10) || 0;
    const sUnit = document.getElementById('detailShelfUnitSelect').value || 'months';
    const uExpInput = document.getElementById('detailUnopenedExpiryInput');

    if ((source === 'prod' || source === 'duration') && pDate && sVal > 0) {
      uExpInput.value = Store.addDurationToDate(pDate, sVal, sUnit);
    }
    updateDetailHeroPreview();
  }

  function updateDetailHeroPreview() {
    const tempItem = {
      prodDate: document.getElementById('detailProdDateInput').value,
      shelfLifeValue: parseInt(document.getElementById('detailShelfValInput').value, 10) || 6,
      shelfLifeUnit: document.getElementById('detailShelfUnitSelect').value,
      unopenedExpiryDate: document.getElementById('detailUnopenedExpiryInput').value,
      initialStorage: modalInitialStorage,
      isOpened: modalIsOpened,
      openedDate: document.getElementById('detailOpenedDateInput').value,
      openedLimitValue: parseInt(document.getElementById('detailOpenedLimitVal').value, 10) || 7,
      openedLimitUnit: document.getElementById('detailOpenedLimitUnit').value,
      openedExpiryDate: document.getElementById('detailOpenedExpiryInput').value,
      openedStorage: modalOpenedStorage
    };

    const st = Store.computeItemStatus(tempItem);
    const badgesEl = document.getElementById('detailHeroBadges');
    const summaryEl = document.getElementById('detailEffectiveSummary');
    const transferEl = document.getElementById('storageTransferBanner');

    if (badgesEl) {
      badgesEl.innerHTML = `
        <span class="urgency-pill ${st.urgency}">${st.statusText}</span>
        <span class="storage-badge" style="background:${st.activeStorage.bgLight};color:${st.activeStorage.color};">
          ${st.activeStorage.emoji} 当前存放：${st.activeStorage.name}
        </span>
      `;
    }
    if (summaryEl) {
      summaryEl.textContent = st.isOpened
        ? `生效截止日：${st.effectiveExpiry || '--'}（开封后限期优先）`
        : `未开封保质期至：${st.unopenedExpiry || '--'}`;
    }
    if (transferEl) {
      if (modalIsOpened && modalOpenedStorage !== modalInitialStorage) {
        transferEl.classList.remove('hidden');
        transferEl.innerHTML = `
          <span>📦 开封后存储方式变更：<strong>${st.initialStorage.emoji}${st.initialStorage.name}</strong> ➔ <strong>${st.openedStorage.emoji}${st.openedStorage.name}</strong></span>
        `;
      } else {
        transferEl.classList.add('hidden');
      }
    }
  }

  function saveDetailModal() {
    const idx = (store.items || []).findIndex((it) => it.id === editingItemId);
    if (idx === -1) return;

    const item = store.items[idx];
    item.name = (document.getElementById('detailNameInput').value || '').trim() || item.name;
    item.note = (document.getElementById('detailNoteInput').value || '').trim();
    item.prodDate = document.getElementById('detailProdDateInput').value;
    item.shelfLifeValue = parseInt(document.getElementById('detailShelfValInput').value, 10) || 6;
    item.shelfLifeUnit = document.getElementById('detailShelfUnitSelect').value || 'months';
    item.unopenedExpiryDate = document.getElementById('detailUnopenedExpiryInput').value;
    item.initialStorage = modalInitialStorage;

    item.isOpened = modalIsOpened;
    item.openedDate = document.getElementById('detailOpenedDateInput').value;
    item.openedLimitValue = parseInt(document.getElementById('detailOpenedLimitVal').value, 10) || 7;
    item.openedLimitUnit = document.getElementById('detailOpenedLimitUnit').value || 'days';
    item.openedExpiryDate = document.getElementById('detailOpenedExpiryInput').value;
    item.openedStorage = modalOpenedStorage;
    item.updatedAt = Date.now();

    Store.saveStore(store);
    closeDetailModal();
    renderBoard();

    const st = Store.computeItemStatus(item);
    showToast(item.isOpened
      ? `✂️ 已更新开封期 (${st.statusText}) · 存放于${st.activeStorage.name}`
      : `💾 已保存「${item.name}」`);
    triggerSilentAutoSync();
  }

  function quickToggleConsume(itemId) {
    const item = (store.items || []).find((it) => it.id === itemId);
    if (!item) return;
    item.status = item.status === 'consumed' ? 'active' : 'consumed';
    item.updatedAt = Date.now();
    Store.saveStore(store);
    renderBoard();
    showToast(item.status === 'consumed' ? `✓「${item.name}」已标记用完归档` : `↩「${item.name}」已恢复在库`);
    triggerSilentAutoSync();
  }

  function toggleConsumeCurrentItem() {
    if (!editingItemId) return;
    const id = editingItemId;
    closeDetailModal();
    quickToggleConsume(id);
  }

  function deleteCurrentItem() {
    if (!editingItemId) return;
    const idx = (store.items || []).findIndex((it) => it.id === editingItemId);
    if (idx === -1) return;
    lastDeletedItem = store.items[idx];
    store.items.splice(idx, 1);
    Store.saveStore(store);
    closeDetailModal();
    renderBoard();
    showToast(`🗑️ 已删除「${lastDeletedItem.name}」`, '撤销删除', () => {
      if (lastDeletedItem) {
        store.items.unshift(lastDeletedItem);
        lastDeletedItem = null;
        Store.saveStore(store);
        renderBoard();
        showToast('↩ 已恢复物品');
      }
    });
  }

  // ==================== 云端同步（安卓 + iPhone 双端互通） ====================
  function initSettingsView() {
    document.getElementById('giteeTokenInput').value = settings.giteeToken || '';
    document.getElementById('gistIdInput').value = settings.gistId || '';
    if (settings.giteeToken && settings.gistId) {
      document.getElementById('pairCodeInput').value = Sync.encodePairCode(settings);
    }
    updateSyncStatusLabels();
    updateLaunchTabButtons();
    renderIconShowcase();
  }

  function updateSyncStatusLabels() {
    const badge = document.getElementById('syncBadgeText');
    const lastLabel = document.getElementById('lastSyncTimeLabel');
    if (settings.lastSyncedAt) {
      const dt = new Date(settings.lastSyncedAt);
      const hm = (dt.getHours() < 10 ? '0' : '') + dt.getHours() + ':' + (dt.getMinutes() < 10 ? '0' : '') + dt.getMinutes();
      if (badge) badge.textContent = '已云同步 ' + hm;
      if (lastLabel) lastLabel.textContent = '上次同步：' + hm;
    } else if (settings.giteeToken && settings.gistId) {
      if (badge) badge.textContent = '云端已连接';
      if (lastLabel) lastLabel.textContent = '已配置云端库';
    }
  }

  async function createCloudVault() {
    const token = (document.getElementById('giteeTokenInput').value || '').trim();
    if (!token) {
      showToast('⚠️ 请先填入 Gitee 私人令牌');
      return;
    }
    try {
      showToast('☁️ 正在创建物期管家专属云端同步库...');
      const newGistId = await Sync.createGiteeVault(token, store);
      settings.giteeToken = token;
      settings.gistId = newGistId;
      settings.lastSyncedAt = Date.now();
      Store.saveSettings(settings);

      document.getElementById('gistIdInput').value = newGistId;
      document.getElementById('pairCodeInput').value = Sync.encodePairCode(settings);
      updateSyncStatusLabels();
      showToast('✅ 云端库创建成功！已生成双端配对码 SL1-...');
    } catch (err) {
      showToast('❌ ' + (err.message || '创建失败'));
    }
  }

  async function syncNowFromSettings() {
    settings.giteeToken = (document.getElementById('giteeTokenInput').value || '').trim();
    settings.gistId = (document.getElementById('gistIdInput').value || '').trim();
    Store.saveSettings(settings);
    await quickCloudSync();
  }

  async function quickCloudSync() {
    if (!settings.giteeToken) {
      switchTab('settings');
      showToast('💡 请先配置 Gitee 令牌或粘贴配对码开启双端云同步');
      return;
    }
    const labelEl = document.getElementById('quickSyncBtnLabel');
    if (labelEl) labelEl.textContent = '同步中';
    try {
      if (!settings.gistId) {
        const newId = await Sync.createGiteeVault(settings.giteeToken, store);
        settings.gistId = newId;
        const gistIn = document.getElementById('gistIdInput');
        if (gistIn) gistIn.value = newId;
      }
      const merged = await Sync.syncGitee(settings, store);
      store = Store.saveStore(merged);
      settings.lastSyncedAt = Date.now();
      Store.saveSettings(settings);

      const pairIn = document.getElementById('pairCodeInput');
      if (pairIn) pairIn.value = Sync.encodePairCode(settings);

      updateSyncStatusLabels();
      renderBoard();
      showToast('☁️ 安卓+苹果云端同步完成（共 ' + store.items.length + ' 件物品）');
    } catch (err) {
      showToast('❌ ' + (err.message || '同步失败'));
    } finally {
      if (labelEl) labelEl.textContent = '同步';
    }
  }

  async function triggerSilentAutoSync() {
    if (!settings.giteeToken || !settings.gistId) return;
    try {
      const merged = await Sync.syncGitee(settings, store);
      store = Store.saveStore(merged);
      settings.lastSyncedAt = Date.now();
      Store.saveSettings(settings);
      updateSyncStatusLabels();
    } catch (e) {}
  }

  async function applyPairCode() {
    const raw = (document.getElementById('pairCodeInput').value || '').trim();
    if (!raw) {
      showToast('⚠️ 请先粘贴 SL1-... 或 TT1-... 配对码');
      return;
    }
    try {
      const decoded = Sync.decodePairCode(raw);
      settings.giteeToken = decoded.giteeToken;
      // 如果是时光待办的 TT1- 配对码，仅复用其 Token 并为物期管家自动新建独立 Gist，避免覆盖待办数据！
      if (raw.startsWith('TT1-')) {
        document.getElementById('giteeTokenInput').value = settings.giteeToken;
        showToast('🔑 已识别令牌，正在为物期管家创建独立云同步库...');
        await createCloudVault();
        return;
      }
      settings.gistId = decoded.gistId;
      Store.saveSettings(settings);
      document.getElementById('giteeTokenInput').value = settings.giteeToken;
      document.getElementById('gistIdInput').value = settings.gistId;
      await quickCloudSync();
    } catch (err) {
      showToast('❌ ' + (err.message || '配对码无效'));
    }
  }

  function copyPairCode() {
    settings.giteeToken = (document.getElementById('giteeTokenInput').value || '').trim();
    settings.gistId = (document.getElementById('gistIdInput').value || '').trim();
    if (!settings.giteeToken || !settings.gistId) {
      showToast('⚠️ 请先创建或填写云端库后再复制配对码');
      return;
    }
    const code = Sync.encodePairCode(settings);
    document.getElementById('pairCodeInput').value = code;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(() => {
        showToast('📋 已复制配对码！发到另一台手机粘贴即可同步');
      }).catch(() => {
        showToast('📋 配对码已生成在输入框中，请全选复制');
      });
    } else {
      showToast('📋 配对码已生成在输入框中，请全选复制');
    }
  }

  function exportJsonBackup() {
    const filename = '物期管家备份_' + Store.todayStr() + '.json';
    const content = JSON.stringify(store, null, 2);
    if (window.AndroidBridge && typeof window.AndroidBridge.saveBackupFile === 'function') {
      const ok = window.AndroidBridge.saveBackupFile(filename, content);
      if (ok) {
        showToast('📤 已导出至手机「下载 (Downloads)/' + filename + '」');
        return;
      }
    }
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    showToast('📤 已导出备份文件 ' + filename);
  }

  function importJsonBackup(ev) {
    const file = ev.target && ev.target.files && ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (e) {
      try {
        const imported = JSON.parse(e.target.result);
        if (!imported || !Array.isArray(imported.items)) {
          throw new Error('备份文件格式不匹配');
        }
        store = Store.saveStore(Sync.mergeStores(store, imported));
        renderBoard();
        showToast('📥 备份导入合并成功！共 ' + store.items.length + ' 件物品');
      } catch (err) {
        showToast('❌ 导入失败：' + err.message);
      }
    };
    reader.readAsText(file);
  }

  // ==================== 专属图标库展示与偏好设置 ====================
  function renderIconShowcase() {
    const grid = document.getElementById('iconShowcaseGrid');
    if (!grid) return;
    const showcaseItems = [
      { type: 'fridge_cold', title: '冰箱冷藏Icon', desc: '双门微透保鲜格' },
      { type: 'fridge_freeze', title: '冰箱冷冻Icon', desc: '-18°C 冰晶速冻' },
      { type: 'cabinet_room', title: '分格储物柜Icon', desc: '干燥常温抽屉柜' },
      { type: 'shield_shelf', title: '保质期护盾Icon', desc: '到期倒计时卫士' },
      { type: 'pao_jar', title: '开封后限期Icon', desc: 'PAO 开盖小罐头' },
      { type: 'care_med', title: '医药/美妆Icon', desc: '药箱与梳妆收纳' }
    ];
    grid.innerHTML = showcaseItems.map((it) => `
      <div class="icon-showcase-card">
        <div>${getVectorIconSvg(it.type, 36)}</div>
        <div style="font-size:12px;font-weight:800;">${it.title}</div>
        <div style="font-size:10px;color:var(--text-sub);">${it.desc}</div>
      </div>
    `).join('');
  }

  function setLaunchTab(tab) {
    settings.launchTab = tab;
    Store.saveSettings(settings);
    updateLaunchTabButtons();
    showToast(tab === 'camera' ? '📷 已设为打开 App 直接启动相机' : '🗄️ 已设为打开 App 进入储物看板');
  }

  function updateLaunchTabButtons() {
    const isCam = (settings.launchTab || 'camera') === 'camera';
    const bCam = document.getElementById('btnLaunchCam');
    const bBoard = document.getElementById('btnLaunchBoard');
    if (bCam) {
      bCam.style.borderColor = isCam ? 'var(--primary)' : '';
      bCam.style.background = isCam ? 'var(--primary-light)' : '';
    }
    if (bBoard) {
      bBoard.style.borderColor = !isCam ? 'var(--primary)' : '';
      bBoard.style.background = !isCam ? 'var(--primary-light)' : '';
    }
  }

  function applyTheme() {
    const isDark = settings.theme === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    const icon = document.getElementById('themeBtnIcon');
    if (icon) icon.textContent = isDark ? '☀️' : '🌙';
    if (window.AndroidBridge && typeof window.AndroidBridge.setStatusBarDark === 'function') {
      window.AndroidBridge.setStatusBarDark(isDark);
    }
  }

  function toggleTheme() {
    settings.theme = settings.theme === 'dark' ? 'light' : 'dark';
    Store.saveSettings(settings);
    applyTheme();
  }

  // ==================== 底部导航切换 ====================
  function switchTab(tab) {
    currentTab = tab;
    document.getElementById('view-camera').classList.toggle('hidden', tab !== 'camera');
    document.getElementById('view-board').classList.toggle('hidden', tab !== 'board');
    document.getElementById('view-settings').classList.toggle('hidden', tab !== 'settings');

    document.getElementById('navBtnCamera').classList.toggle('active', tab === 'camera');
    document.getElementById('navBtnBoard').classList.toggle('active', tab === 'board');
    document.getElementById('navBtnSettings').classList.toggle('active', tab === 'settings');

    if (tab === 'camera') {
      startCamera();
    } else {
      stopCamera();
    }
    if (tab === 'board') {
      renderBoard();
    }
    if (tab === 'settings') {
      initSettingsView();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function init() {
    applyTheme();
    initNewItemForm();
    bindStickerStageDrag();
    initSettingsView();
    renderBoard();
    switchTab(settings.launchTab || 'camera');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  return {
    switchTab,
    toggleTheme,
    captureFromVideo,
    retakePhoto,
    handleFileSelect,
    simulatePhotoCapture,
    setCutoutMode,
    onTuneChange,
    _onStorageGridClick,
    setQuickProdDate,
    setQuickShelfLife,
    fillQuickName,
    onNewDateOrShelfChange,
    saveNewItem,
    setZoneFilter,
    renderBoard,
    openDetailModal,
    closeDetailModal,
    setModalOpenState,
    setDetailOpenedQuickDate,
    setDetailQuickOpenLimit,
    onDetailOpenedChange,
    onDetailBaseChange,
    saveDetailModal,
    quickToggleConsume,
    toggleConsumeCurrentItem,
    deleteCurrentItem,
    createCloudVault,
    syncNowFromSettings,
    quickCloudSync,
    applyPairCode,
    copyPairCode,
    exportJsonBackup,
    importJsonBackup,
    setLaunchTab
  };
})();
