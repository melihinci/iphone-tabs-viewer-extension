(function () {
  const MAX_BOOKMARK_DEPTH = 6;

  function getBookmarkTree() {
    return new Promise((resolve, reject) => {
      if (!chrome.bookmarks || typeof chrome.bookmarks.getTree !== "function") {
        reject(new Error("The bookmarks API is not available."));
        return;
      }

      chrome.bookmarks.getTree((tree) => {
        const error = chrome.runtime.lastError;

        if (error) {
          reject(new Error(error.message));
          return;
        }

        resolve(Array.isArray(tree) ? tree : []);
      });
    });
  }

  function deleteBookmark(bookmarkId) {
    return new Promise((resolve, reject) => {
      chrome.bookmarks.remove(bookmarkId, () => {
        const error = chrome.runtime.lastError;

        if (error) {
          reject(new Error(error.message));
          return;
        }

        resolve();
      });
    });
  }

  function moveBookmark(bookmarkId, parentId) {
    return new Promise((resolve, reject) => {
      chrome.bookmarks.move(bookmarkId, { parentId }, (result) => {
        const error = chrome.runtime.lastError;

        if (error) {
          reject(new Error(error.message));
          return;
        }

        resolve(result);
      });
    });
  }

  async function getBookmarkFolders() {
    const tree = await getBookmarkTree();
    const folders = [];
    const rootNodes = Array.isArray(tree) ? tree : [];

    rootNodes.forEach((rootNode) => {
      const childFolders = Array.isArray(rootNode.children) ? rootNode.children : [];

      childFolders.forEach((folderNode) => {
        collectFolderOptions(folderNode, [], folders);
      });
    });

    return folders.sort((left, right) => compareTitles(left.title, right.title));
  }

  function buildVisibleBookmarkSections(tree, hiddenBookmarkIds) {
    const hiddenIds = new Set(hiddenBookmarkIds || []);
    const rootNodes = Array.isArray(tree) ? tree : [];
    const sections = [];

    rootNodes.forEach((rootNode) => {
      const childFolders = sortNodesAlphabetically(Array.isArray(rootNode.children) ? rootNode.children : []);

      childFolders.forEach((folderNode) => {
        const section = normalizeFolderNode(folderNode, 1, [], hiddenIds);

        if (section) {
          sections.push(section);
        }
      });
    });

    markDuplicateBookmarks(sections);
    return sections;
  }

  function normalizeFolderNode(folderNode, depth, parentTitles, hiddenIds) {
    if (!folderNode || folderNode.url) {
      return null;
    }

    const currentDepth = Math.min(depth, MAX_BOOKMARK_DEPTH);
    const currentPath = parentTitles.concat(folderNode.title || "Untitled folder");
    const children = Array.isArray(folderNode.children) ? folderNode.children : [];
    const childFolders = sortNodesAlphabetically(children.filter((childNode) => childNode && !childNode.url));
    const bookmarkChildren = sortNodesAlphabetically(children.filter((childNode) => childNode && childNode.url));
    const bookmarkItems = [];
    const childSections = [];

    childFolders.forEach((childNode) => {
      const childSection = normalizeFolderNode(childNode, currentDepth + 1, currentPath, hiddenIds);

      if (childSection) {
        childSections.push(childSection);
      }
    });

    bookmarkChildren.forEach((childNode) => {
      if (hiddenIds.has(childNode.id)) {
        return;
      }

      bookmarkItems.push(normalizeBookmarkNode(childNode, currentPath));
    });

    if (bookmarkItems.length === 0 && childSections.length === 0) {
      return null;
    }

    return {
      id: `folder:${folderNode.id}`,
      folderId: folderNode.id,
      title: folderNode.title || "Untitled folder",
      depth: currentDepth,
      path: currentPath,
      bookmarks: bookmarkItems,
      children: childSections
    };
  }

  function normalizeBookmarkNode(bookmarkNode, folderPath) {
    return {
      id: `bookmark:${bookmarkNode.id}`,
      previewId: `bookmark:${bookmarkNode.id}`,
      bookmarkId: bookmarkNode.id,
      parentId: bookmarkNode.parentId,
      source: "bookmarks",
      sourceLabel: "Bookmarks",
      title: bookmarkNode.title || "Untitled bookmark",
      url: bookmarkNode.url,
      folderPath: folderPath.slice(),
      metaLabel: "Bookmarks"
    };
  }

  function collectFolderOptions(folderNode, parentTitles, folders) {
    if (!folderNode || folderNode.url) {
      return;
    }

    const title = folderNode.title || "Untitled folder";
    const path = parentTitles.concat(title);

    folders.push({
      id: folderNode.id,
      title,
      path,
      depth: path.length
    });

    const children = Array.isArray(folderNode.children) ? folderNode.children : [];
    const childFolders = sortNodesAlphabetically(children.filter((childNode) => childNode && !childNode.url));

    childFolders.forEach((childFolder) => {
      collectFolderOptions(childFolder, path, folders);
    });
  }

  function markDuplicateBookmarks(sections) {
    const seenUrls = new Set();

    walkSections(sections, (bookmark) => {
      const normalizedUrl = normalizeBookmarkUrl(bookmark.url);

      if (!normalizedUrl) {
        bookmark.isDuplicateUrl = false;
        return;
      }

      bookmark.isDuplicateUrl = seenUrls.has(normalizedUrl);

      if (!bookmark.isDuplicateUrl) {
        seenUrls.add(normalizedUrl);
      }
    });
  }

  function walkSections(sections, onBookmark) {
    sections.forEach((section) => {
      walkSections(section.children || [], onBookmark);
      (section.bookmarks || []).forEach((bookmark) => {
        onBookmark(bookmark);
      });
    });
  }

  function normalizeBookmarkUrl(url) {
    if (typeof url !== "string") {
      return "";
    }

    return url.trim();
  }

  function sortNodesAlphabetically(nodes) {
    return nodes.slice().sort((left, right) => compareTitles(left && left.title, right && right.title));
  }

  function compareTitles(leftTitle, rightTitle) {
    const left = (leftTitle || "Untitled").trim();
    const right = (rightTitle || "Untitled").trim();

    return left.localeCompare(right, undefined, {
      sensitivity: "base",
      numeric: true
    });
  }

  globalThis.BookmarksData = {
    buildVisibleBookmarkSections,
    deleteBookmark,
    getBookmarkFolders,
    getBookmarkTree,
    moveBookmark
  };
})();
