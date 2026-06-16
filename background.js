const thumbnailCache = new Map();
let captureQueue = Promise.resolve();
const THUMBNAIL_CACHE_KEY = "thumbnailCache";
const THUMBNAIL_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const THUMBNAIL_CACHE_MAX_ITEMS = 40;
let thumbnailStorePromise;

chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL("gallery.html") });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== "capture-thumbnail" || !message.url) {
    return false;
  }

  captureThumbnail(message.url)
    .then((thumbnailUrl) => sendResponse({ ok: true, thumbnailUrl }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));

  return true;
});

async function captureThumbnail(url) {
  if (thumbnailCache.has(url)) {
    return thumbnailCache.get(url);
  }

  const cachedThumbnail = await getStoredThumbnail(url);

  if (cachedThumbnail) {
    thumbnailCache.set(url, cachedThumbnail);
    return cachedThumbnail;
  }

  const capturePromise = captureQueue
    .catch(() => undefined)
    .then(() => generateThumbnail(url))
    .then(async (thumbnailUrl) => {
      await saveStoredThumbnail(url, thumbnailUrl);
      return thumbnailUrl;
    })
    .catch((error) => {
      thumbnailCache.delete(url);
      throw error;
    });

  thumbnailCache.set(url, capturePromise);
  captureQueue = capturePromise;

  const thumbnailUrl = await capturePromise;
  thumbnailCache.set(url, thumbnailUrl);

  return thumbnailUrl;
}

async function generateThumbnail(url) {
  let createdWindow;

  try {
    createdWindow = await chrome.windows.create({
      url,
      type: "popup",
      focused: false,
      width: 1280,
      height: 900
    });

    const tab = createdWindow.tabs && createdWindow.tabs[0];

    if (!tab || typeof tab.id !== "number") {
      throw new Error("Chrome could not create a tab for thumbnail capture.");
    }

    await waitForTabLoad(tab.id);
    await delay(1200);

    const dataUrl = await chrome.tabs.captureVisibleTab(createdWindow.id, {
      format: "jpeg",
      quality: 55
    });

    const thumbnailUrl = await resizeThumbnail(dataUrl, 480, 300);

    return thumbnailUrl;
  } finally {
    if (createdWindow && typeof createdWindow.id === "number") {
      try {
        await chrome.windows.remove(createdWindow.id);
      } catch (error) {
        // Ignore cleanup failures so they do not shadow the real capture result.
      }
    }
  }
}

function waitForTabLoad(tabId) {
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(handleUpdate);
      reject(new Error("Timed out while loading a tab thumbnail."));
    }, 20000);

    function handleUpdate(updatedTabId, changeInfo) {
      if (updatedTabId !== tabId || changeInfo.status !== "complete") {
        return;
      }

      clearTimeout(timeoutId);
      chrome.tabs.onUpdated.removeListener(handleUpdate);
      resolve();
    }

    chrome.tabs.onUpdated.addListener(handleUpdate);
  });
}

async function resizeThumbnail(dataUrl, targetWidth, targetHeight) {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  const bitmap = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(targetWidth, targetHeight);
  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("Could not create thumbnail canvas.");
  }

  const scale = Math.max(targetWidth / bitmap.width, targetHeight / bitmap.height);
  const drawWidth = bitmap.width * scale;
  const drawHeight = bitmap.height * scale;
  const offsetX = (targetWidth - drawWidth) / 2;
  const offsetY = (targetHeight - drawHeight) / 2;

  context.fillStyle = "#dbeafe";
  context.fillRect(0, 0, targetWidth, targetHeight);
  context.drawImage(bitmap, offsetX, offsetY, drawWidth, drawHeight);

  const thumbnailBlob = await canvas.convertToBlob({
    type: "image/jpeg",
    quality: 0.58
  });

  const buffer = await thumbnailBlob.arrayBuffer();
  const base64 = bytesToBase64(new Uint8Array(buffer));

  return `data:image/jpeg;base64,${base64}`;
}

function bytesToBase64(bytes) {
  let binary = "";

  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });

  return btoa(binary);
}

function delay(duration) {
  return new Promise((resolve) => setTimeout(resolve, duration));
}

async function getStoredThumbnail(url) {
  const store = await getThumbnailStore();
  const record = store[url];

  if (!record || typeof record.thumbnailUrl !== "string" || typeof record.updatedAt !== "number") {
    return null;
  }

  if (Date.now() - record.updatedAt > THUMBNAIL_CACHE_MAX_AGE_MS) {
    delete store[url];
    await saveThumbnailStore(store);
    return null;
  }

  return record.thumbnailUrl;
}

async function saveStoredThumbnail(url, thumbnailUrl) {
  const store = await getThumbnailStore();

  store[url] = {
    thumbnailUrl,
    updatedAt: Date.now()
  };

  pruneThumbnailStore(store);
  await saveThumbnailStore(store);
}

function pruneThumbnailStore(store) {
  const entries = Object.entries(store);

  if (entries.length <= THUMBNAIL_CACHE_MAX_ITEMS) {
    return;
  }

  entries
    .sort(([, left], [, right]) => (left.updatedAt || 0) - (right.updatedAt || 0))
    .slice(0, entries.length - THUMBNAIL_CACHE_MAX_ITEMS)
    .forEach(([url]) => {
      delete store[url];
      thumbnailCache.delete(url);
    });
}

async function getThumbnailStore() {
  if (!thumbnailStorePromise) {
    thumbnailStorePromise = new Promise((resolve, reject) => {
      chrome.storage.local.get(THUMBNAIL_CACHE_KEY, (result) => {
        const error = chrome.runtime.lastError;

        if (error) {
          reject(new Error(error.message));
          return;
        }

        const store = result && result[THUMBNAIL_CACHE_KEY];
        resolve(store && typeof store === "object" ? store : {});
      });
    });
  }

  return thumbnailStorePromise;
}

async function saveThumbnailStore(store) {
  thumbnailStorePromise = Promise.resolve(store);

  await new Promise((resolve, reject) => {
    chrome.storage.local.set({ [THUMBNAIL_CACHE_KEY]: store }, () => {
      const error = chrome.runtime.lastError;

      if (error) {
        reject(new Error(error.message));
        return;
      }

      resolve();
    });
  });
}
