const undoGalleryButton = document.getElementById("undoGalleryButton");
const refreshGalleryButton = document.getElementById("refreshGalleryButton");
const galleryStatus = document.getElementById("galleryStatus");
const emptyState = document.getElementById("emptyState");
const emptyMessage = document.getElementById("emptyMessage");
const gridSection = document.getElementById("gridSection");
const tabsGrid = document.getElementById("tabsGrid");
const scrollSentinel = document.getElementById("scrollSentinel");
const debugFreshCount = document.getElementById("debugFreshCount");
const debugCachedCount = document.getElementById("debugCachedCount");
const debugStaleCount = document.getElementById("debugStaleCount");
const debugLastFetchTime = document.getElementById("debugLastFetchTime");
const debugDeviceNames = document.getElementById("debugDeviceNames");
const debugSearchInput = document.getElementById("debugSearchInput");
const debugSearchButton = document.getElementById("debugSearchButton");
const debugSearchResult = document.getElementById("debugSearchResult");

const RENDER_BATCH_SIZE = 36;

let allTabs = [];
let removedTabsStack = [];
let renderedCount = 0;
let loadMoreObserver;
let hiddenPreviewState = {
  hiddenById: {},
  stack: []
};
let lastFreshTabs = [];
const thumbnailMemoryCache = new Map();

function setGalleryState(state, message) {
  galleryStatus.textContent = message;
  refreshGalleryButton.disabled = state === "loading";
  undoGalleryButton.disabled = state === "loading" || removedTabsStack.length === 0;
  emptyState.hidden = state !== "empty" && state !== "error";
  gridSection.hidden = state !== "success";
}

function sendRuntimeMessage(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      const error = chrome.runtime.lastError;

      if (error) {
        reject(new Error(error.message));
        return;
      }

      resolve(response);
    });
  });
}

function updateDebugPanel(data) {
  debugFreshCount.textContent = `Fresh sync tabs: ${data.freshCount}`;
  debugCachedCount.textContent = `Cached tabs: ${data.cachedCount}`;
  debugStaleCount.textContent = `Stale tabs: ${data.staleCount}`;
  debugLastFetchTime.textContent = `Last live fetch: ${data.lastFetchTime || "-"}`;
  debugDeviceNames.textContent = `Devices: ${data.deviceNames || "-"}`;
}

function searchFreshTabs() {
  const query = debugSearchInput.value.trim().toLowerCase();

  if (!query) {
    debugSearchResult.textContent = "Search result: enter a URL or title fragment.";
    return;
  }

  const matches = lastFreshTabs.filter((tab) => {
    const title = (tab.title || "").toLowerCase();
    const url = (tab.url || "").toLowerCase();

    return title.includes(query) || url.includes(query);
  });

  if (matches.length === 0) {
    debugSearchResult.textContent = `Search result: no fresh synced tab matched "${query}".`;
    return;
  }

  const firstMatch = matches[0];
  debugSearchResult.textContent = `Search result: ${matches.length} fresh match(es). First: ${firstMatch.title} | ${firstMatch.url}`;
}

function decorateTabs(tabs) {
  return sortTabsForDisplay(IphoneTabsData.dedupeTabsByPreviewId(
    tabs.map((tab, index) => ({
      ...tab,
      previewId: IphoneTabsData.buildPreviewId(tab, index),
      syncState: tab.syncState || "active"
    }))
  ));
}

function sortTabsForDisplay(tabs) {
  return tabs
    .map((tab, index) => ({ tab, index }))
    .sort((left, right) => {
      const leftPriority = left.tab.syncState === "stale" ? 0 : 1;
      const rightPriority = right.tab.syncState === "stale" ? 0 : 1;

      if (leftPriority !== rightPriority) {
        return leftPriority - rightPriority;
      }

      return left.index - right.index;
    })
    .map((entry) => entry.tab);
}

function filterHiddenTabs(tabs) {
  return tabs.filter((tab) => !hiddenPreviewState.hiddenById[tab.previewId]);
}

