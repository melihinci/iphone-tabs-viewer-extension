const refreshGalleryButton = document.getElementById("refreshGalleryButton");
const galleryStatus = document.getElementById("galleryStatus");
const emptyState = document.getElementById("emptyState");
const emptyMessage = document.getElementById("emptyMessage");
const gridSection = document.getElementById("gridSection");
const tabsGrid = document.getElementById("tabsGrid");
const scrollSentinel = document.getElementById("scrollSentinel");

const RENDER_BATCH_SIZE = 36;

let allTabs = [];
let renderedCount = 0;
let loadMoreObserver;

function setGalleryState(state, message) {
  galleryStatus.textContent = message;
  refreshGalleryButton.disabled = state === "loading";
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

function createCard(tab, index) {
  const article = document.createElement("article");
  article.className = "tab-card";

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

  media.append(image, placeholder);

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
  article.append(button);

  requestThumbnail(tab.url, image, placeholder, tab.title);

  return article;
}

async function requestThumbnail(url, image, placeholder, title) {
  placeholder.textContent = "Loading preview...";

  try {
    const response = await sendRuntimeMessage({
      type: "capture-thumbnail",
      url
    });

    if (!response || !response.ok || !response.thumbnailUrl) {
      throw new Error(response && response.error ? response.error : "Could not create a preview.");
    }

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

async function loadGallery() {
  return loadGalleryWithMode({ forceRefresh: false });
}

async function loadGalleryWithMode(options) {
  const forceRefresh = options && options.forceRefresh;

  setGalleryState("loading", "Loading synced tabs...");
  tabsGrid.textContent = "";
  allTabs = [];
  renderedCount = 0;

  if (loadMoreObserver) {
    loadMoreObserver.disconnect();
  }

  try {
    if (!forceRefresh) {
      const cached = await IphoneTabsData.getCachedTabs();

      if (cached && Array.isArray(cached.tabs) && cached.tabs.length > 0 && IphoneTabsData.isTabsCacheFresh(cached)) {
        allTabs = cached.tabs;
        setGalleryState("success", `Showing ${cached.tabs.length} cached synced iPhone tabs.`);
        renderNextBatch();
        startLazyLoading();
        return;
      }
    }

    const devices = await IphoneTabsData.getDevices();
    const { tabs, candidateDevices } = IphoneTabsData.extractIphoneTabs(devices);

    if (tabs.length === 0) {
      emptyMessage.textContent = `No synced iPhone tabs were found. ${IphoneTabsData.formatDeviceNames(devices)}${
        candidateDevices.length === 0
          ? " If your iPhone device name does not include iPhone-related wording, matching may still be too strict."
          : ""
      }`;
      setGalleryState("empty", "No synced iPhone tabs available.");
      return;
    }

    allTabs = tabs;
    await IphoneTabsData.saveCachedTabs(tabs);
    setGalleryState("success", `Preparing ${tabs.length} synced iPhone tabs...`);
    renderNextBatch();
    startLazyLoading();
  } catch (error) {
    emptyMessage.textContent = `Could not load synced tabs. ${error.message || "Please try again after checking Chrome Sync."}`;
    setGalleryState("error", "Could not load synced tabs.");
  }
}

refreshGalleryButton.addEventListener("click", () => {
  loadGalleryWithMode({ forceRefresh: true });
});

tabsGrid.addEventListener("click", (event) => {
  const trigger = event.target.closest(".tab-card__button");

  if (!trigger) {
    return;
  }

  chrome.tabs.create({ url: trigger.dataset.url });
});

loadGallery();
