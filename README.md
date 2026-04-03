# iPhone Tabs Viewer Extension

A minimal Chrome Manifest V3 extension that lists Chrome tabs synced from an iPhone and opens them on desktop Chrome.

## What v1 does

- Uses the official `chrome.sessions` API to read synced sessions
- Filters for iPhone-related devices by device name
- Shows loading, empty, error, and success states in the popup
- Lets you manually refresh synced tabs
- Opens a clicked URL in desktop Chrome
- Opens a full gallery page with lazy-loaded tab cards and thumbnail previews
- Reuses cached gallery data and cached thumbnails between opens for faster loading

## What v1 does not do

- It does not remotely close tabs on your iPhone or any other synced device
- It does not automatically live-update when synced sessions change

## Project structure

- `manifest.json`: extension manifest
- `popup.html`: popup markup
- `popup.css`: popup styles
- `popup.js`: popup logic for reading synced sessions and opening tabs
- `tabs-data.js`: shared synced-session helpers used by popup and gallery
- `gallery.html`: full-page synced tab gallery
- `gallery.css`: gallery page styles
- `gallery.js`: gallery rendering, lazy loading, and thumbnail requests
- `background.js`: service worker for thumbnail capture

## Install locally

1. Open Chrome and go to `chrome://extensions`
2. Turn on **Developer mode**
3. Click **Load unpacked**
4. Select this folder: `/Users/melihinci/Documents/iphone-tabs-viewer-extension`
5. Click the extension's toolbar icon to open the popup inside Chrome

Do not open `popup.html` directly in a normal browser tab or from the file system. The `chrome.sessions` API only exists when the page is running as an installed extension popup.

## Setup expectations

For the extension to show iPhone tabs:

1. Chrome Sync must be enabled in desktop Chrome
2. Chrome Sync must also be enabled in Chrome on your iPhone
3. Your iPhone should have recent synced tabs available in Chrome

The popup includes a **Refresh** button because synced session changes may not appear immediately.

The gallery thumbnail feature needs broader page access because the extension captures webpage previews for synced tabs. Chrome will ask you to accept that permission when loading or updating the unpacked extension.

The gallery also keeps a local cache of synced tabs and thumbnails so reopening it is faster. Use **Refresh** when you want to force a fresh sync from Chrome sessions.

## Test checklist

1. Load the unpacked extension in Chrome
2. Open the popup from the extension toolbar icon and confirm the loading message appears first
3. If no synced iPhone tabs are available, confirm the empty state appears
4. If synced iPhone tabs exist, confirm the popup lists each tab with a title and URL
5. Click a listed row and confirm the URL opens in desktop Chrome
6. Click **Refresh** and confirm the list reloads
7. If Chrome Sync is unavailable or access fails, confirm the popup shows an error message

## How to test the extension

### 1. Load it in Chrome

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Choose `/Users/melihinci/Documents/iphone-tabs-viewer-extension`
5. Pin the extension to the toolbar if needed

### 2. Test the popup opens correctly

1. Click the extension icon in the Chrome toolbar
2. Confirm the popup opens inside Chrome
3. Confirm you see a loading message first

Important: do not test by opening `popup.html` directly in a browser tab or from Finder. The extension APIs only work inside the installed extension popup.

### 3. Test with synced iPhone tabs available

1. On your iPhone, open Chrome and make sure Sync is enabled
2. Open one or more pages in Chrome on the iPhone
3. Wait a moment for sync to propagate
4. Open the desktop extension popup
5. Click **Refresh**
6. Confirm iPhone-related synced tabs appear with both title and URL
7. Click one result and confirm it opens as a desktop Chrome tab

### 4. Test the gallery page

1. Open the popup from the extension toolbar
2. Click **Open Gallery**
3. Confirm a new extension page opens in Chrome
4. Confirm the first batch of up to 36 synced tabs appears in a grid
5. Confirm each card starts with a loading state and then shows a thumbnail preview when available
6. Scroll down and confirm more cards are appended to the grid as you approach the bottom
7. Click a card and confirm the synced URL opens in a normal desktop Chrome tab

Note: thumbnail generation may take a moment and can create temporary background popup windows while Chrome captures a preview.

### 5. Test the empty state

1. Make sure there are no recent synced iPhone tabs available, or use an account/device setup where none are present
2. Open the popup
3. Click **Refresh**
4. Confirm the empty-state message appears instead of a list

### 6. Test the error state

1. Use a Chrome profile where Sync is unavailable, disabled, or not signed in
2. Open the popup
3. Confirm the extension shows an error message if `chrome.sessions` data cannot be read successfully

### 7. Test manual refresh behavior

1. Open the popup
2. Add or change a tab on the iPhone Chrome side
3. Return to the desktop popup
4. Click **Refresh**
5. Confirm the popup updates based on the latest synced session data
