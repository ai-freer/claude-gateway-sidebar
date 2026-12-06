const params = new URLSearchParams(location.search);
const projectMode = params.get("mode");
const projectId = params.get("project");
const notice = document.querySelector("#notice");

function notifyFolderChange() {
  return chrome.runtime.sendMessage({type: "project-folder-changed", mode: projectMode, id: projectId}).catch(() => {});
}

function folderButton(label, action) {
  const button = document.createElement("button");
  button.className = "text-button";
  button.type = "button";
  button.textContent = t(label);
  button.addEventListener("click", async () => {
    const actions = button.closest(".options-actions");
    const buttons = Array.from(actions.querySelectorAll("button"));
    buttons.forEach((entry) => { entry.disabled = true; });
    notice.textContent = "";
    try {
      await action();
    } catch (error) {
      if (error.name !== "AbortError") notice.textContent = t("projectAccessFailed");
    } finally {
      buttons.forEach((entry) => { entry.disabled = false; });
    }
  });
  return button;
}

async function renderFolder(row, path, nativeState) {
  const store = (operation, value) => folderStore(projectMode, projectId, path, operation, value);
  const handle = await store("get");
  let state = await projectFolderPermission(handle);
  if (state === "granted") {
    try { await handle.values().next(); }
    catch { state = "unavailable"; }
  }
  const choose = async () => {
    const name = path.replace(/\/+$/, "").split("/").at(-1);
    const chosen = await showDirectoryPicker({mode: "read", startIn: "documents"});
    if (chosen.name !== name) {
      notice.textContent = t("folderNameMismatch", name);
      return;
    }
    await store("put", chosen);
    await notifyFolderChange();
    notice.textContent = t("folderAccessSaved");
    await renderFolder(row, path, nativeState);
  };
  const label = document.createElement("p");
  label.className = "folder-access-path";
  label.textContent = path;
  const help = document.createElement("p");
  help.className = "options-help";
  help.textContent = t(nativeState === "ok" ? "folderNativeReady"
    : nativeState === "missing" ? "projectMissing"
      : state === "granted" ? "folderLinked" : state === "unavailable" ? "folderUnavailable"
        : handle ? "folderPermissionRequired" : "folderUnlinked");
  const actions = document.createElement("div");
  actions.className = "options-actions";
  if (nativeState === "blocked" && state !== "granted") {
    if (handle && state !== "unavailable") {
      actions.append(folderButton("allowSavedFolder", async () => {
        const next = await handle.requestPermission({mode: "read"});
        await notifyFolderChange();
        notice.textContent = t(next === "granted" ? "folderLinked" : "folderPermissionRequired");
        await renderFolder(row, path, nativeState);
      }));
    }
    actions.append(folderButton(handle ? "chooseFolderAgain" : "chooseProjectFolder", choose));
  }
  if (handle) {
    actions.append(folderButton("forgetProjectFolder", async () => {
      await store("delete");
      await notifyFolderChange();
      notice.textContent = t("folderForgotten");
      await renderFolder(row, path, nativeState);
    }));
  }
  row.replaceChildren(label, help, actions);
}

document.querySelector("#back").addEventListener("click", async () => {
  try {
    const tab = await chrome.tabs.getCurrent();
    if (tab?.openerTabId !== undefined) {
      await chrome.tabs.update(tab.openerTabId, {active: true}).catch(() => {});
    }
    if (tab?.id !== undefined) await chrome.tabs.remove(tab.id);
  } catch {
    notice.textContent = t("projectAccessFailed");
  }
});

async function showProjectAccess() {
  const {gatewayLanguage} = await chrome.storage.local.get("gatewayLanguage");
  if (languages.includes(gatewayLanguage)) language = gatewayLanguage;
  translatePage();
  if (!["cowork", "code"].includes(projectMode) || !projectId) throw new Error();
  const catalog = await chrome.runtime.sendNativeMessage("io.github.ai_freer.claude_gateway_sidebar", {op: "catalog", mode: projectMode, lang: language});
  if (catalog.type !== "catalog") throw new Error();
  const project = catalog.projects.find(({id}) => id === projectId);
  if (!project) {
    notice.textContent = t("projectMissing");
    return;
  }
  document.querySelector("#project").textContent = project.name;
  const list = document.querySelector("#folders");
  for (const [index, path] of project.folders.entries()) {
    const row = document.createElement("div");
    row.className = "folder-access-row";
    list.append(row);
    await renderFolder(row, path, project.folderStates[index]);
  }
}

showProjectAccess().catch(() => { notice.textContent = t("projectAccessFailed"); });
