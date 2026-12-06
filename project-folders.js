let projectFolderDatabase;
const extraProjectIgnoredDirs = new Set([
  "Logs", "UserSettings", "MemoryCaptures", "Builds", "vendor", "env", "site-packages",
]);

function folderStore(mode, projectId, path, operation, value) {
  projectFolderDatabase ||= new Promise((resolve, reject) => {
    const request = indexedDB.open("gateway-project-folders", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("folders");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return projectFolderDatabase.then((database) => new Promise((resolve, reject) => {
    const transaction = database.transaction("folders", operation === "get" ? "readonly" : "readwrite");
    const store = transaction.objectStore("folders");
    const key = [mode, projectId, path];
    const request = operation === "put" ? store.put(value, key) : store[operation](key);
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
  }));
}

async function projectFolderPermission(handle) {
  return handle ? handle.queryPermission({mode: "read"}) : "unlinked";
}

function folderIgnoreRules(content, base) {
  return content.split(/\r?\n/).slice(0, 2000).flatMap((line) => {
    let pattern = line.trimEnd();
    if (!pattern || pattern.startsWith("#")) return [];
    const include = pattern.startsWith("!");
    if (include) pattern = pattern.slice(1);
    const directory = pattern.endsWith("/");
    if (directory) pattern = pattern.slice(0, -1);
    const anchored = pattern.includes("/");
    pattern = pattern.replace(/^\//, "");
    if (!pattern) return [];
    const parts = pattern.split("/").map((part, index, segments) => {
      if (part === "**") return index === segments.length - 1 ? ".*" : "(?:[^/]+/)*";
      const tokens = part.match(/\\.|\[[^\]]+\]|\*+|\?|./gu) || [];
      return tokens.map((token) => {
        if (token.startsWith("*")) return "[^/]*";
        if (token === "?") return "[^/]";
        if (token.startsWith("[") && token.length > 2) {
          const range = token.startsWith("[!") ? `[^${token.slice(2)}` : token;
          try { return new RegExp(range).source; } catch { /* Treat malformed ranges as literal text. */ }
        }
        const literal = token.startsWith("\\") && token.length > 1 ? token.slice(1) : token;
        return literal.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
      }).join("") + (index < segments.length - 1 ? "/" : "");
    });
    return [{base, directory, include, anchored, match: new RegExp(`^${parts.join("")}$`)}];
  });
}

function ignoredProjectEntry(path, directory, rules) {
  let ignored = false;
  for (const rule of rules) {
    if (rule.directory && !directory) continue;
    const local = path.slice(rule.base.length);
    if (rule.match.test(rule.anchored ? local : local.split("/").at(-1))) ignored = !rule.include;
  }
  return ignored;
}

async function scanBrowserProjectFolder(handle, root, skip, maxChars) {
  const entries = [];
  let visited = 0;
  let truncated = false;
  const stack = [{handle, base: "", rules: []}];
  while (stack.length && !truncated) {
    const {handle: directory, base, rules: parentRules} = stack.pop();
    const ignore = await directory.getFileHandle(".gitignore").catch((error) => {
      if (error.name === "NotFoundError" || error.name === "TypeMismatchError") return null;
      throw error;
    });
    const rules = ignore
      ? [...parentRules, ...folderIgnoreRules(await (await ignore.getFile()).slice(0, 64000).text(), base)]
      : parentRules;
    for await (const entry of directory.values()) {
      if (++visited > 5000) {
        truncated = true;
        break;
      }
      const isFolder = entry.kind === "directory";
      const path = base + entry.name;
      if (entry.name.startsWith(".") && (isFolder ? entry.name !== ".github" : entry.name !== ".gitignore")) continue;
      if (secretFile.test(path) || (isFolder && (ignoredDirs.has(entry.name) || extraProjectIgnoredDirs.has(entry.name)))
          || ignoredProjectEntry(path, isFolder, rules)) continue;
      if (isFolder) stack.push({handle: entry, base: `${path}/`, rules});
      else entries.push({handle: entry, path: `${root}/${path}`, rank: projectRank(path)});
    }
  }
  const tree = entries.map(({path}) => path).sort().slice(0, limits.tree);
  truncated ||= entries.length > limits.tree;
  entries.sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.path.localeCompare(b.path));
  const files = [], unchanged = [], skipped = [];
  let chars = tree.join("\n").length;
  for (const {handle: entry, path} of entries) {
    if (chars >= maxChars) {
      truncated = true;
      skipped.push({path, reason: "budget"});
      continue;
    }
    try {
      const file = await entry.getFile();
      const stamp = `browser:${file.size}:${file.lastModified}`;
      if (skip[path] === stamp) {
        unchanged.push(path);
      } else if (file.size > 300000) {
        skipped.push({path, reason: "large"});
      } else {
        const read = await readText(file, Math.min(limits.projectFile, maxChars - chars));
        if (read) {
          files.push({path, stamp, ...read});
          chars += read.text.length;
        } else {
          skipped.push({path, reason: "binary"});
        }
      }
    } catch (error) {
      if (error.name === "NotAllowedError" || error.name === "SecurityError") throw error;
      skipped.push({path, reason: "unreadable"});
    }
  }
  return {tree, files, unchanged, skipped, skippedCount: skipped.length, fileCount: entries.length, truncated, chars};
}
