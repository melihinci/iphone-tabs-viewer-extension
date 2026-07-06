const heroEyebrow = document.getElementById("heroEyebrow");
const heroTitle = document.getElementById("heroTitle");
const sourceSelect = document.getElementById("sourceSelect");
const galleryStatus = document.getElementById("galleryStatus");
const emptyState = document.getElementById("emptyState");
const emptyMessage = document.getElementById("emptyMessage");
const contentSection = document.getElementById("contentSection");
const contentContainer = document.getElementById("contentContainer");
const scrollSentinel = document.getElementById("scrollSentinel");
const relocateDialog = document.getElementById("relocateDialog");
const relocateDialogMessage = document.getElementById("relocateDialogMessage");
const relocateFolderSelect = document.getElementById("relocateFolderSelect");
const relocateCancelButton = document.getElementById("relocateCancelButton");
const relocateConfirmButton = document.getElementById("relocateConfirmButton");

const debugFreshCount = document.getElementById("debugFreshCount");
const debugCachedCount = document.getElementById("debugCachedCount");
const debugStaleCount = document.getElementById("debugStaleCount");
const debugHiddenActiveCount = document.getElementById("debugHiddenActiveCount");
const debugPurgedStaleCount = document.getElementById("debugPurgedStaleCount");
const debugLastFetchTime = document.getElementById("debugLastFetchTime");
const debugDeviceNames = document.getElementById("debugDeviceNames");
const debugSearchInput = document.getElementById("debugSearchInput");
const debugSearchButton = document.getElementById("debugSearchButton");
const debugSearchResult = document.getElementById("debugSearchResult");

const SYNCED_BATCH_SIZE = 36;
const BOOKMARK_BATCH_SIZE = 18;
const ENABLE_BOOKMARK_LAZY_LOADING = false;
const AUTO_REFRESH_INTERVAL_MS = 45000;
const SOURCE_DEFINITIONS = {
  iphone: {
    key: "iphone",
    label: "iPhone",
    eyebrow: "Synced Sessions",
    title: "iPhone Tabs Gallery",
    type: "synced"
  },
  windows: {
    key: "windows",
    label: "Windows PC",
    eyebrow: "Synced Sessions",
    title: "Windows Tabs Gallery",
    type: "synced"
  },
  tablet: {
    key: "tablet",
    label: "Tablet",
    eyebrow: "Synced Sessions",
    title: "Tablet Tabs Gallery",
    type: "synced"
  },
  bookmarks: {
    key: "bookmarks",
    label: "Bookmarks",
    eyebrow: "Saved Links",
    title: "Bookmarks Gallery",
    type: "bookmarks"
  },
  "hidden-items": {
    key: "hidden-items",
    label: "Hidden Items",
    eyebrow: "Review Hidden",
    title: "Hidden Items Gallery",
    type: "hidden"
  }
};

const state = {
  bookmarkRenderState: {},
  currentData: null,
  currentItemsById: new Map(),
  currentSource: "iphone",
  hiddenBookmarkItems: [],
  hiddenSyncedItems: [],
  isLoading: false,
  lastFreshTabs: [],
  loadMoreObserver: null,
  relocateBookmarkItem: null,
  purgedStaleCount: 0,
  renderedCount: 0
};

const thumbnailMemoryCache = new Map();
let autoRefreshIntervalId = null;

function setGalleryState(viewState, message) {
  galleryStatus.textContent = message;
  emptyState.hidden = viewState !== "empty" && viewState !== "error";
  contentSection.hidden = viewState !== "success";
}

function updateHeader(sourceKey) {
  const sourceDefinition = SOURCE_DEFINITIONS[sourceKey] || SOURCE_DEFINITIONS.iphone;

  heroEyebrow.textContent = sourceDefinition.eyebrow;
  heroTitle.textContent = sourceDefinition.title;
  sourceSelect.value = sourceKey;
}

