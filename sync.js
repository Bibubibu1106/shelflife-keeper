// 赏味志 · 安卓 + iOS 双端无冲突云同步引擎（含物品照片与自定义储物位置同步）
window.ShelfLifeSync = (function () {
  const GIST_FILENAME = 'shelflife_keeper_sync_v1.json';
  const TIMETRACE_FILENAME = 'timetrace_todo_sync_v1.json';
  const TIMETRACE_CACHE_KEY = 'timetrace_todo_store_v1';
  const GITEE_GISTS_API = ['https:/', 'gitee.com', 'api', 'v5', 'gists'].join('/');

  function mergeDeletedItemMaps(mapA, mapB) {
    const out = {};
    const a = (mapA && typeof mapA === 'object') ? mapA : {};
    const b = (mapB && typeof mapB === 'object') ? mapB : {};
    Object.keys(a).forEach((k) => { out[k] = Number(a[k]) || 1; });
    Object.keys(b).forEach((k) => {
      const tb = Number(b[k]) || 1;
      if (!out[k] || tb > out[k]) out[k] = tb;
    });
    return out;
  }

  function mergeItemsById(listA, listB, deletedMap) {
    const del = deletedMap || {};
    const map = new Map();
    (listA || []).forEach((it) => {
      if (!it || !it.id) return;
      if (del[it.id] && del[it.id] >= (Number(it.updatedAt) || 0)) return;
      map.set(it.id, it);
    });
    (listB || []).forEach((it) => {
      if (!it || !it.id) return;
      if (del[it.id] && del[it.id] >= (Number(it.updatedAt) || 0)) return;
      const cur = map.get(it.id);
      if (!cur || (Number(it.updatedAt) || 0) >= (Number(cur.updatedAt) || 0)) {
        map.set(it.id, it);
      }
    });
    return Array.from(map.values()).sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
  }

  function mergeStores(localStore, remoteStore) {
    const lTime = Number((localStore || {}).storageConfigUpdatedAt) || 0;
    const rTime = Number((remoteStore || {}).storageConfigUpdatedAt) || 0;
    const newerCfgStore = lTime >= rTime ? (localStore || {}) : (remoteStore || {});
    const disabledStorageIds = newerCfgStore.disabledStorageIds || [];
    const deletedPresetIds = newerCfgStore.deletedPresetIds || [];
    const presetCustomIcons = Object.assign(
      {},
      (remoteStore && remoteStore.presetCustomIcons) || {},
      (localStore && localStore.presetCustomIcons) || {},
      newerCfgStore.presetCustomIcons || {}
    );

    const barcodeMemory = Object.assign(
      {},
      (remoteStore && remoteStore.barcodeMemory) || {},
      (localStore && localStore.barcodeMemory) || {}
    );

    const deletedItemIds = mergeDeletedItemMaps(
      localStore && localStore.deletedItemIds,
      remoteStore && remoteStore.deletedItemIds
    );

    const lAlert = (localStore && localStore.alertConfig) || {};
    const rAlert = (remoteStore && remoteStore.alertConfig) || {};
    const newerAlert = (Number(lAlert.updatedAt) || 0) >= (Number(rAlert.updatedAt) || 0) ? lAlert : rAlert;
    const alertConfig = {
      shelfDays: Number(newerAlert.shelfDays) > 0 ? Number(newerAlert.shelfDays) : 7,
      todoDays: Number(newerAlert.todoDays) > 0 ? Number(newerAlert.todoDays) : 3,
      updatedAt: Math.max(Number(lAlert.updatedAt) || 0, Number(rAlert.updatedAt) || 0)
    };

    return {
      schemaVersion: 4,
      updatedAt: Date.now(),
      storageConfigUpdatedAt: Math.max(lTime, rTime),
      disabledStorageIds: Array.isArray(disabledStorageIds) ? disabledStorageIds : [],
      deletedPresetIds: Array.isArray(deletedPresetIds) ? deletedPresetIds : [],
      presetCustomIcons,
      barcodeMemory,
      deletedItemIds,
      alertConfig,
      customStorages: mergeItemsById(
        (localStore && localStore.customStorages) || [],
        (remoteStore && remoteStore.customStorages) || []
      ),
      items: mergeItemsById(
        (localStore && localStore.items) || [],
        (remoteStore && remoteStore.items) || [],
        deletedItemIds
      )
    };
  }

  function encodePairCode(cfg) {
    const payload = JSON.stringify({
      m: cfg.syncMode || 'gitee',
      t: cfg.giteeToken || '',
      g: cfg.gistId || '',
      u: cfg.serverUrl || '',
      k: cfg.serverToken || ''
    });
    return 'SL1-' + btoa(unescape(encodeURIComponent(payload)));
  }

  function decodePairCode(code) {
    const clean = (code || '').trim();
    if (!clean.startsWith('SL1-') && !clean.startsWith('TT1-')) {
      throw new Error('配对码格式不正确（需以 SL1- 或 TT1- 开头）');
    }
    const obj = JSON.parse(decodeURIComponent(escape(atob(clean.slice(4)))));
    return {
      syncMode: obj.m || 'gitee',
      giteeToken: obj.t || '',
      gistId: obj.g || '',
      serverUrl: obj.u || '',
      serverToken: obj.k || ''
    };
  }

  async function createGiteeVault(token, initialStore) {
    const cleanToken = (token || '').trim();
    if (!cleanToken) throw new Error('请先填写 Gitee 私人令牌');
    const res = await fetch(GITEE_GISTS_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json;charset=UTF-8' },
      body: JSON.stringify({
        access_token: cleanToken,
        description: '赏味志 (ShelfLife Keeper) 安卓+iOS双端云同步库 (请勿手动删除)',
        public: false,
        files: { [GIST_FILENAME]: { content: JSON.stringify(initialStore, null, 2) } }
      })
    });
    if (!res.ok) {
      throw new Error('创建云端同步库失败 (' + res.status + ')，请检查令牌是否勾选 gists 权限');
    }
    const data = await res.json();
    return data.id;
  }

  async function syncGitee(cfg, localStore) {
    const token = (cfg.giteeToken || '').trim();
    const gistId = (cfg.gistId || '').trim();
    if (!token || !gistId) {
      throw new Error('请先填写 Gitee 令牌与同步库 ID，或点击「创建云端库」');
    }

    const getUrl = GITEE_GISTS_API + '/' + encodeURIComponent(gistId) + '?access_token=' + encodeURIComponent(token) + '&_t=' + Date.now();
    const getRes = await fetch(getUrl);
    if (!getRes.ok) {
      throw new Error('读取云端失败 (' + getRes.status + ')，请检查网络或令牌');
    }
    const gistObj = await getRes.json();
    let remoteStore = { items: [], customStorages: [], disabledStorageIds: [] };
    if (gistObj.files && gistObj.files[GIST_FILENAME] && gistObj.files[GIST_FILENAME].content) {
      try {
        remoteStore = JSON.parse(gistObj.files[GIST_FILENAME].content);
      } catch (e) {}
    }

    const merged = mergeStores(localStore, remoteStore);
    const cmpA = JSON.stringify(Object.assign({}, merged, { updatedAt: 0 }));
    const cmpB = JSON.stringify(Object.assign({}, mergeStores(remoteStore, remoteStore), { updatedAt: 0 }));
    if (cmpA !== cmpB || !(gistObj.files && gistObj.files[GIST_FILENAME])) {
      const patchRes = await fetch(GITEE_GISTS_API + '/' + encodeURIComponent(gistId), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json;charset=UTF-8' },
        body: JSON.stringify({
          access_token: token,
          files: { [GIST_FILENAME]: { content: JSON.stringify(merged) } }
        })
      });
      if (!patchRes.ok) {
        throw new Error('回写云端失败 (' + patchRes.status + ')');
      }
    }
    return merged;
  }

  async function syncCustomServer(cfg, localStore) {
    let base = (cfg.serverUrl || '').trim().replace(/\/+$/, '');
    if (!base) throw new Error('请填写私有云服务器地址');
    const endpoint = base.endsWith('/api/sync') ? base : base + '/api/sync';
    const headers = { 'Content-Type': 'application/json' };
    if (cfg.serverToken) headers['Authorization'] = 'Bearer ' + cfg.serverToken.trim();

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(localStore)
    });
    if (!res.ok) throw new Error('私有云同步失败 (' + res.status + ')');
    const remoteStore = await res.json();
    return mergeStores(localStore, remoteStore);
  }

  function defaultTimeTraceCategories() {
    const t = 1700000000002;
    return [
      { id: 'cat_work', name: '工作', color: '#3b82f6', updatedAt: t, deletedAt: null },
      { id: 'cat_life', name: '生活', color: '#10b981', updatedAt: t, deletedAt: null },
      { id: 'cat_shop', name: '购物', color: '#f59e0b', updatedAt: t, deletedAt: null },
      { id: 'cat_idea', name: '灵感', color: '#ec4899', updatedAt: t, deletedAt: null }
    ];
  }

  // 一键将用完/丢弃的物品写入「时光待办」的【待办清单 · 购物分类】
  async function addShoppingTaskToTimeTrace(cfg, itemMeta) {
    const cleanName = String((itemMeta && itemMeta.name) || '').trim() || '未命名物品';
    const locName = String((itemMeta && itemMeta.locName) || '').trim();
    const taskTitle = '采购：' + cleanName;
    const now = Date.now();
    const newTask = {
      id: 't_sl_shop_' + now + '_' + Math.random().toString(36).slice(2, 7),
      title: taskTitle,
      note: '来自「赏味志」用完补货提醒' + (locName ? ('（原存放位置：' + locName + '）') : ''),
      completeNote: '',
      categoryId: 'cat_shop',
      taskKind: 'list',
      starred: false,
      dueDate: null,
      dueTime: null,
      createdAt: now,
      completedAt: null,
      expiredAt: null,
      updatedAt: now,
      deletedAt: null
    };

    // 1. 若同域下存在时光待办本地存储，同步写入一份
    let updatedLocal = false;
    try {
      const rawLocal = localStorage.getItem(TIMETRACE_CACHE_KEY);
      if (rawLocal) {
        const parsedLocal = JSON.parse(rawLocal);
        if (parsedLocal && Array.isArray(parsedLocal.tasks)) {
          const dup = parsedLocal.tasks.find((t) => t && !t.deletedAt && !t.completedAt && !t.expiredAt && t.title === taskTitle);
          if (!dup) {
            parsedLocal.tasks.unshift(newTask);
            parsedLocal.updatedAt = now;
            localStorage.setItem(TIMETRACE_CACHE_KEY, JSON.stringify(parsedLocal));
          }
          updatedLocal = true;
        }
      }
    } catch (e) {}

    // 2. 写入共用的 Gitee Gist 云端同步库中的 timetrace_todo_sync_v1.json（独立文件，与赏味志互不覆盖）
    const token = (cfg && cfg.giteeToken || '').trim();
    let targetGistId = (cfg && cfg.gistId || '').trim();
    if (!token) {
      if (updatedLocal) return { ok: true, mode: 'local', title: taskTitle };
      throw new Error('请先在「设置」中粘贴时光待办 TT1-... 配对码开启云端互通');
    }

    let remoteTodoStore = null;
    if (targetGistId) {
      const gRes = await fetch(GITEE_GISTS_API + '/' + encodeURIComponent(targetGistId) + '?access_token=' + encodeURIComponent(token) + '&_t=' + Date.now());
      if (gRes.ok) {
        const gObj = await gRes.json();
        if (gObj.files && gObj.files[TIMETRACE_FILENAME] && gObj.files[TIMETRACE_FILENAME].content) {
          try { remoteTodoStore = JSON.parse(gObj.files[TIMETRACE_FILENAME].content); } catch (e) {}
        }
      }
    }

    // 若当前 Gist 中还没有 timetrace_todo_sync_v1.json，顺带检查同令牌下是否另有时光待办 Gist
    if (!remoteTodoStore) {
      try {
        const listRes = await fetch(GITEE_GISTS_API + '?access_token=' + encodeURIComponent(token) + '&per_page=15&_t=' + Date.now());
        if (listRes.ok) {
          const gists = await listRes.json();
          if (Array.isArray(gists)) {
            const found = gists.find((g) => g && g.files && g.files[TIMETRACE_FILENAME]);
            if (found && found.id) {
              targetGistId = found.id;
              const dRes = await fetch(GITEE_GISTS_API + '/' + encodeURIComponent(found.id) + '?access_token=' + encodeURIComponent(token) + '&_t=' + Date.now());
              if (dRes.ok) {
                const dObj = await dRes.json();
                if (dObj.files && dObj.files[TIMETRACE_FILENAME] && dObj.files[TIMETRACE_FILENAME].content) {
                  try { remoteTodoStore = JSON.parse(dObj.files[TIMETRACE_FILENAME].content); } catch (e) {}
                }
              }
            }
          }
        }
      } catch (e) {}
    }

    if (!targetGistId) {
      throw new Error('尚未绑定云端同步库 ID，请先在设置中粘贴配对码或创建云端库');
    }

    if (!remoteTodoStore || !Array.isArray(remoteTodoStore.tasks)) {
      remoteTodoStore = {
        schemaVersion: 1,
        updatedAt: now,
        categories: defaultTimeTraceCategories(),
        tasks: []
      };
    }

    const existingOpen = remoteTodoStore.tasks.find(
      (t) => t && !t.deletedAt && !t.completedAt && !t.expiredAt && (t.title === taskTitle || t.title === cleanName)
    );
    if (!existingOpen) {
      remoteTodoStore.tasks.unshift(newTask);
    } else {
      existingOpen.updatedAt = now;
    }
    remoteTodoStore.updatedAt = now;

    const patchRes = await fetch(GITEE_GISTS_API + '/' + encodeURIComponent(targetGistId), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json;charset=UTF-8' },
      body: JSON.stringify({
        access_token: token,
        files: { [TIMETRACE_FILENAME]: { content: JSON.stringify(remoteTodoStore) } }
      })
    });
    if (!patchRes.ok) {
      throw new Error('同步至时光待办云端失败 (' + patchRes.status + ')');
    }
    return { ok: true, mode: 'cloud', title: taskTitle, duplicate: Boolean(existingOpen) };
  }

  return {
    mergeStores,
    encodePairCode,
    decodePairCode,
    createGiteeVault,
    syncGitee,
    syncCustomServer,
    addShoppingTaskToTimeTrace
  };
})();
