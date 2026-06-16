# iPhone Tabs Viewer Extension

A Chrome Manifest V3 extension that opens a gallery view for synced device tabs, bookmarks, and hidden items.

## What the current version does

- Opens the main gallery directly when you click the extension icon
- Uses the official `chrome.sessions` API for synced foreign-device sessions
- Supports source switching between `iPhone`, `Windows PC`, `Tablet`, `Bookmarks`, and `Hidden Items`
- Keeps synced-session behavior for device tabs instead of converting to live open-tab tracking
- Shows bookmarks with nested folder hierarchy, expandable folders, and preview-card rendering
- Lets you hide bookmarks from the normal bookmarks view without deleting them
- Lets you relocate bookmarks to a different folder from within the extension
- Shows hidden synced items and hidden bookmarks together under `Hidden Items`
- Supports restoring hidden items
- Supports permanently deleting bookmarks from either `Bookmarks` or `Hidden Items`
- Opens clicked tabs and bookmarks in new desktop Chrome tabs

## What it does not do

- It does not remotely close tabs on synced devices
- It does not expose device-specific bookmark trees from remote devices, because the Chrome bookmarks API only exposes the local profile bookmark tree
- It does not remotely edit synced-device tabs beyond opening them locally

## Project structure

- `manifest.json`: extension manifest
- `popup.html`: legacy popup file, no longer the main product entry
- `popup.css`: legacy popup styles
- `popup.js`: legacy popup logic
- `tabs-data.js`: shared synced-session helpers used by popup and gallery
- `bookmarks-data.js`: bookmark tree loading and hierarchy normalization
- `hidden-items-data.js`: hidden item storage helpers for synced tabs and bookmarks
- `gallery.html`: full-page synced tab gallery
- `gallery.css`: gallery page styles for synced tabs, bookmarks, and hidden items
- `gallery.js`: gallery controller, rendering, source switching, and item actions
- `background.js`: service worker for gallery opening and thumbnail capture

## Install locally

1. Open Chrome and go to `chrome://extensions`
2. Turn on **Developer mode**
3. Click **Load unpacked**
4. Select this folder: `/Users/melihinci/Documents/iphone-tabs-viewer-extension`
5. Click the extension's toolbar icon to open the gallery inside Chrome

## Setup expectations

For synced device tabs to appear:

1. Chrome Sync must be enabled in desktop Chrome
2. Chrome Sync must also be enabled in Chrome on your iPhone
3. Your iPhone should have recent synced tabs available in Chrome

Synced sources refresh automatically when the gallery regains focus, becomes visible again, and on a lightweight background interval.

The extension also uses the Chrome `bookmarks` API for the `Bookmarks` and `Hidden Items` sources.

Hidden bookmark state and hidden synced-item state are stored locally in the extension.
Hidden synced items can be restored from `Hidden Items`.
Hidden bookmarks can be restored or permanently deleted from `Hidden Items`.

## Test checklist

1. Load the unpacked extension in Chrome
2. Click the extension icon and confirm the gallery opens in a new Chrome tab
3. Switch between `iPhone`, `Windows PC`, `Tablet`, `Bookmarks`, and `Hidden Items`
4. Confirm loading, empty, success, and error states appear appropriately
5. Click any tab or bookmark card and confirm the URL opens in a new desktop Chrome tab
6. Hide a bookmark and confirm it disappears from `Bookmarks` and appears in `Hidden Items`
7. Relocate a bookmark and confirm it moves to a different folder
8. Restore a hidden bookmark and confirm the view jumps back to `Bookmarks`
9. Restore a hidden synced item and confirm the view jumps back to its source
10. Permanently delete a bookmark and confirm the UI updates immediately

## How to test the extension

### 1. Load it in Chrome

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Choose `/Users/melihinci/Documents/iphone-tabs-viewer-extension`
5. Pin the extension to the toolbar if needed

### 2. Test the gallery opens correctly

1. Click the extension icon in the Chrome toolbar
2. Confirm a new Chrome tab opens the gallery view
3. Confirm you see a loading message first

### 3. Test synced device sources

1. On your iPhone, open Chrome and make sure Sync is enabled
2. Open one or more pages in Chrome on the iPhone
3. Wait a moment for sync to propagate
4. Open the desktop extension gallery
5. Bring the gallery tab into focus or wait briefly for the automatic refresh cycle
6. Confirm iPhone-related synced tabs appear with preview cards
7. Click one result and confirm it opens as a desktop Chrome tab
8. Repeat with any available Windows PC or tablet devices if their device names match the source filters

### 4. Test bookmarks

1. Switch the source selector to `Bookmarks`
2. Confirm folders appear as section headings
3. Confirm nested subfolders render before direct bookmarks inside the same folder
4. Confirm folders can be expanded and collapsed
5. Confirm bookmark cards keep the same general preview-card visual language
6. Confirm bookmark cards render correctly inside their folders
7. Click a bookmark and confirm it opens in a desktop Chrome tab
8. Use `Hide` on a bookmark and confirm it disappears immediately from the bookmarks source
9. Use `Relocate` on a bookmark and confirm it can be moved to another folder
10. Use `Delete` on a bookmark and confirm it is permanently removed from Chrome bookmarks

### 5. Test hidden items

1. Hide at least one synced item and one bookmark
2. Switch to `Hidden Items`
3. Confirm hidden synced items and hidden bookmarks appear in grouped sections
4. Confirm hidden synced items only expose `Restore`
5. Confirm hidden bookmarks expose `Restore` and `Delete`
6. Restore a hidden synced item and confirm the source switches back to its original synced source
7. Restore a hidden bookmark and confirm the source switches back to `Bookmarks`
8. Delete a hidden bookmark and confirm it is permanently removed

### 6. Test the empty state

1. Make sure there are no recent synced iPhone tabs available, or use an account/device setup where none are present
2. Open the gallery
3. Bring the gallery back into focus or wait for the automatic refresh cycle
4. Confirm the empty-state message appears instead of a list

### 7. Test the error state

1. Use a Chrome profile where Sync is unavailable, disabled, or not signed in
2. Open the gallery
3. Confirm the extension shows an error message if `chrome.sessions` data cannot be read successfully

### 8. Test automatic refresh behavior

1. Open the gallery
2. Add or change a tab on the iPhone Chrome side
3. Return to the desktop gallery
4. Refocus the gallery tab, or wait briefly for the automatic refresh interval
5. Confirm the gallery updates based on the latest synced session data without a manual refresh button
