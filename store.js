// 赏味志 · 日式极简保鲜期与开封后限期管理引擎
window.ShelfLifeStore = (function () {
  const STORAGE_KEY = 'shelflife_keeper_store_v3';
  const LEGACY_KEYS = ['shelflife_keeper_store_v2', 'shelflife_keeper_store_v1'];
  const SETTINGS_KEY = 'shelflife_keeper_settings_v3';

  // 三大储物分区 · 9种预设存储方式（全面去 Emoji 化，采用日式低饱和自然色调与线性图标）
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

  function computeItemStatus(item) {
    const isOpened = Boolean(item.isOpened);
    const activeStorageId = (isOpened && item.openedStorage) ? item.openedStorage : (item.initialStorage || 'fridge_cold');
    const activeStorage = getStorageInfo(activeStorageId);
    const initialStorage = getStorageInfo(item.initialStorage || 'fridge_cold');
    const openedStorage = item.openedStorage ? getStorageInfo(item.openedStorage) : null;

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

  // 3D 光影写实轮廓贴纸生成器（平滑白边 + 柔和微阴影）
  function makeSampleStickerSvg(type) {
    let body = '';
    if (type === 'milk') {
      body = `
        <g filter="url(#stickerRim)">
          <path d="M56 64 L78 34 L126 34 L126 176 L56 170 Z" fill="url(#milkFront)"/>
          <path d="M126 34 L152 58 L152 168 L126 176 Z" fill="url(#milkSide)"/>
          <path d="M56 64 L78 34 L126 34 L110 64 Z" fill="url(#milkRoof)"/>
          <path d="M126 34 L152 58 L110 64 Z" fill="#CBD5E1"/>
          <rect x="76" y="24" width="52" height="11" rx="3.5" fill="#F8FAFC"/>
          <path d="M56 88 L126 91 L126 140 L56 136 Z" fill="url(#milkBand)"/>
          <path d="M126 91 L152 84 L152 132 L126 140 Z" fill="#3B6275"/>
          <circle cx="91" cy="114" r="15" fill="#FFFFFF" opacity="0.95"/>
          <path d="M91 104 C86 111 85 117 91 120 C97 117 96 111 91 104 Z" fill="#4A7A90"/>
        </g>`;
    } else if (type === 'sauce') {
      body = `
        <g filter="url(#stickerRim)">
          <rect x="86" y="20" width="32" height="18" rx="6" fill="url(#capRed)"/>
          <path d="M88 38 H116 L120 62 H84 Z" fill="url(#neckGold)"/>
          <path d="M84 62 H120 C134 78 142 92 142 112 V166 C142 174 135 180 126 180 H78 C69 180 62 174 62 166 V112 C62 92 70 78 84 62 Z" fill="url(#glassSoy)"/>
          <path d="M72 96 C72 84 78 74 84 66" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" opacity="0.42" fill="none"/>
          <rect x="70" y="106" width="5" height="54" rx="2.5" fill="#FFFFFF" opacity="0.25"/>
          <rect x="74" y="98" width="56" height="58" rx="10" fill="url(#labelCream)"/>
          <circle cx="102" cy="122" r="14" fill="#92400E" opacity="0.10"/>
          <rect x="84" y="114" width="36" height="6" rx="3" fill="#5C3A21"/>
          <rect x="88" y="126" width="28" height="4.5" rx="2.2" fill="#8C6239"/>
          <rect x="92" y="136" width="20" height="4" rx="2" fill="#B08455"/>
        </g>`;
    } else if (type === 'serum') {
      body = `
        <g filter="url(#stickerRim)">
          <path d="M91 22 C91 14 113 14 113 22 V44 H91 Z" fill="url(#dropperBulb)"/>
          <rect x="83" y="42" width="38" height="15" rx="4" fill="url(#roseGoldCollar)"/>
          <path d="M68 78 C68 64 78 57 102 57 C126 57 136 64 136 78 V164 C136 173 128 180 118 180 H86 C76 180 68 173 68 164 Z" fill="url(#serumBottle)"/>
          <rect x="76" y="72" width="6" height="92" rx="3" fill="#FFFFFF" opacity="0.48"/>
          <rect x="80" y="92" width="44" height="62" rx="8" fill="#FAF8F5" opacity="0.92"/>
          <rect x="88" y="106" width="28" height="5" rx="2.5" fill="#6E4752"/>
          <rect x="91" y="118" width="22" height="4" rx="2" fill="#9E737F" opacity="0.8"/>
          <circle cx="102" cy="137" r="7" fill="#F5ECEE" stroke="#8E5B66" stroke-width="1.5"/>
        </g>`;
    } else {
      body = `
        <g filter="url(#stickerRim)">
          <path d="M122 64 C148 64 158 92 146 124 C136 150 118 166 106 164 C94 162 88 138 92 108 C96 80 104 64 122 64 Z" fill="url(#berryDark)"/>
          <path d="M88 58 C122 58 136 92 120 134 C108 164 92 178 78 178 C64 178 48 162 40 132 C28 90 54 58 88 58 Z" fill="url(#berryMain)"/>
          <ellipse cx="66" cy="96" rx="10" ry="22" transform="rotate(-18 66 96)" fill="#FFFFFF" opacity="0.34"/>
          <circle cx="66" cy="112" r="2.2" fill="#FDE68A" opacity="0.82"/>
          <circle cx="84" cy="102" r="2.2" fill="#FDE68A" opacity="0.82"/>
          <circle cx="100" cy="116" r="2.2" fill="#FDE68A" opacity="0.82"/>
          <circle cx="76" cy="132" r="2.2" fill="#FDE68A" opacity="0.82"/>
          <circle cx="92" cy="142" r="2.2" fill="#FDE68A" opacity="0.82"/>
          <circle cx="62" cy="144" r="2.2" fill="#FDE68A" opacity="0.82"/>
          <circle cx="78" cy="158" r="2.2" fill="#FDE68A" opacity="0.82"/>
          <path d="M84 62 C68 44 46 50 44 64 C58 66 72 66 84 62 Z" fill="url(#leafFresh)"/>
          <path d="M84 62 C98 42 122 46 126 60 C110 66 96 66 84 62 Z" fill="url(#leafFresh)"/>
          <path d="M84 64 C76 40 92 28 98 38 C96 48 90 56 84 64 Z" fill="#5B7A5E"/>
        </g>`;
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 204 204" width="204" height="204">
      <defs>
        <filter id="stickerRim" x="-18%" y="-18%" width="136%" height="140%">
          <feMorphology in="SourceAlpha" operator="dilate" radius="6.5" result="dilated"/>
          <feFlood flood-color="#FEFCFB" result="whiteColor"/>
          <feComposite in="whiteColor" in2="dilated" operator="in" result="whiteOutline"/>
          <feDropShadow in="whiteOutline" dx="0" dy="6" stdDeviation="7" flood-color="#1E1B18" flood-opacity="0.12" result="withShadow"/>
          <feMerge>
            <feMergeNode in="withShadow"/>
            <feMergeNode in="whiteOutline"/>
            <feMergeNode in="SourceGraphic"/>
          </feMerge>
        </filter>
        <linearGradient id="milkFront" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#FFFFFF"/>
          <stop offset="100%" stop-color="#F2F0EB"/>
        </linearGradient>
        <linearGradient id="milkSide" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#E5E1D8"/>
          <stop offset="100%" stop-color="#D0C9BC"/>
        </linearGradient>
        <linearGradient id="milkRoof" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#6B98AD"/>
          <stop offset="100%" stop-color="#4A7A90"/>
        </linearGradient>
        <linearGradient id="milkBand" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#4A7A90"/>
          <stop offset="100%" stop-color="#5E8FA6"/>
        </linearGradient>
        <linearGradient id="capRed" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#B84A4A"/>
          <stop offset="100%" stop-color="#8F3434"/>
        </linearGradient>
        <linearGradient id="neckGold" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#E6CFA8"/>
          <stop offset="50%" stop-color="#C49E6C"/>
          <stop offset="100%" stop-color="#9C7644"/>
        </linearGradient>
        <linearGradient id="glassSoy" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#6E3B1E"/>
          <stop offset="50%" stop-color="#3D1E0D"/>
          <stop offset="100%" stop-color="#241006"/>
        </linearGradient>
        <linearGradient id="labelCream" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#FAF7F0"/>
          <stop offset="100%" stop-color="#EFE9DC"/>
        </linearGradient>
        <linearGradient id="dropperBulb" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#D4A5B0"/>
          <stop offset="100%" stop-color="#B07B88"/>
        </linearGradient>
        <linearGradient id="roseGoldCollar" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#E8D3B3"/>
          <stop offset="50%" stop-color="#C7A57B"/>
          <stop offset="100%" stop-color="#9E7B52"/>
        </linearGradient>
        <linearGradient id="serumBottle" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#C48B98"/>
          <stop offset="50%" stop-color="#9E6270"/>
          <stop offset="100%" stop-color="#6B3B47"/>
        </linearGradient>
        <linearGradient id="berryMain" x1="20%" y1="10%" x2="85%" y2="95%">
          <stop offset="0%" stop-color="#D96B6B"/>
          <stop offset="45%" stop-color="#B84242"/>
          <stop offset="100%" stop-color="#7A2222"/>
        </linearGradient>
        <linearGradient id="berryDark" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#B84242"/>
          <stop offset="100%" stop-color="#7A2222"/>
        </linearGradient>
        <linearGradient id="leafFresh" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#739476"/>
          <stop offset="100%" stop-color="#4E6B51"/>
        </linearGradient>
      </defs>
      ${body}
    </svg>`;
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg.trim());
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
              schemaVersion: 3,
              updatedAt: Date.now(),
              items: customItems.concat(createSampleItems())
            };
            saveStore(initial);
            return initial;
          }
        }
      }
    } catch (e) {}
    const initial = {
      schemaVersion: 3,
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