function clearContent() {
  contentContainer.textContent = "";
  state.currentItemsById = new Map();
  state.renderedCount = 0;

  if (state.loadMoreObserver) {
    state.loadMoreObserver.disconnect();
    state.loadMoreObserver = null;
  }
}

function updateDebugPanel(data) {
  debugFreshCount.textContent = `Fresh sync tabs: ${data.freshCount}`;
  debugCachedCount.textContent = `Cached tabs: ${data.cachedCount}`;
  debugStaleCount.textContent = `Stale tabs: ${data.staleCount}`;
  debugHiddenActiveCount.textContent = `Hidden active tabs: ${data.hiddenActiveCount}`;
  debugPurgedStaleCount.textContent = `Purged stale tabs: ${data.purgedStaleCount}`;
  debugLastFetchTime.textContent = `Last live fetch: ${data.lastFetchTime || "-"}`;
  debugDeviceNames.textContent = `Devices: ${data.deviceNames || "-"}`;
}

function searchFreshTabs() {
  const query = debugSearchInput.value.trim().toLowerCase();

  if (!query) {
    debugSearchResult.textContent = "Search result: enter a URL or title fragment.";
    return;
  }

  const matches = state.lastFreshTabs.filter((tab) => {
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

function sortSyncedItemsForDisplay(items) {
  return items
    .map((item, index) => ({ item, index }))
    .sort((left, right) => {
      const leftPriority = left.item.syncState === "stale" ? 0 : 1;
      const rightPriority = right.item.syncState === "stale" ? 0 : 1;

      if (leftPriority !== rightPriority) {
        return leftPriority - rightPriority;
      }

      return left.index - right.index;
    })
    .map((entry) => entry.item);
}

function filterHiddenSyncedItems(items) {
  const hiddenIds = new Set(state.hiddenSyncedItems.map((item) => item.previewId));
  return items.filter((item) => !hiddenIds.has(item.previewId));
}

function createActionButton(config, item) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `tab-card__action ${config.className}`.trim();
  button.dataset.action = config.action;
  button.dataset.itemId = item.id || item.previewId || item.bookmarkId;
  button.setAttribute("aria-label", config.label);
  button.title = config.label;

  if (config.iconPath) {
    const icon = document.createElement("img");
    icon.className = `tab-card__action-icon ${config.iconClassName || ""}`.trim();
    icon.src = config.iconPath;
    icon.alt = "";
    icon.setAttribute("aria-hidden", "true");
    button.append(icon);
    return button;
  }

  const icon = document.createElement("span");
  icon.className = `tab-card__action-icon ${config.iconClassName || ""}`.trim();
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = config.icon;
  button.append(icon);

  return button;
}

function getActionConfigs(item, viewKind) {
  if (viewKind === "synced") {
    return [
      {
        action: "hide-synced",
        className: "tab-card__action--hide",
        iconPath: "hide-icon.svg",
        iconClassName: "tab-card__action-icon--hide",
        label: `Hide ${item.title}`
      }
    ];
  }

  if (viewKind === "bookmark") {
    return [
      {
        action: "hide-bookmark",
        className: "tab-card__action--hide",
        iconPath: "hide-icon.svg",
        iconClassName: "tab-card__action-icon--hide",
        label: `Hide ${item.title}`
      },
      {
        action: "delete-bookmark",
        className: "tab-card__action--danger",
        icon: "×",
        iconClassName: "tab-card__action-icon--delete",
        label: `Delete ${item.title}`
      },
      {
        action: "relocate-bookmark",
        className: "tab-card__action--relocate",
        icon: "⇄",
        iconClassName: "tab-card__action-icon--restore",
        label: `Relocate ${item.title}`
      }
    ];
  }

  if (viewKind === "hidden-synced") {
    return [
      {
        action: "restore-hidden-synced",
        className: "tab-card__action--restore",
        icon: "↺",
        iconClassName: "tab-card__action-icon--restore",
        label: `Restore ${item.title}`
      }
    ];
  }

  if (viewKind === "hidden-bookmark") {
    return [
      {
        action: "restore-hidden-bookmark",
        className: "tab-card__action--restore",
        icon: "↺",
        iconClassName: "tab-card__action-icon--restore",
        label: `Restore ${item.title}`
      },
      {
        action: "delete-hidden-bookmark",
        className: "tab-card__action--danger",
        icon: "×",
        iconClassName: "tab-card__action-icon--delete",
        label: `Delete ${item.title}`
      }
    ];
  }

  return [];
}

function createPreviewCard(item, viewKind) {
  state.currentItemsById.set(item.id || item.previewId || item.bookmarkId, item);

  const article = document.createElement("article");
  article.className = "tab-card";
  article.dataset.itemId = item.id || item.previewId || item.bookmarkId;
  article.classList.toggle("tab-card--stale", item.syncState === "stale");
  article.classList.toggle("tab-card--duplicate", Boolean(item.isDuplicateUrl));

  const actions = document.createElement("div");
  actions.className = "tab-card__actions";
  getActionConfigs(item, viewKind).forEach((actionConfig) => {
    actions.append(createActionButton(actionConfig, item));
  });

  const button = document.createElement("button");
  button.type = "button";
  button.className = "tab-card__button";
  button.dataset.url = item.url;

  const media = document.createElement("div");
  media.className = "tab-card__media";

  const image = document.createElement("img");
  image.className = "tab-card__image";
  image.alt = `Preview for ${item.title}`;
  image.hidden = true;

  const placeholder = document.createElement("div");
  placeholder.className = "tab-card__placeholder";
  placeholder.textContent = "Loading preview...";

  const staleVeil = document.createElement("div");
  staleVeil.className = "tab-card__stale-veil";
  staleVeil.hidden = item.syncState !== "stale";

  media.append(image, placeholder, staleVeil);

  const content = document.createElement("div");
  content.className = "tab-card__content";

  const title = document.createElement("h2");
  title.className = "tab-card__title";
  title.textContent = item.title;

  const meta = document.createElement("span");
  meta.className = "tab-card__meta";
  meta.textContent = item.deviceName || item.sourceLabel || "Bookmarks";

  content.append(title, meta);
  button.append(media, content);
  article.append(actions, button);

  requestThumbnail(item.url, image, placeholder, item.title);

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

function createFolderSection(section) {
  const wrapper = document.createElement("section");
  wrapper.className = "folder-section";
  wrapper.dataset.folderId = section.folderId;
  wrapper.style.setProperty("--folder-indent", `${Math.max(section.depth - 1, 0) * 20}px`);

  const expanded = getFolderExpandedState(section.folderId);

  const heading = document.createElement("div");
  heading.className = `folder-heading folder-heading--depth-${section.depth}`;

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "folder-heading__button";
  toggle.dataset.action = "toggle-folder";
  toggle.dataset.folderId = section.folderId;
  toggle.setAttribute("aria-expanded", String(expanded));

  const title = document.createElement("h2");
  title.className = "folder-heading__title";
  title.textContent = section.title;

  const chevron = document.createElement("span");
  chevron.className = "folder-heading__chevron";
  chevron.textContent = "›";

  toggle.append(title, chevron);

  const rule = document.createElement("div");
  rule.className = "folder-heading__rule";

  heading.append(toggle, rule);
  wrapper.append(heading);

  const children = document.createElement("div");
  children.className = "folder-children";
  children.hidden = !expanded;
  children.dataset.folderChildrenFor = section.folderId;
  wrapper.append(children);

  renderFolderChildren(section, children);

  return wrapper;
}

function renderFolderChildren(section, container) {
  container.textContent = "";

  if (section.children.length > 0) {
    const childSections = document.createElement("div");
    childSections.className = "folder-children__sections";
    childSections.dataset.folderChildSectionsFor = section.folderId;

    section.children.forEach((childSection) => {
      childSections.append(createFolderSection(childSection));
    });

    container.append(childSections);

    const divider = document.createElement("div");
    divider.className = "folder-section__divider";
    divider.dataset.folderDividerFor = section.folderId;
    container.append(divider);
  }

  if (section.bookmarks.length === 0) {
    return;
  }

  const grid = document.createElement("div");
  grid.className = "tabs-grid";
  grid.dataset.folderGridFor = section.folderId;
  container.append(grid);

  const renderState = getBookmarkRenderState(section.folderId, section.bookmarks.length);
  const visibleBookmarks = ENABLE_BOOKMARK_LAZY_LOADING
    ? section.bookmarks.slice(0, renderState.renderedCount)
    : section.bookmarks;

  visibleBookmarks.forEach((bookmark) => {
    grid.append(createPreviewCard(bookmark, "bookmark"));
  });

  if (ENABLE_BOOKMARK_LAZY_LOADING && renderState.renderedCount < section.bookmarks.length) {
    const sentinel = document.createElement("div");
    sentinel.className = "bookmark-load-sentinel";
    sentinel.dataset.folderSentinelFor = section.folderId;
    container.append(sentinel);
    attachFolderLoadObserver(section, sentinel);
  }
}

function getFolderExpandedState(folderId) {
  if (!state.bookmarkRenderState[folderId]) {
    state.bookmarkRenderState[folderId] = {
      expanded: true,
      observer: null,
      renderedCount: BOOKMARK_BATCH_SIZE
    };
  }

  return state.bookmarkRenderState[folderId].expanded;
}

function getBookmarkRenderState(folderId, totalBookmarks) {
  if (!state.bookmarkRenderState[folderId]) {
    state.bookmarkRenderState[folderId] = {
      expanded: true,
      observer: null,
      renderedCount: Math.min(BOOKMARK_BATCH_SIZE, totalBookmarks)
    };
  }

  const renderState = state.bookmarkRenderState[folderId];
  renderState.renderedCount = Math.min(
    Math.max(
      renderState.renderedCount || BOOKMARK_BATCH_SIZE,
      ENABLE_BOOKMARK_LAZY_LOADING ? BOOKMARK_BATCH_SIZE : totalBookmarks
    ),
    totalBookmarks
  );

  return renderState;
}

function attachFolderLoadObserver(section, sentinel) {
  const renderState = getBookmarkRenderState(section.folderId, section.bookmarks.length);

  if (!ENABLE_BOOKMARK_LAZY_LOADING || !renderState.expanded) {
    return;
  }

  if (renderState.observer) {
    renderState.observer.disconnect();
  }

  renderState.observer = new IntersectionObserver((entries) => {
    const shouldLoad = entries.some((entry) => entry.isIntersecting);

    if (!shouldLoad) {
      return;
    }

    if (!renderState.expanded) {
      return;
    }

    renderState.renderedCount = Math.min(renderState.renderedCount + BOOKMARK_BATCH_SIZE, section.bookmarks.length);
    const children = sentinel.parentElement;

    if (children && children.classList.contains("folder-children")) {
      renderFolderChildren(section, children);
    }
  }, {
    rootMargin: "500px 0px"
  });

  renderState.observer.observe(sentinel);
}

function renderBookmarkSections(sections) {
  sections.forEach((section) => {
    contentContainer.append(createFolderSection(section));
  });
}

function renderHiddenItems(groups) {
  if (groups.hiddenSyncedTabs.length > 0) {
    contentContainer.append(createSimpleSection("Hidden Synced Tabs", groups.hiddenSyncedTabs, "hidden-synced"));
  }

  if (groups.hiddenBookmarks.length > 0) {
    contentContainer.append(createSimpleSection("Hidden Bookmarks", groups.hiddenBookmarks, "hidden-bookmark"));
  }
}

function createSimpleSection(titleText, items, viewKind) {
  const wrapper = document.createElement("section");
  wrapper.className = "folder-section";

  const heading = document.createElement("div");
  heading.className = "folder-heading folder-heading--depth-1";

  const title = document.createElement("h2");
  title.className = "folder-heading__title";
  title.textContent = titleText;

  const rule = document.createElement("div");
  rule.className = "folder-heading__rule";

  heading.append(title, rule);
  wrapper.append(heading);

  const grid = document.createElement("div");
  grid.className = "tabs-grid";
  items.forEach((item) => {
    grid.append(createPreviewCard(item, viewKind));
  });
  wrapper.append(grid);

  return wrapper;
}

function renderSyncedBatch(items) {
  if (state.renderedCount >= items.length) {
    return;
  }

  let grid = contentContainer.querySelector(".tabs-grid");

  if (!grid) {
    grid = document.createElement("div");
    grid.className = "tabs-grid";
    contentContainer.append(grid);
  }

  const nextItems = items.slice(state.renderedCount, state.renderedCount + SYNCED_BATCH_SIZE);

  nextItems.forEach((item) => {
    grid.append(createPreviewCard(item, "synced"));
  });

  state.renderedCount += nextItems.length;
  updateSyncedSummary(items);
}

function updateSyncedSummary(items) {
  const staleCount = items.filter((item) => item.syncState === "stale").length;
  const visibleCount = Math.min(state.renderedCount, items.length);

  galleryStatus.textContent = staleCount > 0
    ? `Showing ${visibleCount} of ${items.length} previews. ${staleCount} remain cached after being closed on the source device.`
    : `Showing ${visibleCount} of ${items.length} synced previews.`;
}

function attachSyncedObserver(items) {
  if (state.loadMoreObserver) {
    state.loadMoreObserver.disconnect();
  }

  state.loadMoreObserver = new IntersectionObserver((entries) => {
    const shouldLoadMore = entries.some((entry) => entry.isIntersecting);

    if (shouldLoadMore) {
      renderSyncedBatch(items);
    }
  }, {
    rootMargin: "600px 0px"
  });

  state.loadMoreObserver.observe(scrollSentinel);
}

async function loadSyncedSource(sourceKey) {
  const cached = await IphoneTabsData.getSyncedSourceCache(sourceKey);
  const devices = await IphoneTabsData.getDevices();
  const { tabs, candidateDevices } = IphoneTabsData.extractSourceTabs(devices, sourceKey);
  const mergedTabs = IphoneTabsData.mergeFreshTabsWithCache(
    tabs,
    cached && Array.isArray(cached.tabs) ? cached.tabs : []
  ).map((tab) => ({
    ...tab,
    source: sourceKey,
    sourceKey,
    sourceLabel: SOURCE_DEFINITIONS[sourceKey].label
  }));

  await IphoneTabsData.saveSyncedSourceCache(sourceKey, mergedTabs);

  state.lastFreshTabs = tabs.slice();

  const visibleItems = sortSyncedItemsForDisplay(filterHiddenSyncedItems(mergedTabs));

  updateDebugPanel({
    freshCount: tabs.length,
    cachedCount: cached && Array.isArray(cached.tabs) ? cached.tabs.length : 0,
    staleCount: visibleItems.filter((item) => item.syncState === "stale").length,
    hiddenActiveCount: state.hiddenSyncedItems.length,
    purgedStaleCount: state.purgedStaleCount,
    lastFetchTime: new Date().toLocaleString(),
    deviceNames: devices.map((device) => device.deviceName || "Unnamed device").join(", ") || "-"
  });

  return {
    candidateDevices,
    emptyMessage: `No synced ${SOURCE_DEFINITIONS[sourceKey].label.toLowerCase()} tabs were found. ${IphoneTabsData.formatDeviceNames(devices)}${
      candidateDevices.length === 0 ? " The synced device names did not match this source filter." : ""
    }`,
    items: visibleItems
  };
}

async function loadBookmarksSource() {
  const tree = await BookmarksData.getBookmarkTree();
  const hiddenBookmarkIds = state.hiddenBookmarkItems.map((item) => item.bookmarkId);
  const sections = BookmarksData.buildVisibleBookmarkSections(tree, hiddenBookmarkIds);
  const bookmarkCount = countBookmarksInSections(sections);

  updateDebugPanel({
    freshCount: 0,
    cachedCount: bookmarkCount,
    staleCount: 0,
    hiddenActiveCount: state.hiddenSyncedItems.length,
    purgedStaleCount: state.purgedStaleCount,
    lastFetchTime: new Date().toLocaleString(),
    deviceNames: "Local Chrome bookmarks"
  });

  return {
    bookmarkCount,
    emptyMessage: "No visible bookmarks are available.",
    sections
  };
}

async function loadHiddenItemsSource() {
  const groups = await HiddenItemsData.getCombinedHiddenItems();

  updateDebugPanel({
    freshCount: 0,
    cachedCount: groups.hiddenBookmarks.length,
    staleCount: groups.hiddenSyncedTabs.length,
    hiddenActiveCount: state.hiddenSyncedItems.length,
    purgedStaleCount: state.purgedStaleCount,
    lastFetchTime: new Date().toLocaleString(),
    deviceNames: "Hidden items"
  });

  return {
    emptyMessage: "No hidden items are currently stored.",
    groups
  };
}

function countBookmarksInSections(sections) {
  return sections.reduce((total, section) => {
    return total + section.bookmarks.length + countBookmarksInSections(section.children);
  }, 0);
}

async function loadSource(sourceKey) {
  state.isLoading = true;
  updateHeader(sourceKey);
  clearContent();
  state.currentSource = sourceKey;
  state.currentData = null;
  state.hiddenSyncedItems = await HiddenItemsData.getHiddenSyncedItems();
  state.hiddenBookmarkItems = await HiddenItemsData.getHiddenBookmarkItems();

  setGalleryState("loading", `Loading ${SOURCE_DEFINITIONS[sourceKey].label.toLowerCase()}...`);

  try {
    if (SOURCE_DEFINITIONS[sourceKey].type === "synced") {
      const result = await loadSyncedSource(sourceKey);
      state.currentData = result.items;

      if (result.items.length === 0) {
        emptyMessage.textContent = result.emptyMessage;
        setGalleryState("empty", "No synced items available.");
        return;
      }

      setGalleryState("success", `Showing ${SOURCE_DEFINITIONS[sourceKey].label.toLowerCase()} synced previews.`);
      renderSyncedBatch(result.items);
      attachSyncedObserver(result.items);
      return;
    }

    if (SOURCE_DEFINITIONS[sourceKey].type === "bookmarks") {
      const result = await loadBookmarksSource();
      state.currentData = result.sections;

      if (result.sections.length === 0) {
        emptyMessage.textContent = result.emptyMessage;
        setGalleryState("empty", "No bookmarks available.");
        return;
      }

      setGalleryState("success", `Showing ${result.bookmarkCount} bookmark previews.`);
      renderBookmarkSections(result.sections);
      return;
    }

    const result = await loadHiddenItemsSource();
    state.currentData = result.groups;
    const totalHiddenItems = result.groups.hiddenBookmarks.length + result.groups.hiddenSyncedTabs.length;

    if (totalHiddenItems === 0) {
      emptyMessage.textContent = result.emptyMessage;
      setGalleryState("empty", "No hidden items available.");
      return;
    }

      setGalleryState("success", `Showing ${totalHiddenItems} hidden items.`);
      renderHiddenItems(result.groups);
  } catch (error) {
    emptyMessage.textContent = `Could not load the selected source. ${error.message || "Please try again."}`;
    setGalleryState("error", "Could not load items.");
  } finally {
    state.isLoading = false;
  }
}

async function hideSyncedItem(item) {
  if (item.syncState === "stale") {
    state.purgedStaleCount += 1;
    const cache = await IphoneTabsData.getSyncedSourceCache(item.sourceKey);

    if (cache && Array.isArray(cache.tabs)) {
      await IphoneTabsData.saveSyncedSourceCache(
        item.sourceKey,
        cache.tabs.filter((entry) => entry.previewId !== item.previewId)
      );
    }
  } else {
    await HiddenItemsData.hideSyncedItem(item);
  }
}

async function handleCardAction(action, itemId) {
  const item = state.currentItemsById.get(itemId);

  if (!item) {
    return;
  }

  if (action === "hide-synced") {
    await hideSyncedItem(item);
    await reloadSourcePreservingScroll(state.currentSource);
    return;
  }

  if (action === "hide-bookmark") {
    await HiddenItemsData.hideBookmarkItem(item);
    await reloadSourcePreservingScroll(state.currentSource);
    return;
  }

  if (action === "delete-bookmark") {
    await BookmarksData.deleteBookmark(item.bookmarkId);
    await HiddenItemsData.deleteHiddenBookmarkItem(item.bookmarkId);
    await reloadSourcePreservingScroll(state.currentSource);
    return;
  }

  if (action === "relocate-bookmark") {
    await openRelocateDialog(item);
    return;
  }

  if (action === "restore-hidden-synced") {
    await HiddenItemsData.restoreHiddenSyncedItem(item.previewId);
    const nextSource = item.sourceKey || item.source || "iphone";
    await HiddenItemsData.saveSelectedSource(nextSource);
    await reloadSourcePreservingScroll(nextSource);
    return;
  }

  if (action === "restore-hidden-bookmark") {
    await HiddenItemsData.restoreHiddenBookmarkItem(item.bookmarkId);
    await HiddenItemsData.saveSelectedSource("bookmarks");
    await reloadSourcePreservingScroll("bookmarks");
    return;
  }

  if (action === "delete-hidden-bookmark") {
    await BookmarksData.deleteBookmark(item.bookmarkId);
    await HiddenItemsData.deleteHiddenBookmarkItem(item.bookmarkId);
    await reloadSourcePreservingScroll(state.currentSource);
  }
}

function toggleFolder(folderId, wrapper) {
  const renderState = state.bookmarkRenderState[folderId];

  if (!renderState) {
    console.log("[toggleFolder] missing renderState", { folderId });
    return;
  }

  if (!wrapper) {
    console.log("[toggleFolder] missing wrapper", { folderId, wrapperFound: false });
    return;
  }

  renderState.expanded = !renderState.expanded;

  const button = wrapper.querySelector(".folder-heading__button");
  const children = wrapper.querySelector(`.folder-children[data-folder-children-for="${folderId}"]`);

  if (button) {
    button.setAttribute("aria-expanded", String(renderState.expanded));
  }

  if (children) {
    children.hidden = !renderState.expanded;
  }

  console.log("[toggleFolder]", {
    folderId,
    expanded: renderState.expanded,
    wrapperFound: Boolean(wrapper),
    childrenFound: Boolean(children),
    childrenHidden: children ? children.hidden : null
  });
}

sourceSelect.addEventListener("change", async (event) => {
  const nextSource = event.target.value;

  await HiddenItemsData.saveSelectedSource(nextSource);
  await loadSource(nextSource);
});

debugSearchButton.addEventListener("click", () => {
  searchFreshTabs();
});

debugSearchInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    searchFreshTabs();
  }
});

