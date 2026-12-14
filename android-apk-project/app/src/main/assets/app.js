// 赏味志 · 6阶专业轮廓抠图 (CIE Lab + 阴影不变分割 + 连通域提纯 + 孔洞闭合 + 2D精确距离场SDF平滑 + 手指精修画笔) 控制器
window.ShelfLifeApp = (function () {
  const Store = window.ShelfLifeStore;
  const Sync = window.ShelfLifeSync;
  const Cutout = Store.StudioCutoutEngine;

  let store = Store.loadStore();
  let settings = Store.loadSettings();

  let currentTab = settings.launchTab || 'camera';
  let currentZoneFilter = 'all';
  let selectedPlaceId = null;
  let customSelectedIconType = 'cabinet_room';
  let newUploadedCustomIconUrl = '';
  let videoStream = null;
  let activeSimKind = 'milk';

  let rawCapturedCanvas = null;
  let currentWorkCanvas = null;
  let currentFgMask = null;
  let manualOverrideMask = null; // 0: 未干预, 1: 强制保留, 2: 强制擦除
  let brushMode = 'pan'; // 'pan' | 'keep' | 'erase'

  let currentStickerDataUrl = '';
  let cutoutEnabled = settings.autoCutout !== false;
  let zoomScale = 1.0;
  let cutoutTolerance = Number(settings.cutoutTolerance) || 38;
  let panX = 0;
  let panY = 0;
  let isPointerDown = false;
  let dragStartX = 0;
  let dragStartY = 0;

  let newSelectedStorage = 'fridge_cold';
  let newExpiryMode = 'calc'; // 'calc' | 'expiry_only'

  let editingItemId = null;
  let modalIsOpened = false;
  let modalExpiryMode = 'calc'; // 'calc' | 'expiry_only'
  let modalInitialStorage = 'fridge_cold';
  let modalOpenedStorage = 'fridge_cold';

  let lastDeletedItem = null;
  let toastTimer = null;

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

  // 支持渲染用户上传的专属位置图标/照片或内置矢量图标
  function renderLocationIcon(loc, size = 20) {
    if (loc && loc.customIconDataUrl) {
      const r = Math.max(4, Math.round(size * 0.28));
      return `<img src="${loc.customIconDataUrl}" style="width:${size}px;height:${size}px;object-fit:cover;border-radius:${r}px;display:block;" alt="" />`;
    }
    return getVectorIconSvg((loc && loc.iconType) || 'cabinet_room', size);
  }

  function isIOSBrowser() {
    const ua = navigator.userAgent || '';
    const isAppleTouch = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    return isAppleTouch && !window.AndroidBridge;
  }

  function showToast(msg, actionLabel, actionCallback, secondLabel, secondCallback) {
    const bar = document.getElementById('toastBar');
    const txt = document.getElementById('toastText');
    const btn = document.getElementById('toastActionBtn');
    const secBtn = document.getElementById('toastSecondBtn');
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
    if (secBtn) {
      if (secondLabel && typeof secondCallback === 'function') {
        secBtn.textContent = secondLabel;
        secBtn.classList.remove('hidden');
        secBtn.onclick = function () {
          bar.classList.remove('show');
          secondCallback();
        };
      } else {
        secBtn.classList.add('hidden');
        secBtn.onclick = null;
      }
    }
    bar.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    const duration = (secondLabel && typeof secondCallback === 'function') ? 5600 : 3600;
    toastTimer = setTimeout(() => {
      bar.classList.remove('show');
    }, duration);
  }

  let fallbackCanvasDrawn = false;
  let flashMode = settings.flashMode || 'off'; // 'off' | 'auto' | 'torch'
  let editingStorageLocId = null;

  function renderFlashModeButtons() {
    document.querySelectorAll('.cam-flash-pill[data-flash-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-flash-mode') === flashMode);
    });
  }

  async function applyHardwareTorch(enable) {
    const on = Boolean(enable);
    if (videoStream && videoStream.active) {
      const tracks = videoStream.getVideoTracks();
      if (tracks && tracks.length > 0) {
        const track = tracks[0];
        try {
          await track.applyConstraints({ advanced: [{ torch: on }] });
          return true;
        } catch (e1) {
          try {
            await track.applyConstraints({ torch: on });
            return true;
          } catch (e2) {}
        }
      }
    }
    if (window.AndroidBridge && typeof window.AndroidBridge.setTorchEnabled === 'function') {
      try {
        if (window.AndroidBridge.setTorchEnabled(on)) return true;
      } catch (e3) {}
    }
    return false;
  }

  async function setFlashMode(mode) {
    flashMode = (mode === 'auto' || mode === 'torch') ? mode : 'off';
    settings.flashMode = flashMode;
    Store.saveSettings(settings);
    renderFlashModeButtons();

    if (flashMode === 'torch') {
      const ok = await applyHardwareTorch(true);
      showToast(ok ? '🔦 已开启闪光灯常亮补光' : '🔦 已开启常亮补光模式');
    } else if (flashMode === 'auto') {
      await applyHardwareTorch(false);
      showToast('⚡ 已设为拍照时闪光');
    } else {
      await applyHardwareTorch(false);
      showToast('已关闭闪光灯');
    }
  }

  async function startCamera() {
    updateCameraBadgeCount();
    renderFlashModeButtons();
    if (!fallbackCanvasDrawn) {
      drawFallbackViewfinder();
      fallbackCanvasDrawn = true;
    }

    const video = document.getElementById('cameraVideo');
    const hint = document.getElementById('camStatusHint');
    if (!video) return;

    let revealTimer = null;
    const markVideoReady = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        if (revealTimer) clearTimeout(revealTimer);
        // 强制触发 iOS WebKit AVSampleBufferDisplayLayer 全屏尺寸同步后再渐显，彻底消除首帧 300px 小框放大现象
        video.style.width = '100.01vw';
        void video.offsetWidth;
        video.style.width = '100vw';
        revealTimer = setTimeout(() => {
          requestAnimationFrame(() => {
            if (video.videoWidth > 0) {
              video.classList.add('stream-ready');
            }
          });
        }, 130);
      }
    };
    video.onloadedmetadata = markVideoReady;
    video.onresize = markVideoReady;
    video.onplaying = markVideoReady;

    // 若视频流已在前台热备，0 毫秒无缝恢复取景，彻底消除切回相机的硬件冷启动卡顿
    if (videoStream && videoStream.active) {
      if (video.srcObject !== videoStream) {
        video.srcObject = videoStream;
      }
      if (video.readyState >= 2) {
        video.classList.add('stream-ready');
      }
      if (video.paused) {
        video.play().catch(() => {});
      }
      if (flashMode === 'torch') {
        applyHardwareTorch(true);
      }
      return;
    }

    video.classList.remove('stream-ready');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return;
    }

    // 放到下一帧异步调起硬件镜头，不阻塞界面切换动画
    requestAnimationFrame(async () => {
      if (currentTab !== 'camera') return;
      try {
        videoStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' }
          },
          audio: false
        });
        video.srcObject = videoStream;
        await video.play().catch(() => {});
        markVideoReady();
        if (flashMode === 'torch') {
          applyHardwareTorch(true);
        }
        if (hint) hint.textContent = '对准物品轻触快门';
      } catch (err) {
        video.classList.remove('stream-ready');
        if (hint) hint.textContent = '轻触快门或从相册选图';
      }
    });
  }

  function pauseCameraViewfinder() {
    applyHardwareTorch(false);
  }

  function stopCamera() {
    pauseCameraViewfinder();
    const video = document.getElementById('cameraVideo');
    if (video) video.classList.remove('stream-ready');
    if (videoStream) {
      videoStream.getTracks().forEach((t) => t.stop());
      videoStream = null;
    }
  }

  function isItemArchived(it) {
    return it && (it.status === 'consumed' || it.status === 'discarded');
  }

  function updateCameraBadgeCount() {
    const activeCount = (store.items || []).filter((it) => it && !isItemArchived(it)).length;
    const badge = document.getElementById('camBadgeCount');
    if (badge) badge.textContent = activeCount;
  }

  function drawFallbackViewfinder() {
    const c = document.getElementById('cameraFallbackCanvas');
    if (!c) return;
    const ctx = c.getContext('2d');
    const w = c.width;
    const h = c.height;

    const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, 40, w * 0.5, h * 0.5, h * 0.72);
    bg.addColorStop(0, '#262523');
    bg.addColorStop(0.6, '#1C1B19');
    bg.addColorStop(1, '#141413');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  }

  function prepareCleanCaptureHeader() {
    const nameInput = document.getElementById('newNameInput');
    if (nameInput) {
      nameInput.value = '';
    }
    const badge = document.getElementById('recogBadgeText');
    if (badge) {
      badge.textContent = '实物贴纸';
    }
    setNewExpiryMode(newExpiryMode);
  }

  function resetManualMask() {
    manualOverrideMask = new Uint8Array(280 * 280);
    setBrushMode('pan');
  }

  function setBrushMode(mode) {
    brushMode = mode || 'pan';
    const bPan = document.getElementById('btnBrushPan');
    const bKeep = document.getElementById('btnBrushKeep');
    const bErase = document.getElementById('btnBrushErase');
    if (bPan) bPan.classList.toggle('active', brushMode === 'pan');
    if (bKeep) bKeep.classList.toggle('active', brushMode === 'keep');
    if (bErase) bErase.classList.toggle('active', brushMode === 'erase');
  }

  function showCaptureResultScreen() {
    applyHardwareTorch(false);
    document.getElementById('view-camera').classList.add('hidden');
    document.getElementById('captureResultOverlay').classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  async function captureFromVideo() {
    const video = document.getElementById('cameraVideo');
    const screenFlash = document.getElementById('camFlashScreenOverlay');
    const c = document.createElement('canvas');
    if (video && videoStream && video.videoWidth > 0 && video.videoHeight > 0) {
      if (flashMode === 'auto') {
        const torchOk = await applyHardwareTorch(true);
        if (!torchOk && screenFlash) {
          screenFlash.classList.remove('hidden');
        }
        await new Promise((r) => setTimeout(r, 240));
      }
      c.width = video.videoWidth;
      c.height = video.videoHeight;
      c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
      rawCapturedCanvas = c;
      if (flashMode === 'auto') {
        if (screenFlash) screenFlash.classList.add('hidden');
        applyHardwareTorch(false);
      }
    } else {
      const camInput = document.getElementById('iosNativeCameraInput') || document.getElementById('filePhotoInput');
      if (camInput) camInput.click();
      return;
    }

    panX = 0;
    panY = 0;
    zoomScale = 1.0;
    const zoomSlider = document.getElementById('sliderZoom');
    if (zoomSlider) zoomSlider.value = '1.00';
    const zoomTxt = document.getElementById('zoomValText');
    if (zoomTxt) zoomTxt.textContent = '1.00x';
    resetManualMask();

    renderCutoutSticker(false, true);
    prepareCleanCaptureHeader();
    showCaptureResultScreen();
  }

  function handleFileSelect(ev) {
    const file = ev.target && ev.target.files && ev.target.files[0];
    if (!file) return;
    loadImageFromFileOrBlob(file);
    try { ev.target.value = ''; } catch (e) {}
  }

  function loadImageFromFileOrBlob(blob) {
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
        resetManualMask();
        renderCutoutSticker(false, true);
        prepareCleanCaptureHeader();
        showCaptureResultScreen();
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(blob);
  }

  function retakePhoto() {
    document.getElementById('captureResultOverlay').classList.add('hidden');
    document.getElementById('view-camera').classList.remove('hidden');
    startCamera();
  }

  function toggleCutoutMode() {
    cutoutEnabled = !cutoutEnabled;
    const btn = document.getElementById('btnToggleCutoutStyle');
    if (btn) {
      btn.textContent = cutoutEnabled ? '轮廓抠图' : '圆角原图';
      btn.classList.toggle('active', cutoutEnabled);
    }
    document.getElementById('toleranceWrap').classList.toggle('hidden', !cutoutEnabled);
    renderCutoutSticker(false, true);
  }

  function onTuneChange() {
    const z = parseFloat(document.getElementById('sliderZoom').value) || 1.0;
    const t = parseInt(document.getElementById('sliderTolerance').value, 10) || 38;
    zoomScale = z;
    cutoutTolerance = t;
    document.getElementById('zoomValText').textContent = z.toFixed(2) + 'x';
    document.getElementById('tolValText').textContent = '' + t;
    renderCutoutSticker(false, true);
  }

  // 核心抠图渲染：调用 StudioCutoutEngine (CIE Lab + 阴影不变分割 + 连通域提纯 + 孔洞闭合 + 2D精确SDF平滑 + 模切白边)
  function renderCutoutSticker(runRecognition, recomputeAutoMask) {
    if (!rawCapturedCanvas) return null;
    const outCanvas = document.getElementById('stickerCanvas');
    if (!outCanvas) return null;
    const SIZE = 280;
    outCanvas.width = SIZE;
    outCanvas.height = SIZE;
    const outCtx = outCanvas.getContext('2d');
    outCtx.clearRect(0, 0, SIZE, SIZE);

    const pad = 22;
    const innerSize = SIZE - pad * 2;

    if (recomputeAutoMask || !currentWorkCanvas) {
      const work = document.createElement('canvas');
      work.width = SIZE;
      work.height = SIZE;
      const wCtx = work.getContext('2d');

      const srcW = rawCapturedCanvas.width;
      const srcH = rawCapturedCanvas.height;
      const baseCrop = Math.min(srcW, srcH) * 0.88;
      const cropSize = Math.max(60, baseCrop / zoomScale);

      const cx = srcW / 2 - (panX / 120) * (srcW * 0.35);
      const cy = srcH / 2 - (panY / 120) * (srcH * 0.35);
      const sx = Math.max(0, Math.min(srcW - cropSize, cx - cropSize / 2));
      const sy = Math.max(0, Math.min(srcH - cropSize, cy - cropSize / 2));

      wCtx.drawImage(rawCapturedCanvas, sx, sy, cropSize, cropSize, pad, pad, innerSize, innerSize);
      currentWorkCanvas = work;
    }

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
      outCtx.drawImage(currentWorkCanvas, 0, 0);
      outCtx.restore();
    } else {
      if (recomputeAutoMask || !currentFgMask) {
        const seg = Cutout.segmentSubjectMask(currentWorkCanvas, SIZE, pad, cutoutTolerance);
        currentFgMask = seg.fgMask;
      }

      // 合并用户涂抹精修画笔 (manualOverrideMask: 1=保留, 2=擦除)
      const combinedMask = new Uint8Array(SIZE * SIZE);
      for (let i = 0; i < SIZE * SIZE; i++) {
        if (manualOverrideMask && manualOverrideMask[i] === 1) {
          combinedMask[i] = 1;
        } else if (manualOverrideMask && manualOverrideMask[i] === 2) {
          combinedMask[i] = 0;
        } else {
          combinedMask[i] = currentFgMask[i];
        }
      }

      Cutout.renderStickerFromMask(outCtx, currentWorkCanvas, combinedMask, SIZE, 6.5);
    }

    currentStickerDataUrl = encodeCompactStickerDataUrl(outCanvas, 224, 0.78);
    return recogResult;
  }

  // 智能高倍率贴纸压缩：安卓优先 WebP (~10KB)，iOS WebKit 对 PNG 做 5-bit 降噪量化 + 透明像素清零（体积直降 75%，仅 ~18KB）
  function encodeCompactStickerDataUrl(srcCanvas, targetSize, webpQuality) {
    const dim = targetSize || 224;
    const c = document.createElement('canvas');
    c.width = dim;
    c.height = dim;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(srcCanvas, 0, 0, dim, dim);

    try {
      const webp = c.toDataURL('image/webp', webpQuality || 0.78);
      if (webp && webp.startsWith('data:image/webp')) {
        return webp;
      }
    } catch (e) {}

    try {
      const imgData = ctx.getImageData(0, 0, dim, dim);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const a = d[i + 3];
        if (a < 14) {
          d[i] = 0;
          d[i + 1] = 0;
          d[i + 2] = 0;
          d[i + 3] = 0;
        } else {
          d[i] = Math.min(255, d[i] + 3) & 0xF8;
          d[i + 1] = Math.min(255, d[i + 1] + 3) & 0xF8;
          d[i + 2] = Math.min(255, d[i + 2] + 3) & 0xF8;
          d[i + 3] = a > 242 ? 255 : (Math.min(255, a + 7) & 0xF0);
        }
      }
      ctx.putImageData(imgData, 0, 0);
    } catch (e) {}
    return c.toDataURL('image/png');
  }

  // 自动修复早期因 R=254+3=257 位溢出变成青色边 (R=0, G>=232, B>=232) 的历史贴纸，还原为纯净白边
  function repairCyanBorderStickers() {
    if (!store || !Array.isArray(store.items)) return;
    store.items.forEach((it) => {
      if (!it || !it.stickerDataUrl || !it.stickerDataUrl.startsWith('data:image/png')) return;
      const img = new Image();
      img.onload = function () {
        const w = img.width;
        const h = img.height;
        if (!w || !h) return;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, w, h);
        const d = imgData.data;
        let fixedCount = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] > 20 && d[i] === 0 && d[i + 1] >= 224 && d[i + 2] >= 224) {
            d[i] = 248;
            fixedCount++;
          }
        }
        if (fixedCount > 15) {
          ctx.putImageData(imgData, 0, 0);
          it.stickerDataUrl = c.toDataURL('image/png');
          it.updatedAt = Date.now() + 500;
          Store.saveStore(store);
          renderBoard();
        }
      };
      img.src = it.stickerDataUrl;
    });
  }
  function slimArchivedItemSticker(item) {
    if (!item || !item.stickerDataUrl || item.stickerDataUrl.length < 8000) return;
    const img = new Image();
    img.onload = function () {
      item.stickerDataUrl = encodeCompactStickerDataUrl(img, 96, 0.72);
      Store.saveStore(store);
    };
    img.src = item.stickerDataUrl;
  }

  function pruneOldArchivedItems() {
    if (!store || !Array.isArray(store.items)) return;
    const activeList = [];
    const archivedList = [];
    store.items.forEach((it) => {
      if (!it) return;
      if (isItemArchived(it)) archivedList.push(it);
      else activeList.push(it);
    });
    if (archivedList.length > 60) {
      archivedList.sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
      store.items = activeList.concat(archivedList.slice(0, 60));
    }
  }

  // 支持手指移动主体 + 涂抹保留 / 涂抹擦除实时画笔 + 剪贴板粘贴抠图
  function paintManualMaskAt(clientX, clientY) {
    const canvas = document.getElementById('stickerCanvas');
    if (!canvas || !manualOverrideMask) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const SIZE = 280;
    const cx = Math.round(((clientX - rect.left) / rect.width) * SIZE);
    const cy = Math.round(((clientY - rect.top) / rect.height) * SIZE);
    const brushR = 13;
    const val = brushMode === 'keep' ? 1 : 2;

    for (let dy = -brushR; dy <= brushR; dy++) {
      for (let dx = -brushR; dx <= brushR; dx++) {
        if (dx * dx + dy * dy <= brushR * brushR) {
          const nx = cx + dx, ny = cy + dy;
          if (nx >= 16 && nx < SIZE - 16 && ny >= 16 && ny < SIZE - 16) {
            manualOverrideMask[ny * SIZE + nx] = val;
          }
        }
      }
    }
    renderCutoutSticker(false, false);
  }

  function bindStickerStageDrag() {
    const stage = document.getElementById('stickerPreviewStage');
    if (!stage) return;

    const onStart = (cx, cy) => {
      isPointerDown = true;
      if (brushMode === 'pan') {
        dragStartX = cx - panX;
        dragStartY = cy - panY;
      } else {
        paintManualMaskAt(cx, cy);
      }
    };
    const onMove = (cx, cy) => {
      if (!isPointerDown) return;
      if (brushMode === 'pan') {
        panX = Math.max(-90, Math.min(90, cx - dragStartX));
        panY = Math.max(-90, Math.min(90, cy - dragStartY));
        renderCutoutSticker(false, true);
      } else {
        paintManualMaskAt(cx, cy);
      }
    };
    const onEnd = () => {
      isPointerDown = false;
    };

    stage.addEventListener('mousedown', (e) => onStart(e.clientX, e.clientY));
    window.addEventListener('mousemove', (e) => onMove(e.clientX, e.clientY));
    window.addEventListener('mouseup', onEnd);

    stage.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1) onStart(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });
    stage.addEventListener('touchmove', (e) => {
      if (e.touches.length === 1 && isPointerDown) {
        e.preventDefault();
        onMove(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: false });
    stage.addEventListener('touchend', onEnd);

    // 支持直接 Ctrl+V / 手机粘贴相册长按抠出的透明 PNG 图像
    window.addEventListener('paste', (e) => {
      const items = (e.clipboardData || {}).items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.indexOf('image') !== -1) {
          const blob = items[i].getAsFile();
          if (blob) {
            loadImageFromFileOrBlob(blob);
            showToast('已导入剪贴板图像并自动包覆平滑白边');
            break;
          }
        }
      }
    });
  }

  function renderStorageGrid(containerId, selectedId, onSelectCallback) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const enabledList = Store.getEnabledStorageLocations(store).slice();
    // 若当前已选的储物位置被停用，仍临时显示在网格里以便查看修改
    if (selectedId && !enabledList.some((s) => s.id === selectedId)) {
      const curInfo = Store.getStorageInfo(selectedId, store);
      if (curInfo) enabledList.push(curInfo);
    }
    el.innerHTML = enabledList.map((loc) => {
      const isSel = loc.id === selectedId;
      return `
        <div class="storage-option ${isSel ? 'selected' : ''}" onclick="window.ShelfLifeApp._onStorageGridClick('${containerId}', '${loc.id}')">
          <div class="svg-ico">${renderLocationIcon(loc, 22)}</div>
          <div class="st-name">${escapeHtml(loc.name)}</div>
          <div class="st-hint">${escapeHtml(loc.tempHint || loc.zoneName || '')}</div>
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
    setNewExpiryMode('calc');
    onNewDateOrShelfChange('prod');
    selectNewStorage(newSelectedStorage);
  }

  function setNewExpiryMode(mode) {
    newExpiryMode = mode === 'expiry_only' ? 'expiry_only' : 'calc';
    const btnCalc = document.getElementById('newModeBtnCalc');
    const btnExpOnly = document.getElementById('newModeBtnExpiryOnly');
    if (btnCalc) btnCalc.classList.toggle('active', newExpiryMode === 'calc');
    if (btnExpOnly) btnExpOnly.classList.toggle('active', newExpiryMode === 'expiry_only');

    const prodGroup = document.getElementById('newProdDateGroup');
    const durGroup = document.getElementById('newShelfDurationGroup');
    const expOnlyChips = document.getElementById('newExpiryOnlyQuickChips');
    if (prodGroup) prodGroup.classList.toggle('hidden', newExpiryMode === 'expiry_only');
    if (durGroup) durGroup.classList.toggle('hidden', newExpiryMode === 'expiry_only');
    if (expOnlyChips) expOnlyChips.classList.toggle('hidden', newExpiryMode !== 'expiry_only');

    const prodInput = document.getElementById('newProdDateInput');
    const shelfValInput = document.getElementById('newShelfValueInput');
    const shelfUnitSelect = document.getElementById('newShelfUnitSelect');
    const expiryInput = document.getElementById('newExpiryDateInput');

    if (newExpiryMode === 'calc') {
      if (prodInput && !prodInput.value) prodInput.value = Store.todayStr();
      if (shelfValInput && !(parseInt(shelfValInput.value, 10) > 0)) shelfValInput.value = 6;
      if (shelfUnitSelect && !shelfUnitSelect.value) shelfUnitSelect.value = 'months';
      onNewDateOrShelfChange('prod');
    } else {
      if (expiryInput && !expiryInput.value) {
        expiryInput.value = Store.addDurationToDate(Store.todayStr(), 6, 'months');
      }
      onNewDateOrShelfChange('expiry');
    }
  }

  function setQuickNewExpiryOffset(val, unit) {
    const expiryInput = document.getElementById('newExpiryDateInput');
    if (expiryInput) {
      expiryInput.value = Store.addDurationToDate(Store.todayStr(), val, unit);
      onNewDateOrShelfChange('expiry');
    }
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

  // 根据「开始日期」与「结束日期」精确反算保质期 { value, unit }（如 2026-12-04 至 2026-12-07 自动算出 3 天）
  function computeDurationBetweenDates(startStr, endStr) {
    const dStart = Store.parseDateLocal(startStr);
    const dEnd = Store.parseDateLocal(endStr);
    if (!dStart || !dEnd) return null;
    const diffDays = Math.round((dEnd.getTime() - dStart.getTime()) / 86400000);
    if (diffDays <= 0) {
      return { value: 1, unit: 'days' };
    }
    const yDiff = dEnd.getFullYear() - dStart.getFullYear();
    if (yDiff >= 1 && dEnd.getMonth() === dStart.getMonth() && dEnd.getDate() === dStart.getDate()) {
      return { value: yDiff, unit: 'years' };
    }
    const mDiff = (dEnd.getFullYear() - dStart.getFullYear()) * 12 + (dEnd.getMonth() - dStart.getMonth());
    if (mDiff >= 1 && dEnd.getDate() === dStart.getDate()) {
      if (mDiff % 12 === 0) {
        return { value: mDiff / 12, unit: 'years' };
      }
      return { value: mDiff, unit: 'months' };
    }
    if (diffDays >= 7 && diffDays % 7 === 0 && diffDays <= 56) {
      return { value: diffDays / 7, unit: 'weeks' };
    }
    return { value: diffDays, unit: 'days' };
  }

  // 根据「结束日期」减去「时长」反算「开始日期」
  function subtractDurationFromDate(endDateStr, val, unit) {
    const dt = Store.parseDateLocal(endDateStr);
    const v = Number(val) || 0;
    if (!dt || v <= 0) return '';
    if (unit === 'days') dt.setDate(dt.getDate() - v);
    else if (unit === 'weeks') dt.setDate(dt.getDate() - v * 7);
    else if (unit === 'months') dt.setMonth(dt.getMonth() - v);
    else if (unit === 'years') dt.setFullYear(dt.getFullYear() - v);
    return Store.formatDateLocal(dt);
  }

  function onNewDateOrShelfChange(source) {
    const prodInput = document.getElementById('newProdDateInput');
    const shelfValInput = document.getElementById('newShelfValueInput');
    const shelfUnitSelect = document.getElementById('newShelfUnitSelect');
    const expiryInput = document.getElementById('newExpiryDateInput');
    const remainEl = document.getElementById('newRemainDaysPreview');

    let prodVal = prodInput ? prodInput.value : '';
    let shelfVal = parseInt(shelfValInput ? shelfValInput.value : '', 10) || 0;
    let shelfUnit = (shelfUnitSelect && shelfUnitSelect.value) || 'months';
    let expVal = expiryInput ? expiryInput.value : '';

    if (newExpiryMode !== 'expiry_only') {
      if (source === 'duration') {
        // 用户修改了【保质期数字】或【单位】：由生产日期推算到期日期（若无生产日期但有到期日，则反推生产日期）
        if (prodVal && shelfVal > 0 && expiryInput) {
          expiryInput.value = Store.addDurationToDate(prodVal, shelfVal, shelfUnit);
        } else if (!prodVal && expVal && shelfVal > 0 && prodInput) {
          prodInput.value = subtractDurationFromDate(expVal, shelfVal, shelfUnit);
        }
      } else if (source === 'expiry') {
        // 用户修改了【到期日期】：仅当已有明确生产日期时反算前面的【数字】与【天/周/月/年】，不倒推乱填生产日期
        if (prodVal && expVal) {
          const calc = computeDurationBetweenDates(prodVal, expVal);
          if (calc) {
            if (shelfValInput) shelfValInput.value = calc.value;
            if (shelfUnitSelect) shelfUnitSelect.value = calc.unit;
          }
        }
      } else if (source === 'prod') {
        // 用户修改了【生产日期】：优先根据当前保质期重算到期日期；若尚无保质期但有到期日期则反算保质期
        if (prodVal && shelfVal > 0 && expiryInput) {
          expiryInput.value = Store.addDurationToDate(prodVal, shelfVal, shelfUnit);
        } else if (prodVal && expVal) {
          const calc = computeDurationBetweenDates(prodVal, expVal);
          if (calc) {
            if (shelfValInput) shelfValInput.value = calc.value;
            if (shelfUnitSelect) shelfUnitSelect.value = calc.unit;
          }
        }
      }
    }

    const finalExp = expiryInput ? expiryInput.value : '';
    if (remainEl && finalExp) {
      const dLeft = Store.diffDaysFromToday(finalExp);
      if (dLeft !== null) {
        remainEl.textContent = dLeft >= 0 ? `剩 ${dLeft} 天` : `已过期 ${Math.abs(dLeft)} 天`;
      }
    } else if (remainEl) {
      remainEl.textContent = '';
    }
  }

  function saveNewItem() {
    if (!currentStickerDataUrl) {
      renderCutoutSticker(true, true);
    }

    const locInfo = Store.getStorageInfo(newSelectedStorage, store);
    const rawName = (document.getElementById('newNameInput').value || '').trim();
    const isExpiryOnly = newExpiryMode === 'expiry_only' || !document.getElementById('newProdDateInput').value;
    const prodDate = isExpiryOnly ? '' : document.getElementById('newProdDateInput').value;
    const shelfLifeValue = isExpiryOnly ? 0 : (parseInt(document.getElementById('newShelfValueInput').value, 10) || 6);
    const shelfLifeUnit = document.getElementById('newShelfUnitSelect').value || 'months';
    const unopenedExpiryDate = document.getElementById('newExpiryDateInput').value ||
      (prodDate && shelfLifeValue > 0 ? Store.addDurationToDate(prodDate, shelfLifeValue, shelfLifeUnit) : Store.addDurationToDate(Store.todayStr(), 6, 'months'));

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
    selectedPlaceId = newSelectedStorage;
    currentZoneFilter = 'all';
    switchTab('board', true);
    showToast('已存入「' + locInfo.name + ' · ' + itemName + '」');
    triggerSilentAutoSync();
  }

  // ==================== 改进 A + v3.8：临期主动提醒与两级空间行为轨迹 ====================
  function updateExpiryAlertsAndNotify(activeItems) {
    const urgentItems = [];
    (activeItems || []).forEach((it) => {
      const st = Store.computeItemStatus(it, store);
      if (st.daysLeft !== null && st.daysLeft <= 3) {
        urgentItems.push({ item: it, st });
      }
    });

    urgentItems.sort((a, b) => (a.st.daysLeft || 0) - (b.st.daysLeft || 0));

    const camBanner = document.getElementById('camExpiryBanner');
    const camText = document.getElementById('camExpiryText');

    if (urgentItems.length === 0) {
      if (camBanner) camBanner.classList.add('hidden');
      return;
    }

    const first = urgentItems[0];
    const msg = urgentItems.length === 1
      ? `提醒：「${first.item.name}」${first.st.statusText}（${first.st.activeStorage.shortName}）`
      : `提醒：「${first.item.name}」等 ${urgentItems.length} 件物品即将到期或已超期`;

    if (camBanner && camText) {
      camText.textContent = msg;
      camBanner.classList.remove('hidden');
    }

    try {
      const todayKey = Store.todayStr();
      const lastNotified = localStorage.getItem('shelflife_last_notified_day');
      if (lastNotified !== todayKey) {
        localStorage.setItem('shelflife_last_notified_day', todayKey);
        const title = '赏味志 · 保鲜期提醒';
        if (window.AndroidBridge && typeof window.AndroidBridge.notifyExpiringItems === 'function') {
          window.AndroidBridge.notifyExpiringItems(title, msg);
        } else if ('Notification' in window && Notification.permission === 'granted') {
          new Notification(title, { body: msg, icon: 'icon-192.png' });
        }
      }
    } catch (e) {}
  }

  function jumpToExpiringItems() {
    selectedPlaceId = null;
    switchTab('board');
  }

  function enterStorageLocation(placeId) {
    selectedPlaceId = placeId;
    currentZoneFilter = 'all';
    document.querySelectorAll('#boardZoneTabs .zone-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-zone') === 'all');
    });
    renderBoard();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function exitStorageLocation() {
    selectedPlaceId = null;
    const sInput = document.getElementById('boardSearchInput');
    if (sInput) sInput.value = '';
    renderBoard();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function snapForActivePlace() {
    if (selectedPlaceId && selectedPlaceId !== '__all_active__' && selectedPlaceId !== '__consumed__') {
      selectNewStorage(selectedPlaceId);
      const loc = Store.getStorageInfo(selectedPlaceId, store);
      switchTab('camera');
      showToast('已选定存入「' + loc.name + '」，请拍照');
    } else {
      switchTab('camera');
    }
  }

  function onBoardSearchInput() {
    renderBoard();
  }

  function setZoneFilter(zone) {
    currentZoneFilter = zone;
    document.querySelectorAll('#boardZoneTabs .zone-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-zone') === zone);
    });
    renderBoard();
  }

  function getAlertDaysConfig() {
    const cfg = (store && store.alertConfig) || {};
    return {
      shelfDays: Number(cfg.shelfDays) > 0 ? Number(cfg.shelfDays) : 7,
      todoDays: Number(cfg.todoDays) > 0 ? Number(cfg.todoDays) : 3
    };
  }

  function renderBoard() {
    const activeItems = (store.items || []).filter((it) => it && !isItemArchived(it));
    const archivedItems = (store.items || []).filter((it) => isItemArchived(it));
    const consumedCount = archivedItems.filter((it) => it.status === 'consumed').length;
    const discardedCount = archivedItems.filter((it) => it.status === 'discarded').length;
    const totalArchived = consumedCount + discardedCount;
    const noWasteRate = totalArchived > 0 ? Math.round((consumedCount / totalArchived) * 100) : 100;
    const { shelfDays } = getAlertDaysConfig();

    updateExpiryAlertsAndNotify(activeItems);
    updateCameraBadgeCount();
    updateSyncStatusLabels();
    renderSettingsNoWasteCard();

    const query = ((document.getElementById('boardSearchInput') || {}).value || '').trim().toLowerCase();
    const sortSelect = document.getElementById('boardSortSelect');
    const sortBy = (sortSelect && sortSelect.value) || 'expiry';

    const homeEl = document.getElementById('boardSpatialHome');
    const detailEl = document.getElementById('boardPlaceDetailView');

    // 当处于一级空间总览（未点进某个储物位置，且搜索框为空）
    if (!selectedPlaceId && !query) {
      if (homeEl) homeEl.classList.remove('hidden');
      if (detailEl) detailEl.classList.add('hidden');
      if (sortSelect) sortSelect.classList.add('hidden');

      // 1. 渲染顶部「快要过期的那几个物品名字」直达区 (daysLeft <= shelfDays)
      const expiringSoon = [];
      activeItems.forEach((it) => {
        const st = Store.computeItemStatus(it, store);
        if (st.daysLeft !== null && st.daysLeft <= shelfDays) {
          expiringSoon.push({ it, st });
        }
      });
      expiringSoon.sort((a, b) => (a.st.daysLeft || 0) - (b.st.daysLeft || 0));

      const expBadge = document.getElementById('expiringCountBadge');
      const expLegend = document.getElementById('expiringLegendTip');
      const expList = document.getElementById('expiringDirectList');
      if (expBadge) {
        expBadge.textContent = expiringSoon.length > 0 ? `${expiringSoon.length} 件` : '暂无临期';
      }
      if (expLegend) {
        expLegend.classList.toggle('hidden', expiringSoon.length === 0);
      }
      if (expList) {
        if (expiringSoon.length === 0) {
          expList.innerHTML = `
            <div style="font-size:12px;color:var(--text-sub);padding:4px 2px;">
              近 ${shelfDays} 天内无临期物品
            </div>
          `;
        } else {
          expList.innerHTML = expiringSoon.slice(0, 6).map(({ it, st }) => {
            return `
              <div class="expiring-direct-row" onclick="window.ShelfLifeApp.openDetailModal('${it.id}', false)">
                <div class="expiring-row-left">
                  <img class="expiring-row-thumb" src="${it.stickerDataUrl}" alt="${escapeHtml(it.name)}" />
                  <div class="expiring-row-text">
                    <div class="expiring-row-name">${escapeHtml(it.name)}</div>
                    <div class="expiring-row-loc">${escapeHtml(st.activeStorage.name)} · ${st.statusText}</div>
                  </div>
                </div>
                <div class="expiring-act-group">
                  <button type="button" class="expiring-circle-btn use-up" title="已用完" aria-label="已用完" onclick="event.stopPropagation();window.ShelfLifeApp.quickFinishItem('${it.id}', 'consumed')">✓</button>
                  <button type="button" class="expiring-circle-btn discard" title="已丢弃" aria-label="已丢弃" onclick="event.stopPropagation();window.ShelfLifeApp.quickFinishItem('${it.id}', 'discarded')">✕</button>
                </div>
              </div>
            `;
          }).join('');
        }
      }

      // 2. 渲染下方「大图标对应每一个具体储物位置」宫格
      const enabledLocs = Store.getEnabledStorageLocations(store).slice();
      const locStatsMap = new Map();
      enabledLocs.forEach((loc) => {
        locStatsMap.set(loc.id, { loc, count: 0, urgentCount: 0 });
      });

      activeItems.forEach((it) => {
        const st = Store.computeItemStatus(it, store);
        const lid = st.activeStorage.id;
        if (locStatsMap.has(lid)) {
          const entry = locStatsMap.get(lid);
          entry.count++;
          if (st.urgency === 'expired' || st.urgency === 'critical' || st.urgency === 'warning') {
            entry.urgentCount++;
          }
        }
      });

      const gridEl = document.getElementById('spatialPlacesGrid');
      if (gridEl) {
        const placeCardsHtml = Array.from(locStatsMap.values()).map(({ loc, count, urgentCount }) => {
          const alertDotHtml = urgentCount > 0
            ? `<span class="spatial-place-alert-dot">${urgentCount}件临期</span>`
            : '';
          const iconInner = loc.customIconDataUrl
            ? `<img src="${loc.customIconDataUrl}" style="width:100%;height:100%;object-fit:cover;border-radius:18px;display:block;" alt="" />`
            : getVectorIconSvg(loc.iconType, 28);
          return `
            <div class="spatial-place-card" data-place-card-id="${loc.id}">
              ${alertDotHtml}
              <div class="spatial-place-icon-circle" style="${loc.customIconDataUrl ? 'padding:0;overflow:hidden;' : ''}">
                ${iconInner}
              </div>
              <div class="spatial-place-title">${escapeHtml(loc.name)}</div>
              <div class="spatial-place-meta">
                <span>${count > 0 ? `${count} 件` : '空置'}</span>
              </div>
            </div>
          `;
        }).join('');

        const addCardHtml = `
          <div class="spatial-place-card add-place-card" onclick="window.ShelfLifeApp.openStorageEditModal(null)">
            <div class="spatial-place-icon-circle" style="background:var(--paper-card);color:var(--primary);">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            </div>
            <div class="spatial-place-title" style="color:var(--primary-dark);">新增储物位置</div>
            <div class="spatial-place-meta">
              <span>点击添加</span>
            </div>
          </div>
        `;

        gridEl.innerHTML = placeCardsHtml + addCardHtml;
      }

      const summaryGridEl = document.getElementById('spatialSummaryGrid');
      if (summaryGridEl) {
        const rateBadgeHtml = totalArchived > 0
          ? `<span class="spatial-place-alert-dot" style="background:${noWasteRate >= 85 ? '#E6F5EC' : '#FEF3C7'};color:${noWasteRate >= 85 ? '#267847' : '#B45309'};border-color:${noWasteRate >= 85 ? 'rgba(38,120,71,0.28)' : 'rgba(180,83,9,0.28)'};">🌸 不浪费 ${noWasteRate}%</span>`
          : '';
        summaryGridEl.innerHTML = `
          <div class="spatial-place-card" style="background:var(--paper-subtle);" onclick="window.ShelfLifeApp.enterStorageLocation('__all_active__')">
            <div class="spatial-place-icon-circle" style="background:var(--paper-card);color:var(--primary-dark);">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></svg>
            </div>
            <div class="spatial-place-title">全部在库物品</div>
            <div class="spatial-place-meta">共 ${activeItems.length} 件</div>
          </div>
          <div class="spatial-place-card" style="background:var(--paper-subtle);" onclick="window.ShelfLifeApp.enterStorageLocation('__consumed__')">
            ${rateBadgeHtml}
            <div class="spatial-place-icon-circle" style="background:var(--paper-card);color:var(--text-sub);">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
            </div>
            <div class="spatial-place-title">已用完 / 已丢弃</div>
            <div class="spatial-place-meta">用完 ${consumedCount} · 丢弃 ${discardedCount}</div>
          </div>
        `;
      }
      return;
    }

    // ===== 二级画面：进入某个具体储物位置后（或正在全局搜索），展示原先的双列无框贴纸陈列 =====
    if (homeEl) homeEl.classList.add('hidden');
    if (detailEl) detailEl.classList.remove('hidden');
    if (sortSelect) sortSelect.classList.remove('hidden');

    const headerTitleEl = document.getElementById('activePlaceHeaderTitle');
    const editBtn = document.getElementById('btnEditActivePlace');
    const snapBtn = document.getElementById('btnSnapToActivePlace');
    const zoneTabs = document.getElementById('boardZoneTabs');

    let basePool = activeItems;
    if (selectedPlaceId === '__consumed__') {
      basePool = archivedItems;
      if (headerTitleEl) headerTitleEl.innerHTML = `<span class="place-title-txt">已用完 / 已丢弃 (${archivedItems.length})</span>`;
      if (editBtn) editBtn.classList.add('hidden');
      if (snapBtn) {
        if (archivedItems.length > 0) {
          snapBtn.classList.remove('hidden');
          snapBtn.textContent = '清空记录';
          snapBtn.style.color = '#B84A4A';
          snapBtn.style.background = '#FDF4F4';
          snapBtn.style.borderColor = 'rgba(184,74,74,0.3)';
          snapBtn.onclick = function () { clearArchivedItemsHistory(); };
        } else {
          snapBtn.classList.add('hidden');
        }
      }
      if (zoneTabs) zoneTabs.classList.add('hidden');
    } else if (selectedPlaceId && selectedPlaceId !== '__all_active__') {
      const locInfo = Store.getStorageInfo(selectedPlaceId, store);
      basePool = activeItems.filter((it) => Store.computeItemStatus(it, store).activeStorage.id === selectedPlaceId);
      if (headerTitleEl) {
        headerTitleEl.innerHTML = `<span class="svg-ico">${renderLocationIcon(locInfo, 18)}</span><span class="place-title-txt">${escapeHtml(locInfo.name)} (${basePool.length})</span>`;
      }
      if (editBtn) {
        editBtn.classList.remove('hidden');
        editBtn.onclick = function () { openStorageEditModal(locInfo.id); };
      }
      if (snapBtn) {
        snapBtn.classList.remove('hidden');
        snapBtn.textContent = '+ 拍入';
        snapBtn.style.color = 'var(--primary-dark)';
        snapBtn.style.background = 'var(--primary-light)';
        snapBtn.style.borderColor = 'rgba(46,130,196,0.3)';
        snapBtn.onclick = function () { snapForActivePlace(); };
      }
      if (zoneTabs) zoneTabs.classList.remove('hidden');
    } else {
      if (headerTitleEl) {
        headerTitleEl.innerHTML = `<span class="place-title-txt">${query ? '搜索结果' : '全部在库物品'} (${activeItems.length})</span>`;
      }
      if (editBtn) editBtn.classList.add('hidden');
      if (snapBtn) {
        snapBtn.classList.remove('hidden');
        snapBtn.textContent = '+ 拍新物品';
        snapBtn.style.color = 'var(--primary-dark)';
        snapBtn.style.background = 'var(--primary-light)';
        snapBtn.style.borderColor = 'rgba(46,130,196,0.3)';
        snapBtn.onclick = function () { snapForActivePlace(); };
      }
      if (zoneTabs) zoneTabs.classList.remove('hidden');
    }

    let alertCountInPlace = 0;
    basePool.forEach((it) => {
      const st = Store.computeItemStatus(it, store);
      if (st.urgency === 'expired' || st.urgency === 'critical' || st.urgency === 'warning') {
        alertCountInPlace++;
      }
    });

    const elAll = document.getElementById('statCountAll');
    const elAlert = document.getElementById('statCountAlert');
    if (elAll) elAll.textContent = basePool.length || '';
    if (elAlert) elAlert.textContent = alertCountInPlace || '';

    let pool = basePool.filter((it) => {
      const st = Store.computeItemStatus(it, store);
      if (selectedPlaceId !== '__consumed__') {
        if (currentZoneFilter === 'opened' && !st.isOpened) return false;
        if (currentZoneFilter === 'alert' && st.urgency === 'good') return false;
      }
      if (query) {
        const hay = [it.name, it.note, st.activeStorage.name, st.initialStorage.name].join(' ').toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    pool.sort((a, b) => {
      const sa = Store.computeItemStatus(a, store);
      const sb = Store.computeItemStatus(b, store);
      if (sortBy === 'expiry') {
        const da = sa.daysLeft === null ? 99999 : sa.daysLeft;
        const db = sb.daysLeft === null ? 99999 : sb.daysLeft;
        return da - db;
      }
      return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0);
    });

    const listEl = document.getElementById('boardItemsList');
    if (!listEl) return;
    listEl.className = 'sticker-wall-grid';

    if (pool.length === 0) {
      listEl.innerHTML = `
        <div style="grid-column:1/-1;text-align:center;padding:44px 16px;">
          <div style="font-size:14px;color:var(--text-sub);margin-bottom:14px;">暂无物品</div>
          ${selectedPlaceId !== '__consumed__' ? `<button type="button" class="primary-submit-btn" style="max-width:160px;margin:0 auto;" onclick="window.ShelfLifeApp.snapForActivePlace()">+ 拍照放入</button>` : ''}
        </div>
      `;
      return;
    }

    listEl.innerHTML = pool.map((it) => {
      const st = Store.computeItemStatus(it, store);
      let stampHtml = '';
      if (it.status === 'consumed') {
        stampHtml = `<span class="opened-stamp-badge" style="color:var(--primary-dark);border-color:rgba(46,130,196,0.4);">✓ 已用完</span>`;
      } else if (it.status === 'discarded') {
        stampHtml = `<span class="opened-stamp-badge" style="color:#C94A4A;border-color:rgba(201,74,74,0.4);">✕ 已丢弃</span>`;
      } else if (st.isOpened) {
        stampHtml = `<span class="opened-stamp-badge">已开封</span>`;
      }

      const subText = it.status === 'consumed'
        ? '已正常用完'
        : (it.status === 'discarded' ? '已过期丢弃' : st.statusText);

      const quickDelBtnHtml = isItemArchived(it)
        ? `<button type="button" class="mini-chip" style="margin-top:6px;height:24px;padding:0 10px;font-size:11px;color:#B84A4A;border-color:rgba(184,74,74,0.28);background:#FDF4F4;" onclick="window.ShelfLifeApp.quickDeleteItem(event, '${it.id}')">✕ 删除记录</button>`
        : '';

      const hideStorageNameInBadge = Boolean(
        selectedPlaceId &&
        selectedPlaceId !== '__all_active__' &&
        selectedPlaceId !== '__consumed__' &&
        !query
      );

      return `
        <div class="sticker-wall-item" onclick="window.ShelfLifeApp.openDetailModal('${it.id}', false)">
          <div class="sticker-figure-wrap">
            <img class="sticker-figure-img" src="${it.stickerDataUrl}" alt="${escapeHtml(it.name)}" />
            ${stampHtml}
          </div>
          <div class="sticker-item-title">${escapeHtml(it.name)}</div>
          <div class="sticker-item-sub ${isItemArchived(it) ? '' : ('urgency-' + st.urgency)}">
            <span class="dot"></span>
            ${hideStorageNameInBadge ? '' : `<span>${st.activeStorage.shortName}</span><span>·</span>`}
            <span>${subText}</span>
          </div>
          ${quickDelBtnHtml}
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

  function openDetailModal(itemId, autoActivateOpenStage) {
    const item = (store.items || []).find((it) => it.id === itemId);
    if (!item) return;
    editingItemId = item.id;

    document.getElementById('detailStickerImg').src = item.stickerDataUrl;
    document.getElementById('detailNameInput').value = item.name || '';
    document.getElementById('detailNoteInput').value = item.note || '';

    const hasProdDate = Boolean(item.prodDate && String(item.prodDate).trim());
    const initProd = hasProdDate ? item.prodDate : '';
    const initExp = item.unopenedExpiryDate || '';
    let initShelfVal = Number(item.shelfLifeValue) || (hasProdDate ? 6 : 0);
    let initShelfUnit = item.shelfLifeUnit || 'months';
    if (initProd && initExp && Store.addDurationToDate(initProd, initShelfVal || 6, initShelfUnit) !== initExp) {
      const recalc = computeDurationBetweenDates(initProd, initExp);
      if (recalc) {
        initShelfVal = recalc.value;
        initShelfUnit = recalc.unit;
      }
    }
    document.getElementById('detailProdDateInput').value = initProd;
    document.getElementById('detailShelfValInput').value = initShelfVal > 0 ? initShelfVal : '';
    document.getElementById('detailShelfUnitSelect').value = initShelfUnit;
    document.getElementById('detailUnopenedExpiryInput').value = initExp || (initProd && initShelfVal > 0 ? Store.addDurationToDate(initProd, initShelfVal, initShelfUnit) : '');
    modalInitialStorage = item.initialStorage || 'fridge_cold';
    setDetailExpiryMode(hasProdDate ? 'calc' : 'expiry_only', true);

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

    const btnConsumed = document.getElementById('btnMarkConsumed');
    const btnDiscarded = document.getElementById('btnMarkDiscarded');
    if (btnConsumed && btnDiscarded) {
      if (isItemArchived(item)) {
        btnConsumed.textContent = '↩ 恢复在库';
        btnDiscarded.classList.add('hidden');
      } else {
        btnConsumed.textContent = '✓ 已用完';
        btnDiscarded.classList.remove('hidden');
      }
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

  function toggleModalOpenState() {
    setModalOpenState(!modalIsOpened);
  }

  function setModalOpenState(isOpened) {
    modalIsOpened = Boolean(isOpened);
    const openPanel = document.getElementById('openedDetailFields');
    if (openPanel) openPanel.classList.toggle('hidden', !modalIsOpened);

    const btnOpen = document.getElementById('btnToggleOpenPanel');
    if (btnOpen) {
      btnOpen.textContent = modalIsOpened ? '已开启开封限期' : '+ 登记开封限期';
      btnOpen.style.background = modalIsOpened ? '#F9EFE8' : '';
      btnOpen.style.color = modalIsOpened ? '#B56235' : '';
      btnOpen.style.borderColor = modalIsOpened ? 'rgba(181, 98, 53, 0.45)' : '';
    }

    const baseLbl = document.getElementById('detailBaseStorageLabel');
    if (baseLbl) {
      baseLbl.textContent = modalIsOpened ? '未开封初始存储方式' : '存储方式';
    }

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
    const oDateInput = document.getElementById('detailOpenedDateInput');
    const oValInput = document.getElementById('detailOpenedLimitVal');
    const oUnitSelect = document.getElementById('detailOpenedLimitUnit');
    const oExpInput = document.getElementById('detailOpenedExpiryInput');

    const oDate = (oDateInput && oDateInput.value) || '';
    const oVal = parseInt(oValInput ? oValInput.value : '', 10) || 0;
    const oUnit = (oUnitSelect && oUnitSelect.value) || 'days';
    const oExp = (oExpInput && oExpInput.value) || '';

    if (source === 'duration') {
      if (oDate && oVal > 0 && oExpInput) {
        oExpInput.value = Store.addDurationToDate(oDate, oVal, oUnit);
      } else if (!oDate && oExp && oVal > 0 && oDateInput) {
        oDateInput.value = subtractDurationFromDate(oExp, oVal, oUnit);
      }
    } else if (source === 'expiry') {
      if (oDate && oExp) {
        const calc = computeDurationBetweenDates(oDate, oExp);
        if (calc) {
          if (oValInput) oValInput.value = calc.value;
          if (oUnitSelect) oUnitSelect.value = calc.unit;
        }
      } else if (!oDate && oExp && oVal > 0 && oDateInput) {
        oDateInput.value = subtractDurationFromDate(oExp, oVal, oUnit);
      }
    } else if (source === 'date') {
      if (oDate && oVal > 0 && oExpInput) {
        oExpInput.value = Store.addDurationToDate(oDate, oVal, oUnit);
      } else if (oDate && oExp) {
        const calc = computeDurationBetweenDates(oDate, oExp);
        if (calc) {
          if (oValInput) oValInput.value = calc.value;
          if (oUnitSelect) oUnitSelect.value = calc.unit;
        }
      }
    }

    const hintEl = document.getElementById('detailOpenedExpiryHint');
    if (hintEl && oExpInput && oExpInput.value) {
      const dl = Store.diffDaysFromToday(oExpInput.value);
      hintEl.textContent = dl !== null ? (dl >= 0 ? `开封后剩 ${dl} 天` : `已超开封限期 ${Math.abs(dl)} 天`) : '';
    }
    updateDetailHeroPreview();
  }

  function setDetailExpiryMode(mode, skipRecalc) {
    modalExpiryMode = mode === 'expiry_only' ? 'expiry_only' : 'calc';
    const btnCalc = document.getElementById('detailModeBtnCalc');
    const btnExpOnly = document.getElementById('detailModeBtnExpiryOnly');
    if (btnCalc) btnCalc.classList.toggle('active', modalExpiryMode === 'calc');
    if (btnExpOnly) btnExpOnly.classList.toggle('active', modalExpiryMode === 'expiry_only');

    const prodGroup = document.getElementById('detailProdDateGroup');
    const durGroup = document.getElementById('detailShelfDurationGroup');
    if (prodGroup) prodGroup.classList.toggle('hidden', modalExpiryMode === 'expiry_only');
    if (durGroup) durGroup.classList.toggle('hidden', modalExpiryMode === 'expiry_only');

    if (!skipRecalc) {
      const pDateInput = document.getElementById('detailProdDateInput');
      const sValInput = document.getElementById('detailShelfValInput');
      const sUnitSelect = document.getElementById('detailShelfUnitSelect');
      const uExpInput = document.getElementById('detailUnopenedExpiryInput');
      if (modalExpiryMode === 'calc') {
        if (pDateInput && !pDateInput.value) pDateInput.value = Store.todayStr();
        if (sValInput && !(parseInt(sValInput.value, 10) > 0)) {
          if (pDateInput && pDateInput.value && uExpInput && uExpInput.value) {
            const calc = computeDurationBetweenDates(pDateInput.value, uExpInput.value);
            if (calc) {
              sValInput.value = calc.value;
              if (sUnitSelect) sUnitSelect.value = calc.unit;
            } else {
              sValInput.value = 6;
            }
          } else {
            sValInput.value = 6;
          }
        }
        onDetailBaseChange('prod');
      } else {
        updateDetailHeroPreview();
      }
    }
  }

  function onDetailBaseChange(source) {
    const pDateInput = document.getElementById('detailProdDateInput');
    const sValInput = document.getElementById('detailShelfValInput');
    const sUnitSelect = document.getElementById('detailShelfUnitSelect');
    const uExpInput = document.getElementById('detailUnopenedExpiryInput');

    const pDate = (pDateInput && pDateInput.value) || '';
    const sVal = parseInt(sValInput ? sValInput.value : '', 10) || 0;
    const sUnit = (sUnitSelect && sUnitSelect.value) || 'months';
    const uExp = (uExpInput && uExpInput.value) || '';

    if (modalExpiryMode !== 'expiry_only') {
      if (source === 'duration') {
        if (pDate && sVal > 0 && uExpInput) {
          uExpInput.value = Store.addDurationToDate(pDate, sVal, sUnit);
        } else if (!pDate && uExp && sVal > 0 && pDateInput) {
          pDateInput.value = subtractDurationFromDate(uExp, sVal, sUnit);
        }
      } else if (source === 'expiry') {
        if (pDate && uExp) {
          const calc = computeDurationBetweenDates(pDate, uExp);
          if (calc) {
            if (sValInput) sValInput.value = calc.value;
            if (sUnitSelect) sUnitSelect.value = calc.unit;
          }
        }
      } else if (source === 'prod') {
        if (pDate && sVal > 0 && uExpInput) {
          uExpInput.value = Store.addDurationToDate(pDate, sVal, sUnit);
        } else if (pDate && uExp) {
          const calc = computeDurationBetweenDates(pDate, uExp);
          if (calc) {
            if (sValInput) sValInput.value = calc.value;
            if (sUnitSelect) sUnitSelect.value = calc.unit;
          }
        }
      }
    }
    updateDetailHeroPreview();
  }

  function updateDetailHeroPreview() {
    const isExpiryOnly = modalExpiryMode === 'expiry_only' || !document.getElementById('detailProdDateInput').value;
    const tempItem = {
      prodDate: isExpiryOnly ? '' : document.getElementById('detailProdDateInput').value,
      shelfLifeValue: isExpiryOnly ? 0 : (parseInt(document.getElementById('detailShelfValInput').value, 10) || 6),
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

    const st = Store.computeItemStatus(tempItem, store);
    const badgesEl = document.getElementById('detailHeroBadges');
    const summaryEl = document.getElementById('detailEffectiveSummary');
    const transferEl = document.getElementById('storageTransferBanner');

    if (badgesEl) {
      badgesEl.innerHTML = `
        <span class="sticker-item-sub urgency-${st.urgency}">
          <span class="dot"></span>
          <span>当前存放：${escapeHtml(st.activeStorage.name)}</span>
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
        transferEl.innerHTML = `开封后存储位置变更：<strong>${escapeHtml(st.initialStorage.name)}</strong> ➔ <strong>${escapeHtml(st.openedStorage.name)}</strong>`;
      } else {
        transferEl.classList.add('hidden');
      }
    }
  }

  function saveDetailModal() {
    const idx = (store.items || []).findIndex((it) => it.id === editingItemId);
    if (idx === -1) return;

    const item = store.items[idx];
    const isExpiryOnly = modalExpiryMode === 'expiry_only' || !document.getElementById('detailProdDateInput').value;
    item.name = (document.getElementById('detailNameInput').value || '').trim() || item.name;
    item.note = (document.getElementById('detailNoteInput').value || '').trim();
    item.prodDate = isExpiryOnly ? '' : document.getElementById('detailProdDateInput').value;
    item.shelfLifeValue = isExpiryOnly ? 0 : (parseInt(document.getElementById('detailShelfValInput').value, 10) || 6);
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

    const st = Store.computeItemStatus(item, store);
    showToast(item.isOpened
      ? `已更新开封限期 (${st.statusText}) · 存放于${st.activeStorage.name}`
      : `已保存「${item.name}」`);
    triggerSilentAutoSync();
  }

  // 物品唯一双结局：'consumed' (✓ 已用完) 或 'discarded' (✕ 已丢弃)
  function quickFinishItem(itemId, endingType) {
    const item = (store.items || []).find((it) => it.id === itemId);
    if (!item) return;
    const prevStatus = item.status || 'active';
    const nextStatus = isItemArchived(item) ? 'active' : (endingType || 'consumed');
    item.status = nextStatus;
    item.finishedAt = nextStatus === 'active' ? 0 : Date.now();
    item.updatedAt = Date.now();
    if (nextStatus === 'consumed' || nextStatus === 'discarded') {
      slimArchivedItemSticker(item);
      pruneOldArchivedItems();
    }
    Store.saveStore(store);
    renderBoard();
    updateStorageFootprintLabel();

    const labelMap = {
      consumed: `✓「${item.name}」已用完`,
      discarded: `✕「${item.name}」已丢弃`,
      active: `↩「${item.name}」已恢复在库`
    };
    showToast(labelMap[nextStatus] || '已更新', '撤销', () => {
      item.status = prevStatus;
      item.updatedAt = Date.now();
      Store.saveStore(store);
      renderBoard();
      triggerSilentAutoSync();
    });
    triggerSilentAutoSync();
  }

  function finishCurrentItem(endingType) {
    if (!editingItemId) return;
    const id = editingItemId;
    closeDetailModal();
    quickFinishItem(id, endingType);
  }

  function deleteItemByIdInternal(itemId) {
    const idx = (store.items || []).findIndex((it) => it.id === itemId);
    if (idx === -1) return;
    lastDeletedItem = store.items[idx];
    const delId = lastDeletedItem.id;
    const delTs = Date.now() + 2000;
    if (!store.deletedItemIds || typeof store.deletedItemIds !== 'object') {
      store.deletedItemIds = {};
    }
    store.deletedItemIds[delId] = delTs;
    store.items.splice(idx, 1);
    Store.saveStore(store);
    renderBoard();
    updateStorageFootprintLabel();
    showToast(`已彻底删除「${lastDeletedItem.name}」`, '撤销', () => {
      if (lastDeletedItem) {
        if (store.deletedItemIds) delete store.deletedItemIds[delId];
        lastDeletedItem.updatedAt = Date.now() + 3000;
        store.items.unshift(lastDeletedItem);
        lastDeletedItem = null;
        Store.saveStore(store);
        renderBoard();
        updateStorageFootprintLabel();
        showToast('已恢复物品');
        triggerSilentAutoSync();
      }
    });
    triggerSilentAutoSync();
  }

  function deleteCurrentItem() {
    if (!editingItemId) return;
    const id = editingItemId;
    closeDetailModal();
    deleteItemByIdInternal(id);
  }

  function quickDeleteItem(ev, itemId) {
    if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
    deleteItemByIdInternal(itemId);
  }

  // ==================== 保鲜库长按编辑储物位置 / 点击 ➕ 新增储物位置（增删查改） ====================
  const ICON_TYPES = [
    'cabinet_room',
    'fridge_cold',
    'fridge_freeze',
    'fridge_fresh',
    'cabinet_kitchen',
    'cabinet_dark',
    'care_vanity',
    'care_med',
    'care_bath'
  ];

  function compressIconFileToDataUrl(file, callback) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (e) {
      const img = new Image();
      img.onload = function () {
        const SIZE = 128;
        const c = document.createElement('canvas');
        c.width = SIZE;
        c.height = SIZE;
        const ctx = c.getContext('2d');
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, SIZE, SIZE);
        let outUrl = '';
        try {
          outUrl = c.toDataURL('image/webp', 0.86);
          if (!outUrl.startsWith('data:image/webp')) {
            outUrl = c.toDataURL('image/png');
          }
        } catch (err) {
          outUrl = c.toDataURL('image/png');
        }
        callback(outUrl);
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  function renderModalIconPicker() {
    const picker = document.getElementById('modalIconPicker');
    if (picker) {
      picker.innerHTML = ICON_TYPES.map((type) => `
        <button type="button" class="custom-icon-opt ${(!newUploadedCustomIconUrl && customSelectedIconType === type) ? 'active' : ''}" onclick="window.ShelfLifeApp.selectCustomIconType('${type}')">
          ${getVectorIconSvg(type, 20)}
        </button>
      `).join('');
    }
    const prevEl = document.getElementById('modalUploadedIconPreview');
    const lblEl = document.getElementById('modalUploadedIconLabel');
    if (prevEl && lblEl) {
      if (newUploadedCustomIconUrl) {
        prevEl.innerHTML = `<img src="${newUploadedCustomIconUrl}" style="width:22px;height:22px;border-radius:6px;object-fit:cover;display:block;" alt="" />`;
        lblEl.textContent = '已选照片';
      } else {
        prevEl.innerHTML = '';
        lblEl.textContent = '+ 上传图标/照片';
      }
    }
  }

  function selectCustomIconType(type) {
    customSelectedIconType = type;
    newUploadedCustomIconUrl = '';
    renderModalIconPicker();
  }

  function onModalLocIconFile(ev) {
    const file = ev.target && ev.target.files && ev.target.files[0];
    if (!file) return;
    compressIconFileToDataUrl(file, (dataUrl) => {
      newUploadedCustomIconUrl = dataUrl;
      renderModalIconPicker();
      showToast('已载入位置图标/照片');
    });
    try { ev.target.value = ''; } catch (e) {}
  }

  function clearBrowserTextSelection() {
    if (window.getSelection) {
      try {
        const sel = window.getSelection();
        if (sel && sel.removeAllRanges) sel.removeAllRanges();
      } catch (e) {}
    }
    if (window.AndroidBridge && typeof window.AndroidBridge.suppressTextSelection === 'function') {
      try { window.AndroidBridge.suppressTextSelection(900); } catch (e) {}
    }
  }

  function openStorageEditModal(locId) {
    clearBrowserTextSelection();
    editingStorageLocId = locId || null;
    const modal = document.getElementById('storageEditModal');
    const titleEl = document.getElementById('storageEditModalTitle');
    const nameIn = document.getElementById('modalStorageNameInput');
    const hintIn = document.getElementById('modalStorageHintInput');
    const saveBtn = document.getElementById('btnModalSaveStorage');
    const delBtn = document.getElementById('btnModalDeleteStorage');
    const restoreBtn = document.getElementById('btnModalRestorePresets');

    if (restoreBtn) {
      const hasPresetChanges =
        (Array.isArray(store.deletedPresetIds) && store.deletedPresetIds.length > 0) ||
        Object.keys(store.presetCustomIcons || {}).length > 0 ||
        Object.keys(store.presetCustomMeta || {}).length > 0;
      restoreBtn.classList.toggle('hidden', !hasPresetChanges);
    }

    if (editingStorageLocId) {
      const loc = Store.getStorageInfo(editingStorageLocId, store);
      if (titleEl) titleEl.textContent = '编辑储物位置';
      if (nameIn) nameIn.value = (loc && loc.name) || '';
      if (hintIn) hintIn.value = (loc && loc.tempHint) || '';
      customSelectedIconType = (loc && loc.iconType) || 'cabinet_room';
      newUploadedCustomIconUrl = (loc && loc.customIconDataUrl) || '';
      if (saveBtn) saveBtn.innerHTML = '<span>保存修改</span>';
      if (delBtn) delBtn.classList.remove('hidden');
    } else {
      if (titleEl) titleEl.textContent = '新增储物位置';
      if (nameIn) nameIn.value = '';
      if (hintIn) hintIn.value = '';
      customSelectedIconType = 'cabinet_room';
      newUploadedCustomIconUrl = '';
      if (saveBtn) saveBtn.innerHTML = '<span>确认添加</span>';
      if (delBtn) delBtn.classList.add('hidden');
    }

    renderModalIconPicker();
    if (modal) modal.classList.add('open');
  }

  function closeStorageEditModal() {
    editingStorageLocId = null;
    const modal = document.getElementById('storageEditModal');
    if (modal) modal.classList.remove('open');
  }

  function refreshStorageSnapshot(ts) {
    store.storageSnapshot = null;
    const currentList = Store.getEnabledStorageLocations(store).map((loc) => Object.assign({}, loc));
    store.storageSnapshot = currentList;
    store.storageOrder = currentList.map((loc) => loc.id);
    store.storageConfigUpdatedAt = ts || (Date.now() + 2000);
  }

  function saveStorageEditModal() {
    const nameIn = document.getElementById('modalStorageNameInput');
    const hintIn = document.getElementById('modalStorageHintInput');
    const rawName = (nameIn ? nameIn.value : '').trim();
    if (!rawName) {
      showToast('请输入储物位置名称');
      return;
    }
    const rawHint = (hintIn ? hintIn.value : '').trim();

    if (!Array.isArray(store.customStorages)) store.customStorages = [];
    if (!store.presetCustomIcons || typeof store.presetCustomIcons !== 'object') store.presetCustomIcons = {};
    if (!store.presetCustomMeta || typeof store.presetCustomMeta !== 'object') store.presetCustomMeta = {};

    if (editingStorageLocId) {
      const nowTs = Date.now() + 2000;
      const cIdx = store.customStorages.findIndex((c) => c && c.id === editingStorageLocId);
      if (cIdx !== -1) {
        store.customStorages[cIdx].name = rawName;
        store.customStorages[cIdx].shortName = rawName.slice(0, 5);
        store.customStorages[cIdx].tempHint = rawHint || '自定义储物位置';
        store.customStorages[cIdx].iconType = customSelectedIconType || 'cabinet_room';
        store.customStorages[cIdx].customIconDataUrl = newUploadedCustomIconUrl || '';
        store.customStorages[cIdx].updatedAt = nowTs;
      } else {
        store.presetCustomMeta[editingStorageLocId] = {
          name: rawName,
          shortName: rawName.slice(0, 5),
          tempHint: rawHint,
          iconType: customSelectedIconType || 'cabinet_room',
          customIconDataUrl: newUploadedCustomIconUrl || '',
          updatedAt: nowTs
        };
        if (newUploadedCustomIconUrl) {
          store.presetCustomIcons[editingStorageLocId] = newUploadedCustomIconUrl;
        } else {
          delete store.presetCustomIcons[editingStorageLocId];
        }
      }
      refreshStorageSnapshot(nowTs);
      Store.saveStore(store);
      closeStorageEditModal();
      selectNewStorage(newSelectedStorage);
      renderDetailStorageGrids();
      renderBoard();
      showToast('✓ 已更新储物位置「' + rawName + '」');
      triggerSilentAutoSync();
    } else {
      const nowTs = Date.now() + 2000;
      const newLoc = {
        id: 'custom_loc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        zone: 'custom',
        zoneName: '自定义',
        name: rawName,
        shortName: rawName.slice(0, 5),
        tempHint: rawHint || '自定义储物位置',
        color: '#2E82C4',
        bgLight: '#E3F1FC',
        iconType: customSelectedIconType || 'cabinet_room',
        customIconDataUrl: newUploadedCustomIconUrl || '',
        isCustom: true,
        updatedAt: nowTs
      };
      store.customStorages.push(newLoc);
      refreshStorageSnapshot(nowTs);
      Store.saveStore(store);
      closeStorageEditModal();
      selectNewStorage(newLoc.id);
      renderDetailStorageGrids();
      renderBoard();
      showToast('✓ 已新增储物位置「' + rawName + '」');
      triggerSilentAutoSync();
    }
  }

  function deleteStorageLocation(locId) {
    if (!locId) return;
    const allNow = Store.getEnabledStorageLocations(store);
    if (allNow.length <= 1 && allNow[0].id === locId) {
      showToast('请至少保留 1 个储物位置');
      return;
    }
    const locObj = Store.getStorageInfo(locId, store);
    const isCustom = Boolean(locObj && locObj.isCustom);
    let removedCustomObj = null;

    const delTs = Date.now() + 2000;
    if (!store.deletedStorageIds || typeof store.deletedStorageIds !== 'object') {
      store.deletedStorageIds = {};
    }

    if (isCustom) {
      store.deletedStorageIds[locId] = delTs;
      const idx = (store.customStorages || []).findIndex((c) => c && c.id === locId);
      if (idx !== -1) {
        removedCustomObj = store.customStorages[idx];
        store.customStorages.splice(idx, 1);
      }
    } else {
      if (!Array.isArray(store.deletedPresetIds)) store.deletedPresetIds = [];
      if (!store.deletedPresetIds.includes(locId)) {
        store.deletedPresetIds.push(locId);
      }
      if (!store.deletedPresetMap || typeof store.deletedPresetMap !== 'object') {
        store.deletedPresetMap = {};
      }
      store.deletedPresetMap[locId] = delTs;
    }

    if (Array.isArray(store.disabledStorageIds)) {
      const dIdx = store.disabledStorageIds.indexOf(locId);
      if (dIdx !== -1) store.disabledStorageIds.splice(dIdx, 1);
    }

    refreshStorageSnapshot(delTs);
    const enabledAfter = Store.getEnabledStorageLocations(store);
    const fallbackLocId = (enabledAfter[0] && enabledAfter[0].id) || 'fridge_cold';
    // 将原本存放在已删除位置的物品自动迁移到首个有效位置，防止因旧物品引用导致已删位置在另一台手机上重现
    (store.items || []).forEach((it) => {
      if (!it) return;
      let itemChanged = false;
      if (it.initialStorage === locId) {
        it.initialStorage = fallbackLocId;
        itemChanged = true;
      }
      if (it.openedStorage === locId) {
        it.openedStorage = fallbackLocId;
        itemChanged = true;
      }
      if (itemChanged) {
        it.updatedAt = delTs;
      }
    });
    Store.saveStore(store);

    if (newSelectedStorage === locId) {
      newSelectedStorage = fallbackLocId;
    }
    selectNewStorage(newSelectedStorage);
    renderDetailStorageGrids();
    renderBoard();

    const locName = (locObj && locObj.name) || '该位置';
    showToast('已删除位置「' + locName + '」', '撤销', () => {
      const undoTs = Date.now() + 3000;
      if (isCustom && removedCustomObj) {
        if (store.deletedStorageIds) delete store.deletedStorageIds[locId];
        removedCustomObj.updatedAt = undoTs;
        store.customStorages.push(removedCustomObj);
      } else {
        if (Array.isArray(store.deletedPresetIds)) {
          store.deletedPresetIds = store.deletedPresetIds.filter((id) => id !== locId);
        }
        if (store.deletedPresetMap) {
          delete store.deletedPresetMap[locId];
        }
      }
      refreshStorageSnapshot(undoTs);
      Store.saveStore(store);
      selectNewStorage(newSelectedStorage);
      renderDetailStorageGrids();
      renderBoard();
      showToast('已恢复储物位置「' + locName + '」');
      triggerSilentAutoSync();
    });
    triggerSilentAutoSync();
  }

  function deleteStorageFromModal() {
    if (!editingStorageLocId) return;
    const targetId = editingStorageLocId;
    closeStorageEditModal();
    if (selectedPlaceId === targetId) {
      selectedPlaceId = null;
    }
    deleteStorageLocation(targetId);
  }

  function restoreDeletedPresets() {
    const nowTs = Date.now() + 2000;
    store.presetRestoredAt = nowTs;
    store.deletedPresetIds = [];
    store.deletedPresetMap = {};
    store.presetCustomIcons = {};
    store.presetCustomMeta = {};
    store.disabledStorageIds = [];
    store.storageOrder = [];
    store.storageSnapshot = null;
    refreshStorageSnapshot(nowTs);
    Store.saveStore(store);
    closeStorageEditModal();
    selectNewStorage(newSelectedStorage);
    renderDetailStorageGrids();
    renderBoard();
    showToast('已恢复全部默认预设储物位置');
    triggerSilentAutoSync();
  }

  // 保鲜库储物位置宫格：采用 @dnd-kit 虚拟槽位位移架构（拖拽全程 0 DOM 重排、0 克隆残影、纯 GPU 120fps translate3d 丝滑换位）
  function bindSpatialPlacesGridLongPress() {
    const grid = document.getElementById('spatialPlacesGrid');
    if (!grid || grid._longPressBound) return;
    grid._longPressBound = true;

    let lpTimer = null;
    let draggingCard = null;
    let cards = [];
    let slots = [];
    let fromIdx = -1;
    let targetIdx = -1;
    let startX = 0;
    let startY = 0;
    let latestDx = 0;
    let latestDy = 0;
    let rafPending = false;
    let suppressClickUntil = 0;
    let isSettling = false;

    const clearLpTimer = () => {
      if (lpTimer) {
        clearTimeout(lpTimer);
        lpTimer = null;
      }
    };

    const beginHold = (card, cx, cy) => {
      if (isSettling) return;
      clearLpTimer();
      startX = cx;
      startY = cy;
      latestDx = 0;
      latestDy = 0;

      lpTimer = setTimeout(() => {
        lpTimer = null;
        cards = Array.from(grid.querySelectorAll('.spatial-place-card[data-place-card-id]'));
        fromIdx = cards.indexOf(card);
        if (fromIdx === -1) return;
        targetIdx = fromIdx;
        draggingCard = card;
        suppressClickUntil = Date.now() + 800;
        clearBrowserTextSelection();

        // 一次性读取所有格子的静态屏幕坐标，拖拽全程不再触发任何 DOM 测量或 DOM 节点移动
        slots = cards.map((el) => {
          const r = el.getBoundingClientRect();
          return {
            x: r.left,
            y: r.top,
            cx: r.left + r.width * 0.5,
            cy: r.top + r.height * 0.5,
            w: r.width,
            h: r.height
          };
        });

        document.body.classList.add('is-dragging-lock');
        grid.classList.add('is-sorting-mode');

        cards.forEach((el, idx) => {
          if (idx === fromIdx) {
            el.classList.add('is-drag-active');
            el.style.transform = `translate3d(${latestDx}px, ${latestDy}px, 0) scale(1.04)`;
          } else {
            el.classList.add('is-drag-sibling');
            el.style.transform = 'translate3d(0px, 0px, 0)';
          }
        });

        if (navigator.vibrate) {
          try { navigator.vibrate(18); } catch (e) {}
        }
      }, 190);
    };

    const updateDragFrame = () => {
      rafPending = false;
      if (!draggingCard || fromIdx === -1) return;

      // 1. 直接移动被拖拽卡片本身（无克隆重影，纯 GPU 合成）
      draggingCard.style.transform = `translate3d(${latestDx.toFixed(1)}px, ${latestDy.toFixed(1)}px, 0) scale(1.04)`;

      // 2. 用被拖卡片的中心坐标与静态槽位中心比对，计算目标槽位 targetIdx
      const curCx = slots[fromIdx].cx + latestDx;
      const curCy = slots[fromIdx].cy + latestDy;

      let bestIdx = targetIdx;
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        if (Math.abs(curCx - s.cx) <= s.w * 0.44 && Math.abs(curCy - s.cy) <= s.h * 0.44) {
          bestIdx = i;
          break;
        }
      }

      if (bestIdx === targetIdx) return;
      targetIdx = bestIdx;

      if (navigator.vibrate) {
        try { navigator.vibrate(8); } catch (e) {}
      }

      // 3. 其余卡片无需改动 DOM 顺序，仅通过 GPU translate3d 平滑滑向各自的虚拟目标槽位
      for (let i = 0; i < cards.length; i++) {
        if (i === fromIdx) continue;
        let visualSlot = i;
        if (fromIdx < targetIdx && i > fromIdx && i <= targetIdx) {
          visualSlot = i - 1;
        } else if (fromIdx > targetIdx && i >= targetIdx && i < fromIdx) {
          visualSlot = i + 1;
        }
        const shiftX = slots[visualSlot].x - slots[i].x;
        const shiftY = slots[visualSlot].y - slots[i].y;
        cards[i].style.transform = `translate3d(${shiftX.toFixed(1)}px, ${shiftY.toFixed(1)}px, 0)`;
      }
    };

    const handleMove = (cx, cy, ev) => {
      const dist = Math.hypot(cx - startX, cy - startY);
      if (lpTimer) {
        if (dist > 12) {
          clearLpTimer();
        }
        return;
      }
      if (!draggingCard) return;
      if (ev && ev.cancelable) ev.preventDefault();
      suppressClickUntil = Date.now() + 800;

      latestDx = cx - startX;
      latestDy = cy - startY;
      if (!rafPending) {
        rafPending = true;
        requestAnimationFrame(updateDragFrame);
      }
    };

    const endHoldOrDrag = () => {
      clearLpTimer();
      if (!draggingCard) return;

      const activeCard = draggingCard;
      const finalFrom = fromIdx;
      const finalTo = targetIdx;
      const activeCards = cards.slice();
      const activeSlots = slots.slice();

      draggingCard = null;
      fromIdx = -1;
      targetIdx = -1;
      isSettling = true;
      suppressClickUntil = Date.now() + 420;
      document.body.classList.remove('is-dragging-lock');
      grid.classList.remove('is-sorting-mode');

      // 松手时让被拖卡片丝滑落入目标槽位坐标
      const dropDx = activeSlots[finalTo].x - activeSlots[finalFrom].x;
      const dropDy = activeSlots[finalTo].y - activeSlots[finalFrom].y;
      activeCard.style.setProperty('transition', 'transform 0.22s cubic-bezier(0.2, 0, 0, 1), box-shadow 0.22s ease', 'important');
      activeCard.style.transform = `translate3d(${dropDx.toFixed(1)}px, ${dropDy.toFixed(1)}px, 0) scale(1)`;

      setTimeout(() => {
        // 动画完全结束后再一次性同步真实 DOM 顺序并清零所有 transform，全程零闪烁
        if (finalFrom !== finalTo) {
          const movedList = activeCards.slice();
          const [movedItem] = movedList.splice(finalFrom, 1);
          movedList.splice(finalTo, 0, movedItem);
          const addCardEl = grid.querySelector('.add-place-card');
          movedList.forEach((el) => {
            if (addCardEl) grid.insertBefore(el, addCardEl);
            else grid.appendChild(el);
          });

          const newOrder = movedList.map((el) => el.getAttribute('data-place-card-id')).filter(Boolean);
          store.storageOrder = newOrder;
          if (Array.isArray(store.storageSnapshot) && store.storageSnapshot.length > 0) {
            const oMap = new Map();
            newOrder.forEach((id, idx) => oMap.set(id, idx));
            store.storageSnapshot.sort((a, b) => (oMap.has(a.id) ? oMap.get(a.id) : 999) - (oMap.has(b.id) ? oMap.get(b.id) : 999));
          }
          refreshStorageSnapshot(Date.now() + 2000);
          Store.saveStore(store);
          selectNewStorage(newSelectedStorage);
          renderDetailStorageGrids();
          showToast('✓ 已保存储物位置顺序');
          triggerSilentAutoSync();
        }

        activeCards.forEach((el) => {
          el.classList.remove('is-drag-active', 'is-drag-sibling');
          el.style.removeProperty('transition');
          el.style.transform = '';
        });
        isSettling = false;
      }, 225);
    };

    const homeWrap = document.getElementById('boardSpatialHome');
    if (homeWrap) {
      homeWrap.addEventListener('selectstart', (e) => {
        e.preventDefault();
      });
      homeWrap.addEventListener('contextmenu', (e) => {
        e.preventDefault();
      });
    }

    grid.addEventListener('selectstart', (e) => {
      e.preventDefault();
    });

    grid.addEventListener('touchstart', (e) => {
      const card = e.target.closest('.spatial-place-card[data-place-card-id]');
      if (!card || e.touches.length !== 1) return;
      beginHold(card, e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });

    grid.addEventListener('touchmove', (e) => {
      if (!e.touches.length) return;
      handleMove(e.touches[0].clientX, e.touches[0].clientY, e);
    }, { passive: false });

    grid.addEventListener('touchend', endHoldOrDrag);
    grid.addEventListener('touchcancel', endHoldOrDrag);

    grid.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      const card = e.target.closest('.spatial-place-card[data-place-card-id]');
      if (!card) return;
      e.preventDefault();
      beginHold(card, e.clientX, e.clientY);
    });
    grid.addEventListener('dragstart', (e) => {
      e.preventDefault();
    });
    window.addEventListener('mousemove', (e) => {
      if (lpTimer || draggingCard) {
        handleMove(e.clientX, e.clientY, e);
      }
    });
    window.addEventListener('mouseup', endHoldOrDrag);

    grid.addEventListener('contextmenu', (e) => {
      const card = e.target.closest('.spatial-place-card[data-place-card-id]');
      if (card) e.preventDefault();
    });

    grid.addEventListener('click', (e) => {
      const card = e.target.closest('.spatial-place-card[data-place-card-id]');
      if (!card) return;
      if (Date.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const placeId = card.getAttribute('data-place-card-id');
      if (placeId) {
        enterStorageLocation(placeId);
      }
    });
  }

  function updateStorageFootprintLabel() {
    const el = document.getElementById('storageFootprintLabel');
    if (!el) return;
    const all = (store && Array.isArray(store.items)) ? store.items : [];
    const activeCnt = all.filter((it) => it && !isItemArchived(it)).length;
    const archCnt = all.filter((it) => it && isItemArchived(it)).length;
    const bytes = JSON.stringify(store || {}).length;
    const kb = Math.max(1, Math.round(bytes / 1024));
    const mbText = kb >= 1024 ? (kb / 1024).toFixed(2) + ' MB' : kb + ' KB';
    el.textContent = `存储：${mbText}（在库 ${activeCnt} · 历史 ${archCnt}）`;
  }

  function clearArchivedItemsHistory() {
    const all = (store && Array.isArray(store.items)) ? store.items : [];
    const archivedList = all.filter((it) => it && isItemArchived(it));
    if (archivedList.length === 0) {
      showToast('当前没有已用完或已丢弃的历史记录');
      return;
    }
    if (!store.deletedItemIds || typeof store.deletedItemIds !== 'object') {
      store.deletedItemIds = {};
    }
    const delTs = Date.now() + 2000;
    archivedList.forEach((it) => {
      if (it && it.id) store.deletedItemIds[it.id] = delTs;
    });
    store.items = all.filter((it) => it && !isItemArchived(it));
    Store.saveStore(store);
    renderBoard();
    updateStorageFootprintLabel();
    showToast(`✓ 已彻底清空 ${archivedList.length} 条历史记录`);
    triggerSilentAutoSync();
  }

  function updateAlertDaysInputs() {
    const { shelfDays, todoDays } = getAlertDaysConfig();
    const sIn = document.getElementById('alertShelfDaysInput');
    const tIn = document.getElementById('alertTodoDaysInput');
    if (sIn) sIn.value = shelfDays;
    if (tIn) tIn.value = todoDays;
    document.querySelectorAll('[data-shelf-days]').forEach((btn) => {
      const active = Number(btn.getAttribute('data-shelf-days')) === shelfDays;
      btn.style.borderColor = active ? 'var(--primary)' : '';
      btn.style.background = active ? 'var(--primary-light)' : '';
      btn.style.color = active ? 'var(--primary-dark)' : '';
    });
    document.querySelectorAll('[data-todo-days]').forEach((btn) => {
      const active = Number(btn.getAttribute('data-todo-days')) === todoDays;
      btn.style.borderColor = active ? 'var(--primary)' : '';
      btn.style.background = active ? 'var(--primary-light)' : '';
      btn.style.color = active ? 'var(--primary-dark)' : '';
    });
  }

  function onAlertDaysChange(which, val) {
    const num = Math.max(1, Math.min(365, parseInt(val, 10) || (which === 'shelf' ? 7 : 3)));
    const cur = getAlertDaysConfig();
    store.alertConfig = {
      shelfDays: which === 'shelf' ? num : cur.shelfDays,
      todoDays: which === 'todo' ? num : cur.todoDays,
      updatedAt: Date.now() + 1000
    };
    Store.saveStore(store);
    updateAlertDaysInputs();
    renderBoard();
    showToast(which === 'shelf'
      ? `✓ 已将「赏味志」临期提醒设为提前 ${num} 天`
      : `✓ 已将「时光待办」临期提醒设为提前 ${num} 天（已同步）`);
    triggerSilentAutoSync();
  }

  function openArchivedFromSettings() {
    selectedPlaceId = '__consumed__';
    currentZoneFilter = 'all';
    switchTab('board', true);
  }

  function renderSettingsNoWasteCard() {
    const el = document.getElementById('settingsNoWasteCard');
    if (!el) return;
    const allItems = (store && Array.isArray(store.items)) ? store.items : [];
    const activeCount = allItems.filter((it) => it && !isItemArchived(it)).length;
    const archivedItems = allItems.filter((it) => isItemArchived(it));
    const consumedCount = archivedItems.filter((it) => it.status === 'consumed').length;
    const discardedCount = archivedItems.filter((it) => it.status === 'discarded').length;
    const totalArchived = consumedCount + discardedCount;
    const noWasteRate = totalArchived > 0 ? Math.round((consumedCount / totalArchived) * 100) : 100;

    const nowDt = new Date();
    const curYm = nowDt.getFullYear() + '-' + pad2(nowDt.getMonth() + 1);
    const monthConsumed = archivedItems.filter((it) => {
      if (it.status !== 'consumed') return false;
      const ts = Number(it.finishedAt) || Number(it.updatedAt) || 0;
      if (!ts) return false;
      const d = new Date(ts);
      return (d.getFullYear() + '-' + pad2(d.getMonth() + 1)) === curYm;
    }).length;

    el.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
        <span style="font-size:13.5px;font-weight:700;color:var(--text-main);">🌸 保鲜不浪费统计</span>
        <button type="button" class="mini-chip" style="color:var(--primary-dark);border-color:rgba(46,130,196,0.35);height:24px;padding:0 9px;" onclick="window.ShelfLifeApp.openArchivedFromSettings()">
          查看记录 ›
        </button>
      </div>
      <div style="height:7px;border-radius:999px;background:var(--paper-subtle);overflow:hidden;margin-bottom:11px;">
        <div style="height:100%;width:${noWasteRate}%;background:linear-gradient(90deg,#349B60,#2E82C4);border-radius:999px;"></div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;text-align:center;">
        <div style="background:var(--paper-subtle);padding:8px 4px;border-radius:11px;">
          <div style="font-size:15px;font-weight:800;color:${noWasteRate >= 85 ? '#267847' : '#2E82C4'};">${noWasteRate}%</div>
          <div style="font-size:10.5px;color:var(--text-sub);margin-top:2px;">不浪费率</div>
        </div>
        <div style="background:var(--paper-subtle);padding:8px 4px;border-radius:11px;">
          <div style="font-size:15px;font-weight:800;color:var(--text-main);">${monthConsumed}</div>
          <div style="font-size:10.5px;color:var(--text-sub);margin-top:2px;">本月吃完</div>
        </div>
        <div style="background:var(--paper-subtle);padding:8px 4px;border-radius:11px;">
          <div style="font-size:15px;font-weight:800;color:#267847;">${consumedCount}</div>
          <div style="font-size:10.5px;color:var(--text-sub);margin-top:2px;">累计用完</div>
        </div>
        <div style="background:var(--paper-subtle);padding:8px 4px;border-radius:11px;">
          <div style="font-size:15px;font-weight:800;color:${discardedCount > 0 ? '#C94A4A' : 'var(--text-sub)'};">${discardedCount}</div>
          <div style="font-size:10.5px;color:var(--text-sub);margin-top:2px;">过期丢弃</div>
        </div>
      </div>
    `;
  }

  function initSettingsView() {
    renderSettingsNoWasteCard();
    document.getElementById('giteeTokenInput').value = settings.giteeToken || '';
    document.getElementById('gistIdInput').value = settings.gistId || '';
    if (settings.giteeToken && settings.gistId) {
      document.getElementById('pairCodeInput').value = Sync.encodePairCode(settings);
    }
    updateSyncStatusLabels();
    updateLaunchTabButtons();
    updateAlertDaysInputs();
    updateStorageFootprintLabel();
  }

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function updateSyncStatusLabels() {
    const cardBadge = document.getElementById('syncCardTimeBadge');
    const quickBtnLabel = document.getElementById('quickSyncBtnLabel');
    const boardSub = document.getElementById('boardSubtitleStats');
    const activeCount = ((store && store.items) || []).filter((it) => it && !isItemArchived(it)).length;

    if (boardSub) boardSub.textContent = '不辜负每一份最佳赏味期';

    if (settings.lastSyncedAt) {
      const dt = new Date(settings.lastSyncedAt);
      const hm = pad2(dt.getHours()) + ':' + pad2(dt.getMinutes());
      const hms = hm + ':' + pad2(dt.getSeconds());
      const mdHms = pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate()) + ' ' + hms;
      if (cardBadge) cardBadge.textContent = '✓ ' + mdHms;
      if (quickBtnLabel) quickBtnLabel.textContent = '同步 · ' + hm;
    } else if (settings.giteeToken && settings.gistId) {
      if (cardBadge) cardBadge.textContent = '待同步';
      if (quickBtnLabel) quickBtnLabel.textContent = '同步';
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

  async function quickCloudSync(isFromPairBind) {
    if (!settings.giteeToken) {
      switchTab('settings');
      showToast('请先配置令牌或粘贴配对码开启双端云同步');
      return;
    }
    if (!isFromPairBind) {
      // 当用户在已配置好的手机（如 A 手机）上手动点击「同步」时，若本机已定制过储物位置，确保生成最新完整快照推送至云端
      const hasCustomCfg =
        (Array.isArray(store.customStorages) && store.customStorages.length > 0) ||
        (Array.isArray(store.deletedPresetIds) && store.deletedPresetIds.length > 0) ||
        (store.deletedPresetMap && Object.keys(store.deletedPresetMap).length > 0) ||
        (Array.isArray(store.storageOrder) && store.storageOrder.length > 0) ||
        (store.deletedStorageIds && Object.keys(store.deletedStorageIds).length > 0) ||
        (store.presetCustomIcons && Object.keys(store.presetCustomIcons).length > 0) ||
        (store.presetCustomMeta && Object.keys(store.presetCustomMeta).length > 0);
      if (hasCustomCfg && (!Array.isArray(store.storageSnapshot) || store.storageSnapshot.length === 0)) {
        refreshStorageSnapshot(Date.now() + 2000);
        Store.saveStore(store);
      }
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
      repairCyanBorderStickers();
      settings.lastSyncedAt = Date.now();
      Store.saveSettings(settings);

      const pairIn = document.getElementById('pairCodeInput');
      if (pairIn) pairIn.value = Sync.encodePairCode(settings);

      selectNewStorage(newSelectedStorage);
      renderDetailStorageGrids();
      updateSyncStatusLabels();
      updateStorageFootprintLabel();
      renderBoard();
      const dt = new Date(settings.lastSyncedAt);
      const hms = pad2(dt.getHours()) + ':' + pad2(dt.getMinutes()) + ':' + pad2(dt.getSeconds());
      showToast('✓ 云端同步完成 (' + hms + ')');
    } catch (err) {
      showToast(err.message || '同步失败');
    } finally {
      updateSyncStatusLabels();
    }
  }

  let isSilentSyncing = false;
  let pendingSyncAfterCurrent = false;
  async function triggerSilentAutoSync() {
    // 先合并本机最新 localStorage（同域下时光待办刚标记的用完状态 0 毫秒立即生效）
    try {
      const latestLocal = Store.loadStore();
      if (latestLocal && Array.isArray(latestLocal.items)) {
        store = Store.saveStore(Sync.mergeStores(store, latestLocal));
        renderBoard();
      }
    } catch (e) {}

    if (!settings.giteeToken || !settings.gistId) return;
    if (isSilentSyncing) {
      pendingSyncAfterCurrent = true;
      return;
    }
    isSilentSyncing = true;
    try {
      const merged = await Sync.syncGitee(settings, store);
      store = Store.saveStore(merged);
      repairCyanBorderStickers();
      settings.lastSyncedAt = Date.now();
      Store.saveSettings(settings);
      selectNewStorage(newSelectedStorage);
      renderDetailStorageGrids();
      updateSyncStatusLabels();
      updateCameraBadgeCount();
      updateStorageFootprintLabel();
      renderBoard();
    } catch (e) {
    } finally {
      isSilentSyncing = false;
      if (pendingSyncAfterCurrent) {
        pendingSyncAfterCurrent = false;
        triggerSilentAutoSync();
      }
    }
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
      if (decoded.gistId) {
        // 新设备粘贴配对码绑定时，完全清空本机默认储物位置状态，确保 100% 镜像继承云端（A手机）的储物位置
        store.storageConfigUpdatedAt = 0;
        store.presetRestoredAt = 0;
        store.storageSnapshot = [];
        store.storageOrder = [];
        store.customStorages = [];
        store.deletedPresetIds = [];
        store.deletedPresetMap = {};
        store.deletedStorageIds = {};
        store.presetCustomIcons = {};
        store.presetCustomMeta = {};
        Store.saveStore(store);

        settings.gistId = decoded.gistId;
        Store.saveSettings(settings);
        document.getElementById('giteeTokenInput').value = settings.giteeToken;
        document.getElementById('gistIdInput').value = settings.gistId;
        await quickCloudSync(true);
        return;
      }
      document.getElementById('giteeTokenInput').value = settings.giteeToken;
      await createCloudVault();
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
    // 复制配对码时自动将本机当前最新的储物位置完整快照推送到云端，确保新手机粘贴配对码时立即拿到跟本机一模一样的储物位置
    refreshStorageSnapshot(Date.now() + 2000);
    Store.saveStore(store);
    triggerSilentAutoSync();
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
    settings.theme = 'light';
    document.documentElement.setAttribute('data-theme', 'light');
    if (window.AndroidBridge && typeof window.AndroidBridge.setStatusBarDark === 'function') {
      window.AndroidBridge.setStatusBarDark(currentTab === 'camera');
    }
  }

  function toggleTheme() {
    applyTheme();
  }

  function switchTab(tab, keepSelectedPlace) {
    // 每次通过顶部/底部导航切换至「保鲜库」（或离开保鲜库去设置/相机）时，始终回到展示所有储物位置的一级总览页
    if (!keepSelectedPlace) {
      selectedPlaceId = null;
      const sInput = document.getElementById('boardSearchInput');
      if (sInput) sInput.value = '';
    }
    currentTab = tab;
    document.getElementById('captureResultOverlay').classList.add('hidden');
    document.getElementById('view-camera').classList.toggle('hidden', tab !== 'camera');
    document.getElementById('view-board').classList.toggle('hidden', tab !== 'board');
    document.getElementById('view-settings').classList.toggle('hidden', tab !== 'settings');

    const floatNav = document.getElementById('floatingBottomNav');
    if (floatNav) {
      floatNav.classList.toggle('hidden', tab === 'camera');
    }
    const navCam = document.getElementById('navBtnCamera');
    const navBoard = document.getElementById('navBtnBoard');
    const navSet = document.getElementById('navBtnSettings');
    if (navCam) navCam.classList.toggle('active', tab === 'camera');
    if (navBoard) navBoard.classList.toggle('active', tab === 'board');
    if (navSet) navSet.classList.toggle('active', tab === 'settings');

    if (tab === 'camera') {
      startCamera();
    } else {
      pauseCameraViewfinder();
    }
    if (tab === 'board') {
      renderBoard();
      triggerSilentAutoSync();
    }
    if (tab === 'settings') {
      initSettingsView();
    }
    applyTheme();
    window.scrollTo(0, 0);
  }

  function openLink(url) {
    if (!url) return;
    if (window.AndroidBridge && typeof window.AndroidBridge.openExternalUrl === 'function') {
      window.AndroidBridge.openExternalUrl(url);
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  function copyText(str, okMsg) {
    if (!str) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(str).then(() => {
        showToast(okMsg || '已复制到剪贴板');
      }).catch(() => {
        showToast(str);
      });
    } else {
      showToast(str);
    }
  }

  //自动修复早期因 R=254+3=257 位溢出变成青色边 (R=0, G>=232, B>=232) 的历史贴纸，还原为纯净白边
  // ==================== 全局返回栈 & 边缘右滑返回 & 弹窗下滑收起手势 ====================
  function handleBackGesture() {
    // 1. 优先关闭最顶层的编辑储物位置弹窗
    const storageModal = document.getElementById('storageEditModal');
    if (storageModal && storageModal.classList.contains('open')) {
      closeStorageEditModal();
      return 'closed';
    }
    // 2. 关闭物品详情弹窗
    const itemModal = document.getElementById('itemDetailModal');
    if (itemModal && itemModal.classList.contains('open')) {
      closeDetailModal();
      return 'closed';
    }
    // 3. 若处于拍后抠图结果页，退回取景器或保鲜库
    const capOverlay = document.getElementById('captureResultOverlay');
    if (capOverlay && !capOverlay.classList.contains('hidden')) {
      retakePhoto();
      return 'closed';
    }
    // 4. 若处于保鲜库的具体储物位置或正在搜索，退回保鲜库一级宫格总览
    const placeDetail = document.getElementById('boardPlaceDetailView');
    const searchInput = document.getElementById('boardSearchInput');
    if (
      currentTab === 'board' &&
      ((placeDetail && !placeDetail.classList.contains('hidden')) ||
        selectedPlaceId ||
        (searchInput && searchInput.value.trim()))
    ) {
      exitStorageLocation();
      return 'closed';
    }
    // 5. 若处于「设置」页，退回「保鲜库」主页
    if (currentTab === 'settings') {
      switchTab('board');
      return 'closed';
    }
    return 'exit';
  }

  function bindGlobalSwipeBackAndPullDismiss() {
    // A. 屏幕左右边缘向内划动返回（兼容 Android WebView / iOS Safari / 桌面触摸）
    let edgeActive = false;
    let edgeStartX = 0;
    let edgeStartY = 0;
    let edgeDirection = 0; // 1: 左边缘向右划, -1: 右边缘向左划

    document.addEventListener('touchstart', (e) => {
      if (!e.touches || e.touches.length !== 1) {
        edgeActive = false;
        return;
      }
      const tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : '';
      if (tag === 'INPUT' || tag === 'RANGE') {
        edgeActive = false;
        return;
      }
      const t = e.touches[0];
      const vw = window.innerWidth || document.documentElement.clientWidth || 360;
      if (t.clientX <= 34) {
        edgeActive = true;
        edgeDirection = 1;
        edgeStartX = t.clientX;
        edgeStartY = t.clientY;
      } else if (t.clientX >= vw - 28) {
        edgeActive = true;
        edgeDirection = -1;
        edgeStartX = t.clientX;
        edgeStartY = t.clientY;
      } else {
        edgeActive = false;
      }
    }, { passive: true });

    document.addEventListener('touchend', (e) => {
      if (!edgeActive || !e.changedTouches || !e.changedTouches.length) return;
      const t = e.changedTouches[0];
      const dx = (t.clientX - edgeStartX) * edgeDirection;
      const dy = Math.abs(t.clientY - edgeStartY);
      edgeActive = false;
      if (dx >= 52 && dx > dy * 1.35) {
        handleBackGesture();
      }
    }, { passive: true });

    // B. 弹窗顶部 / 滚动到顶时向下拖拽丝滑收起弹窗
    const modalConfigs = [
      { id: 'itemDetailModal', closeFn: closeDetailModal },
      { id: 'storageEditModal', closeFn: closeStorageEditModal }
    ];
    modalConfigs.forEach(({ id, closeFn }) => {
      const backdrop = document.getElementById(id);
      if (!backdrop) return;
      const sheet = backdrop.querySelector('.modal-sheet');
      if (!sheet) return;

      let pullActive = false;
      let startY = 0;
      let startX = 0;
      let currentDY = 0;

      sheet.addEventListener('touchstart', (e) => {
        if (!backdrop.classList.contains('open') || e.touches.length !== 1) return;
        const t = e.touches[0];
        const tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : '';
        const isHeaderOrGrab = Boolean(
          e.target.closest('.sheet-grab-bar') ||
          e.target.closest('.modal-header')
        );
        if (!isHeaderOrGrab && (sheet.scrollTop > 2 || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA')) {
          pullActive = false;
          return;
        }
        pullActive = true;
        startY = t.clientY;
        startX = t.clientX;
        currentDY = 0;
        sheet.style.transition = 'none';
      }, { passive: true });

      sheet.addEventListener('touchmove', (e) => {
        if (!pullActive || !e.touches.length) return;
        const t = e.touches[0];
        const dy = t.clientY - startY;
        const dx = Math.abs(t.clientX - startX);
        if (dy < 0 || dx > dy * 1.2) {
          if (currentDY === 0) {
            pullActive = false;
            sheet.style.transform = '';
            return;
          }
        }
        if (dy > 6) {
          currentDY = dy;
          if (e.cancelable) e.preventDefault();
          sheet.style.transform = `translateY(${Math.min(260, dy * 0.78)}px)`;
        }
      }, { passive: false });

      const finishPull = () => {
        if (!pullActive) return;
        pullActive = false;
        sheet.style.transition = 'transform 0.18s ease';
        if (currentDY > 68) {
          sheet.style.transform = '';
          sheet.style.transition = '';
          closeFn();
        } else {
          sheet.style.transform = '';
          setTimeout(() => {
            sheet.style.transition = '';
          }, 190);
        }
        currentDY = 0;
      };

      sheet.addEventListener('touchend', finishPull, { passive: true });
      sheet.addEventListener('touchcancel', finishPull, { passive: true });
    });
  }

  function setupKeyboardAutoLift() {
    // 仅在软键盘真正升起后由原生层注入 --kb-height，不在点击瞬间改动 body class 或触发重排，确保输入框点击 100% 稳定聚焦
  }

  function init() {
    initNewItemForm();
    bindStickerStageDrag();
    bindSpatialPlacesGridLongPress();
    bindGlobalSwipeBackAndPullDismiss();
    setupKeyboardAutoLift();
    repairCyanBorderStickers();
    initSettingsView();
    renderBoard();
    switchTab(settings.launchTab || 'camera');
    triggerSilentAutoSync();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        if (currentTab === 'camera') startCamera();
        triggerSilentAutoSync();
      } else {
        stopCamera();
      }
    });
    window.addEventListener('focus', () => {
      const act = document.activeElement;
      if (act && (act.tagName === 'INPUT' || act.tagName === 'TEXTAREA' || act.tagName === 'SELECT')) return;
      if (document.getElementById('storageEditModal') && document.getElementById('storageEditModal').classList.contains('open')) return;
      if (document.getElementById('itemDetailModal') && document.getElementById('itemDetailModal').classList.contains('open')) return;
      triggerSilentAutoSync();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  return {
    switchTab,
    toggleTheme,
    setFlashMode,
    captureFromVideo,
    retakePhoto,
    handleFileSelect,
    toggleCutoutMode,
    setBrushMode,
    onTuneChange,
    _onStorageGridClick,
    setNewExpiryMode,
    setQuickNewExpiryOffset,
    setQuickProdDate,
    setQuickShelfLife,
    onNewDateOrShelfChange,
    saveNewItem,
    setZoneFilter,
    renderBoard,
    openDetailModal,
    closeDetailModal,
    setDetailExpiryMode,
    setModalOpenState,
    toggleModalOpenState,
    setDetailOpenedQuickDate,
    setDetailQuickOpenLimit,
    onDetailOpenedChange,
    onDetailBaseChange,
    saveDetailModal,
    quickFinishItem,
    finishCurrentItem,
    jumpToExpiringItems,
    enterStorageLocation,
    exitStorageLocation,
    snapForActivePlace,
    onBoardSearchInput,
    selectCustomIconType,
    deleteCurrentItem,
    quickDeleteItem,
    createCloudVault,
    syncNowFromSettings,
    quickCloudSync,
    applyPairCode,
    copyPairCode,
    exportJsonBackup,
    importJsonBackup,
    clearArchivedItemsHistory,
    onAlertDaysChange,
    openArchivedFromSettings,
    setLaunchTab,
    openStorageEditModal,
    closeStorageEditModal,
    saveStorageEditModal,
    deleteStorageFromModal,
    deleteStorageLocation,
    restoreDeletedPresets,
    onModalLocIconFile,
    handleBackGesture,
    openLink,
    copyText
  };
})();
