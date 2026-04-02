# iPhone Tabs Viewer Extension

A minimal Chrome Manifest V3 extension that lists Chrome tabs synced from an iPhone and opens them on desktop Chrome.

## What v1 does

- Uses the official `chrome.sessions` API to read synced sessions
- Filters for iPhone-related devices by device name
- Shows loading, empty, error, and success states in the popup
- Lets you manually refresh synced tabs
- Opens a clicked URL in desktop Chrome

## What v1 does not do

- It does not remotely close tabs on your iPhone or any other synced device
- It does not automatically live-update when synced sessions change

## Project structure

- `manifest.json`: extension manifest
- `popup.html`: popup markup
- `popup.css`: popup styles
- `popup.js`: popup logic for reading synced sessions and opening tabs

## Install locally

1. Open Chrome and go to `chrome://extensions`
2. Turn on **Developer mode**
3. Click **Load unpacked**
4. Select this folder: `/Users/melihinci/Documents/iphone-tabs-viewer-extension`

## Setup expectations

For the extension to show iPhone tabs:

1. Chrome Sync must be enabled in desktop Chrome
2. Chrome Sync must also be enabled in Chrome on your iPhone
3. Your iPhone should have recent synced tabs available in Chrome

The popup includes a **Refresh** button because synced session changes may not appear immediately.

## Test checklist

1. Load the unpacked extension in Chrome
2. Open the popup and confirm the loading message appears first
3. If no synced iPhone tabs are available, confirm the empty state appears
4. If synced iPhone tabs exist, confirm the popup lists each tab with a title and URL
5. Click a listed row and confirm the URL opens in desktop Chrome
6. Click **Refresh** and confirm the list reloads
7. If Chrome Sync is unavailable or access fails, confirm the popup shows an error message