contentContainer.addEventListener("click", async (event) => {
  const toggleButton = event.target.closest('.folder-heading__button[data-action="toggle-folder"]');

  if (toggleButton) {
    toggleFolder(toggleButton.dataset.folderId, toggleButton.closest(".folder-section"));
    return;
  }

  const actionTrigger = event.target.closest("[data-action]");

  if (actionTrigger) {
    event.stopPropagation();
    await handleCardAction(actionTrigger.dataset.action, actionTrigger.dataset.itemId);
    return;
  }

  const openTrigger = event.target.closest(".tab-card__button");

  if (!openTrigger) {
    return;
  }

  chrome.tabs.create({ url: openTrigger.dataset.url });
});

relocateCancelButton.addEventListener("click", () => {
  closeRelocateDialog();
});

relocateDialog.addEventListener("click", (event) => {
  if (event.target === relocateDialog || event.target.classList.contains("relocate-dialog__backdrop")) {
    closeRelocateDialog();
  }
});

relocateConfirmButton.addEventListener("click", async () => {
  const item = state.relocateBookmarkItem;
  const destinationFolderId = relocateFolderSelect.value;

  if (!item || !destinationFolderId) {
    return;
  }

  relocateConfirmButton.disabled = true;

  try {
    await BookmarksData.moveBookmark(item.bookmarkId, destinationFolderId);
    closeRelocateDialog();
    await reloadSourcePreservingScroll("bookmarks");
  } finally {
    relocateConfirmButton.disabled = false;
  }
});

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    void refreshCurrentSourceIfNeeded();
  }
});