function createCard(tab, index) {
  const article = document.createElement("article");
  article.className = "tab-card";
  article.dataset.previewId = tab.previewId;
  article.classList.toggle("tab-card--stale", tab.syncState === "stale");

  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.className = "tab-card__close";
  closeButton.dataset.previewId = tab.previewId;
  closeButton.setAttribute("aria-label", `Hide preview for ${tab.title}`);
  closeButton.textContent = "×";

  const button = document.createElement("button");
  button.type = "button";
  button.className = "tab-card__button";
  button.dataset.url = tab.url;

  const media = document.createElement("div");
  media.className = "tab-card__media";

  const image = document.createElement("img");
  image.className = "tab-card__image";
  image.alt = `Thumbnail preview for ${tab.title}`;
  image.hidden = true;

  const placeholder = document.createElement("div");
  placeholder.className = "tab-card__placeholder";
  placeholder.textContent = `Preview ${index + 1}`;

  const staleVeil = document.createElement("div");
  staleVeil.className = "tab-card__stale-veil";
  staleVeil.hidden = tab.syncState !== "stale";

  media.append(image, placeholder, staleVeil);

  const content = document.createElement("div");
  content.className = "tab-card__content";

  const title = document.createElement("h2");
  title.className = "tab-card__title";
  title.textContent = tab.title;

  const meta = document.createElement("span");
  meta.className = "tab-card__meta";
  meta.textContent = tab.deviceName;

  content.append(title, meta);
  button.append(media, content);
  article.append(closeButton, button);

  requestThumbnail(tab.url, image, placeholder, tab.title);

  return article;
}

async function requestThumbnail(url, image, placeholder, title) {
  if (thumbnailMemoryCache.has(url)) {
    const cachedThumbnail = thumbnailMemoryCache.get(url);

    if (cachedThumbnail) {
      image.src = cachedThumbnail;
      image.hidden = false;
      placeholder.hidden = true;
      placeholder.textContent = "";
      return;
    }
  }

  placeholder.textContent = "Loading preview...";

  try {
    const response = await sendRuntimeMessage({
      type: "capture-thumbnail",
      url
    });

    if (!response || !response.ok || !response.thumbnailUrl) {
      throw new Error(response && response.error ? response.error : "Could not create a preview.");
    }

    thumbnailMemoryCache.set(url, response.thumbnailUrl);
    image.src = response.thumbnailUrl;
    image.hidden = false;
    placeholder.hidden = true;
    placeholder.textContent = "";
  } catch (error) {
    placeholder.textContent = `Preview unavailable for ${title}`;
    placeholder.hidden = false;
  }
}

function renderNextBatch() {
  if (renderedCount >= allTabs.length) {
    return;
  }

  const nextTabs = allTabs.slice(renderedCount, renderedCount + RENDER_BATCH_SIZE);

  nextTabs.forEach((tab, index) => {
    const card = createCard(tab, renderedCount + index);
    tabsGrid.append(card);
  });

  renderedCount += nextTabs.length;
  galleryStatus.textContent = `Showing ${renderedCount} of ${allTabs.length} synced iPhone tabs.`;

  if (renderedCount >= allTabs.length && loadMoreObserver) {
    loadMoreObserver.disconnect();
  }
}

function updateGallerySummary() {
  if (allTabs.length === 0) {
    return;
  }

  const staleCount = allTabs.filter((tab) => tab.syncState === "stale").length;
  const visibleCount = Math.min(renderedCount, allTabs.length);
  galleryStatus.textContent = staleCount > 0
    ? `Showing ${visibleCount} of ${allTabs.length} previews. ${staleCount} remain cached after being closed on iPhone.`
    : `Showing ${visibleCount} of ${allTabs.length} visible synced iPhone tab previews.`;
  undoGalleryButton.disabled = removedTabsStack.length === 0;
}

function startLazyLoading() {
  if (loadMoreObserver) {
    loadMoreObserver.disconnect();
  }

  loadMoreObserver = new IntersectionObserver((entries) => {
    const shouldLoadMore = entries.some((entry) => entry.isIntersecting);

    if (shouldLoadMore) {
      renderNextBatch();
    }
  }, {
    rootMargin: "600px 0px"
  });

  loadMoreObserver.observe(scrollSentinel);
}

