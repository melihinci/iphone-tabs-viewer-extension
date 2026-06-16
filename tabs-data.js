(function () {
  const POSITIVE_DEVICE_MATCHERS = ["iphone", "ios", "phone", "mobile"];
  const DESKTOP_DEVICE_MATCHERS = ["mac", "macbook", "windows", "linux", "desktop", "pc", "chromebook"];
  const TABS_CACHE_KEY = "iphoneTabsCache";
  const SYNCED_SOURCE_CACHES_KEY = "syncedSourceCaches";
  const TABS_CACHE_MAX_AGE_MS = 15 * 60 * 1000;
  const HIDDEN_PREVIEWS_KEY = "hiddenPreviewsState";
  const SOURCE_CONFIG = {
    iphone: {
      label: "iPhone",
      matchers: ["iphone", "ios", "phone"]
    },
    windows: {
      label: "Windows PC",
      matchers: ["windows", "pc"]
    },
    tablet: {
      label: "Tablet",
      matchers: ["ipad", "tablet", "galaxy tab", "tab s", "surface"]
    }
  };

  function getDevices() {
    return new Promise((resolve, reject) => {
      if (
        typeof chrome === "undefined" ||
        !chrome.sessions ||
        typeof chrome.sessions.getDevices !== "function"
      ) {
        reject(
          new Error(
            "This page must be opened from the installed extension in Chrome, not by opening the HTML file directly."
          )
        );
        return;
      }

      chrome.sessions.getDevices((devices) => {
        const error = chrome.runtime.lastError;

        if (error) {
          reject(new Error(error.message));
          return;
        }

        resolve(Array.isArray(devices) ? devices : []);
      });
    });
  }

  function getStorageValue(key) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.get(key, (result) => {
        const error = chrome.runtime.lastError;

        if (error) {
          reject(new Error(error.message));
          return;
        }

        resolve(result ? result[key] : undefined);
      });
    });
  }

  function setStorageValue(key, value) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.set({ [key]: value }, () => {
        const error = chrome.runtime.lastError;

        if (error) {
          reject(new Error(error.message));
          return;
        }

        resolve();
      });
    });
  }

  function normalizeDeviceName(deviceName) {
    return (deviceName || "").trim().toLowerCase();
  }

  function hasMatcher(deviceName, matchers) {
    const normalizedName = normalizeDeviceName(deviceName);

    return matchers.some((matcher) => normalizedName.includes(matcher));
  }

  function isIphoneDevice(deviceName) {
    if (!deviceName) {
      return false;
    }

    return hasMatcher(deviceName, POSITIVE_DEVICE_MATCHERS);
  }

  function isLikelyDesktopDevice(deviceName) {
    if (!deviceName) {
      return false;
    }

    return hasMatcher(deviceName, DESKTOP_DEVICE_MATCHERS);
  }

  function collectTabsFromSession(session) {
    if (session.tab && session.tab.url) {
      return [session.tab];
    }

    if (session.window && Array.isArray(session.window.tabs)) {
      return session.window.tabs.filter((tab) => tab && tab.url);
    }

    return [];
  }

  function selectCandidateDevices(devices) {
    const exactMatches = devices.filter((device) => isIphoneDevice(device.deviceName));

    if (exactMatches.length > 0) {
      return exactMatches;
    }

    const nonDesktopDevices = devices.filter((device) => !isLikelyDesktopDevice(device.deviceName));

    if (nonDesktopDevices.length === 1) {
      return nonDesktopDevices;
    }

    return [];
  }

  function extractIphoneTabs(devices) {
    const seenUrls = new Set();
    const tabs = [];
    const candidateDevices = selectCandidateDevices(devices);

    candidateDevices.forEach((device) => {
      const sessions = Array.isArray(device.sessions) ? device.sessions : [];

      sessions.forEach((session) => {
        collectTabsFromSession(session).forEach((tab) => {
          if (seenUrls.has(tab.url)) {
            return;
          }

          seenUrls.add(tab.url);
          tabs.push({
            title: tab.title || "Untitled tab",
            url: tab.url,
            deviceName: device.deviceName || "iPhone"
          });
        });
      });
    });

    return {
      tabs,
      candidateDevices
    };
  }

  function extractSourceTabs(devices, sourceKey) {
    const sourceConfig = SOURCE_CONFIG[sourceKey];
    const candidateDevices = selectSourceDevices(devices, sourceKey);
    const seenPreviewIds = new Set();
    const tabs = [];

    candidateDevices.forEach((device) => {
      const sessions = Array.isArray(device.sessions) ? device.sessions : [];

      sessions.forEach((session) => {
        collectTabsFromSession(session).forEach((tab, index) => {
          const normalizedTab = {
            title: tab.title || "Untitled tab",
            url: tab.url,
            deviceName: device.deviceName || sourceConfig.label,
            source: sourceKey,
            sourceLabel: sourceConfig.label,
            syncState: "active"
          };
          const previewId = buildPreviewId(normalizedTab, index);

          if (seenPreviewIds.has(previewId)) {
            return;
          }

          seenPreviewIds.add(previewId);
          tabs.push({
            ...normalizedTab,
            previewId
          });
        });
      });
    });

    return {
      tabs,
      candidateDevices
    };
  }

  function selectSourceDevices(devices, sourceKey) {
    const sourceConfig = SOURCE_CONFIG[sourceKey];

    if (!sourceConfig) {
      return [];
    }

    return (Array.isArray(devices) ? devices : []).filter((device) => matchesSourceDeviceName(device.deviceName, sourceKey));
  }

  function matchesSourceDeviceName(deviceName, sourceKey) {
    if (!deviceName || !SOURCE_CONFIG[sourceKey]) {
      return false;
    }

    const normalizedName = normalizeDeviceName(deviceName);

    return SOURCE_CONFIG[sourceKey].matchers.some((matcher) => normalizedName.includes(matcher));
  }

  function formatDeviceNames(devices) {
    const deviceNames = devices
      .map((device) => device.deviceName || "Unnamed device")
      .filter(Boolean);

    if (deviceNames.length === 0) {
      return "No synced foreign devices were returned by Chrome.";
    }

    return `Chrome returned these synced devices: ${deviceNames.join(", ")}.`;
  }

  async function getCachedTabs() {
    const cached = await getStorageValue(TABS_CACHE_KEY);

    if (!cached || !Array.isArray(cached.tabs) || typeof cached.updatedAt !== "number") {
      return null;
    }

    return cached;
  }

  function isTabsCacheFresh(cached) {
    if (!cached || typeof cached.updatedAt !== "number") {
      return false;
    }

    return Date.now() - cached.updatedAt < TABS_CACHE_MAX_AGE_MS;
  }

  async function saveCachedTabs(tabs) {
    const distinctTabs = dedupeTabsByPreviewId(tabs);

    await setStorageValue(TABS_CACHE_KEY, {
      tabs: distinctTabs,
      updatedAt: Date.now()
    });
  }

  async function getSyncedSourceCache(sourceKey) {
    const caches = await getStorageValue(SYNCED_SOURCE_CACHES_KEY);
    const sourceCache = caches && typeof caches === "object" ? caches[sourceKey] : null;

    if (!sourceCache || !Array.isArray(sourceCache.tabs) || typeof sourceCache.updatedAt !== "number") {
      return null;
    }

    return sourceCache;
  }

  async function saveSyncedSourceCache(sourceKey, tabs) {
    const caches = await getStorageValue(SYNCED_SOURCE_CACHES_KEY);
    const nextCaches = caches && typeof caches === "object" ? { ...caches } : {};

    nextCaches[sourceKey] = {
      tabs: dedupeTabsByPreviewId(tabs),
      updatedAt: Date.now()
    };

    await setStorageValue(SYNCED_SOURCE_CACHES_KEY, nextCaches);
  }

  async function getHiddenPreviewsState() {
    const state = await getStorageValue(HIDDEN_PREVIEWS_KEY);

    if (!state || typeof state !== "object") {
      return {
        hiddenById: {},
        stack: []
      };
    }

    return {
      hiddenById: state.hiddenById && typeof state.hiddenById === "object" ? state.hiddenById : {},
      stack: Array.isArray(state.stack) ? state.stack : []
    };
  }

  async function saveHiddenPreviewsState(state) {
    await setStorageValue(HIDDEN_PREVIEWS_KEY, {
      hiddenById: state.hiddenById || {},
      stack: Array.isArray(state.stack) ? state.stack : []
    });
  }

  function mergeFreshTabsWithCache(freshTabs, cachedTabs) {
    const mergedTabs = [];
    const currentTimestamp = Date.now();
    const freshDecoratedTabs = decorateTabsForMerge(freshTabs);
    const cachedDecoratedTabs = decorateTabsForMerge(cachedTabs);
    const freshTabMap = new Map();
    const cachedTabMap = new Map();

    freshDecoratedTabs.forEach((tab) => {
      freshTabMap.set(tab.previewId, tab);
    });

    cachedDecoratedTabs.forEach((tab) => {
      if (!cachedTabMap.has(tab.previewId)) {
        cachedTabMap.set(tab.previewId, tab);
      }
    });

    freshDecoratedTabs.forEach((freshTab) => {
      const previewId = freshTab.previewId;
      const cachedTab = cachedTabMap.get(previewId);

      mergedTabs.push({
        ...cachedTab,
        ...freshTab,
        previewId,
        syncState: "active",
        lastSeenAt: currentTimestamp,
        lastSyncedAt: currentTimestamp
      });
    });

    cachedDecoratedTabs.forEach((cachedTab) => {
      const previewId = cachedTab.previewId;

      if (freshTabMap.has(previewId)) {
        return;
      }

      mergedTabs.push({
        ...cachedTab,
        previewId,
        syncState: "stale",
        staleReason: "missing_from_latest_sync",
        lastSyncedAt: currentTimestamp,
        lastSeenAt: cachedTab.lastSeenAt || currentTimestamp
      });
    });

    return dedupeTabsByPreviewId(mergedTabs);
  }

  function decorateTabsForMerge(tabs) {
    if (!Array.isArray(tabs)) {
      return [];
    }

    return tabs.map((tab, index) => ({
      ...tab,
      previewId: buildPreviewId(tab, index)
    }));
  }

  function buildPreviewId(tab, index) {
    const normalizedUrl = normalizePreviewUrl(tab.url);
    const sourcePart = tab.source || "synced";

    if (normalizedUrl) {
      return `${sourcePart}::${normalizedUrl}`;
    }

    if (tab.previewId) {
      return tab.previewId;
    }

    const titlePart = (tab.title || "untitled").trim();
    const devicePart = (tab.deviceName || "iphone").trim();

    return `${devicePart}::${titlePart}::preview-${index}`;
  }

  function normalizePreviewUrl(url) {
    if (!url || typeof url !== "string") {
      return "";
    }

    try {
      const parsed = new URL(url.trim());
      parsed.hash = "";

      return parsed.toString();
    } catch (error) {
      return url.trim();
    }
  }

  function dedupeTabsByPreviewId(tabs) {
    if (!Array.isArray(tabs)) {
      return [];
    }

    const distinctMap = new Map();

    tabs.forEach((tab, index) => {
      const previewId = buildPreviewId(tab, index);
      const existing = distinctMap.get(previewId);

      if (!existing) {
        distinctMap.set(previewId, {
          ...tab,
          previewId
        });
        return;
      }

      if (existing.syncState === "stale" && tab.syncState !== "stale") {
        distinctMap.set(previewId, {
          ...tab,
          previewId
        });
        return;
      }

      if (existing.syncState === "stale" && tab.syncState === "stale") {
        distinctMap.set(previewId, {
          ...existing,
          ...tab,
          previewId
        });
      }
    });

    return Array.from(distinctMap.values());
  }

  globalThis.IphoneTabsData = {
    SOURCE_CONFIG,
    getDevices,
    extractIphoneTabs,
    extractSourceTabs,
    formatDeviceNames,
    getCachedTabs,
    getSyncedSourceCache,
    matchesSourceDeviceName,
    isTabsCacheFresh,
    saveCachedTabs,
    saveSyncedSourceCache,
    getHiddenPreviewsState,
    saveHiddenPreviewsState,
    mergeFreshTabsWithCache,
    buildPreviewId,
    dedupeTabsByPreviewId
  };
})();
