const defaultBlockedSites = [
  "*.bank", "paypal.com", "alipay.com", "*.alipay.com", "pay.weixin.qq.com", "wise.com",
  "1password.com", "*.1password.com", "bitwarden.com", "*.bitwarden.com", "lastpass.com",
  "accounts.google.com", "myaccount.google.com", "passwords.google.com", "pay.google.com",
  "appleid.apple.com", "account.apple.com", "icloud.com", "*.icloud.com",
  "login.microsoftonline.com", "account.microsoft.com",
];
const defaultSettings = {
  autoShare: true, resendChangedPages: false, notifyDone: false, blockedSites: defaultBlockedSites, onboarded: false,
};
const sensitiveParams = /^(token|access_token|id_token|refresh_token|code|state|sig|signature|auth|key|apikey|api_key|secret|password|pwd|session|sessionid|ticket|otp|x-amz-[a-z-]+|x-goog-[a-z-]+)$/i;

async function loadSettings() {
  const {gatewaySettings} = await chrome.storage.local.get("gatewaySettings");
  return {...defaultSettings, ...(gatewaySettings || {})};
}

function saveSettings(settings) {
  return chrome.storage.local.set({gatewaySettings: settings});
}

function normalizeSite(value) {
  let site = value.trim().toLowerCase();
  if (!site) return "";
  site = site.replace(/^[a-z]+:\/\//, "").replace(/[/?#].*$/, "").replace(/:\d+$/, "").replace(/^www\./, "");
  return /^(\*\.)?[a-z0-9.-]+$/.test(site) && !site.endsWith(".") ? site : "";
}

function siteBlocked(url, sites) {
  let host;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return false;
  }
  return sites.some((site) => {
    if (site.startsWith("*.")) {
      const base = site.slice(2);
      return host === base || host.endsWith(`.${base}`);
    }
    return host === site || host.endsWith(`.${site}`);
  });
}

function cleanUrl(value) {
  try {
    const url = new URL(value);
    url.hash = "";
    url.username = "";
    url.password = "";
    for (const key of [...url.searchParams.keys()]) {
      if (sensitiveParams.test(key)) url.searchParams.delete(key);
    }
    return url.href;
  } catch {
    return value;
  }
}
