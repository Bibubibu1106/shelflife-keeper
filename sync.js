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

  function mergePresetMetaMaps(mapA, mapB, restoredAt) {
    const out = {};
    const a = (mapA && typeof mapA === 'object') ? mapA : {};
    const b = (mapB && typeof mapB === 'object') ? mapB : {};
    const keys = new Set(Object.keys(a).concat(Object.keys(b)));
    keys.forEach((k) => {
      const va = a[k];
      const vb = b[k];
      const ta = (va && typeof va === 'object') ? (Number(va.updatedAt) || 1) : 0;
      const tb = (vb && typeof vb === 'object') ? (Number(vb.updatedAt) || 1) : 0;
      const winner = ta >= tb ? va : vb;
      const winTime = Math.max(ta, tb);
      if (winner && typeof winner === 'object' && winTime > (restoredAt || 0)) {
        out[k] = Object.assign({}, winner, { updatedAt: winTime });
      }
    });
    return out;
  }

  function extractDeletedPresetMap(storeObj) {
    const out = {};
    if (!storeObj || typeof storeObj !== 'object') return out;
    const baseTs = Number(storeObj.storageConfigUpdatedAt) || 1;
    if (Array.isArray(storeObj.deletedPresetIds)) {
      storeObj.deletedPresetIds.forEach((id) => {
        if (id) out[id] = baseTs;
      });
    }
    if (storeObj.deletedPresetMap && typeof storeObj.deletedPresetMap === 'object') {
      Object.keys(storeObj.deletedPresetMap).forEach((id) => {
        const ts = Number(storeObj.deletedPresetMap[id]) || baseTs;
        if (!out[id] || ts > out[id]) out[id] = ts;
      });
    }
    return out;
  }

  function mergeStores(localStore, remoteStore) {
    const lTime = Number((localStore || {}).storageConfigUpdatedAt) || 0;
    const rTime = Number((remoteStore || {}).storageConfigUpdatedAt) || 0;
    const newerCfgStore = lTime >= rTime ? (localStore || {}) : (remoteStore || {});
    const olderCfgStore = lTime >= rTime ? (remoteStore || {}) : (localStore || {});

    const presetRestoredAt = Math.max(
      Number((localStore || {}).presetRestoredAt) || 0,
      Number((remoteStore || {}).presetRestoredAt) || 0
    );

    const rawDeletedPresetMap = mergeDeletedItemMaps(
      extractDeletedPresetMap(localStore),
      extractDeletedPresetMap(remoteStore)
    );
    const deletedPresetMap = {};
    Object.keys(rawDeletedPresetMap).forEach((id) => {
      if (rawDeletedPresetMap[id] > presetRestoredAt) {
        deletedPresetMap[id] = rawDeletedPresetMap[id];
      }
    });
    const deletedPresetIds = Object.keys(deletedPresetMap);

    const disabledStorageIds = newerCfgStore.disabledStorageIds || [];
    const storageOrder = (Array.isArray(newerCfgStore.storageOrder) && newerCfgStore.storageOrder.length > 0)
      ? newerCfgStore.storageOrder
      : (olderCfgStore.storageOrder || []);

    const presetCustomMeta = mergePresetMetaMaps(
      localStore && localStore.presetCustomMeta,
      remoteStore && remoteStore.presetCustomMeta,
      presetRestoredAt
    );

    const presetCustomIcons = Object.assign(
      {},
      olderCfgStore.presetCustomIcons || {},
      newerCfgStore.presetCustomIcons || {}
    );
    Object.keys(presetCustomMeta).forEach((locId) => {
      if (presetCustomMeta[locId] && presetCustomMeta[locId].customIconDataUrl !== undefined) {
        if (presetCustomMeta[locId].customIconDataUrl) {
          presetCustomIcons[locId] = presetCustomMeta[locId].customIconDataUrl;
        } else {
          delete presetCustomIcons[locId];
        }
      }
    });

    const barcodeMemory = Object.assign(
      {},
      (remoteStore && remoteStore.barcodeMemory) || {},
      (localStore && localStore.barcodeMemory) || {}
    );

    const deletedItemIds = mergeDeletedItemMaps(
      localStore && localStore.deletedItemIds,
      remoteStore && remoteStore.deletedItemIds
    );
    const deletedStorageIds = mergeDeletedItemMaps(
      localStore && localStore.deletedStorageIds,
      remoteStore && remoteStore.deletedStorageIds
    );

    const lAlert = (localStore && localStore.alertConfig) || {};
    const rAlert = (remoteStore && remoteStore.alertConfig) || {};
    const newerAlert = (Number(lAlert.updatedAt) || 0) >= (Number(rAlert.updatedAt) || 0) ? lAlert : rAlert;
    const alertConfig = {
      shelfDays: Number(newerAlert.shelfDays) > 0 ? Number(newerAlert.shelfDays) : 7,
      todoDays: Number(newerAlert.todoDays) > 0 ? Number(newerAlert.todoDays) : 3,
      updatedAt: Math.max(Number(lAlert.updatedAt) || 0, Number(rAlert.updatedAt) || 0)
    };

    const newerTime = Math.max(lTime, rTime);
    const hasAuthoritativeSnapshot = Array.isArray(newerCfgStore.storageSnapshot) && newerCfgStore.storageSnapshot.length > 0;
    const rawSnapshot = hasAuthoritativeSnapshot
      ? newerCfgStore.storageSnapshot
      : (Array.isArray(olderCfgStore.storageSnapshot) ? olderCfgStore.storageSnapshot : []);

    // 若最新配置端已有完整权威快照 (storageSnapshot)，则不在该快照中的预设位置或旧自定义位置均视为已被删除
    if (hasAuthoritativeSnapshot) {
      const snapIdSet = new Set(rawSnapshot.map((x) => x && x.id).filter(Boolean));
      ['fridge_cold', 'fridge_freeze', 'fridge_fresh', 'cabinet_room', 'cabinet_kitchen', 'cabinet_dark', 'care_vanity', 'care_med', 'care_bath'].forEach((pid) => {
        if (!snapIdSet.has(pid)) {
          deletedPresetMap[pid] = Math.max(deletedPresetMap[pid] || 0, newerTime || Date.now());
        }
      });
      ((olderCfgStore && olderCfgStore.customStorages) || []).forEach((cs) => {
        if (cs && cs.id && !snapIdSet.has(cs.id) && (Number(cs.updatedAt) || 0) <= newerTime) {
          deletedStorageIds[cs.id] = Math.max(deletedStorageIds[cs.id] || 0, newerTime || Date.now());
        }
      });
    }
    const finalDeletedPresetIds = Object.keys(deletedPresetMap);

    const mergedCustomStorages = mergeItemsById(
      (localStore && localStore.customStorages) || [],
      (remoteStore && remoteStore.customStorages) || [],
      deletedStorageIds
    );

    // 过滤并更新权威储物位置快照列表 (storageSnapshot)，确保被删位置绝不残留、改名与排序在多手机间 100% 一致
    const deletedPresetSet = new Set(finalDeletedPresetIds);
    const snapshotIds = new Set();
    const storageSnapshot = [];
    (rawSnapshot || []).forEach((loc) => {
      if (!loc || !loc.id || snapshotIds.has(loc.id)) return;
      if (deletedPresetSet.has(loc.id)) return;
      if (deletedStorageIds[loc.id] && deletedStorageIds[loc.id] >= (Number(loc.updatedAt) || 0)) return;
      snapshotIds.add(loc.id);
      let mergedLoc = Object.assign({}, loc);
      if (presetCustomMeta[loc.id]) {
        const m = presetCustomMeta[loc.id];
        mergedLoc.name = m.name || mergedLoc.name;
        mergedLoc.shortName = m.shortName || mergedLoc.shortName;
        if (m.tempHint !== undefined) mergedLoc.tempHint = m.tempHint;
        if (m.iconType) mergedLoc.iconType = m.iconType;
        if (m.customIconDataUrl !== undefined) mergedLoc.customIconDataUrl = m.customIconDataUrl;
      }
      const cMatch = mergedCustomStorages.find((c) => c && c.id === loc.id);
      if (cMatch) {
        mergedLoc = Object.assign({}, mergedLoc, cMatch);
      }
      storageSnapshot.push(mergedLoc);
    });
    mergedCustomStorages.forEach((c) => {
      if (c && c.id && !snapshotIds.has(c.id)) {
        if (!hasAuthoritativeSnapshot || (Number(c.updatedAt) || 0) > newerTime) {
          snapshotIds.add(c.id);
          storageSnapshot.push(c);
        }
      }
    });

    return {
      schemaVersion: 4,
      updatedAt: Date.now(),
      storageConfigUpdatedAt: Math.max(lTime, rTime, presetRestoredAt),
      presetRestoredAt,
      disabledStorageIds: Array.isArray(disabledStorageIds) ? disabledStorageIds : [],
      deletedPresetIds: finalDeletedPresetIds,
      deletedPresetMap,
      storageOrder: storageSnapshot.length > 0 ? storageSnapshot.map((s) => s.id) : (Array.isArray(storageOrder) ? storageOrder : []),
      storageSnapshot,
      deletedStorageIds,
      presetCustomIcons,
      presetCustomMeta,
      barcodeMemory,
      deletedItemIds,
      alertConfig,
      customStorages: mergedCustomStorages,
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

    // 读取网络请求期间本机可能最新发生的储物位置或物品修改，绝不用旧快照覆盖本机刚执行的操作
    let freshestLocal = localStore;
    if (window.ShelfLifeStore && typeof window.ShelfLifeStore.loadStore === 'function') {
      try {
        freshestLocal = mergeStores(localStore, window.ShelfLifeStore.loadStore());
      } catch (e) {}
    }

    const merged = mergeStores(freshestLocal, remoteStore);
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

  return {
    mergeStores,
    encodePairCode,
    decodePairCode,
    createGiteeVault,
    syncGitee,
    syncCustomServer
  };
})();
