const elements = Object.fromEntries([...document.querySelectorAll("[id]")].map((element) => [element.id, element]));
let settings = {...defaultSettings};
const optionalAccess = {
  "tab-group-access": ["tabGroups"],
  "browsing-access": ["bookmarks", "history"],
};

function showLanguage() {
  translatePage();
  elements["language-label"].textContent = language === "zh" ? "EN" : "中";
}

function render() {
  elements["auto-share"].checked = settings.autoShare;
  elements["resend-changed"].checked = settings.resendChangedPages;
  elements["blocked-sites"].value = settings.blockedSites.join("\n");
}

async function update(changes) {
  settings = {...settings, ...changes};
  await saveSettings(settings);
}

async function renderAccess() {
  for (const [id, permissions] of Object.entries(optionalAccess)) {
    const granted = await chrome.permissions.contains({permissions});
    elements[`${id}-state`].textContent = t(granted ? "accessAllowed" : "accessNotAllowed");
    elements[`${id}-remove`].hidden = !granted;
  }
  elements["notify-done"].checked = settings.notifyDone && await chrome.permissions.contains({permissions: ["notifications"]});
}

function flash(element, message) {
  element.textContent = message;
  setTimeout(() => {
    if (element.textContent === message) element.textContent = "";
  }, 2500);
}

elements["auto-share"].addEventListener("change", () => update({autoShare: elements["auto-share"].checked, onboarded: true}));
elements["resend-changed"].addEventListener("change", () => update({resendChangedPages: elements["resend-changed"].checked}));
elements["notify-done"].addEventListener("change", async () => {
  if (!elements["notify-done"].checked) {
    await update({notifyDone: false});
    await chrome.permissions.remove({permissions: ["notifications"]}).catch(() => {});
    return;
  }
  const allowed = await chrome.permissions.request({permissions: ["notifications"]}).catch(() => false);
  elements["notify-done"].checked = allowed;
  await update({notifyDone: allowed});
  if (allowed) elements["notify-status"].textContent = "";
  else flash(elements["notify-status"], t("notifyDenied"));
});
for (const [id, permissions] of Object.entries(optionalAccess)) {
  elements[`${id}-remove`].addEventListener("click", async () => {
    await chrome.permissions.remove({permissions}).catch(() => {});
    renderAccess();
  });
}
chrome.permissions.onAdded.addListener(renderAccess);
chrome.permissions.onRemoved.addListener(renderAccess);
elements["save-sites"].addEventListener("click", async () => {
  const lines = elements["blocked-sites"].value.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const sites = [...new Set(lines.map(normalizeSite).filter(Boolean))];
  const invalid = lines.filter((line) => !normalizeSite(line));
  await update({blockedSites: sites});
  render();
  flash(elements["sites-status"], invalid.length ? t("sitesInvalid", invalid.slice(0, 3).join(", ")) : t("sitesSaved"));
});
elements["reset-sites"].addEventListener("click", async () => {
  await update({blockedSites: defaultBlockedSites});
  render();
  flash(elements["sites-status"], t("sitesSaved"));
});
elements["open-extension"].addEventListener("click", () => {
  chrome.tabs.create({url: `chrome://extensions/?id=${chrome.runtime.id}`});
});
elements["clear-history"].addEventListener("click", async () => {
  if (!confirm(t("clearHistoryConfirm"))) return;
  await chrome.storage.local.remove("gatewaySessions");
  flash(elements["history-status"], t("historyCleared"));
});
elements["language-button"].addEventListener("click", async () => {
  language = language === "zh" ? "en" : "zh";
  await chrome.storage.local.set({gatewayLanguage: language});
  showLanguage();
  renderAccess();
});

(async () => {
  const saved = await chrome.storage.local.get("gatewayLanguage");
  if (languages.includes(saved.gatewayLanguage)) language = saved.gatewayLanguage;
  settings = await loadSettings();
  showLanguage();
  render();
  renderAccess();
})();