function removePreview(previewId) {
  const removedIndex = allTabs.findIndex((tab) => tab.previewId === previewId);

  if (removedIndex === -1) {
    return;
  }

  const [removedTab] = allTabs.splice(removedIndex, 1);
  const removedEntry = {
    tab: removedTab,
    index: removedIndex,
    removedAt: Date.now()
  };

  removedTabsStack.push(removedEntry);
  hiddenPreviewState.hiddenById[removedTab.previewId] = {
    title: removedTab.title,
    url: removedTab.url,
    deviceName: removedTab.deviceName,
    removedAt: removedEntry.removedAt
  };
  hiddenPreviewState.stack.push({
    previewId: removedTab.previewId,
    index: removedIndex,
    removedAt: removedEntry.removedAt
  });
  IphoneTabsData.saveHiddenPreviewsState(hiddenPreviewState);

  const cardToRemove = tabsGrid.querySelector(`[data-preview-id="${removedTab.previewId}"]`);

  if (cardToRemove) {
    cardToRemove.remove();
    renderedCount = Math.max(0, renderedCount - 1);
  }

  if (allTabs.length === 0) {
    tabsGrid.textContent = "";
    emptyMessage.textContent = "All tab previews are hidden for now.";
    setGalleryState("empty", "All tab previews are hidden.");
    undoGalleryButton.disabled = false;
    return;
  }

  setGalleryState("success", `Showing ${allTabs.length} visible synced iPhone tab previews.`);
  renderNextBatch();
  startLazyLoading();
  updateGallerySummary();
}

function undoLastRemovedPreview() {
  const removedEntry = removedTabsStack.pop();

  if (!removedEntry) {
    undoGalleryButton.disabled = true;
    return;
  }

  delete hiddenPreviewState.hiddenById[removedEntry.tab.previewId];

  for (let index = hiddenPreviewState.stack.length - 1; index >= 0; index -= 1) {
    if (hiddenPreviewState.stack[index].previewId === removedEntry.tab.previewId) {
      hiddenPreviewState.stack.splice(index, 1);
      break;
    }
  }

  IphoneTabsData.saveHiddenPreviewsState(hiddenPreviewState);

  const insertIndex = Math.min(removedEntry.index, allTabs.length);
  allTabs.splice(insertIndex, 0, removedEntry.tab);
  const restoredCard = createCard(removedEntry.tab, insertIndex);
  const nextSiblingTab = allTabs[insertIndex + 1];
  const nextSiblingCard = nextSiblingTab
    ? tabsGrid.querySelector(`[data-preview-id="${nextSiblingTab.previewId}"]`)
    : null;

  if (nextSiblingCard) {
    tabsGrid.insertBefore(restoredCard, nextSiblingCard);
  } else {
    tabsGrid.append(restoredCard);
  }

  renderedCount += 1;
  setGalleryState("success", `Restored "${removedEntry.tab.title}".`);
  startLazyLoading();
  updateGallerySummary();
}

async function loadGallery() {
  return loadGalleryWithMode({ forceRefresh: false });
}