window.addEventListener("focus", () => {
  void refreshCurrentSourceIfNeeded();
});

async function initializeGallery() {
  const selectedSource = await HiddenItemsData.getSelectedSource();
  const initialSource = SOURCE_DEFINITIONS[selectedSource] ? selectedSource : "iphone";

  state.bookmarkRenderState = {};
  sourceSelect.value = initialSource;
  startAutoRefreshLoop();
  await loadSource(initialSource);
}

initializeGallery();

function restoreScrollPosition(scrollPosition) {
  if (typeof scrollPosition !== "number") {
    return;
  }

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      window.scrollTo({ top: scrollPosition });
    });
  });
}

async function reloadSourcePreservingScroll(sourceKey) {
  const scrollPosition = window.scrollY;
  await loadSource(sourceKey);
  restoreScrollPosition(scrollPosition);
}

function shouldAutoRefreshSource(sourceKey) {
  return SOURCE_DEFINITIONS[sourceKey] && SOURCE_DEFINITIONS[sourceKey].type === "synced";
}

async function refreshCurrentSourceIfNeeded() {
  if (document.hidden || state.isLoading || relocateDialog.hidden === false) {
    return;
  }

  if (!shouldAutoRefreshSource(state.currentSource)) {
    return;
  }

  await reloadSourcePreservingScroll(state.currentSource);
}

