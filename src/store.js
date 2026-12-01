// 物期管家 (ShelfLife Keeper) · 双阶段保质期与全屋储物数据引擎
window.ShelfLifeStore = (function () {
  const STORAGE_KEY = 'shelflife_keeper_store_v1';
  const SETTINGS_KEY = 'shelflife_keeper_settings_v1';

  // 三大储物分区 · 9种预设存储方式（带专属矢量图标标识）
  const STORAGE_LOCATIONS = [
    {
      id: 'fridge_cold',
      zone: 'fridge',
      zoneName: '冰箱区',
      name: '冰箱冷藏室',
      shortName: '冷藏室',
      tempHint: '2°C ~ 6°C 保鲜',
      emoji: '❄️',
      color: '#0284C7',
      bgLight: '#E0F2FE',
      iconType: 'fridge_cold'
    },
    {
      id: 'fridge_freeze',
      zone: 'fridge',
      zoneName: '冰箱区',
      name: '冰箱冷冻室',
      shortName: '冷冻室',
      tempHint: '-18°C 深冷速冻',
      emoji: '🧊',
      color: '#2563EB',
      bgLight: '#DBEAFE',
      iconType: 'fridge_freeze'
    },
    {
      id: 'fridge_fresh',
      zone: 'fridge',
      zoneName: '冰箱区',
      name: '变温室/果蔬盒',
      shortName: '果蔬变温',
      tempHint: '0°C ~ 4°C 高湿果蔬',
      emoji: '🥬',
      color: '#0D9488',
      bgLight: '#CCFBF1',
      iconType: 'fridge_fresh'
    },
    {
      id: 'cabinet_room',
      zone: 'cabinet',
      zoneName: '储物柜区',
      name: '常温储物柜',
      shortName: '常温柜',
      tempHint: '干燥通风储物格',
      emoji: '🗄️',
      color: '#D97706',
      bgLight: '#FEF3C7',
      iconType: 'cabinet_room'
    },
    {
      id: 'cabinet_kitchen',
      zone: 'cabinet',
      zoneName: '储物柜区',
      name: '厨房调料架',
      shortName: '调料架',
      tempHint: '厨房随手取用区',
      emoji: '🫙',
      color: '#EA580C',
      bgLight: '#FFEDD5',
      iconType: 'cabinet_kitchen'
    },
    {
      id: 'cabinet_dark',
      zone: 'cabinet',
      zoneName: '储物柜区',
      name: '阴凉避光处',
      shortName: '阴凉避光',
      tempHint: '< 20°C 避光防潮柜',
      emoji: '☀️',
      color: '#65A30D',
      bgLight: '#ECFCCB',
      iconType: 'cabinet_dark'
    },
    {
      id: 'care_vanity',
      zone: 'care',
      zoneName: '美妆医药区',
      name: '梳妆台/护肤柜',
      shortName: '梳妆台',
      tempHint: '护肤/彩妆 PAO 限期',
      emoji: '💄',
      color: '#DB2777',
      bgLight: '#FCE7F3',
      iconType: 'care_vanity'
    },
    {
      id: 'care_med',
      zone: 'care',
      zoneName: '美妆医药区',
      name: '家庭药箱/保健品',
      shortName: '家庭药箱',
      tempHint: '药品/维生素密封格',
      emoji: '💊',
      color: '#059669',
      bgLight: '#D1FAE5',
      iconType: 'care_med'
    },
    {
      id: 'care_bath',
      zone: 'care',
      zoneName: '美妆医药区',
      name: '洗漱台/浴室柜',
      shortName: '洗漱台',
      tempHint: '个护洗漱日用区',
      emoji: '🧴',
      color: '#7C3AED',
      bgLight: '#EDE9FE',
      iconType: 'care_bath'
    }
  ];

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
    } else if (unit === 'months') {
      res.setMonth(res.getMonth() + num);
    } else if (unit === 'years') {
      res.setFullYear(res.getFullYear() + num);
    }
    return formatDateLocal(res);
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

  function getStorageInfo(storageId) {
    return STORAGE_LOCATIONS.find((s) => s.id === storageId) || STORAGE_LOCATIONS[0];
  }

  // 计算物品当前生效的存储位置、到期日、剩余天数与预警等级
  function computeItemStatus(item) {
    const isOpened = Boolean(item.isOpened);
    const activeStorageId = (isOpened && item.openedStorage) ? item.openedStorage : (item.initialStorage || 'fridge_cold');
    const activeStorage = getStorageInfo(activeStorageId);
    const initialStorage = getStorageInfo(item.initialStorage || 'fridge_cold');
    const openedStorage = item.openedStorage ? getStorageInfo(item.openedStorage) : null;

    // 1. 未开封原保质期到期日
    let unopenedExpiry = item.unopenedExpiryDate || '';
    if (!unopenedExpiry && item.prodDate && item.shelfLifeValue) {
      unopenedExpiry = addDurationToDate(item.prodDate, item.shelfLifeValue, item.shelfLifeUnit || 'months');
    }

    // 2. 开封后限期到期日
    let openedExpiry = item.openedExpiryDate || '';
    if (isOpened && !openedExpiry && item.openedDate && item.openedLimitValue) {
      openedExpiry = addDurationToDate(item.openedDate, item.openedLimitValue, item.openedLimitUnit || 'days');
    }

    // 3. 当前生效的到期日：已开封且设了开封后限期时，取 min(开封后到期日, 原保质期到期日)
    let effectiveExpiry = unopenedExpiry;
    let activeStage = 'unopened'; // 'unopened' | 'opened_limit' | 'opened_original_cap'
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

    // 计算进度条百分比（剩余生命比例）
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

    let urgency = 'good'; // 'expired' | 'critical' | 'warning' | 'good'
    let statusText = '保鲜期充裕';
    if (daysLeft !== null) {
      if (daysLeft < 0) {
        urgency = 'expired';
        statusText = '已超期 ' + Math.abs(daysLeft) + ' 天';
      } else if (daysLeft === 0) {
        urgency = 'critical';
        statusText = '今天到期！';
      } else if (daysLeft <= 3) {
        urgency = 'critical';
        statusText = '紧急 · 剩 ' + daysLeft + ' 天';
      } else if (daysLeft <= 10) {
        urgency = 'warning';
        statusText = '临期 · 剩 ' + daysLeft + ' 天';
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

  // 生成内置手账贴纸风示例 SVG DataURL（带白色贴纸描边与投影）
  function makeSampleStickerSvg(type) {
    let inner = '';
    if (type === 'milk') {
      inner = `
        <g filter="url(#stShadow)">
          <path d="M58 46 L80 24 L112 24 L124 46 L124 142 C124 147 120 150 115 150 L67 150 C62 150 58 147 58 142 Z" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="12" stroke-linejoin="round"/>
          <path d="M58 46 L80 24 L112 24 L124 46 L124 142 C124 147 120 150 115 150 L67 150 C62 150 58 147 58 142 Z" fill="#F8FAFC" stroke="#0284C7" stroke-width="3" stroke-linejoin="round"/>
          <path d="M58 46 L124 46 L112 24 L80 24 Z" fill="#38BDF8" stroke="#0284C7" stroke-width="2.5" stroke-linejoin="round"/>
          <rect x="64" y="62" width="54" height="52" rx="8" fill="#0284C7"/>
          <circle cx="91" cy="84" r="13" fill="#FFFFFF"/>
          <text x="91" y="88" text-anchor="middle" font-size="11" font-weight="800" fill="#0284C7">鲜奶</text>
          <text x="91" y="107" text-anchor="middle" font-size="9" font-weight="700" fill="#E0F2FE">1000ml</text>
          <rect x="72" y="124" width="38" height="8" rx="4" fill="#BAE6FD"/>
        </g>`;
    } else if (type === 'sauce') {
      inner = `
        <g filter="url(#stShadow)">
          <path d="M76 22 L104 22 L106 36 L118 58 L118 142 C118 148 113 152 108 152 L72 152 C67 152 62 148 62 142 L62 58 L74 36 Z" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="12" stroke-linejoin="round"/>
          <rect x="75" y="20" width="30" height="14" rx="5" fill="#DC2626"/>
          <path d="M74 34 L106 34 L118 58 L118 142 C118 147 114 151 108 151 L72 151 C66 151 62 147 62 142 L62 58 Z" fill="#451A03" stroke="#78350F" stroke-width="3"/>
          <rect x="68" y="68" width="44" height="54" rx="8" fill="#FEF3C7" stroke="#F59E0B" stroke-width="2"/>
          <text x="90" y="92" text-anchor="middle" font-size="11" font-weight="800" fill="#92400E">特级生抽</text>
          <text x="90" y="109" text-anchor="middle" font-size="8.5" font-weight="700" fill="#B45309">零添加酿造</text>
        </g>`;
    } else {
      inner = `
        <g filter="url(#stShadow)">
          <path d="M82 22 L98 22 L98 38 L106 38 L106 50 L116 62 L116 142 C116 148 111 152 105 152 L75 152 C69 152 64 148 64 142 L64 62 L74 50 L74 38 L82 38 Z" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="12" stroke-linejoin="round"/>
          <rect x="82" y="20" width="16" height="18" rx="7" fill="#F472B6"/>
          <rect x="74" y="36" width="32" height="12" rx="4" fill="#FBBF24"/>
          <path d="M64 60 C64 52 72 48 90 48 C108 48 116 52 116 60 L116 142 C116 147 111 151 105 151 L75 151 C69 151 64 147 64 142 Z" fill="#FDF2F8" stroke="#DB2777" stroke-width="3"/>
          <rect x="71" y="72" width="38" height="50" rx="7" fill="#FCE7F3" stroke="#F472B6" stroke-width="1.5"/>
          <text x="90" y="95" text-anchor="middle" font-size="10" font-weight="800" fill="#9D174D">修护精华</text>
          <text x="90" y="110" text-anchor="middle" font-size="8.5" font-weight="700" fill="#BE185D">PAO · 6M</text>
        </g>`;
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 176" width="180" height="176">
      <defs>
        <filter id="stShadow" x="-15%" y="-15%" width="130%" height="135%">
          <feDropShadow dx="0" dy="5" stdDeviation="6" flood-color="#0F172A" flood-opacity="0.18"/>
        </filter>
      </defs>
      ${inner}
    </svg>`;
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg.trim());
  }

  function createSampleItems() {
    const today = todayStr();
    const fiveDaysAgo = addDurationToDate(today, -5, 'days') || today;
    const parseMinus = function (daysBack) {
      const dt = parseDateLocal(today);
      dt.setDate(dt.getDate() - daysBack);
      return formatDateLocal(dt);
    };
    const prod1 = parseMinus(12);
    const exp1 = addDurationToDate(prod1, 6, 'months');

    const prod2 = parseMinus(40);
    const exp2 = addDurationToDate(prod2, 12, 'months');
    const open2 = parseMinus(3);
    const openExp2 = addDurationToDate(open2, 30, 'days');

    const prod3 = parseMinus(60);
    const exp3 = addDurationToDate(prod3, 3, 'years');
    const open3 = parseMinus(15);
    const openExp3 = addDurationToDate(open3, 6, 'months');

    return [
      {
        id: 'item_demo_milk',
        name: '北海道有机纯牛奶 (示例：点我开封)',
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
        note: '未开封可放常温储物柜；点开卡片可添加【开封日期】、【开封后7天限期】并一键改存【❄️冰箱冷藏室】',
        status: 'active',
        createdAt: Date.now() - 3600000 * 5,
        updatedAt: Date.now() - 3600000 * 5
      },
      {
        id: 'item_demo_sauce',
        name: '零添加特级生抽酱油',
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
        note: '原放常温柜，开封后零添加需放冰箱冷藏并在30天内用完',
        status: 'active',
        createdAt: Date.now() - 3600000 * 24,
        updatedAt: Date.now() - 3600000 * 12
      },
      {
        id: 'item_demo_serum',
        name: '早C晚A修护精华液 30ml',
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
        note: '瓶身印有 6M 开封小罐头图标，开封后6个月内用完活性最佳',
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
          return parsed;
        }
      }
    } catch (e) {}
    const initial = {
      schemaVersion: 1,
      updatedAt: Date.now(),
      items: createSampleItems()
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
      launchTab: 'camera', // 'camera' (打开直接进相机) | 'board' (储物看板)
      theme: 'light',
      autoCutout: true,    // 默认开启中心智能抠图贴纸风
      cutoutTolerance: 36, // 默认背景容差
      stickerBorder: true, // 手账白边贴纸风
      giteeToken: '',
      gistId: '',
      serverUrl: '',
      serverToken: '',
      syncMode: 'gitee',
      lastSyncedAt: 0
    };
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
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

  return {
    STORAGE_LOCATIONS,
    todayStr,
    parseDateLocal,
    formatDateLocal,
    addDurationToDate,
    diffDaysFromToday,
    getStorageInfo,
    computeItemStatus,
    makeSampleStickerSvg,
    loadStore,
    saveStore,
    loadSettings,
    saveSettings
  };
})();
