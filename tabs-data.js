(function () {
  const POSITIVE_DEVICE_MATCHERS = ["iphone", "ios", "phone", "mobile"];
  const DESKTOP_DEVICE_MATCHERS = ["mac", "macbook", "windows", "linux", "desktop", "pc", "chromebook"];
  const TABS_CACHE_KEY = "iphoneTabsCache";
  const TABS_CACHE_MAX_AGE_MS = 15 * 60 * 1000;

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
    await setStorageValue(TABS_CACHE_KEY, {
      tabs,
      updatedAt: Date.now()
    });
  }

  globalThis.IphoneTabsData = {
    getDevices,
    extractIphoneTabs,
    formatDeviceNames,
    getCachedTabs,
    isTabsCacheFresh,
    saveCachedTabs
  };
})();