function startAutoRefreshLoop() {
  if (autoRefreshIntervalId) {
    clearInterval(autoRefreshIntervalId);
  }

  autoRefreshIntervalId = window.setInterval(() => {
    void refreshCurrentSourceIfNeeded();
  }, AUTO_REFRESH_INTERVAL_MS);
}

async function openRelocateDialog(item) {
  state.relocateBookmarkItem = item;
  relocateConfirmButton.disabled = true;
  relocateFolderSelect.innerHTML = "";
  relocateDialogMessage.textContent = `Choose a new folder for "${item.title}".`;
  relocateDialog.hidden = false;
  try {
    const folders = await BookmarksData.getBookmarkFolders();

    folders.forEach((folder) => {
      const option = document.createElement("option");
      option.value = folder.id;
      option.textContent = folder.path.join(" / ");
      option.selected = folder.id === item.parentId;
      relocateFolderSelect.append(option);
    });

    if (folders.length === 0) {
      const emptyOption = document.createElement("option");
      emptyOption.textContent = "No folders available";
      emptyOption.disabled = true;
      emptyOption.selected = true;
      relocateFolderSelect.append(emptyOption);
    }

    relocateConfirmButton.disabled = folders.length === 0;
    relocateFolderSelect.focus();
  } catch (error) {
    closeRelocateDialog();
    galleryStatus.textContent = `Could not open relocate dialog. ${error.message || "Please try again."}`;
  }
}

function closeRelocateDialog() {
  relocateDialog.hidden = true;
  state.relocateBookmarkItem = null;
}
