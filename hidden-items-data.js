(function () {
  const HIDDEN_SYNCED_ITEMS_KEY = "hiddenSyncedItems";
  const HIDDEN_BOOKMARK_ITEMS_KEY = "hiddenBookmarkItems";
  const SELECTED_SOURCE_KEY = "selectedGallerySource";

  async function getSelectedSource() {
    return getStorageValue(SELECTED_SOURCE_KEY);
  }

  async function saveSelectedSource(sourceKey) {
    await setStorageValue(SELECTED_SOURCE_KEY, sourceKey);
  }

  async function getHiddenSyncedItems() {
    const items = await getStorageValue(HIDDEN_SYNCED_ITEMS_KEY);
    return Array.isArray(items) ? items : [];
  }

  async function saveHiddenSyncedItems(items) {
    await setStorageValue(HIDDEN_SYNCED_ITEMS_KEY, Array.isArray(items) ? items : []);
  }

  async function hideSyncedItem(item) {
    const items = await getHiddenSyncedItems();
    const nextItems = dedupeByKey(
      [
        {
          ...item,
          hiddenAt: Date.now(),
          hiddenKind: "synced"
        },
        ...items
      ],
      "previewId"
    );

    await saveHiddenSyncedItems(nextItems);
  }

  async function restoreHiddenSyncedItem(previewId) {
    const items = await getHiddenSyncedItems();
    await saveHiddenSyncedItems(items.filter((item) => item.previewId !== previewId));
  }

  async function deleteHiddenSyncedItem(previewId, sourceKey) {
    const items = await getHiddenSyncedItems();
    await saveHiddenSyncedItems(items.filter((item) => item.previewId !== previewId));

    if (sourceKey) {
      const cache = await IphoneTabsData.getSyncedSourceCache(sourceKey);

      if (cache && Array.isArray(cache.tabs)) {
        const nextTabs = cache.tabs.filter((tab) => tab.previewId !== previewId);
        await IphoneTabsData.saveSyncedSourceCache(sourceKey, nextTabs);
      }
    }
  }

  async function getHiddenBookmarkItems() {
    const items = await getStorageValue(HIDDEN_BOOKMARK_ITEMS_KEY);
    return Array.isArray(items) ? items : [];
  }

  async function saveHiddenBookmarkItems(items) {
    await setStorageValue(HIDDEN_BOOKMARK_ITEMS_KEY, Array.isArray(items) ? items : []);
  }

  async function hideBookmarkItem(item) {
    const items = await getHiddenBookmarkItems();
    const nextItems = dedupeByKey(
      [
        {
          ...item,
          hiddenAt: Date.now(),
          hiddenKind: "bookmark"
        },
        ...items
      ],
      "bookmarkId"
    );

    await saveHiddenBookmarkItems(nextItems);
  }

  async function restoreHiddenBookmarkItem(bookmarkId) {
    const items = await getHiddenBookmarkItems();
    await saveHiddenBookmarkItems(items.filter((item) => item.bookmarkId !== bookmarkId));
  }

  async function deleteHiddenBookmarkItem(bookmarkId) {
    const items = await getHiddenBookmarkItems();
    await saveHiddenBookmarkItems(items.filter((item) => item.bookmarkId !== bookmarkId));
  }

  async function getCombinedHiddenItems() {
    const [hiddenSyncedItems, hiddenBookmarkItems] = await Promise.all([
      getHiddenSyncedItems(),
      getHiddenBookmarkItems()
    ]);

    return {
      hiddenBookmarks: hiddenBookmarkItems.slice().sort(sortByHiddenAt),
      hiddenSyncedTabs: hiddenSyncedItems.slice().sort(sortByHiddenAt)
    };
  }

  function sortByHiddenAt(left, right) {
    return (right.hiddenAt || 0) - (left.hiddenAt || 0);
  }

  function dedupeByKey(items, key) {
    const seen = new Map();

    items.forEach((item) => {
      if (!item || !item[key]) {
        return;
      }

      if (!seen.has(item[key])) {
        seen.set(item[key], item);
      }
    });

    return Array.from(seen.values());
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

  globalThis.HiddenItemsData = {
    deleteHiddenBookmarkItem,
    deleteHiddenSyncedItem,
    getCombinedHiddenItems,
    getHiddenBookmarkItems,
    getHiddenSyncedItems,
    getSelectedSource,
    hideBookmarkItem,
    hideSyncedItem,
    restoreHiddenBookmarkItem,
    restoreHiddenSyncedItem,
    saveSelectedSource
  };
})();
