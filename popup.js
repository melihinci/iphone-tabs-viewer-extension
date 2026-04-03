const galleryButton = document.getElementById("galleryButton");
const refreshButton = document.getElementById("refreshButton");
const statusMessage = document.getElementById("statusMessage");
const listSection = document.getElementById("listSection");
const tabList = document.getElementById("tabList");

function setState(state, message) {
  const showList = state === "success";

  statusMessage.textContent = message;
  statusMessage.classList.toggle("is-error", state === "error");
  listSection.hidden = !showList;
  refreshButton.disabled = state === "loading";
}

function renderTabs(tabs) {
  tabList.textContent = "";

  tabs.forEach((tab) => {
    const row = document.createElement("li");
    row.className = "tab-row";

    const button = document.createElement("button");
    button.type = "button";
    button.className = "tab-button";
    button.dataset.url = tab.url;

    const title = document.createElement("span");
    title.className = "tab-title";
    title.textContent = tab.title;

    const url = document.createElement("span");
    url.className = "tab-url";
    url.textContent = tab.url;

    button.append(title, url);
    row.append(button);
    tabList.append(row);
  });
}

async function loadTabs() {
  setState("loading", "Loading synced tabs...");

  try {
    const devices = await IphoneTabsData.getDevices();
    const { tabs, candidateDevices } = IphoneTabsData.extractIphoneTabs(devices);

    if (tabs.length === 0) {
      tabList.textContent = "";
      setState(
        "empty",
        `No synced iPhone tabs were found. ${IphoneTabsData.formatDeviceNames(devices)}${
          candidateDevices.length === 0
            ? " If your iPhone device name does not include iPhone-related wording, the current matching may still be too strict."
            : ""
        }`
      );
      return;
    }

    renderTabs(tabs);
    setState("success", `Found ${tabs.length} synced iPhone tab${tabs.length === 1 ? "" : "s"}.`);
  } catch (error) {
    tabList.textContent = "";
    setState(
      "error",
      `Could not load synced tabs. ${error.message || "Please try again after checking Chrome Sync."}`
    );
  }
}

refreshButton.addEventListener("click", () => {
  loadTabs();
});

galleryButton.addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("gallery.html") });
});

tabList.addEventListener("click", (event) => {
  const trigger = event.target.closest(".tab-button");

  if (!trigger) {
    return;
  }

  chrome.tabs.create({ url: trigger.dataset.url });
});

loadTabs();
