// 赏味志 · 日式极简全屏相机、平滑白边抠图、智能识物与保鲜库控制器
window.ShelfLifeApp = (function () {
  const Store = window.ShelfLifeStore;
  const Sync = window.ShelfLifeSync;

  let store = Store.loadStore();
  let settings = Store.loadSettings();

  let currentTab = settings.launchTab || 'camera';
  let currentZoneFilter = 'all';
  let videoStream = null;
  let activeSimKind = 'milk';

  let rawCapturedCanvas = null;
  let currentStickerDataUrl = '';
  let cutoutEnabled = settings.autoCutout !== false;
  let zoomScale = 1.15;
  let cutoutTolerance = Number(settings.cutoutTolerance) || 38;
  let panX = 0;
  let panY = 0;
  let isDraggingSticker = false;
  let dragStartX = 0;
  let dragStartY = 0;

  let newSelectedStorage = 'fridge_cold';

  let editingItemId = null;
  let modalIsOpened = false;
  let modalInitialStorage = 'fridge_cold';
  let modalOpenedStorage = 'fridge_cold';

  let lastDeletedItem = null;
  let toastTimer = null;

  // ==================== 日式极简纤细单色/低饱和线性图标集 ====================
  function getVectorIconSvg(type, size = 20) {
    const s = size;
    switch (type) {
      case 'fridge_cold':
        return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="#4A6B7C" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <rect x="5" y="2.5" width="14" height="19" rx="3"/>
          <line x1="5" y1="9.5" x2="19" y2="9.5"/>
          <line x1="8" y1="5.5" x2="8" y2="7.2"/>
          <line x1="8" y1="12.2" x2="8" y2="16"/>
        </svg>`;
      case 'fridge_freeze':
        return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="#3D5A6C" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4"/>
        </svg>`;
      case 'fridge_fresh':
        return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="#5B7A5E" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.4 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/>
          <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>
        </svg>`;
      case 'cabinet_room':
        return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="#8C6D46" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <rect x="4" y="4" width="16" height="16" rx="2.5"/>
          <line x1="4" y1="12" x2="20" y2="12"/>
          <line x1="10" y1="8" x2="14" y2="8"/>
          <line x1="10" y1="16" x2="14" y2="16"/>
        </svg>`;
      case 'cabinet_kitchen':
        return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="#9E6240" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M8 3h8v3H8z"/>
          <rect x="6" y="6" width="12" height="15" rx="3"/>
          <line x1="9" y1="12" x2="15" y2="12"/>
        </svg>`;
      case 'cabinet_dark':
        return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="#6B705C" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>
        </svg>`;
      case 'care_vanity':
        return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="#8E5B66" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M10 3h4v4h-4z"/>
          <rect x="7" y="7" width="10" height="14" rx="3"/>
          <line x1="12" y1="11" x2="12" y2="16"/>
        </svg>`;
      case 'care_med':
        return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="#52736B" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <rect x="4" y="5" width="16" height="15" rx="3"/>
          <path d="M12 9.5v6M9 12.5h6"/>
        </svg>`;
      default:
        return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="#6D6875" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 3h6M12 3v4"/>
          <rect x="7" y="7" width="10" height="14" rx="3"/>
        </svg>`;
    }
  }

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
    }, 3600);
  }

  // ==================== 全屏相机与拟真取景衬底 ====================
  async function startCamera() {
    updateCameraBadgeCount();
    drawFallbackViewfinder(activeSimKind);

    const video = document.getElementById('cameraVideo');
    const hint = document.getElementById('camStatusHint');
    if (!video) return;

    if (videoStream) {
      video.srcObject = videoStream;
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      video.style.opacity = '0';
      return;
    }

    try {
      videoStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 960 }
        },
        audio: false
      });
      video.srcObject = videoStream;
      video.style.opacity = '1';
      await video.play().catch(() => {});
      if (hint) hint.textContent = '将物品对准中心 · 轻触快门自动提取并识别';
    } catch (err) {
      video.style.opacity = '0';
      if (hint) hint.textContent = '轻触快门体验抠图识物 · 或从左下角相册选图';
    }
  }

  function stopCamera() {
    if (videoStream) {
      videoStream.getTracks().forEach((t) => t.stop());
      videoStream = null;
    }
  }

  function updateCameraBadgeCount() {
    const activeCount = (store.items || []).filter((it) => it && it.status !== 'consumed').length;
    const badge = document.getElementById('camBadgeCount');
    if (badge) badge.textContent = activeCount;
  }

  function drawFallbackViewfinder(kind) {
    const c = document.getElementById('cameraFallbackCanvas');
    if (!c) return;
    const ctx = c.getContext('2d');
    const w = c.width;
    const h = c.height;

    const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, 40, w * 0.5, h * 0.5, h * 0.72);
    bg.addColorStop(0, '#363430');
    bg.addColorStop(0.6, '#242320');
    bg.addColorStop(1, '#161614');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const scene = buildSimulatedSceneCanvas(kind || 'milk');
    const drawW = 460;
    const drawH = 460;
    ctx.drawImage(scene, (w - drawW) / 2, (h - drawH) / 2 - 20, drawW, drawH);
  }

  function buildSimulatedSceneCanvas(kind) {
    const c = document.createElement('canvas');
    c.width = 440;
    c.height = 440;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#2B2926';
    ctx.fillRect(0, 0, 440, 440);

    ctx.save();
    ctx.translate(220, 220);

    if (kind === 'milk') {
      ctx.fillStyle = '#FAF8F5';
      ctx.beginPath();
      ctx.moveTo(-64, -52);
      ctx.lineTo(-34, -102);
      ctx.lineTo(32, -102);
      ctx.lineTo(32, 104);
      ctx.lineTo(-64, 96);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#D5CFC4';
      ctx.beginPath();
      ctx.moveTo(32, -102);
      ctx.lineTo(66, -64);
      ctx.lineTo(66, 94);
      ctx.lineTo(32, 104);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#4A7A90';
      ctx.beginPath();
      ctx.moveTo(-64, -52);
      ctx.lineTo(-34, -102);
      ctx.lineTo(32, -102);
      ctx.lineTo(12, -52);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#5E8FA6';
      ctx.beginPath();
      ctx.moveTo(-64, -16);
      ctx.lineTo(32, -12);
      ctx.lineTo(32, 54);
      ctx.lineTo(-64, 48);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-16, 18, 20, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'berry') {
      const grad = ctx.createRadialGradient(-24, -20, 10, 0, 10, 95);
      grad.addColorStop(0, '#D96B6B');
      grad.addColorStop(0.45, '#B84242');
      grad.addColorStop(1, '#7A2222');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, -68);
      ctx.bezierCurveTo(68, -68, 86, 4, 52, 68);
      ctx.bezierCurveTo(28, 108, -28, 108, -52, 68);
      ctx.bezierCurveTo(-86, 4, -68, -68, 0, -68);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(255,255,255,0.32)';
      ctx.beginPath();
      ctx.ellipse(-26, -12, 12, 28, -0.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FDE68A';
      [[-24, 12], [4, 2], [28, 18], [-12, 42], [18, 48], [-32, 48], [2, 72]].forEach(([sx, sy]) => {
        ctx.beginPath();
        ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      });

      ctx.fillStyle = '#5B7A5E';
      ctx.beginPath();
      ctx.moveTo(0, -60);
      ctx.quadraticCurveTo(-42, -92, -56, -56);
      ctx.quadraticCurveTo(-24, -48, 0, -60);
      ctx.moveTo(0, -60);
      ctx.quadraticCurveTo(42, -92, 56, -56);
      ctx.quadraticCurveTo(24, -48, 0, -60);
      ctx.moveTo(0, -60);
      ctx.quadraticCurveTo(4, -104, 18, -88);
      ctx.quadraticCurveTo(10, -70, 0, -60);
      ctx.fill();
    } else if (kind === 'sauce') {
      ctx.fillStyle = '#9E3838';
      ctx.beginPath();
      ctx.roundRect(-24, -116, 48, 26, 8);
      ctx.fill();

      ctx.fillStyle = '#C49E6C';
      ctx.fillRect(-20, -90, 40, 28);

      const soyGrad = ctx.createLinearGradient(-56, -60, 56, 100);
      soyGrad.addColorStop(0, '#6E3B1E');
      soyGrad.addColorStop(0.5, '#3D1E0D');
      soyGrad.addColorStop(1, '#241006');
      ctx.fillStyle = soyGrad;
      ctx.beginPath();
      ctx.moveTo(-20, -62);
      ctx.lineTo(20, -62);
      ctx.bezierCurveTo(46, -34, 58, -10, 58, 22);
      ctx.lineTo(58, 92);
      ctx.quadraticCurveTo(58, 108, 40, 108);
      ctx.lineTo(-40, 108);
      ctx.quadraticCurveTo(-58, 108, -58, 92);
      ctx.lineTo(-58, 22);
      ctx.bezierCurveTo(-58, -10, -46, -34, -20, -62);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#F7F3E8';
      ctx.beginPath();
      ctx.roundRect(-40, -6, 80, 78, 12);
      ctx.fill();

      ctx.fillStyle = '#5C3A21';
      ctx.fillRect(-24, 16, 48, 9);
      ctx.fillStyle = '#B08455';
      ctx.fillRect(-18, 34, 36, 7);
    } else {
      ctx.fillStyle = '#C48B98';
      ctx.beginPath();
      ctx.roundRect(-16, -114, 32, 34, 14);
      ctx.fill();

      ctx.fillStyle = '#C7A57B';
      ctx.beginPath();
      ctx.roundRect(-28, -82, 56, 20, 5);
      ctx.fill();

      const sGrad = ctx.createLinearGradient(-52, -62, 52, 104);
      sGrad.addColorStop(0, '#C48B98');
      sGrad.addColorStop(0.5, '#9E6270');
      sGrad.addColorStop(1, '#6B3B47');
      ctx.fillStyle = sGrad;
      ctx.beginPath();
      ctx.roundRect(-50, -62, 100, 168, 24);
      ctx.fill();

      ctx.fillStyle = '#FAF8F5';
      ctx.beginPath();
      ctx.roundRect(-34, -14, 68, 86, 10);
      ctx.fill();

      ctx.fillStyle = '#6E4752';
      ctx.fillRect(-22, 8, 44, 7);
      ctx.fillStyle = '#B07B88';
      ctx.beginPath();
      ctx.arc(0, 42, 10, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
    return c;
  }

  // 智能视觉特征识物器
  function autoRecognizeSubject(imgData, isBgMask, size) {
    let count = 0;
    let redDominant = 0, blueDominant = 0, brownDominant = 0, pinkDominant = 0, greenDominant = 0, whiteBright = 0;

    const data = imgData.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const p = y * size + x;
        if (isBgMask[p]) continue;
        const idx = p * 4;
        if (data[idx + 3] < 128) continue;
        const r = data[idx], g = data[idx + 1], b = data[idx + 2];
        count++;

        if (r > 205 && g > 205 && b > 200) whiteBright++;
        if (b > r + 20 && b > 105) blueDominant++;
        if (r > g + 38 && r > b + 30 && g < 110) redDominant++;
        if (r > 130 && b > 85 && r > g + 22 && g < 130) pinkDominant++;
        if (r > g + 12 && g > b + 12 && r < 160 && b < 75) brownDominant++;
        if (g > r + 15 && g > b + 12) greenDominant++;
      }
    }

    if (count < 50) {
      return {
        name: '新拍物品',
        storage: 'fridge_cold',
        shelfVal: 6,
        shelfUnit: 'months',
        candidates: ['鲜牛奶', '生抽调料', '修护精华', '新鲜果蔬']
      };
    }

    const pinkRatio = pinkDominant / count;
    const redRatio = redDominant / count;
    const blueRatio = blueDominant / count;
    const brownRatio = brownDominant / count;
    const greenRatio = greenDominant / count;
    const whiteRatio = whiteBright / count;

    if (redRatio > 0.20 && greenRatio > 0.015) {
      return {
        name: '丹东红颜鲜草莓',
        storage: 'fridge_fresh',
        shelfVal: 5,
        shelfUnit: 'days',
        candidates: ['丹东红颜鲜草莓', '新鲜车厘子', '圣女果', '鲜切水果']
      };
    }
    if (pinkRatio > 0.16) {
      return {
        name: '早C晚A修护精华',
        storage: 'care_vanity',
        shelfVal: 3,
        shelfUnit: 'years',
        candidates: ['早C晚A修护精华', '保湿修护面霜', '防晒隔离乳', '眼部精华液']
      };
    }
    if (brownRatio > 0.15) {
      return {
        name: '零添加特级生抽',
        storage: 'cabinet_kitchen',
        shelfVal: 12,
        shelfUnit: 'months',
        candidates: ['零添加特级生抽', '有机酿造酱油', '蚝油调味汁', '黑松露酱']
      };
    }
    if (blueRatio > 0.06 && whiteRatio > 0.16) {
      return {
        name: '北海道有机纯牛奶',
        storage: 'cabinet_room',
        shelfVal: 6,
        shelfUnit: 'months',
        candidates: ['北海道有机纯牛奶', '鲜牛奶 1L', '原味酸奶', '燕麦奶']
      };
    }
    if (greenRatio > 0.18) {
      return {
        name: '有机鲜切果蔬',
        storage: 'fridge_fresh',
        shelfVal: 7,
        shelfUnit: 'days',
        candidates: ['有机鲜切果蔬', '牛油果', '阳光玫瑰青提', '绿叶蔬菜']
      };
    }

    return {
      name: '新入库物品',
      storage: 'fridge_cold',
      shelfVal: 6,
      shelfUnit: 'months',
      candidates: ['鲜牛奶', '坚果零食', '常备药品', '护肤面霜']
    };
  }

  function applyRecognitionResult(recog) {
    if (!recog) return;
    const nameInput = document.getElementById('newNameInput');
    if (nameInput) nameInput.value = recog.name;
    if (recog.storage) selectNewStorage(recog.storage);
    if (recog.shelfVal && recog.shelfUnit) {
      setQuickShelfLife(recog.shelfVal, recog.shelfUnit);
    }
    const badge = document.getElementById('recogBadgeText');
    if (badge) badge.textContent = '已识别：' + recog.name;

    const row = document.getElementById('recogCandidatesRow');
    if (row && Array.isArray(recog.candidates)) {
      row.innerHTML = recog.candidates.map((c, idx) => `
        <button type="button" class="candidate-chip ${idx === 0 ? 'active' : ''}" onclick="window.ShelfLifeApp.pickCandidateName(this, '${c}')">${c}</button>
      `).join('');
    }
  }

  function pickCandidateName(btnEl, nameStr) {
    document.getElementById('newNameInput').value = nameStr;
    document.querySelectorAll('#recogCandidatesRow .candidate-chip').forEach((b) => b.classList.remove('active'));
    if (btnEl) btnEl.classList.add('active');
  }

  function captureFromVideo() {
    const video = document.getElementById('cameraVideo');
    const c = document.createElement('canvas');
    if (video && videoStream && video.videoWidth > 0 && video.videoHeight > 0) {
      c.width = video.videoWidth;
      c.height = video.videoHeight;
      c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
      rawCapturedCanvas = c;
    } else {
      rawCapturedCanvas = buildSimulatedSceneCanvas(activeSimKind || 'milk');
    }

    panX = 0;
    panY = 0;
    zoomScale = 1.15;
    const zoomSlider = document.getElementById('sliderZoom');
    if (zoomSlider) zoomSlider.value = '1.15';

    const recog = renderCutoutSticker(true);
    applyRecognitionResult(recog);
    document.getElementById('captureResultOverlay').classList.remove('hidden');
  }

  function simulatePhotoCapture(kind) {
    activeSimKind = kind;
    drawFallbackViewfinder(kind);
    rawCapturedCanvas = buildSimulatedSceneCanvas(kind);
    panX = 0;
    panY = 0;
    zoomScale = 1.15;
    const zoomSlider = document.getElementById('sliderZoom');
    if (zoomSlider) zoomSlider.value = '1.15';

    const recog = renderCutoutSticker(true);
    applyRecognitionResult(recog);
    document.getElementById('captureResultOverlay').classList.remove('hidden');
  }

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
        const recog = renderCutoutSticker(true);
        applyRecognitionResult(recog);
        document.getElementById('captureResultOverlay').classList.remove('hidden');
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  function retakePhoto() {
    document.getElementById('captureResultOverlay').classList.add('hidden');
    startCamera();
  }

  function toggleCutoutMode() {
    cutoutEnabled = !cutoutEnabled;
    const btn = document.getElementById('btnToggleCutoutStyle');
    if (btn) btn.textContent = cutoutEnabled ? '轮廓抠图' : '圆角原图';
    document.getElementById('toleranceWrap').classList.toggle('hidden', !cutoutEnabled);
    renderCutoutSticker(false);
  }

  function onTuneChange() {
    const z = parseFloat(document.getElementById('sliderZoom').value) || 1.15;
    const t = parseInt(document.getElementById('sliderTolerance').value, 10) || 38;
    zoomScale = z;
    cutoutTolerance = t;
    document.getElementById('zoomValText').textContent = z.toFixed(2) + 'x';
    document.getElementById('tolValText').textContent = '' + t;
    renderCutoutSticker(false);
  }

  function renderCutoutSticker(runRecognition) {
    if (!rawCapturedCanvas) return null;
    const outCanvas = document.getElementById('stickerCanvas');
    if (!outCanvas) return null;
    const SIZE = 280;
    outCanvas.width = SIZE;
    outCanvas.height = SIZE;
    const outCtx = outCanvas.getContext('2d');
    outCtx.clearRect(0, 0, SIZE, SIZE);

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

    const pad = 20;
    const innerSize = SIZE - pad * 2;
    wCtx.drawImage(rawCapturedCanvas, sx, sy, cropSize, cropSize, pad, pad, innerSize, innerSize);

    let recogResult = null;

    if (!cutoutEnabled) {
      outCtx.save();
      outCtx.shadowColor = 'rgba(43, 41, 39, 0.14)';
      outCtx.shadowBlur = 14;
      outCtx.shadowOffsetY = 6;
      outCtx.fillStyle = '#FEFCFB';
      outCtx.beginPath();
      outCtx.roundRect(pad - 6, pad - 6, innerSize + 12, innerSize + 12, 28);
      outCtx.fill();
      outCtx.restore();

      outCtx.save();
      outCtx.beginPath();
      outCtx.roundRect(pad, pad, innerSize, innerSize, 22);
      outCtx.clip();
      outCtx.drawImage(work, 0, 0);
      outCtx.restore();
    } else {
      const imgData = wCtx.getImageData(0, 0, SIZE, SIZE);
      const data = imgData.data;
      const samples = [];
      const x0 = pad, x1 = SIZE - pad - 1;
      const y0 = pad, y1 = SIZE - pad - 1;

      for (let x = x0; x <= x1; x += 6) {
        const iT = (y0 * SIZE + x) * 4;
        const iB = (y1 * SIZE + x) * 4;
        samples.push([data[iT], data[iT + 1], data[iT + 2]]);
        samples.push([data[iB], data[iB + 1], data[iB + 2]]);
      }
      for (let y = y0; y <= y1; y += 6) {
        const iL = (y * SIZE + x0) * 4;
        const iR = (y * SIZE + x1) * 4;
        samples.push([data[iL], data[iL + 1], data[iL + 2]]);
        samples.push([data[iR], data[iR + 1], data[iR + 2]]);
      }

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
      const centerProtectRadiusSq = Math.pow(innerSize * 0.18, 2);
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
        for (let d = 0; d < 4; d++) {
          const np = curr + dirs[d];
          if (np < 0 || np >= SIZE * SIZE || visited[np]) continue;
          const nx = np % SIZE;
          const ny = (np / SIZE) | 0;
          if (nx < x0 || nx > x1 || ny < y0 || ny > y1) continue;

          const distCenterSq = (nx - mid) * (nx - mid) + (ny - mid) * (ny - mid);
          if (distCenterSq < centerProtectRadiusSq) continue;

          const idx = np * 4;
          if (isCloseToBorderSamples(data[idx], data[idx + 1], data[idx + 2])) {
            visited[np] = 1;
            isBg[np] = 1;
            queue[qTail++] = np;
          }
        }
      }

      if (runRecognition) {
        recogResult = autoRecognizeSubject(imgData, isBg, SIZE);
      }

      const fgAlpha = new Uint8Array(SIZE * SIZE);
      for (let i = 0; i < SIZE * SIZE; i++) {
        fgAlpha[i] = isBg[i] ? 0 : 255;
      }
      for (let y = 1; y < SIZE - 1; y++) {
        for (let x = 1; x < SIZE - 1; x++) {
          const p = y * SIZE + x;
          const sum =
            fgAlpha[p - SIZE - 1] + fgAlpha[p - SIZE] + fgAlpha[p - SIZE + 1] +
            fgAlpha[p - 1] + fgAlpha[p] * 4 + fgAlpha[p + 1] +
            fgAlpha[p + SIZE - 1] + fgAlpha[p + SIZE] + fgAlpha[p + SIZE + 1];
          data[p * 4 + 3] = (sum / 12) | 0;
        }
      }
      wCtx.putImageData(imgData, 0, 0);

      const silCanvas = document.createElement('canvas');
      silCanvas.width = SIZE;
      silCanvas.height = SIZE;
      const silCtx = silCanvas.getContext('2d');
      silCtx.drawImage(work, 0, 0);
      silCtx.globalCompositeOperation = 'source-in';
      silCtx.fillStyle = '#FEFCFB';
      silCtx.fillRect(0, 0, SIZE, SIZE);

      const rimCanvas = document.createElement('canvas');
      rimCanvas.width = SIZE;
      rimCanvas.height = SIZE;
      const rimCtx = rimCanvas.getContext('2d');
      const rimRadius = 6.5;
      for (let a = 0; a < 360; a += 15) {
        const rad = (a * Math.PI) / 180;
        rimCtx.drawImage(silCanvas, Math.cos(rad) * rimRadius, Math.sin(rad) * rimRadius);
      }

      outCtx.save();
      outCtx.shadowColor = 'rgba(43, 41, 39, 0.13)';
      outCtx.shadowBlur = 12;
      outCtx.shadowOffsetY = 5;
      outCtx.drawImage(rimCanvas, 0, 0);
      outCtx.restore();

      outCtx.drawImage(work, 0, 0);
    }

    try {
      currentStickerDataUrl = outCanvas.toDataURL('image/webp', 0.88);
      if (!currentStickerDataUrl.startsWith('data:image/webp')) {
        currentStickerDataUrl = outCanvas.toDataURL('image/png');
      }
    } catch (e) {
      currentStickerDataUrl = outCanvas.toDataURL('image/png');
    }

    return recogResult;
  }

  function bindStickerStageDrag() {
    const stage = document.getElementById('stickerPreviewStage');
    if (!stage) return;

    const onStart = (cx, cy) => {
      isDraggingSticker = true;
      dragStartX = cx - panX;
      dragStartY = cy - panY;
    };
    const onMove = (cx, cy) => {
      if (!isDraggingSticker) return;
      panX = Math.max(-90, Math.min(90, cx - dragStartX));
      panY = Math.max(-90, Math.min(90, cy - dragStartY));
      renderCutoutSticker(false);
    };
    const onEnd = () => {
      isDraggingSticker = false;
    };

    stage.addEventListener('mousedown', (e) => onStart(e.clientX, e.clientY));
    window.addEventListener('mousemove', (e) => onMove(e.clientX, e.clientY));
    window.addEventListener('mouseup', onEnd);

    stage.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1) onStart(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });
    stage.addEventListener('touchmove', (e) => {
      if (e.touches.length === 1 && isDraggingSticker) {
        e.preventDefault();
        onMove(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: false });
    stage.addEventListener('touchend', onEnd);
  }

  // ==================== 录入表单与存储方式选择器 ====================
  function renderStorageGrid(containerId, selectedId, onSelectCallback) {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = Store.STORAGE_LOCATIONS.map((loc) => {
      const isSel = loc.id === selectedId;
      return `
        <div class="storage-option ${isSel ? 'selected' : ''}" onclick="window.ShelfLifeApp._onStorageGridClick('${containerId}', '${loc.id}')">
          <div class="svg-ico">${getVectorIconSvg(loc.iconType, 20)}</div>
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
    selectNewStorage(newSelectedStorage);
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

  function onNewDateOrShelfChange(source) {
    const prodVal = document.getElementById('newProdDateInput').value || Store.todayStr();
    const shelfVal = parseInt(document.getElementById('newShelfValueInput').value, 10) || 0;
    const shelfUnit = document.getElementById('newShelfUnitSelect').value || 'months';
    const expiryInput = document.getElementById('newExpiryDateInput');
    const remainEl = document.getElementById('newRemainDaysPreview');

    if (source === 'prod' || source === 'duration') {
      if (prodVal && shelfVal > 0) {
        expiryInput.value = Store.addDurationToDate(prodVal, shelfVal, shelfUnit);
      }
    }

    const finalExp = expiryInput.value;
    if (remainEl && finalExp) {
      const dLeft = Store.diffDaysFromToday(finalExp);
      if (dLeft !== null) {
        remainEl.textContent = dLeft >= 0 ? `至 ${finalExp}（剩 ${dLeft} 天）` : `已过期 ${Math.abs(dLeft)} 天`;
      }
    }
  }

  function saveNewItem() {
    if (!currentStickerDataUrl) {
      renderCutoutSticker(true);
    }

    const locInfo = Store.getStorageInfo(newSelectedStorage);
    const rawName = (document.getElementById('newNameInput').value || '').trim();
    const prodDate = document.getElementById('newProdDateInput').value || Store.todayStr();
    const shelfLifeValue = parseInt(document.getElementById('newShelfValueInput').value, 10) || 6;
    const shelfLifeUnit = document.getElementById('newShelfUnitSelect').value || 'months';
    const unopenedExpiryDate = document.getElementById('newExpiryDateInput').value || Store.addDurationToDate(prodDate, shelfLifeValue, shelfLifeUnit);

    const itemName = rawName || (locInfo.shortName + '物品');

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

    document.getElementById('captureResultOverlay').classList.add('hidden');
    currentStickerDataUrl = '';
    updateCameraBadgeCount();
    switchTab('board');
    showToast('已存入「' + itemName + '」，后续点开可登记开封限期');
    triggerSilentAutoSync();
  }

  // ==================== 日式极简保鲜库渲染 ====================
  function setZoneFilter(zone) {
    currentZoneFilter = zone;
    document.querySelectorAll('#boardZoneTabs .zone-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-zone') === zone);
    });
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

    const elAll = document.getElementById('statCountAll');
    const elFridge = document.getElementById('statCountFridge');
    const elCab = document.getElementById('statCountCabinet');
    const elAlert = document.getElementById('statCountAlert');
    if (elAll) elAll.textContent = activeItems.length || '';
    if (elFridge) elFridge.textContent = fridgeCount || '';
    if (elCab) elCab.textContent = cabinetCount || '';
    if (elAlert) elAlert.textContent = alertCount || '';

    updateCameraBadgeCount();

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
        <div style="grid-column:1/-1;text-align:center;padding:56px 16px;">
          <div style="font-size:14.5px;font-weight:600;color:var(--text-main);margin-bottom:6px;">该分类下暂无物品</div>
          <div style="font-size:12px;color:var(--text-sub);margin-bottom:18px;">点击下方「拍新物品」全屏拍摄，自动提取中心物品</div>
          <button type="button" class="primary-submit-btn" style="max-width:180px;margin:0 auto;" onclick="window.ShelfLifeApp.switchTab('camera')">拍新物品</button>
        </div>
      `;
      return;
    }

    listEl.innerHTML = pool.map((it) => {
      const st = Store.computeItemStatus(it);
      const stampHtml = st.isOpened
        ? `<span class="opened-stamp-badge">已开封</span>`
        : '';

      return `
        <div class="sticker-wall-item" onclick="window.ShelfLifeApp.openDetailModal('${it.id}', false)">
          <div class="sticker-figure-wrap">
            <img class="sticker-figure-img" src="${it.stickerDataUrl}" alt="${escapeHtml(it.name)}" />
            ${stampHtml}
          </div>
          <div class="sticker-item-title">${escapeHtml(it.name)}</div>
          <div class="sticker-item-sub urgency-${st.urgency}">
            <span class="dot"></span>
            <span>${st.activeStorage.shortName}</span>
            <span>·</span>
            <span>${st.statusText}</span>
          </div>
        </div>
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

  // ==================== 后续点开物品：添加开封日期 / 开封后限期 / 开封后储存方式 ====================
  function openDetailModal(itemId, autoActivateOpenStage) {
    const item = (store.items || []).find((it) => it.id === itemId);
    if (!item) return;
    editingItemId = item.id;

    document.getElementById('detailStickerImg').src = item.stickerDataUrl;
    document.getElementById('detailNameInput').value = item.name || '';
    document.getElementById('detailNoteInput').value = item.note || '';

    document.getElementById('detailProdDateInput').value = item.prodDate || Store.todayStr();
    document.getElementById('detailShelfValInput').value = item.shelfLifeValue || 6;
    document.getElementById('detailShelfUnitSelect').value = item.shelfLifeUnit || 'months';
    document.getElementById('detailUnopenedExpiryInput').value = item.unopenedExpiryDate || '';
    modalInitialStorage = item.initialStorage || 'fridge_cold';

    modalIsOpened = autoActivateOpenStage ? true : Boolean(item.isOpened);
    const defaultOpenDate = item.openedDate || Store.todayStr();
    const defaultOpenLimitVal = item.openedLimitValue || 7;
    const defaultOpenLimitUnit = item.openedLimitUnit || 'days';
    const defaultOpenExpiry = item.openedExpiryDate || Store.addDurationToDate(defaultOpenDate, defaultOpenLimitVal, defaultOpenLimitUnit);

    document.getElementById('detailOpenedDateInput').value = defaultOpenDate;
    document.getElementById('detailOpenedLimitVal').value = defaultOpenLimitVal;
    document.getElementById('detailOpenedLimitUnit').value = defaultOpenLimitUnit;
    document.getElementById('detailOpenedExpiryInput').value = defaultOpenExpiry;

    modalOpenedStorage = item.openedStorage || (modalInitialStorage.startsWith('cabinet') ? 'fridge_cold' : modalInitialStorage);

    const consumeBtn = document.getElementById('btnToggleConsumed');
    if (consumeBtn) {
      consumeBtn.textContent = item.status === 'consumed' ? '恢复在库' : '标记已用完';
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
      hintEl.textContent = dl !== null ? (dl >= 0 ? `开封后剩 ${dl} 天` : `已超开封限期 ${Math.abs(dl)} 天`) : '';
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
        <span class="sticker-item-sub urgency-${st.urgency}">
          <span class="dot"></span>
          <span>当前存放：${st.activeStorage.name}</span>
          <span>·</span>
          <span>${st.statusText}</span>
        </span>
      `;
    }
    if (summaryEl) {
      summaryEl.textContent = st.isOpened
        ? `当前到期日：${st.effectiveExpiry || '--'}（未开封原保质期至 ${st.unopenedExpiry || '--'}）`
        : `未开封保质期至：${st.unopenedExpiry || '--'}`;
    }
    if (transferEl) {
      if (modalIsOpened && modalOpenedStorage !== modalInitialStorage) {
        transferEl.classList.remove('hidden');
        transferEl.innerHTML = `开封后存储位置变更：<strong>${st.initialStorage.name}</strong> ➔ <strong>${st.openedStorage.name}</strong>`;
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
      ? `已更新开封限期 (${st.statusText}) · 存放于${st.activeStorage.name}`
      : `已保存「${item.name}」`);
    triggerSilentAutoSync();
  }

  function quickToggleConsume(itemId) {
    const item = (store.items || []).find((it) => it.id === itemId);
    if (!item) return;
    item.status = item.status === 'consumed' ? 'active' : 'consumed';
    item.updatedAt = Date.now();
    Store.saveStore(store);
    renderBoard();
    showToast(item.status === 'consumed' ? `「${item.name}」已标记用完` : `「${item.name}」已恢复在库`);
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
    showToast(`已删除「${lastDeletedItem.name}」`, '撤销', () => {
      if (lastDeletedItem) {
        store.items.unshift(lastDeletedItem);
        lastDeletedItem = null;
        Store.saveStore(store);
        renderBoard();
        showToast('已恢复物品');
      }
    });
  }

  // ==================== 双端云同步 ====================
  function initSettingsView() {
    document.getElementById('giteeTokenInput').value = settings.giteeToken || '';
    document.getElementById('gistIdInput').value = settings.gistId || '';
    if (settings.giteeToken && settings.gistId) {
      document.getElementById('pairCodeInput').value = Sync.encodePairCode(settings);
    }
    updateSyncStatusLabels();
    updateLaunchTabButtons();
  }

  function updateSyncStatusLabels() {
    const camSync = document.getElementById('camSyncStatusText');
    const lastLabel = document.getElementById('lastSyncTimeLabel');
    if (settings.lastSyncedAt) {
      const dt = new Date(settings.lastSyncedAt);
      const hm = (dt.getHours() < 10 ? '0' : '') + dt.getHours() + ':' + (dt.getMinutes() < 10 ? '0' : '') + dt.getMinutes();
      if (camSync) camSync.textContent = hm;
      if (lastLabel) lastLabel.textContent = '上次云同步：' + hm;
    } else if (settings.giteeToken && settings.gistId) {
      if (camSync) camSync.textContent = '已连云';
    }
  }

  async function createCloudVault() {
    const token = (document.getElementById('giteeTokenInput').value || '').trim();
    if (!token) {
      showToast('请先填入 Gitee 私人令牌');
      return;
    }
    try {
      showToast('正在创建云端同步库...');
      const newGistId = await Sync.createGiteeVault(token, store);
      settings.giteeToken = token;
      settings.gistId = newGistId;
      settings.lastSyncedAt = Date.now();
      Store.saveSettings(settings);

      document.getElementById('gistIdInput').value = newGistId;
      document.getElementById('pairCodeInput').value = Sync.encodePairCode(settings);
      updateSyncStatusLabels();
      showToast('云端库创建成功，已生成配对码');
    } catch (err) {
      showToast(err.message || '创建失败');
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
      showToast('请先配置令牌或粘贴配对码开启双端云同步');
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
      showToast('云端同步完成（共 ' + store.items.length + ' 件物品）');
    } catch (err) {
      showToast(err.message || '同步失败');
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
      showToast('请先粘贴 SL1-... 或 TT1-... 配对码');
      return;
    }
    try {
      const decoded = Sync.decodePairCode(raw);
      settings.giteeToken = decoded.giteeToken;
      if (raw.startsWith('TT1-')) {
        document.getElementById('giteeTokenInput').value = settings.giteeToken;
        showToast('已识别令牌，正在创建专属云同步库...');
        await createCloudVault();
        return;
      }
      settings.gistId = decoded.gistId;
      Store.saveSettings(settings);
      document.getElementById('giteeTokenInput').value = settings.giteeToken;
      document.getElementById('gistIdInput').value = settings.gistId;
      await quickCloudSync();
    } catch (err) {
      showToast(err.message || '配对码无效');
    }
  }

  function copyPairCode() {
    settings.giteeToken = (document.getElementById('giteeTokenInput').value || '').trim();
    settings.gistId = (document.getElementById('gistIdInput').value || '').trim();
    if (!settings.giteeToken || !settings.gistId) {
      showToast('请先创建或填写云端库后再复制');
      return;
    }
    const code = Sync.encodePairCode(settings);
    document.getElementById('pairCodeInput').value = code;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(() => {
        showToast('已复制配对码，发到另一台手机粘贴即可');
      }).catch(() => {
        showToast('配对码已生成在输入框中，请复制');
      });
    } else {
      showToast('配对码已生成在输入框中，请复制');
    }
  }

  function exportJsonBackup() {
    const filename = '赏味志备份_' + Store.todayStr() + '.json';
    const content = JSON.stringify(store, null, 2);
    if (window.AndroidBridge && typeof window.AndroidBridge.saveBackupFile === 'function') {
      const ok = window.AndroidBridge.saveBackupFile(filename, content);
      if (ok) {
        showToast('已导出至手机「下载/' + filename + '」');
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
    showToast('已导出备份文件 ' + filename);
  }

  function importJsonBackup(ev) {
    const file = ev.target && ev.target.files && ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (e) {
      try {
        const imported = JSON.parse(e.target.result);
        if (!imported || !Array.isArray(imported.items)) {
          throw new Error('格式不匹配');
        }
        store = Store.saveStore(Sync.mergeStores(store, imported));
        renderBoard();
        showToast('恢复成功，共 ' + store.items.length + ' 件物品');
      } catch (err) {
        showToast('导入失败：' + err.message);
      }
    };
    reader.readAsText(file);
  }

  function setLaunchTab(tab) {
    settings.launchTab = tab;
    Store.saveSettings(settings);
    updateLaunchTabButtons();
    showToast(tab === 'camera' ? '已设为打开 App 直接进入全屏相机' : '已设为打开 App 进入保鲜库');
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
    if (icon) {
      icon.innerHTML = isDark
        ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`
        : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;
    }
    if (window.AndroidBridge && typeof window.AndroidBridge.setStatusBarDark === 'function') {
      window.AndroidBridge.setStatusBarDark(isDark || currentTab === 'camera');
    }
  }

  function toggleTheme() {
    settings.theme = settings.theme === 'dark' ? 'light' : 'dark';
    Store.saveSettings(settings);
    applyTheme();
  }

  function switchTab(tab) {
    currentTab = tab;
    document.getElementById('view-camera').classList.toggle('hidden', tab !== 'camera');
    document.getElementById('view-board').classList.toggle('hidden', tab !== 'board');
    document.getElementById('view-settings').classList.toggle('hidden', tab !== 'settings');

    const floatNav = document.getElementById('floatingBottomNav');
    if (floatNav) {
      floatNav.classList.toggle('hidden', tab === 'camera');
    }
    const navBoard = document.getElementById('navBtnBoard');
    const navSet = document.getElementById('navBtnSettings');
    if (navBoard) navBoard.classList.toggle('active', tab === 'board');
    if (navSet) navSet.classList.toggle('active', tab === 'settings');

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
    applyTheme();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function init() {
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
    toggleCutoutMode,
    onTuneChange,
    pickCandidateName,
    _onStorageGridClick,
    setQuickProdDate,
    setQuickShelfLife,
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