async function loadGalleryWithMode(options) {
  const forceRefresh = options && options.forceRefresh;
  let cachedTabs = null;

  setGalleryState("loading", "Loading synced tabs...");
  tabsGrid.textContent = "";
  allTabs = [];
  removedTabsStack = [];
  renderedCount = 0;

  if (loadMoreObserver) {
    loadMoreObserver.disconnect();
  }

  try {
    hiddenPreviewState = await IphoneTabsData.getHiddenPreviewsState();

    if (!forceRefresh) {
      cachedTabs = await IphoneTabsData.getCachedTabs();

      if (
        cachedTabs &&
        Array.isArray(cachedTabs.tabs) &&
        cachedTabs.tabs.length > 0 &&
        IphoneTabsData.isTabsCacheFresh(cachedTabs)
      ) {
        removedTabsStack = buildRemovedStackFromState(hiddenPreviewState, cachedTabs.tabs);
        allTabs = filterHiddenTabs(decorateTabs(cachedTabs.tabs));

        if (allTabs.length === 0) {
          emptyMessage.textContent = "All synced tab previews are currently hidden.";
          setGalleryState("empty", "All synced tab previews are hidden.");
          undoGalleryButton.disabled = removedTabsStack.length === 0;
        } else {
          setGalleryState("success", `Showing ${allTabs.length} cached iPhone tab previews while syncing...`);
          renderNextBatch();
          startLazyLoading();
          updateGallerySummary();
        }
      }
    }

    updateDebugPanel({
      freshCount: 0,
      cachedCount: cachedTabs && Array.isArray(cachedTabs.tabs) ? cachedTabs.tabs.length : 0,
      staleCount: allTabs.filter((tab) => tab.syncState === "stale").length,
      lastFetchTime: "waiting for sync...",
      deviceNames: cachedTabs && Array.isArray(cachedTabs.tabs) && cachedTabs.tabs.length > 0 ? "waiting for sync..." : "-"
    });

    if (!cachedTabs) {
      cachedTabs = await IphoneTabsData.getCachedTabs();
    }

    const devices = await IphoneTabsData.getDevices();
    const { tabs, candidateDevices } = IphoneTabsData.extractIphoneTabs(devices);
    const decoratedTabs = decorateTabs(tabs);
    lastFreshTabs = decoratedTabs;
    const mergedTabs = decorateTabs(
      IphoneTabsData.mergeFreshTabsWithCache(
        decoratedTabs,
        cachedTabs && Array.isArray(cachedTabs.tabs) ? cachedTabs.tabs : []
      )
    );
    const mergedVisibleTabs = filterHiddenTabs(mergedTabs);

    updateDebugPanel({
      freshCount: decoratedTabs.length,
      cachedCount: cachedTabs && Array.isArray(cachedTabs.tabs) ? cachedTabs.tabs.length : 0,
      staleCount: mergedVisibleTabs.filter((tab) => tab.syncState === "stale").length,
      lastFetchTime: new Date().toLocaleString(),
      deviceNames: devices.map((device) => device.deviceName || "Unnamed device").join(", ") || "-"
    });

    if (mergedTabs.length === 0) {
      emptyMessage.textContent = `No synced iPhone tabs were found. ${IphoneTabsData.formatDeviceNames(devices)}${
        candidateDevices.length === 0
          ? " If your iPhone device name does not include iPhone-related wording, matching may still be too strict."
          : ""
      }`;
      setGalleryState("empty", "No synced iPhone tabs available.");
      return;
    }

    await IphoneTabsData.saveCachedTabs(mergedTabs);
    removedTabsStack = buildRemovedStackFromState(hiddenPreviewState, mergedTabs);
    allTabs = mergedVisibleTabs;

    if (allTabs.length === 0) {
      tabsGrid.textContent = "";
      emptyMessage.textContent = "All synced tab previews are currently hidden.";
      setGalleryState("empty", "All synced tab previews are hidden.");
      undoGalleryButton.disabled = removedTabsStack.length === 0;
      return;
    }

    tabsGrid.textContent = "";
    renderedCount = 0;
    setGalleryState("success", `Synced ${tabs.length} currently open iPhone tabs and kept cached closed ones.`);
    renderNextBatch();
    startLazyLoading();
    updateGallerySummary();
  } catch (error) {
    emptyMessage.textContent = `Could not load synced tabs. ${error.message || "Please try again after checking Chrome Sync."}`;
    setGalleryState("error", "Could not load synced tabs.");
  }
}

refreshGalleryButton.addEventListener("click", () => {
  loadGalleryWithMode({ forceRefresh: true });
});

debugSearchButton.addEventListener("click", () => {
  searchFreshTabs();
});

debugSearchInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    searchFreshTabs();
  }
});

undoGalleryButton.addEventListener("click", () => {
  undoLastRemovedPreview();
});

tabsGrid.addEventListener("click", (event) => {
  const closeTrigger = event.target.closest(".tab-card__close");

  if (closeTrigger) {
    event.stopPropagation();
    removePreview(closeTrigger.dataset.previewId);
    return;
  }

  const trigger = event.target.closest(".tab-card__button");

  if (!trigger) {
    return;
  }

  chrome.tabs.create({ url: trigger.dataset.url });
});

loadGallery();

function buildRemovedStackFromState(state, tabs) {
  if (!state || !Array.isArray(state.stack)) {
    return [];
  }

  const tabMap = new Map(
    decorateTabs(tabs).map((tab, index) => [
      tab.previewId,
      {
        tab,
        index
      }
    ])
  );

  return state.stack
    .map((entry) => {
      const mapped = tabMap.get(entry.previewId);

      if (!mapped) {
        return null;
      }

      return {
        tab: mapped.tab,
        index: typeof entry.index === "number" ? entry.index : mapped.index,
        removedAt: entry.removedAt || Date.now()
      };
    })
    .filter(Boolean);
}
