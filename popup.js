const refreshButton = document.getElementById("refreshButton");
const statusMessage = document.getElementById("statusMessage");
const listSection = document.getElementById("listSection");
const tabList = document.getElementById("tabList");

const DEVICE_MATCHERS = ["iphone", "ios"];

function setState(state, message) {
  const showList = state === "success";

  statusMessage.textContent = message;
  statusMessage.classList.toggle("is-error", state === "error");
  listSection.hidden = !showList;
  refreshButton.disabled = state === "loading";
}

function getDevices() {
  return new Promise((resolve, reject) => {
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

function isIphoneDevice(deviceName) {
  if (!deviceName) {
    return false;
  }

  const normalizedName = deviceName.toLowerCase();

  return DEVICE_MATCHERS.some((matcher) => normalizedName.includes(matcher));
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

function extractIphoneTabs(devices) {
  const seenUrls = new Set();
  const tabs = [];

  devices
    .filter((device) => isIphoneDevice(device.deviceName))
    .forEach((device) => {
      const sessions = Array.isArray(device.sessions) ? device.sessions : [];

      sessions.forEach((session) => {
        collectTabsFromSession(session).forEach((tab) => {
          if (seenUrls.has(tab.url)) {
            return;
          }

          seenUrls.add(tab.url);
          tabs.push({
            title: tab.title || "Untitled tab",
            url: tab.url
          });
        });
      });
    });

  return tabs;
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
    const devices = await getDevices();
    const tabs = extractIphoneTabs(devices);

    if (tabs.length === 0) {
      tabList.textContent = "";
      setState(
        "empty",
        "No synced iPhone tabs were found. Make sure Chrome Sync is enabled on your iPhone, then refresh."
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

tabList.addEventListener("click", (event) => {
  const trigger = event.target.closest(".tab-button");

  if (!trigger) {
    return;
  }

  chrome.tabs.create({ url: trigger.dataset.url });
});

loadTabs();
