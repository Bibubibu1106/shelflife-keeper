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
  let replacingIconLocId = null;
  let videoStream = null;
  let barcodeTimer = null;
  let currentScannedBarcode = '';
  let pendingBarcodeMeta = null;
  let activeSimKind = 'milk';

  let rawCapturedCanvas = null;
  let currentWorkCanvas = null;
  let currentFgMask = null;
  let manualOverrideMask = null; // 0: 未干预, 1: 强制保留, 2: 强制擦除
  let brushMode = 'pan'; // 'pan' | 'keep' | 'erase'

  let currentStickerDataUrl = '';
  let cutoutEnabled = settings.autoCutout !== false;
  let zoomScale = 1.15;
  let cutoutTolerance = Number(settings.cutoutTolerance) || 38;
  let panX = 0;
  let panY = 0;
  let isPointerDown = false;
  let dragStartX = 0;
  let dragStartY = 0;

  let newSelectedStorage = 'fridge_cold';

  let editingItemId = null;
  let modalIsOpened = false;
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

  let barcodeModalStream = null;
  let barcodeModalTimer = null;
  let fallbackCanvasDrawn = false;

  async function startCamera() {
    updateCameraBadgeCount();
    if (!fallbackCanvasDrawn) {
      drawFallbackViewfinder();
      fallbackCanvasDrawn = true;
    }

    const video = document.getElementById('cameraVideo');
    const hint = document.getElementById('camStatusHint');
    if (!video) return;

    // 若视频流已在前台热备，0 毫秒无缝恢复取景，彻底消除切回相机的硬件冷启动卡顿
    if (videoStream && videoStream.active) {
      if (video.srcObject !== videoStream) {
        video.srcObject = videoStream;
      }
      video.style.opacity = '1';
      if (video.paused) {
        video.play().catch(() => {});
      }
      startBarcodeDetectorLoop();
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      video.style.opacity = '0';
      return;
    }

    // 放到下一帧异步调起硬件镜头，不阻塞界面切换动画
    requestAnimationFrame(async () => {
      if (currentTab !== 'camera') return;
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
        if (hint) hint.textContent = '对准物品轻触快门';
        startBarcodeDetectorLoop();
      } catch (err) {
        video.style.opacity = '0';
        if (hint) hint.textContent = '轻触快门或从相册选图';
      }
    });
  }

  function pauseCameraViewfinder() {
    if (barcodeTimer) {
      clearInterval(barcodeTimer);
      barcodeTimer = null;
    }
  }

  function stopCamera() {
    pauseCameraViewfinder();
    if (videoStream) {
      videoStream.getTracks().forEach((t) => t.stop());
      videoStream = null;
    }
  }

  // 取景过程静默顺带扫描商品条形码（内置纯 JS 多扫描线 EAN-13/EAN-8 解码器，iOS Safari 与安卓全兼容）
  function startBarcodeDetectorLoop() {
    if (barcodeTimer) clearInterval(barcodeTimer);
    if (!Store.BarcodeEngine || typeof Store.BarcodeEngine.scanVideoOrCanvas !== 'function') return;
    let busy = false;
    barcodeTimer = setInterval(async () => {
      if (busy || currentTab !== 'camera' || !videoStream) return;
      const video = document.getElementById('cameraVideo');
      if (!video || video.readyState < 2) return;
      busy = true;
      try {
        const rawCode = await Store.BarcodeEngine.scanVideoOrCanvas(video);
        if (rawCode && rawCode !== currentScannedBarcode) {
          currentScannedBarcode = rawCode;
          lookupProductByBarcode(rawCode, true);
        }
      } catch (e) {
      } finally {
        busy = false;
      }
    }, 420);
  }

  // 国内常见商品 GS1 厂商前缀兜底表（当极个别新款区域商品尚未被云端条码库收录时，自动识别品牌前缀）
  const CHINA_GS1_BRAND_PREFIXES = {
    '6901285': '怡宝',
    '6921168': '农夫山泉',
    '6907992': '伊利',
    '6923644': '蒙牛',
    '6923450': '蒙牛',
    '6901028': '光明乳业',
    '6920459': '康师傅',
    '6925303': '统一',
    '6921734': '李锦记',
    '6902265': '海天',
    '6922266': '千禾',
    '6901073': '恒顺',
    '6901236': '娃哈哈',
    '6924743': '元气森林',
    '6921317': '三得利',
    '6920702': '东鹏特饮',
    '6903148': '宝洁日化',
    '6920174': '联合利华',
    '6921804': '维达',
    '6901966': '六神',
    '6928804': '蓝月亮',
    '6902538': '旺旺',
    '6921581': '洽洽',
    '6926265': '三只松鼠',
    '6948960': '良品铺子',
    '6901668': '青岛啤酒',
    '6902952': '味全',
    '6936541': '简爱酸奶',
    '6920088': '王老吉'
  };

  function autoInferCategoryByProductName(fullName) {
    const n = String(fullName || '');
    if (!n) return;
    if (/鲜牛奶|巴氏|酸奶|低温乳|奶酪|黄油|草莓|蓝莓|鲜切/.test(n)) {
      selectNewStorage('fridge_cold');
      setQuickShelfLife(7, 'days');
    } else if (/冰淇淋|雪糕|速冻|水饺|汤圆|冷冻|牛排/.test(n)) {
      selectNewStorage('fridge_freeze');
      setQuickShelfLife(12, 'months');
    } else if (/生抽|老抽|酱油|陈醋|香醋|蚝油|料酒|豆瓣酱|辣酱|番茄酱|沙拉酱|食用油|橄榄油/.test(n)) {
      selectNewStorage('cabinet_kitchen');
      setQuickShelfLife(12, 'months');
    } else if (/精华|面霜|眼霜|乳液|爽肤水|化妆水|面膜|防晒|粉底|口红|卸妆/.test(n)) {
      selectNewStorage('care_vanity');
      setQuickShelfLife(3, 'years');
    } else if (/沐浴露|洗发水|护发素|发膜|牙膏|漱口水|洗手液|香皂|洁面|洗面奶/.test(n)) {
      selectNewStorage('care_bath');
      setQuickShelfLife(3, 'years');
    } else if (/胶囊|颗粒|片剂|滴眼液|眼药水|软膏|口服液|感冒|创可贴|消毒/.test(n)) {
      selectNewStorage('care_med');
      setQuickShelfLife(2, 'years');
    }
  }

  async function queryPublicBarcodeDatabases(cleanCode) {
    // 1. 优先查询国内千万级商品条码库 (阿里云节点，毫秒级返回中文品名、品牌与规格)
    try {
      const mxBase = ['https:/', 'www.mxnzp.com', 'api', 'barcode', 'goods', 'details'].join('/');
      const appId = 'rgihdrm0kslojqvm';
      const appSecret = 'WnhrK251TWlUUThqaVFWbG5OeGQwdz09';
      const mxUrl = `${mxBase}?barcode=${encodeURIComponent(cleanCode)}&app_id=${appId}&app_secret=${appSecret}`;
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const tid = ctrl ? setTimeout(() => ctrl.abort(), 3200) : null;
      const res = await fetch(mxUrl, ctrl ? { signal: ctrl.signal } : {});
      if (tid) clearTimeout(tid);
      if (res.ok) {
        const json = await res.json();
        if (json && json.code === 1 && json.data && json.data.goodsName) {
          const gName = String(json.data.goodsName || '').trim();
          const brand = String(json.data.brand || '').trim();
          const spec = String(json.data.standard || '').trim();
          const full = [
            brand && !gName.includes(brand) ? brand : '',
            gName,
            spec && !gName.includes(spec) ? spec : ''
          ].filter(Boolean).join(' ').trim();
          if (full) return full;
        }
      }
    } catch (e) {}

    // 2. 并行查询国际食品 / 美妆护肤 / 日用百货条码库
    const endpoints = [
      ['https:/', 'world.openfoodfacts.org', 'api', 'v2', 'product', encodeURIComponent(cleanCode) + '.json?fields=product_name,product_name_zh,brands,quantity'].join('/'),
      ['https:/', 'world.openbeautyfacts.org', 'api', 'v2', 'product', encodeURIComponent(cleanCode) + '.json?fields=product_name,product_name_zh,brands,quantity'].join('/'),
      ['https:/', 'world.openproductsfacts.org', 'api', 'v2', 'product', encodeURIComponent(cleanCode) + '.json?fields=product_name,product_name_zh,brands,quantity'].join('/')
    ];
    for (let i = 0; i < endpoints.length; i++) {
      try {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const tid = ctrl ? setTimeout(() => ctrl.abort(), 2200) : null;
        const res = await fetch(endpoints[i], ctrl ? { signal: ctrl.signal } : {});
        if (tid) clearTimeout(tid);
        if (res.ok) {
          const data = await res.json();
          if (data && data.product) {
            const p = data.product;
            const pName = (p.product_name_zh || p.product_name || '').trim();
            const brand = (p.brands || '').split(',')[0].trim();
            const spec = (p.quantity || '').trim();
            const fullName = [brand && !pName.includes(brand) ? brand : '', pName, spec].filter(Boolean).join(' ').trim();
            if (fullName) return fullName;
          }
        }
      } catch (e) {}
    }

    // 3. 若为尚未被公开库收录的新款国内商品，匹配 GS1 厂商前缀自动填入品牌名
    const prefix7 = cleanCode.slice(0, 7);
    if (CHINA_GS1_BRAND_PREFIXES[prefix7]) {
      return CHINA_GS1_BRAND_PREFIXES[prefix7] + '商品';
    }
    return '';
  }

  let queryingBarcodeSet = new Set();

  async function lookupProductByBarcode(code, isSilentFromCam) {
    const clean = String(code || '').trim();
    if (!clean) return;
    currentScannedBarcode = clean;

    const badge = document.getElementById('recogBadgeText');
    const nameIn = document.getElementById('newNameInput');

    // 1. 优先查询本机/云端常买商品记忆库（复购同款 0 秒自动填充名称、保质期与储物位置）
    if (store.barcodeMemory && store.barcodeMemory[clean] && store.barcodeMemory[clean].name) {
      const mem = store.barcodeMemory[clean];
      pendingBarcodeMeta = mem;
      if (nameIn) nameIn.value = mem.name;
      if (mem.shelfLifeValue && mem.shelfLifeUnit) {
        setQuickShelfLife(mem.shelfLifeValue, mem.shelfLifeUnit);
      }
      if (mem.initialStorage) {
        selectNewStorage(mem.initialStorage);
      }
      if (badge) badge.textContent = '✓ 已识常买条码：' + mem.name;
      const hint = document.getElementById('camStatusHint');
      if (hint && isSilentFromCam) {
        hint.textContent = '✓ 已识常买条码：' + mem.name + '（拍完自动带出配置）';
      }
      showToast('✓ 已自动填入常买商品：' + mem.name);
      return;
    }

    if (queryingBarcodeSet.has(clean)) return;
    queryingBarcodeSet.add(clean);

    // 2. 查询国内千万级条码库 + 食品/美妆/百货公开库
    try {
      if (!isSilentFromCam) showToast('✓ 已识条码 ' + clean + '，正在自动获取商品名称...');
      if (badge) badge.textContent = '正在查条码 ' + clean + '...';
      const fullName = await queryPublicBarcodeDatabases(clean);
      if (fullName) {
        pendingBarcodeMeta = { name: fullName };
        if (nameIn) nameIn.value = fullName;
        autoInferCategoryByProductName(fullName);
        if (!store.barcodeMemory || typeof store.barcodeMemory !== 'object') {
          store.barcodeMemory = {};
        }
        store.barcodeMemory[clean] = {
          name: fullName,
          shelfLifeValue: parseInt(document.getElementById('newShelfValueInput').value, 10) || 6,
          shelfLifeUnit: document.getElementById('newShelfUnitSelect').value || 'months',
          initialStorage: newSelectedStorage || 'fridge_cold',
          updatedAt: Date.now()
        };
        Store.saveStore(store);

        if (badge) badge.textContent = '✓ 已填商品名：' + fullName;
        const hint = document.getElementById('camStatusHint');
        if (hint && isSilentFromCam) {
          hint.textContent = '✓ 已识条码：' + fullName + '（轻触快门直接带入）';
        }
        showToast('✓ 已自动填充商品名：' + fullName);
        return;
      }
      if (badge) badge.textContent = '已绑条码 ' + clean;
      if (!isSilentFromCam) {
        showToast('已绑条码 ' + clean + '（此新品未在公开库收录，填一次名称后永久自动记忆）');
        if (nameIn && !nameIn.value) {
          nameIn.placeholder = '输入此条码商品名（下次扫码自动填充）';
          nameIn.focus();
        }
      }
    } catch (e) {
      if (!isSilentFromCam) {
        showToast('已记录条码 ' + clean + '，填入名称后下次复购自动记忆');
      }
    } finally {
      queryingBarcodeSet.delete(clean);
    }
  }

  // 打开摄像头实时扫条形码弹窗（绝不要求手动输入13位数字！）
  async function openBarcodeScannerModal() {
    const modal = document.getElementById('barcodeScannerModal');
    const video = document.getElementById('barcodeModalVideo');
    const statusEl = document.getElementById('barcodeModalStatus');
    if (!modal || !video) return;
    modal.classList.add('open');

    if (statusEl) statusEl.textContent = '正在开启镜头，请将包装条形码横放在框内...';
    try {
      barcodeModalStream = videoStream;
      if (!barcodeModalStream || !barcodeModalStream.active) {
        barcodeModalStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 }
          },
          audio: false
        });
      }
      video.srcObject = barcodeModalStream;
      await video.play().catch(() => {});
      if (statusEl) statusEl.textContent = '将条形码横放在框内 · 自动识别并填充商品名';

      if (barcodeModalTimer) clearInterval(barcodeModalTimer);
      let scanBusy = false;
      barcodeModalTimer = setInterval(async () => {
        if (scanBusy || !video || video.readyState < 2) return;
        scanBusy = true;
        try {
          const code = await Store.BarcodeEngine.scanVideoOrCanvas(video);
          if (code) {
            if (statusEl) statusEl.textContent = '✓ 已识别条码 ' + code + '，正在填入商品名...';
            closeBarcodeScannerModal();
            queryingBarcodeSet.delete(code);
            lookupProductByBarcode(code, false);
          }
        } catch (e) {
        } finally {
          scanBusy = false;
        }
      }, 250);
    } catch (err) {
      if (statusEl) statusEl.textContent = '无法调起镜头，可点击下方「从相册选条码图」识别';
    }
  }

  function closeBarcodeScannerModal() {
    if (barcodeModalTimer) {
      clearInterval(barcodeModalTimer);
      barcodeModalTimer = null;
    }
    const video = document.getElementById('barcodeModalVideo');
    if (video) video.srcObject = null;
    if (barcodeModalStream && barcodeModalStream !== videoStream) {
      barcodeModalStream.getTracks().forEach((t) => t.stop());
    }
    barcodeModalStream = null;
    const modal = document.getElementById('barcodeScannerModal');
    if (modal) modal.classList.remove('open');
  }

  function onBarcodePhotoSelect(ev) {
    const file = ev.target && ev.target.files && ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (e) {
      const img = new Image();
      img.onload = async function () {
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        c.getContext('2d').drawImage(img, 0, 0);
        const code = await Store.BarcodeEngine.scanVideoOrCanvas(c);
        closeBarcodeScannerModal();
        if (code) {
          lookupProductByBarcode(code, false);
        } else {
          showToast('未从该图片中识别出条形码，请尽量拍清晰的条形码特写');
        }
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
    try { ev.target.value = ''; } catch (e) {}
  }

  function manualInputBarcode() {
    closeBarcodeScannerModal();
    const code = window.prompt('输入商品条形码数字（常买商品关联一次后下次自动带出）：', currentScannedBarcode || '');
    if (code && code.trim()) {
      lookupProductByBarcode(code.trim(), false);
    }
  }

  function triggerBarcodeLookupPrompt() {
    openBarcodeScannerModal();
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
      nameInput.value = (pendingBarcodeMeta && pendingBarcodeMeta.name) ? pendingBarcodeMeta.name : '';
    }
    const badge = document.getElementById('recogBadgeText');
    if (badge) {
      badge.textContent = (pendingBarcodeMeta && pendingBarcodeMeta.name)
        ? ('✓ ' + pendingBarcodeMeta.name)
        : '实物贴纸';
    }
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
    document.getElementById('view-camera').classList.add('hidden');
    document.getElementById('captureResultOverlay').classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'instant' });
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
      const camInput = document.getElementById('iosNativeCameraInput') || document.getElementById('filePhotoInput');
      if (camInput) camInput.click();
      return;
    }

    panX = 0;
    panY = 0;
    zoomScale = 1.15;
    const zoomSlider = document.getElementById('sliderZoom');
    if (zoomSlider) zoomSlider.value = '1.15';
    resetManualMask();

    renderCutoutSticker(false, true);
    prepareCleanCaptureHeader();
    showCaptureResultScreen();
    if (!currentScannedBarcode && rawCapturedCanvas && Store.BarcodeEngine) {
      Store.BarcodeEngine.scanVideoOrCanvas(rawCapturedCanvas).then((code) => {
        if (code) lookupProductByBarcode(code, true);
      }).catch(() => {});
    }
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
        if (!currentScannedBarcode && Store.BarcodeEngine) {
          Store.BarcodeEngine.scanVideoOrCanvas(c).then((code) => {
            if (code) lookupProductByBarcode(code, true);
          }).catch(() => {});
        }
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
    const z = parseFloat(document.getElementById('sliderZoom').value) || 1.15;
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
      const baseCrop = Math.min(srcW, srcH) * 0.80;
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

    if (source === 'duration') {
      // 用户修改了【保质期数字】或【单位】：由生产日期推算到期日期（若无生产日期但有到期日，则反推生产日期）
      if (prodVal && shelfVal > 0 && expiryInput) {
        expiryInput.value = Store.addDurationToDate(prodVal, shelfVal, shelfUnit);
      } else if (!prodVal && expVal && shelfVal > 0 && prodInput) {
        prodInput.value = subtractDurationFromDate(expVal, shelfVal, shelfUnit);
      }
    } else if (source === 'expiry') {
      // 用户修改了【到期日期】：由生产日期与到期日期自动反算前面的【数字】与【天/周/月/年】
      if (prodVal && expVal) {
        const calc = computeDurationBetweenDates(prodVal, expVal);
        if (calc) {
          if (shelfValInput) shelfValInput.value = calc.value;
          if (shelfUnitSelect) shelfUnitSelect.value = calc.unit;
        }
      } else if (!prodVal && expVal && shelfVal > 0 && prodInput) {
        prodInput.value = subtractDurationFromDate(expVal, shelfVal, shelfUnit);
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

    const finalExp = expiryInput ? expiryInput.value : '';
    if (remainEl && finalExp) {
      const dLeft = Store.diffDaysFromToday(finalExp);
      if (dLeft !== null) {
        remainEl.textContent = dLeft >= 0 ? `剩 ${dLeft} 天` : `已过期 ${Math.abs(dLeft)} 天`;
      }
    }
  }

  function saveNewItem() {
    if (!currentStickerDataUrl) {
      renderCutoutSticker(true, true);
    }

    const locInfo = Store.getStorageInfo(newSelectedStorage, store);
    const rawName = (document.getElementById('newNameInput').value || '').trim();
    const prodDate = document.getElementById('newProdDateInput').value || Store.todayStr();
    const shelfLifeValue = parseInt(document.getElementById('newShelfValueInput').value, 10) || 6;
    const shelfLifeUnit = document.getElementById('newShelfUnitSelect').value || 'months';
    const unopenedExpiryDate = document.getElementById('newExpiryDateInput').value || Store.addDurationToDate(prodDate, shelfLifeValue, shelfLifeUnit);

    const itemName = rawName || (locInfo.shortName + '物品');

    const newItem = {
      id: 'item_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      name: itemName,
      barcode: currentScannedBarcode || '',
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

    if (currentScannedBarcode) {
      if (!store.barcodeMemory || typeof store.barcodeMemory !== 'object') {
        store.barcodeMemory = {};
      }
      store.barcodeMemory[currentScannedBarcode] = {
        code: currentScannedBarcode,
        name: itemName,
        shelfLifeValue,
        shelfLifeUnit,
        initialStorage: newSelectedStorage,
        updatedAt: Date.now()
      };
    }

    currentScannedBarcode = '';
    pendingBarcodeMeta = null;

    store.items.unshift(newItem);
    Store.saveStore(store);

    document.getElementById('captureResultOverlay').classList.add('hidden');
    currentStickerDataUrl = '';
    updateCameraBadgeCount();
    selectedPlaceId = newSelectedStorage;
    currentZoneFilter = 'all';
    switchTab('board');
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
      const expList = document.getElementById('expiringDirectList');
      if (expBadge) {
        expBadge.textContent = expiringSoon.length > 0 ? `${expiringSoon.length} 件` : '暂无临期';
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
                  <div style="min-width:0;">
                    <div class="expiring-row-name">${escapeHtml(it.name)}</div>
                    <div class="expiring-row-loc">${escapeHtml(st.activeStorage.name)} · ${st.statusText}</div>
                  </div>
                </div>
                <div style="display:flex;align-items:center;gap:5px;flex-shrink:0;">
                  <button type="button" class="toggle-pill-btn on" style="height:26px;padding:0 8px;font-size:11px;" onclick="event.stopPropagation();window.ShelfLifeApp.quickFinishItem('${it.id}', 'consumed')">✓ 已用完</button>
                  <button type="button" class="toggle-pill-btn" style="height:26px;padding:0 8px;font-size:11px;color:#C94A4A;" onclick="event.stopPropagation();window.ShelfLifeApp.quickFinishItem('${it.id}', 'discarded')">✕ 已丢弃</button>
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
        if (!locStatsMap.has(lid)) {
          locStatsMap.set(lid, { loc: st.activeStorage, count: 0, urgentCount: 0 });
        }
        const entry = locStatsMap.get(lid);
        entry.count++;
        if (st.urgency === 'expired' || st.urgency === 'critical' || st.urgency === 'warning') {
          entry.urgentCount++;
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
            <div class="spatial-place-card" onclick="window.ShelfLifeApp.enterStorageLocation('${loc.id}')">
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

        gridEl.innerHTML = placeCardsHtml;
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
    const snapBtn = document.getElementById('btnSnapToActivePlace');
    const zoneTabs = document.getElementById('boardZoneTabs');

    let basePool = activeItems;
    if (selectedPlaceId === '__consumed__') {
      basePool = archivedItems;
      if (headerTitleEl) headerTitleEl.innerHTML = `<span>已用完 / 已丢弃记录 (${archivedItems.length})</span>`;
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
        headerTitleEl.innerHTML = `<span class="svg-ico">${renderLocationIcon(locInfo, 20)}</span><span>${escapeHtml(locInfo.name)} (${basePool.length})</span>`;
      }
      if (snapBtn) {
        snapBtn.classList.remove('hidden');
        snapBtn.textContent = '+ 拍入此格';
        snapBtn.style.color = 'var(--primary-dark)';
        snapBtn.style.background = 'var(--primary-light)';
        snapBtn.style.borderColor = 'rgba(46,130,196,0.3)';
        snapBtn.onclick = function () { snapForActivePlace(); };
      }
      if (zoneTabs) zoneTabs.classList.remove('hidden');
    } else {
      if (headerTitleEl) {
        headerTitleEl.innerHTML = `<span>${query ? '搜索结果' : '全部在库物品'} (${activeItems.length})</span>`;
      }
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

      return `
        <div class="sticker-wall-item" onclick="window.ShelfLifeApp.openDetailModal('${it.id}', false)">
          <div class="sticker-figure-wrap">
            <img class="sticker-figure-img" src="${it.stickerDataUrl}" alt="${escapeHtml(it.name)}" />
            ${stampHtml}
          </div>
          <div class="sticker-item-title">${escapeHtml(it.name)}</div>
          <div class="sticker-item-sub ${isItemArchived(it) ? '' : ('urgency-' + st.urgency)}">
            <span class="dot"></span>
            <span>${st.activeStorage.shortName}</span>
            <span>·</span>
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

    const initProd = item.prodDate || Store.todayStr();
    const initExp = item.unopenedExpiryDate || '';
    let initShelfVal = item.shelfLifeValue || 6;
    let initShelfUnit = item.shelfLifeUnit || 'months';
    if (initProd && initExp && Store.addDurationToDate(initProd, initShelfVal, initShelfUnit) !== initExp) {
      const recalc = computeDurationBetweenDates(initProd, initExp);
      if (recalc) {
        initShelfVal = recalc.value;
        initShelfUnit = recalc.unit;
      }
    }
    document.getElementById('detailProdDateInput').value = initProd;
    document.getElementById('detailShelfValInput').value = initShelfVal;
    document.getElementById('detailShelfUnitSelect').value = initShelfUnit;
    document.getElementById('detailUnopenedExpiryInput').value = initExp || Store.addDurationToDate(initProd, initShelfVal, initShelfUnit);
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

  function onDetailBaseChange(source) {
    const pDateInput = document.getElementById('detailProdDateInput');
    const sValInput = document.getElementById('detailShelfValInput');
    const sUnitSelect = document.getElementById('detailShelfUnitSelect');
    const uExpInput = document.getElementById('detailUnopenedExpiryInput');

    const pDate = (pDateInput && pDateInput.value) || '';
    const sVal = parseInt(sValInput ? sValInput.value : '', 10) || 0;
    const sUnit = (sUnitSelect && sUnitSelect.value) || 'months';
    const uExp = (uExpInput && uExpInput.value) || '';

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
      } else if (!pDate && uExp && sVal > 0 && pDateInput) {
        pDateInput.value = subtractDurationFromDate(uExp, sVal, sUnit);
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

    const st = Store.computeItemStatus(item, store);
    showToast(item.isOpened
      ? `已更新开封限期 (${st.statusText}) · 存放于${st.activeStorage.name}`
      : `已保存「${item.name}」`);
    triggerSilentAutoSync();
  }

  async function addItemToTodoShopping(item) {
    if (!item || typeof Sync.addShoppingTaskToTimeTrace !== 'function') return;
    const st = Store.computeItemStatus(item, store);
    const locName = st && st.activeStorage ? st.activeStorage.name : '';
    try {
      showToast('正在加入「时光待办」采购清单...');
      const res = await Sync.addShoppingTaskToTimeTrace(settings, {
        name: item.name,
        locName
      });
      if (res && res.duplicate) {
        showToast(`✓「${res.title}」已在时光待办清单中`);
      } else {
        showToast(`✓ 已将「采购：${item.name}」加入时光待办清单`);
      }
    } catch (err) {
      showToast(err.message || '加入采购清单失败');
    }
  }

  function addCurrentItemToTodoShopping() {
    if (!editingItemId) return;
    const item = (store.items || []).find((it) => it.id === editingItemId);
    if (!item) return;
    const customName = (document.getElementById('detailNameInput').value || '').trim();
    if (customName) item.name = customName;
    closeDetailModal();
    addItemToTodoShopping(item);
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
    const undoFn = () => {
      item.status = prevStatus;
      item.updatedAt = Date.now();
      Store.saveStore(store);
      renderBoard();
      triggerSilentAutoSync();
    };
    if (nextStatus === 'consumed' || nextStatus === 'discarded') {
      showToast(
        labelMap[nextStatus] || '已更新',
        '撤销',
        undoFn,
        '+ 加入待办采购清单',
        () => addItemToTodoShopping(item)
      );
    } else {
      showToast(labelMap[nextStatus] || '已更新', '撤销', undoFn);
    }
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

  // ==================== 储物位置自定义与启停管理（预设与自定义均可删除、换图标/上传照片、新增） ====================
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
        // 居中正方形裁切缩放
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

  function renderCustomIconPicker() {
    const picker = document.getElementById('customIconPicker');
    if (!picker) return;
    picker.innerHTML = ICON_TYPES.map((type) => `
      <button type="button" class="custom-icon-opt ${(!newUploadedCustomIconUrl && customSelectedIconType === type) ? 'active' : ''}" onclick="window.ShelfLifeApp.selectCustomIconType('${type}')">
        ${getVectorIconSvg(type, 20)}
      </button>
    `).join('');

    const prevEl = document.getElementById('uploadedCustomIconPreview');
    const lblEl = document.getElementById('uploadedCustomIconLabel');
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
    renderCustomIconPicker();
  }

  function onNewCustomIconFile(ev) {
    const file = ev.target && ev.target.files && ev.target.files[0];
    if (!file) return;
    compressIconFileToDataUrl(file, (dataUrl) => {
      newUploadedCustomIconUrl = dataUrl;
      renderCustomIconPicker();
      showToast('已载入自定义位置图标/照片');
    });
    ev.target.value = '';
  }

  function triggerReplaceLocIcon(locId) {
    replacingIconLocId = locId;
    const fIn = document.getElementById('replaceLocIconInput');
    if (fIn) fIn.click();
  }

  function onReplaceLocIconFile(ev) {
    const file = ev.target && ev.target.files && ev.target.files[0];
    if (!file || !replacingIconLocId) return;
    const targetId = replacingIconLocId;
    replacingIconLocId = null;

    compressIconFileToDataUrl(file, (dataUrl) => {
      const cIdx = (store.customStorages || []).findIndex((c) => c.id === targetId);
      if (cIdx !== -1) {
        store.customStorages[cIdx].customIconDataUrl = dataUrl;
        store.customStorages[cIdx].updatedAt = Date.now();
      } else {
        if (!store.presetCustomIcons || typeof store.presetCustomIcons !== 'object') {
          store.presetCustomIcons = {};
        }
        store.presetCustomIcons[targetId] = dataUrl;
      }
      store.storageConfigUpdatedAt = Date.now();
      Store.saveStore(store);
      selectNewStorage(newSelectedStorage);
      renderStorageManageList();
      renderBoard();
      showToast('已更新该储物位置的图标/照片');
      triggerSilentAutoSync();
    });
    ev.target.value = '';
  }

  function renderStorageManageList() {
    renderCustomIconPicker();
    const listEl = document.getElementById('storageManageList');
    if (!listEl) return;
    if (!Array.isArray(store.disabledStorageIds)) store.disabledStorageIds = [];
    if (!Array.isArray(store.deletedPresetIds)) store.deletedPresetIds = [];
    if (!Array.isArray(store.customStorages)) store.customStorages = [];

    const restoreBtn = document.getElementById('btnRestorePresets');
    if (restoreBtn) {
      restoreBtn.classList.toggle('hidden', store.deletedPresetIds.length === 0 && Object.keys(store.presetCustomIcons || {}).length === 0);
    }

    const disabledSet = new Set(store.disabledStorageIds);
    const allLocs = Store.getAllStorageLocations(store);

    listEl.innerHTML = allLocs.map((loc) => {
      const isEnabled = !disabledSet.has(loc.id);
      const isCustom = Boolean(loc.isCustom);
      return `
        <div class="storage-manage-item ${isEnabled ? '' : 'disabled-loc'}">
          <div class="storage-manage-left" onclick="window.ShelfLifeApp.triggerReplaceLocIcon('${loc.id}')" style="cursor:pointer;">
            <div class="svg-ico">${renderLocationIcon(loc, 26)}</div>
            <div style="min-width:0;">
              <div class="storage-manage-title">${escapeHtml(loc.name)} ${isCustom ? '<span style="font-size:10px;color:var(--primary);font-weight:500;">(自定义)</span>' : ''}</div>
              ${loc.tempHint ? `<div class="storage-manage-sub">${escapeHtml(loc.tempHint)}</div>` : ''}
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:5px;flex-shrink:0;">
            <button type="button" class="toggle-pill-btn" onclick="window.ShelfLifeApp.triggerReplaceLocIcon('${loc.id}')">
              换图
            </button>
            <button type="button" class="toggle-pill-btn ${isEnabled ? 'on' : ''}" onclick="window.ShelfLifeApp.toggleStorageEnabled('${loc.id}')">
              ${isEnabled ? '已启用' : '已停用'}
            </button>
            <button type="button" class="toggle-pill-btn" style="color:#B84A4A;" onclick="window.ShelfLifeApp.deleteStorageLocation('${loc.id}')">
              删除
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  function toggleStorageEnabled(locId) {
    if (!Array.isArray(store.disabledStorageIds)) store.disabledStorageIds = [];
    const idx = store.disabledStorageIds.indexOf(locId);
    if (idx === -1) {
      const enabledNow = Store.getEnabledStorageLocations(store);
      if (enabledNow.length <= 1 && enabledNow[0].id === locId) {
        showToast('请至少保留 1 个启用的储物位置');
        return;
      }
      store.disabledStorageIds.push(locId);
    } else {
      store.disabledStorageIds.splice(idx, 1);
    }
    store.storageConfigUpdatedAt = Date.now();
    Store.saveStore(store);

    const enabledAfter = Store.getEnabledStorageLocations(store);
    if (!enabledAfter.some((s) => s.id === newSelectedStorage)) {
      newSelectedStorage = enabledAfter[0].id;
    }
    selectNewStorage(newSelectedStorage);
    renderStorageManageList();
    triggerSilentAutoSync();
  }

  function addCustomStorage() {
    const nameIn = document.getElementById('customStorageNameInput');
    const hintIn = document.getElementById('customStorageHintInput');
    const rawName = (nameIn ? nameIn.value : '').trim();
    if (!rawName) {
      showToast('请输入自定义储物位置名称');
      return;
    }
    const rawHint = (hintIn ? hintIn.value : '').trim() || '自定义储物位置';

    if (!Array.isArray(store.customStorages)) store.customStorages = [];
    const newLoc = {
      id: 'custom_loc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      zone: 'custom',
      zoneName: '自定义',
      name: rawName,
      shortName: rawName.slice(0, 5),
      tempHint: rawHint,
      color: '#2E82C4',
      bgLight: '#E3F1FC',
      iconType: customSelectedIconType || 'cabinet_room',
      customIconDataUrl: newUploadedCustomIconUrl || '',
      isCustom: true,
      updatedAt: Date.now()
    };

    store.customStorages.push(newLoc);
    store.storageConfigUpdatedAt = Date.now();
    Store.saveStore(store);

    if (nameIn) nameIn.value = '';
    if (hintIn) hintIn.value = '';
    newUploadedCustomIconUrl = '';

    selectNewStorage(newLoc.id);
    renderStorageManageList();
    showToast('已添加储物位置「' + rawName + '」');
    triggerSilentAutoSync();
  }

  // 支持删除任意储物位置（包括预设位置与自定义位置）
  function deleteStorageLocation(locId) {
    const allNow = Store.getAllStorageLocations(store);
    if (allNow.length <= 1) {
      showToast('请至少保留 1 个储物位置');
      return;
    }
    const locObj = Store.getStorageInfo(locId, store);
    const isCustom = Boolean(locObj && locObj.isCustom);

    if (isCustom) {
      const idx = (store.customStorages || []).findIndex((c) => c.id === locId);
      if (idx !== -1) store.customStorages.splice(idx, 1);
    } else {
      if (!Array.isArray(store.deletedPresetIds)) store.deletedPresetIds = [];
      if (!store.deletedPresetIds.includes(locId)) {
        store.deletedPresetIds.push(locId);
      }
    }

    if (Array.isArray(store.disabledStorageIds)) {
      const dIdx = store.disabledStorageIds.indexOf(locId);
      if (dIdx !== -1) store.disabledStorageIds.splice(dIdx, 1);
    }

    store.storageConfigUpdatedAt = Date.now();
    Store.saveStore(store);

    const enabledAfter = Store.getEnabledStorageLocations(store);
    if (newSelectedStorage === locId) {
      newSelectedStorage = enabledAfter[0].id;
    }
    selectNewStorage(newSelectedStorage);
    renderStorageManageList();
    renderBoard();
    showToast('已删除位置「' + (locObj ? locObj.name : '') + '」');
    triggerSilentAutoSync();
  }

  function restoreDeletedPresets() {
    store.deletedPresetIds = [];
    store.presetCustomIcons = {};
    store.storageConfigUpdatedAt = Date.now();
    Store.saveStore(store);
    selectNewStorage(newSelectedStorage);
    renderStorageManageList();
    renderBoard();
    showToast('已恢复全部默认预设储物位置');
    triggerSilentAutoSync();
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
    switchTab('board');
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
    renderStorageManageList();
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
    const camSync = document.getElementById('camSyncStatusText');
    const lastLabel = document.getElementById('lastSyncTimeLabel');
    const cardBadge = document.getElementById('syncCardTimeBadge');
    const quickBtnLabel = document.getElementById('quickSyncBtnLabel');
    const boardSub = document.getElementById('boardSubtitleStats');
    const activeCount = ((store && store.items) || []).filter((it) => it && !isItemArchived(it)).length;

    if (settings.lastSyncedAt) {
      const dt = new Date(settings.lastSyncedAt);
      const hm = pad2(dt.getHours()) + ':' + pad2(dt.getMinutes());
      const hms = hm + ':' + pad2(dt.getSeconds());
      const mdHms = pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate()) + ' ' + hms;
      if (camSync) camSync.textContent = hm;
      if (lastLabel) lastLabel.textContent = '上次同步：' + mdHms;
      if (cardBadge) cardBadge.textContent = '✓ ' + mdHms;
      if (quickBtnLabel) quickBtnLabel.textContent = '同步 · ' + hm;
      if (boardSub) boardSub.textContent = `在库 ${activeCount} 件 · 同步 ${hms}`;
    } else if (settings.giteeToken && settings.gistId) {
      if (camSync) camSync.textContent = '已连云';
      if (cardBadge) cardBadge.textContent = '待同步';
      if (quickBtnLabel) quickBtnLabel.textContent = '同步';
      if (boardSub) boardSub.textContent = `在库 ${activeCount} 件`;
    } else {
      if (boardSub) boardSub.textContent = `在库 ${activeCount} 件`;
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
      repairCyanBorderStickers();
      settings.lastSyncedAt = Date.now();
      Store.saveSettings(settings);

      const pairIn = document.getElementById('pairCodeInput');
      if (pairIn) pairIn.value = Sync.encodePairCode(settings);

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
  async function triggerSilentAutoSync() {
    // 先合并本机最新 localStorage（同域下时光待办刚标记的用完状态 0 毫秒立即生效）
    try {
      const latestLocal = Store.loadStore();
      if (latestLocal && Array.isArray(latestLocal.items)) {
        store = Store.saveStore(Sync.mergeStores(store, latestLocal));
        renderBoard();
      }
    } catch (e) {}

    if (!settings.giteeToken || !settings.gistId || isSilentSyncing) return;
    isSilentSyncing = true;
    try {
      const merged = await Sync.syncGitee(settings, store);
      store = Store.saveStore(merged);
      repairCyanBorderStickers();
      settings.lastSyncedAt = Date.now();
      Store.saveSettings(settings);
      updateSyncStatusLabels();
      updateCameraBadgeCount();
      updateStorageFootprintLabel();
      renderBoard();
    } catch (e) {
    } finally {
      isSilentSyncing = false;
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
        // 直接复用同一个 Gist ID（无论是 SL1- 还是时光待办的 TT1-，两个 App 存储在同一 Gist 的不同文件中，天然实现双 App 联动！）
        settings.gistId = decoded.gistId;
        Store.saveSettings(settings);
        document.getElementById('giteeTokenInput').value = settings.giteeToken;
        document.getElementById('gistIdInput').value = settings.gistId;
        await quickCloudSync();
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
    // 点击底部「保鲜库」按钮时，若已在保鲜库二级格内，再次点击直接回到一级储物位置总览页
    if (tab === 'board' && currentTab === 'board' && selectedPlaceId) {
      selectedPlaceId = null;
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
  function init() {
    initNewItemForm();
    bindStickerStageDrag();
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
    captureFromVideo,
    retakePhoto,
    handleFileSelect,
    toggleCutoutMode,
    setBrushMode,
    onTuneChange,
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
    toggleModalOpenState,
    setDetailOpenedQuickDate,
    setDetailQuickOpenLimit,
    onDetailOpenedChange,
    onDetailBaseChange,
    saveDetailModal,
    quickFinishItem,
    finishCurrentItem,
    addCurrentItemToTodoShopping,
    triggerBarcodeLookupPrompt,
    openBarcodeScannerModal,
    closeBarcodeScannerModal,
    onBarcodePhotoSelect,
    manualInputBarcode,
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
    toggleStorageEnabled,
    addCustomStorage,
    deleteStorageLocation,
    restoreDeletedPresets,
    onNewCustomIconFile,
    triggerReplaceLocIcon,
    onReplaceLocIconFile,
    openLink,
    copyText
  };
})();
