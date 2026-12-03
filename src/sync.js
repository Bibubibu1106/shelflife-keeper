// 赏味志 · 安卓 + iOS 双端无冲突云同步引擎（含物品照片与自定义储物位置同步）
window.ShelfLifeSync = (function () {
  const GIST_FILENAME = 'shelflife_keeper_sync_v1.json';
  const GITEE_GISTS_API = ['https:/', 'gitee.com', 'api', 'v5', 'gists'].join('/');

  function mergeItemsById(listA, listB) {
    const map = new Map();
    (listA || []).forEach((it) => {
      if (it && it.id) map.set(it.id, it);
    });
    (listB || []).forEach((it) => {
      if (!it || !it.id) return;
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

    return {
      schemaVersion: 4,
      updatedAt: Date.now(),
      storageConfigUpdatedAt: Math.max(lTime, rTime),
      disabledStorageIds: Array.isArray(disabledStorageIds) ? disabledStorageIds : [],
      deletedPresetIds: Array.isArray(deletedPresetIds) ? deletedPresetIds : [],
      presetCustomIcons,
      barcodeMemory,
      customStorages: mergeItemsById(
        (localStore && localStore.customStorages) || [],
        (remoteStore && remoteStore.customStorages) || []
      ),
      items: mergeItemsById((localStore && localStore.items) || [], (remoteStore && remoteStore.items) || [])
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
