import { TIMEZONES, timezoneLabel } from "./timezones.js";
import {
  applyTokenEl,
  assignTokenColors,
  collectPageHandles,
  collectTokenPreferences,
  tokenIndexFor
} from "./lib/token-colors.mjs";
import { resolveSessionEmail, strippedSessionUrl } from "./lib/session-email.mjs";
import { wgUrlsClipboardText } from "./lib/wg-urls.mjs";

let appState = {
  session: null,
  user: null,
  signups: [],
  feedback: [],
  pcs: [],
  wgExports: null
};

let currentEmail = "";
let tokenMap = Object.create(null);
const isQuestionnairePage = location.pathname.endsWith("/questionnaire.html");

const feedbackForm = document.querySelector("#feedbackForm");
const feedbackNote = document.querySelector("#feedbackNote");
const joinTest = document.querySelector("#joinTest");
const closeLogin = document.querySelector("#closeLogin");
const closeProfile = document.querySelector("#closeProfile");
const loginModal = document.querySelector("#loginModal");
const profileModal = document.querySelector("#profileModal");
const identityForm = document.querySelector("#identityForm");
const loginForm = document.querySelector("#loginForm");
const generatedHandle = document.querySelector("#generatedHandle");
const feedbackHandle = document.querySelector("#feedbackHandle");
const profileHandle = document.querySelector("#profileHandle");
const profileEmail = document.querySelector("#profileEmail");
const profileTimezone = document.querySelector("#profileTimezone");
const profileNote = document.querySelector("#profileNote");
const deleteAccount = document.querySelector("#deleteAccount");
const accountButton = document.querySelector("#accountButton");
const accountInitials = document.querySelector("#accountInitials");
const settingsMenu = document.querySelector("#settingsMenu");
const menuHandle = document.querySelector("#menuHandle");
const menuEmail = document.querySelector("#menuEmail");
const menuSettings = document.querySelector("#menuSettings");
const menuTimezone = document.querySelector("#menuTimezone");
const menuProfile = document.querySelector("#menuProfile");
const menuLogin = document.querySelector("#menuLogin");
const menuLogout = document.querySelector("#menuLogout");
const openAdmin = document.querySelector("#openAdmin");
const closeAdmin = document.querySelector("#closeAdmin");
const adminModal = document.querySelector("#adminModal");
const adminForm = document.querySelector("#adminForm");
const adminNote = document.querySelector("#adminNote");
const timezoneModal = document.querySelector("#timezoneModal");
const timezoneForm = document.querySelector("#timezoneForm");
const timezoneSelect = document.querySelector("#timezoneSelect");
const closeTimezone = document.querySelector("#closeTimezone");
const openTimezoneFromProfile = document.querySelector("#openTimezoneFromProfile");
const settingsModal = document.querySelector("#settingsModal");
const settingsForm = document.querySelector("#settingsForm");
const closeSettings = document.querySelector("#closeSettings");
const profileDiscordUserId = document.querySelector("#profileDiscordUserId");
const profileRedditUserId = document.querySelector("#profileRedditUserId");

function readCookie(name) {
  for (const part of String(document.cookie || "").split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      return part.slice(index + 1).trim();
    }
  }
  return "";
}

function readStored(key) {
  const cookie = key === "ambaAdminToken" ? readCookie(key) : "";
  if (cookie) return cookie;
  const local = localStorage.getItem(key);
  if (local) {
    sessionStorage.removeItem(key);
    return local;
  }
  const session = sessionStorage.getItem(key);
  if (session) {
    localStorage.setItem(key, session);
    sessionStorage.removeItem(key);
    return session;
  }
  return "";
}

function writeStored(key, value) {
  localStorage.setItem(key, value);
  sessionStorage.removeItem(key);
  if (key === "ambaAdminToken") {
    document.cookie = `${key}=${encodeURIComponent(value)}; Path=/; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax`;
  }
}

function clearStored(key) {
  localStorage.removeItem(key);
  sessionStorage.removeItem(key);
  if (key === "ambaAdminToken") {
    document.cookie = `${key}=; Path=/; Max-Age=0; SameSite=Lax`;
  }
}

currentEmail = resolveSessionEmail(readStored("ambaEmail"), location.search);
if (currentEmail) writeStored("ambaEmail", currentEmail);

// Wait for DOMContentLoaded so other modules (the scheduler bundle) have already
// read ?email= before it disappears. replaceState keeps it out of history too.
document.addEventListener("DOMContentLoaded", () => {
  const cleaned = strippedSessionUrl(location.href);
  if (cleaned) history.replaceState(history.state, "", cleaned);
});

function askDiscordUsername() {
  const dialog = document.querySelector("#discordNudgeModal");
  const form = document.querySelector("#discordNudgeForm");
  const input = document.querySelector("#discordNudgeInput");
  const skip = document.querySelector("#discordNudgeSkip");
  if (!dialog || !form || !input || !skip) return Promise.resolve("");
  input.value = "";
  return new Promise((resolve) => {
    function finish(value) {
      form.removeEventListener("submit", onSubmit);
      skip.removeEventListener("click", onSkip);
      dialog.removeEventListener("cancel", onSkip);
      if (dialog.open) dialog.close();
      resolve(String(value || "").trim());
    }
    function onSubmit(event) {
      event.preventDefault();
      finish(input.value);
    }
    function onSkip(event) {
      event?.preventDefault?.();
      finish("");
    }
    form.addEventListener("submit", onSubmit);
    skip.addEventListener("click", onSkip);
    dialog.addEventListener("cancel", onSkip);
    try {
      if (!dialog.open) dialog.showModal();
    } catch {
      resolve("");
      return;
    }
    input.focus({ preventScroll: true });
  });
}

function askConfirm(message, { title = "Overwrite?", ok = "Overwrite", danger = false } = {}) {
  const dialog = document.querySelector("#confirmDialog");
  const copy = document.querySelector("#confirmCopy");
  const heading = document.querySelector("#confirmTitle");
  const okBtn = document.querySelector("#confirmOk");
  const cancelBtn = document.querySelector("#confirmCancel");
  if (!dialog || !copy || !okBtn || !cancelBtn) {
    return Promise.resolve(window.confirm(message));
  }
  if (heading) heading.textContent = title;
  copy.textContent = message;
  okBtn.textContent = ok;
  okBtn.classList.toggle("danger", danger);
  okBtn.classList.toggle("primary", !danger);
  return new Promise((resolve) => {
    function finish(value) {
      okBtn.removeEventListener("click", onOk);
      cancelBtn.removeEventListener("click", onCancel);
      dialog.removeEventListener("cancel", onCancel);
      okBtn.classList.remove("danger");
      okBtn.classList.add("primary");
      if (dialog.open) dialog.close();
      resolve(value);
    }
    function onOk() { finish(true); }
    function onCancel(event) {
      event?.preventDefault?.();
      finish(false);
    }
    okBtn.addEventListener("click", onOk);
    cancelBtn.addEventListener("click", onCancel);
    dialog.addEventListener("cancel", onCancel);
    dialog.showModal();
  });
}

window.askAmbaConfirm = askConfirm;

async function start() {
  wireEvents();
  fillTimezoneSelect();
  try {
    await loadState();
  } catch (error) {
    console.error(error);
  }
  await renderDiscordPanel();
}

function fillTimezoneSelect(selected = "") {
  const timezoneSelect = document.querySelector("#timezoneSelect");
  if (!timezoneSelect) return;
  timezoneSelect.replaceChildren();
  const blank = document.createElement("option");
  blank.value = "";
  blank.textContent = "Choose a time zone";
  timezoneSelect.append(blank);
  for (const zone of TIMEZONES) {
    const option = document.createElement("option");
    option.value = zone.id;
    option.textContent = zone.label;
    timezoneSelect.append(option);
  }
  if (selected && ![...timezoneSelect.options].some((option) => option.value === selected)) {
    const extra = document.createElement("option");
    extra.value = selected;
    extra.textContent = timezoneLabel(selected);
    timezoneSelect.append(extra);
  }
  timezoneSelect.value = selected;
}

async function loadState() {
  appState = await api(`/api/state${currentEmail ? `?email=${encodeURIComponent(currentEmail)}` : ""}`);
  refreshTokenColors();
  syncIdentity();
  renderAdventureTitle();
  await refreshWgExports();
  renderPcs();
  renderWgSheetList();
  window.dispatchEvent(new CustomEvent("amba-auth", {
    detail: {
      email: currentEmail,
      timezone: appState.user?.timezone || ""
    }
  }));
}

function displayAdventureTitle(value) {
  return String(value || "").replace(/\s*\([^)]*\)\s*$/g, "").replace(/\s+/g, " ").trim();
}

function ensureAdventureSubtitleEl() {
  const existing = document.querySelector("#adventureSubtitle");
  if (existing) return existing;
  const heading = document.querySelector("#adventureTitle");
  if (!heading) return null;
  const sub = document.createElement("p");
  sub.id = "adventureSubtitle";
  sub.className = "hero-subtitle";
  heading.insertAdjacentElement("afterend", sub);
  return sub;
}

function renderAdventureTitle() {
  const raw = displayAdventureTitle(appState.session?.title);
  const title = !raw || /^(player hook|adventure summary)$/i.test(raw)
    ? "An AMBA Adventure"
    : raw;
  const heading = document.querySelector("#adventureTitle");
  if (heading) heading.textContent = title;
  const subtitle = String(appState.session?.subtitle || "").trim();
  const sub = ensureAdventureSubtitleEl();
  if (sub) {
    sub.textContent = subtitle;
    sub.hidden = !subtitle;
  }
  renderHostedBy();
  const page = location.pathname.split("/").filter(Boolean).pop() || "index.html";
  const suffixes = {
    "index.html": "",
    "videos.html": "Videos",
    "session.html": "Session",
    "discord.html": "Discord",
    "amba.html": "AMBA",
    "wg.html": "WG",
    "upload.html": "Uploads",
    "owlbear.html": "Owlbear",
    "questionnaire.html": "Questionnaire",
    "feedback.html": "Feedback",
    "admin.html": "Admin"
  };
  const suffix = suffixes[page];
  document.title = suffix ? `${title} · ${suffix}` : title;
}

function renderHostedBy() {
  const wrap = document.querySelector("#hostedBy");
  if (!wrap) return;
  const host = appState.session?.discordHost;
  const nameEl = document.querySelector("#hostedByName");
  const frame = document.querySelector("#hostedByFrame");
  const img = document.querySelector("#hostedByImg");
  if (!host?.name) {
    wrap.hidden = true;
    wrap.classList.remove("has-banner");
    if (frame) frame.hidden = true;
    if (img) img.removeAttribute("src");
    return;
  }
  wrap.hidden = false;
  if (nameEl) nameEl.textContent = host.name;
  const fromHost = host.bannerUrl || "";
  const fromHostHalf = host.bannerHalfUrl || "";
  const named = (appState.discordHostChoices || []).find((item) => item.name === host.name);
  const fromChoice = named?.bannerUrl || "";
  const fromChoiceHalf = named?.bannerHalfUrl || "";
  const full = fromHost || fromChoice;
  const half = fromHostHalf || fromChoiceHalf;
  const height = appState.session?.hostedByBannerHeight === "half" ? "half" : "full";
  const bannerUrl = height === "half" ? (half || full) : (full || half);
  const showArt = Boolean(bannerUrl) && appState.session?.displayHostedByBanner !== false;
  wrap.classList.toggle("has-banner", showArt);
  if (frame) frame.hidden = !showArt;
  if (!showArt) {
    if (img) img.removeAttribute("src");
    return;
  }
  if (img) {
    img.alt = "";
    img.src = bannerUrl;
  }
}

function wireEvents() {
  feedbackForm?.addEventListener("submit", saveFeedback);
  document.querySelector("#identityForm")?.addEventListener("submit", saveIdentity);
  document.querySelector("#identityForm")?.addEventListener("click", (event) => {
    const button = event.target.closest(".token-swatch-btn");
    if (!button) return;
    event.preventDefault();
    setProfileTokenColor(button.dataset.tokenValue);
  });
  settingsForm?.addEventListener("submit", saveSettings);
  settingsForm?.querySelector('input[name="discordUserId"]')?.addEventListener("input", (event) => {
    const field = event.target;
    const next = String(field.value || "").replace(/\D/g, "");
    if (field.value !== next) field.value = next;
  });
  document.querySelector("#settingsDownloadExport")?.addEventListener("click", async () => {
    const note = document.querySelector("#settingsBackupNote");
    if (!appState.user?.email) {
      openLoginModal();
      return;
    }
    try {
      const response = await fetch(`/api/export/me?email=${encodeURIComponent(appState.user.email)}`, {
        cache: "no-store"
      });
      const node = await response.json().catch(() => null);
      if (!response.ok || !node || node.error) {
        throw new Error(
          response.status === 404
            ? "Could not export (404). Restart the Node server so /api/export/me is loaded."
            : (node?.detail || node?.error || `Could not export your data (${response.status}).`)
        );
      }
      const blob = new Blob([`${JSON.stringify(node, null, 2)}\n`], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `amba-user-${appState.user.handle || "user"}.json`;
      document.body.append(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      if (note) note.textContent = "Downloaded your JSON node.";
    } catch (error) {
      if (note) note.textContent = error.message;
    }
  });
  document.querySelector("#settingsRestoreFile")?.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !appState.user?.email) return;
    const ok = await askConfirm(
      "Overwrite your current AMBA Test choices, the slots you added, and your profile with this backup JSON? Other people are not changed."
    );
    if (!ok) return;
    const note = document.querySelector("#settingsBackupNote");
    try {
      const text = await file.text();
      let payload = {};
      try { payload = JSON.parse(text); } catch { payload = {}; }
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) payload = {};
      payload.email = appState.user.email;
      const response = await fetch("/api/import/me", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || data.error || "Could not restore.");
      if (note) note.textContent = `Restored your choices from ${file.name}`;
      await loadState();
    } catch (error) {
      if (note) note.textContent = error.message;
    }
  });
  settingsModal?.querySelectorAll(".settings-tab").forEach((button) => {
    button.addEventListener("click", () => showSettingsTab(button.dataset.settingsTab));
  });
  document.querySelector("#loginForm")?.addEventListener("submit", login);
  document.querySelector("#rollHandles")?.addEventListener("click", rollHandleOptions);
  document.querySelector("#handleSource")?.addEventListener("change", () => {
    const fieldset = document.querySelector("#handleChoices");
    if (fieldset && !fieldset.hidden) rollHandleOptions();
  });
  window.__ambaJoinBound = true;
  window.addEventListener("amba-join-in", joinTheTest);
  window.addEventListener("amba-open-admin", () => {
    openAdminModal();
  });
  closeAdmin?.addEventListener("click", () => {
    adminModal?.close();
    resetAdminModal();
  });
  adminForm?.addEventListener("submit", adminLogin);
  adminForm?.querySelector('input[name="password"]')?.addEventListener("input", () => {
    if (adminNote) adminNote.textContent = "";
  });
  adminModal?.addEventListener("close", resetAdminModal);
  adminModal?.addEventListener("cancel", (event) => {
    event.preventDefault();
  });
  closeLogin?.addEventListener("click", () => {
    pendingTimesScroll = false;
    closeLoginModal();
  });
  closeProfile?.addEventListener("click", closeProfileModal);
  document.querySelector("#closeProfileFooter")?.addEventListener("click", closeProfileModal);
  profileModal?.addEventListener("cancel", (event) => event.preventDefault());
  window.addEventListener("amba-need-login", joinTheTest);
  window.addEventListener("amba-need-timezone", () => {
    if (!appState.user?.email) {
      joinTheTest();
      return;
    }
    openTimezoneModal();
  });
  closeTimezone?.addEventListener("click", () => timezoneModal?.open && timezoneModal.close());
  closeSettings?.addEventListener("click", () => {
    settingsModal?.close();
    settingsModal?.classList.remove("admin-shell");
  });
  settingsModal?.addEventListener("close", () => settingsModal.classList.remove("admin-shell"));
  timezoneForm?.addEventListener("submit", saveTimezone);
  timezoneModal?.addEventListener("click", (event) => {
    if (event.target === timezoneModal) timezoneModal.close();
  });
  settingsModal?.addEventListener("click", (event) => {
    if (event.target === settingsModal) settingsModal.close();
  });
  openTimezoneFromProfile?.addEventListener("click", () => {
    openTimezoneModal();
  });

  loginModal?.addEventListener("click", (event) => {
    if (event.target === loginModal) {
      pendingTimesScroll = false;
      closeLoginModal();
    }
  });

  deleteAccount?.addEventListener("click", deleteProfile);
  document.querySelector("#rerollHandle")?.addEventListener("click", startRerollHandle);
  document.querySelector("#rerollHandleAgain")?.addEventListener("click", () => {
    rollRerollHandleOptions().catch((error) => {
      const note = document.querySelector("#rerollHandleNote");
      if (note) note.textContent = error.message || "Could not roll new handles.";
    });
  });
  document.querySelector("#rerollHandleForm")?.addEventListener("submit", submitRerollHandle);
  document.querySelector("#rerollHandleForm")?.addEventListener("change", (event) => {
    if (event.target?.name === "rerollHandleSource") {
      rollRerollHandleOptions().catch(() => {});
    }
  });
  document.querySelector("#closeRerollHandle")?.addEventListener("click", closeRerollHandleModal);
  document.querySelector("#rerollHandleModal")?.addEventListener("click", (event) => {
    if (event.target?.id === "rerollHandleModal") closeRerollHandleModal();
  });
  window.addEventListener("resize", placeSettingsMenu);
  window.addEventListener("scroll", placeSettingsMenu, true);
  document.addEventListener("click", (event) => {
    const accountButton = document.querySelector("#accountButton");
    const settingsMenu = document.querySelector("#settingsMenu");
    if (event.target.closest("#accountButton")) {
      event.preventDefault();
      toggleSettingsMenu();
      return;
    }
    if (event.target.closest("#menuSettings")) {
      closeSettingsMenu();
      openSettingsModal();
      return;
    }
    if (event.target.closest("#menuTimezone")) {
      closeSettingsMenu();
      openTimezoneModal();
      return;
    }
    if (event.target.closest("#menuProfile")) {
      closeSettingsMenu();
      openProfileModal();
      return;
    }
    if (event.target.closest("#menuLogin")) {
      closeSettingsMenu();
      joinTheTest();
      return;
    }
    if (event.target.closest("#menuLogout")) {
      closeSettingsMenu();
      logout();
      return;
    }
    if (!settingsMenu || settingsMenu.hidden) return;
    if (!event.target.closest(".account-menu")) closeSettingsMenu();
  });
  document.querySelector("#openUploadLogin")?.addEventListener("click", () => {
    openLoginModal();
  });
  wireWgDrop();
  wireWgSheets();
  wireCopyWgUrls();
  wirePcContextMenu();
  window.addEventListener("amba-token-map", (event) => {
    refreshTokenColors(event.detail);
    renderPcs();
  });
}

function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    if ([...document.scripts].some((script) => script.src.includes(src))) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Could not load ${src}`));
    document.head.append(script);
  });
}

function resetAdminModal() {
  const adminModal = document.querySelector("#adminModal");
  if (!adminModal) return;
  adminModal.classList.remove("admin-shell");
  adminModal.classList.add("small-modal");
  document.querySelector("#adminGate")?.removeAttribute("hidden");
  const host = document.querySelector("#adminAppHost");
  if (host) host.hidden = true;
}

async function openAdminModal() {
  const adminModal = document.querySelector("#adminModal");
  if (!adminModal) return;
  resetAdminModal();
  const input = document.querySelector("#adminForm")?.querySelector('input[name="password"]');
  const adminNote = document.querySelector("#adminNote");
  if (adminNote) adminNote.textContent = "";
  if (input) input.value = "";
    try {
      if (!adminModal.open && typeof adminModal.showModal === "function") adminModal.showModal();
      else if (!adminModal.open) adminModal.setAttribute("open", "");
    } catch {
      adminModal.setAttribute("open", "");
    }
  if (await restoreAdminSession()) return;
  input?.focus();
}

async function restoreAdminSession() {
  const token = readStored("ambaAdminToken");
  if (!token) return false;
  try {
    const response = await fetch("/api/admin/ok", {
      headers: { authorization: `Bearer ${token}` }
    });
    if (!response.ok) {
      clearStored("ambaAdminToken");
      return false;
    }
    writeStored("ambaAdminToken", token);
    await openAdminShell();
    return true;
  } catch {
    return false;
  }
}

async function openAdminShell() {
  const host = document.querySelector("#adminAppHost");
  const gate = document.querySelector("#adminGate");
  if (!host || !adminModal) return;
  adminModal.classList.remove("small-modal");
  adminModal.classList.add("admin-shell");
  gate?.setAttribute("hidden", "");
  host.hidden = false;
  const html = await fetch("admin.html", { cache: "no-store" }).then((response) => response.text());
  const doc = new DOMParser().parseFromString(html, "text/html");
  const main = doc.querySelector("main");
  host.replaceChildren(document.importNode(main, true));
  host.dataset.filled = "1";
  await loadScriptOnce("markdown-toolbar.js");
  await loadScriptOnce("admin.js");
  window.mountAmbaAdmin(host.querySelector("main") || host, {
    onSaved: () => loadState(),
    onUnauthorized: () => {
      resetAdminModal();
      if (adminNote) adminNote.textContent = "Admin session expired. Enter the password again.";
    },
    onLogout: () => {
      if (host) {
        delete host.dataset.filled;
        host.replaceChildren();
      }
      resetAdminModal();
      adminModal?.close();
    }
  });
}

async function adminLogin(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const input = form.querySelector('input[name="password"]');
  const password = String(input?.value || "").trim();
  if (adminNote) adminNote.textContent = "";
  try {
    const result = await api("/api/admin/login", { method: "POST", body: { password } });
    writeStored("ambaAdminToken", result.token);
    await openAdminShell();
  } catch {
    if (adminNote) adminNote.textContent = "Wrong password.";
    input?.select();
  }
}

let pendingTimesScroll = false;

function scrollToTimes() {
  pendingTimesScroll = false;
  document.querySelector("#mark-times")?.scrollIntoView({ behavior: "smooth" });
}

function joinTheTest() {
  if (!appState.user?.email) {
    pendingTimesScroll = true;
    openLoginModal();
    return;
  }
  const login = document.querySelector("#loginModal");
  if (login?.open) login.close();
  if (!appState.user.timezone) {
    pendingTimesScroll = true;
    openTimezoneModal();
    return;
  }
  scrollToTimes();
}

async function saveIdentity(event) {
  event.preventDefault();
  const form = document.querySelector("#identityForm");
  if (!form || !appState.user?.email) {
    joinTheTest();
    return;
  }
  const data = Object.fromEntries(new FormData(form).entries());
  data.email = appState.user.email;
  data.handle = appState.user.handle;
  data.timezone = appState.user.timezone;
  data.discordUserId = appState.user.discordUserId;
  data.redditUserId = appState.user.redditUserId;
  data.preferredComm = appState.user.preferredComm;
  data.tokenColor = document.querySelector("#profileTokenColor")?.value || data.tokenColor || "auto";
  try {
    const result = await api("/api/signup", { method: "POST", body: data });
    appState.user = result.user;
    refreshTokenColors();
    syncIdentity();
    setProfileTokenColor(appState.user.tokenColor);
    if (profileNote) profileNote.textContent = "Saved.";
  } catch (error) {
    if (profileNote) profileNote.textContent = error.message || "Could not save profile.";
  }
}

function escapeHandleLabel(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/"/g, "&quot;");
}

function showHandleChoices(handles) {
  const fieldset = document.querySelector("#handleChoices");
  const list = document.querySelector("#handleChoiceList");
  const roll = document.querySelector("#rollHandles");
  const submit = document.querySelector("#loginSubmit");
  const note = document.querySelector("#loginNote");
  const emailInput = document.querySelector("#loginForm")?.querySelector('input[name="email"]');
  if (emailInput) emailInput.readOnly = true;
  if (fieldset) fieldset.hidden = false;
  if (roll) roll.hidden = false;
  if (submit) submit.textContent = "Use this handle";
  if (note) note.textContent = "Pick one public handle. Discord is optional, but it helps us find you. Roll again for four new names.";
  if (!list) return;
  const options = (handles || []).filter(Boolean).slice(0, 4);
  list.innerHTML = options.map((handle, index) => {
    const safe = escapeHandleLabel(handle);
    return `<label><input type="radio" name="handle" value="${safe}"${index === 0 ? " checked" : ""}> ${safe}</label>`;
  }).join("");
}

function resetLoginHandlePicker() {
  const fieldset = document.querySelector("#handleChoices");
  const list = document.querySelector("#handleChoiceList");
  const roll = document.querySelector("#rollHandles");
  const submit = document.querySelector("#loginSubmit");
  const note = document.querySelector("#loginNote");
  const emailInput = document.querySelector("#loginForm")?.querySelector('input[name="email"]');
  const discordInput = document.querySelector("#loginDiscord");
  if (emailInput) emailInput.readOnly = false;
  if (fieldset) fieldset.hidden = true;
  if (list) list.innerHTML = "";
  if (discordInput) discordInput.value = "";
  if (roll) roll.hidden = true;
  if (submit) submit.textContent = "Get my handle";
  if (note) note.textContent = "Your public identity is the generated handle, not your email.";
}

async function rollHandleOptions() {
  const source = document.querySelector("#loginForm")?.querySelector('input[name="handleSource"]:checked')?.value || "list";
  const result = await api(`/api/handle-options?source=${encodeURIComponent(source)}`);
  showHandleChoices(result.handles);
}

async function login(event) {
  event.preventDefault();
  const form = event.currentTarget || document.querySelector("#loginForm");
  if (!form) return;
  const note = document.querySelector("#loginNote");
  const data = Object.fromEntries(new FormData(form).entries());
  try {
    const pickingHandle = Boolean(String(data.handle || "").trim());
    if (pickingHandle && !String(data.discord || "").trim()) {
      const extra = await askDiscordUsername();
      if (extra) data.discord = extra;
    }
    const result = await api("/api/login", { method: "POST", body: data });
    if (result.needsHandle) {
      showHandleChoices(result.handles);
      return;
    }
    currentEmail = result.user.email;
    writeStored("ambaEmail", currentEmail);
    closeLoginModal();
    await loadState();
    if (isQuestionnairePage) return;
    if (!appState.user?.timezone) {
      pendingTimesScroll = true;
      openTimezoneModal();
      return;
    }
    if (pendingTimesScroll) scrollToTimes();
  } catch (error) {
    if (note) note.textContent = error.message || "Could not log in.";
  }
}

async function logout() {
  currentEmail = "";
  clearStored("ambaEmail");
  appState.user = null;
  await loadState();
}

async function saveFeedback(event) {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(feedbackForm).entries());
  await api("/api/feedback", {
    method: "POST",
    body: {
      email: appState.user?.email || "",
      handle: data.handle || appState.user?.handle || "",
      topic: data.topic,
      message: data.message
    }
  });
  feedbackForm.reset();
  feedbackNote.textContent = "Note saved.";
}

function showRerollHandleChoices(handles) {
  const list = document.querySelector("#rerollHandleChoiceList");
  if (!list) return;
  const options = (handles || []).filter(Boolean).slice(0, 4);
  list.innerHTML = options.map((handle, index) => {
    const safe = escapeHandleLabel(handle);
    return `<label><input type="radio" name="rerollHandle" value="${safe}"${index === 0 ? " checked" : ""}> ${safe}</label>`;
  }).join("");
}

async function rollRerollHandleOptions() {
  const source = document.querySelector("#rerollHandleForm")?.querySelector('input[name="rerollHandleSource"]:checked')?.value || "list";
  const email = appState.user?.email || "";
  const query = new URLSearchParams({ source });
  if (email) query.set("email", email);
  const result = await api(`/api/handle-options?${query}`);
  showRerollHandleChoices(result.handles);
}

function closeRerollHandleModal() {
  const modal = document.querySelector("#rerollHandleModal");
  const list = document.querySelector("#rerollHandleChoiceList");
  const note = document.querySelector("#rerollHandleNote");
  if (list) list.innerHTML = "";
  if (note) note.textContent = "";
  if (modal?.open) modal.close();
}

async function startRerollHandle() {
  const note = document.querySelector("#settingsHandleNote");
  const oldHandle = appState.user?.handle || "";
  if (!appState.user?.email || !oldHandle) {
    if (note) note.textContent = "Log in to reroll your handle.";
    return;
  }
  const ok = await askConfirm(
    `Switch your public handle? Your current handle is ${oldHandle}. Next you can roll new names until you like one.`,
    { title: "Reroll handle?", ok: "Pick a new handle" }
  );
  if (!ok) return;
  const oldLabel = document.querySelector("#rerollOldHandle");
  if (oldLabel) oldLabel.textContent = oldHandle;
  if (note) note.textContent = "";
  const modal = document.querySelector("#rerollHandleModal");
  try {
    await rollRerollHandleOptions();
    if (modal && !modal.open) modal.showModal();
  } catch (error) {
    if (note) note.textContent = error.message || "Could not roll new handles.";
  }
}

async function submitRerollHandle(event) {
  event.preventDefault();
  const form = event.currentTarget || document.querySelector("#rerollHandleForm");
  const note = document.querySelector("#rerollHandleNote");
  const oldHandle = appState.user?.handle || "";
  const data = Object.fromEntries(new FormData(form).entries());
  const nextHandle = String(data.rerollHandle || "").trim();
  if (!nextHandle) {
    if (note) note.textContent = "Pick a handle first.";
    return;
  }
  const confirmed = await askConfirm(
    `Switch from ${oldHandle} to ${nextHandle}? This is the name other people will see on this signup sheet.`,
    { title: "Use this handle?", ok: "Switch handle" }
  );
  if (!confirmed) return;
  try {
    const result = await api("/api/signup", {
      method: "POST",
      body: {
        email: appState.user.email,
        handle: nextHandle,
        handleSource: data.rerollHandleSource,
        discord: appState.user.discord,
        discordUserId: appState.user.discordUserId,
        redditUserId: appState.user.redditUserId,
        preferredComm: appState.user.preferredComm,
        tokenColor: appState.user.tokenColor,
        timezone: appState.user.timezone,
        characterStatus: appState.user.characterStatus
      }
    });
    appState.user = result.user;
    closeRerollHandleModal();
    const settingsNote = document.querySelector("#settingsHandleNote");
    if (settingsNote) settingsNote.textContent = `Handle switched from ${oldHandle} to ${result.user.handle}.`;
    const current = document.querySelector("#settingsCurrentHandle");
    if (current) current.textContent = result.user.handle || "—";
    await loadState();
  } catch (error) {
    if (note) note.textContent = error.message || "Could not switch handle.";
  }
}

async function deleteProfile() {
  const note = document.querySelector("#settingsDeleteNote");
  if (!appState.user?.email) {
    if (note) note.textContent = "Log in to delete your profile.";
    return;
  }

  const ok = await askConfirm(
    "This permanently deletes all of your past data: email, handle, time zone, Discord and Reddit IDs, token color, availability, questionnaire answers, feedback, party and WG data, and any other saved profile info. Download a backup from Export first if you want to keep anything. If you log in again later, you will get a different handle.",
    {
      title: "Delete profile?",
      ok: "Delete profile",
      danger: true
    }
  );
  if (!ok) return;

  await api("/api/delete-account", { method: "POST", body: { email: appState.user.email } });
  currentEmail = "";
  clearStored("ambaEmail");
  appState.user = null;
  closeProfileModal();
  if (settingsModal?.open) settingsModal.close();
  await loadState();
}

function refreshTokenColors(nextMap) {
  if (nextMap && typeof nextMap === "object") {
    tokenMap = nextMap;
  } else {
    const slots = partySlotCounts();
    const pcs = (appState.pcs || []).slice(0, slots.maxPartyPcs);
    const handles = collectPageHandles({
      times: appState.session?.times,
      pcs,
      selfHandle: appState.user?.handle
    });
    tokenMap = assignTokenColors(handles, collectTokenPreferences({
      times: appState.session?.times,
      pcs,
      selfHandle: appState.user?.handle,
      selfTokenColor: appState.user?.tokenColor
    }));
  }
  applyTokenEl(document.querySelector("#accountButton"), tokenIndexFor(tokenMap, appState.user?.handle, 0));
}

function syncIdentity() {
  const user = appState.user;
  if (feedbackHandle && user?.handle) feedbackHandle.value = user.handle;
  if (profileHandle) profileHandle.textContent = user?.handle || "Not signed in";
  if (profileEmail) profileEmail.textContent = user?.email || "Not signed in";
  if (profileTimezone) profileTimezone.textContent = user?.timezone ? timezoneLabel(user.timezone) : "Not set";
  if (profileDiscordUserId) profileDiscordUserId.textContent = user?.discordUserId || "Not set";
  if (profileRedditUserId) profileRedditUserId.textContent = user?.redditUserId || "Not set";
  const accountInitials = document.querySelector("#accountInitials");
  if (accountInitials) accountInitials.textContent = user?.handle ? initialsForHandle(user.handle) : "?";
  applyTokenEl(document.querySelector("#accountButton"), tokenIndexFor(tokenMap, user?.handle, 0));
  if (menuHandle) menuHandle.textContent = user?.handle ? `Welcome, ${user.handle}` : "Not signed in";
  if (menuEmail) menuEmail.textContent = user?.email || "Log in by email";
  if (generatedHandle && user?.handle) generatedHandle.value = user.handle;
  document.body.classList.toggle("is-logged-in", Boolean(user?.email));
}

function openLoginModal() {
  const loginModal = document.querySelector("#loginModal");
  if (!loginModal) return;
  resetLoginHandlePicker();
  try {
    if (!loginModal.open) loginModal.showModal();
  } catch {
    /* already open */
  }
  const emailInput = loginModal.querySelector('input[name="email"]');
  if (emailInput && !emailInput.value && currentEmail) emailInput.value = currentEmail;
  emailInput?.focus({ preventScroll: true });
}

function closeLoginModal() {
  resetLoginHandlePicker();
  if (loginModal?.open) loginModal.close();
}

function setProfileTokenColor(value) {
  const field = document.querySelector("#profileTokenColor");
  const next = value === 0 || value === "0" ? "0" : (value === "" || value == null ? "auto" : String(value));
  if (field) field.value = next;
  document.querySelectorAll(".token-swatch-btn").forEach((button) => {
    const on = button.dataset.tokenValue === next;
    button.classList.toggle("is-selected", on);
    button.setAttribute("aria-checked", on ? "true" : "false");
  });
}

function openProfileModal() {
  if (!profileModal) return;
  syncIdentity();
  if (profileNote) profileNote.textContent = appState.user
    ? ""
    : "Log in by email to view your profile.";
  const form = document.querySelector("#identityForm");
  if (form && appState.user) {
    form.discord.value = appState.user.discord || "";
    if (appState.user.characterStatus) form.characterStatus.value = appState.user.characterStatus;
    setProfileTokenColor(appState.user.tokenColor);
  }
  profileModal.showModal();
}

function closeProfileModal() {
  if (profileModal?.open) profileModal.close();
}

function openTimezoneModal() {
  if (!timezoneModal) return;
  if (!appState.user?.email) {
    openLoginModal();
    return;
  }
  fillTimezoneSelect(appState.user.timezone || "");
  timezoneModal.showModal();
}

function showSettingsTab(name) {
  const tab = name || "general";
  settingsModal?.querySelectorAll(".settings-tab").forEach((button) => {
    const on = button.dataset.settingsTab === tab;
    button.classList.toggle("is-active", on);
    if (on) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  settingsModal?.querySelectorAll(".settings-tab-panel").forEach((panel) => {
    panel.hidden = panel.dataset.settingsPanel !== tab;
  });
}

async function renderDiscordPanel() {
  const panel = document.querySelector("#discordHostPanel");
  if (!panel) return;
  const host = appState.session?.discordHost;
  const lede = document.querySelector("#discordPageLede");
  const title = document.querySelector("#discordPanelTitle");
  const copy = document.querySelector("#discordPanelCopy");
  const links = document.querySelector("#discordPanelLinks");
  panel.classList.remove("has-widget");
  panel.querySelector(".discord-frame")?.remove();

  if (!host?.inviteLink) {
    if (lede) lede.textContent = "This site is not connected to a Discord server. Pick one in Admin → Discord, or leave Find server to host as a stub.";
    if (title) title.textContent = "Voice and text";
    if (copy) copy.textContent = "No Discord widget, invite, or voice link is loaded from this page.";
    if (links) {
      links.replaceChildren();
      const stub = document.createElement("button");
      stub.type = "button";
      stub.className = "button primary is-stub";
      stub.disabled = true;
      stub.setAttribute("aria-disabled", "true");
      stub.textContent = "Find server to host";
      links.append(stub);
    }
    return;
  }

  if (lede) lede.textContent = host.desc || `Voice and text use ${host.name}.`;
  if (title) title.textContent = host.name;
  let enabled = false;
  if (host.guildId) {
    try {
      const data = await api(`/api/discord-widget?guildId=${encodeURIComponent(host.guildId)}`);
      enabled = Boolean(data.enabled);
    } catch {
      enabled = false;
    }
  }

  if (enabled && host.guildId) {
    if (copy) copy.textContent = host.desc || "In-page Discord widget. Join from the widget if Server Widget is on.";
    if (links) links.replaceChildren();
    panel.classList.add("has-widget");
    const frame = document.createElement("div");
    frame.className = "discord-frame";
    const iframe = document.createElement("iframe");
    iframe.title = `${host.name} Discord widget`;
    iframe.src = `https://discord.com/widget?id=${encodeURIComponent(host.guildId)}&theme=dark`;
    iframe.sandbox = "allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts";
    frame.append(iframe);
    panel.append(frame);
    return;
  }

  if (copy) copy.textContent = "This Discord server is not set up for the in-page bot. Use the link to open it in Discord.";
  if (links) {
    links.replaceChildren();
    const open = document.createElement("a");
    open.className = "button primary";
    open.href = host.inviteLink;
    open.target = "_blank";
    open.rel = "noopener noreferrer";
    open.textContent = "Open in Discord";
    links.append(open);
  }
}

function openSettingsModal() {
  if (!settingsModal) return;
  if (!appState.user?.email) {
    openLoginModal();
    return;
  }
  showSettingsTab("general");
  const deleteNote = document.querySelector("#settingsDeleteNote");
  if (deleteNote) deleteNote.textContent = "";
  const handleNote = document.querySelector("#settingsHandleNote");
  if (handleNote) handleNote.textContent = "";
  const currentHandle = document.querySelector("#settingsCurrentHandle");
  if (currentHandle) currentHandle.textContent = appState.user.handle || "—";
  if (settingsForm) {
    const emailField = settingsForm.querySelector('input[name="email"]');
    if (emailField) emailField.value = appState.user.email || "";
    settingsForm.discordUserId.value = appState.user.discordUserId || "";
    settingsForm.redditUserId.value = appState.user.redditUserId || "";
    const preferred = appState.user.preferredComm || "email";
    const radio = settingsForm.querySelector(`input[name="preferredComm"][value="${preferred}"]`)
      || settingsForm.querySelector('input[name="preferredComm"][value="email"]');
    if (radio) radio.checked = true;
    const desiredField = settingsForm.querySelector('input[name="desiredPlayers"]');
    if (desiredField) desiredField.value = String(appState.session?.targetPlayers || 4);
  }
  settingsModal.showModal();
}

async function saveSettings(event) {
  event.preventDefault();
  if (!appState.user?.email) {
    joinTheTest();
    return;
  }
  const data = Object.fromEntries(new FormData(settingsForm).entries());
  const result = await api("/api/signup", {
    method: "POST",
    body: {
      email: appState.user.email,
      handle: appState.user.handle,
      timezone: appState.user.timezone,
      discord: appState.user.discord,
      characterStatus: appState.user.characterStatus,
      discordUserId: String(data.discordUserId || "").replace(/\D/g, ""),
      redditUserId: data.redditUserId,
      preferredComm: data.preferredComm
    }
  });
  appState.user = result.user;
  await api("/api/desired-players", {
    method: "POST",
    body: {
      email: appState.user.email,
      desiredPlayers: data.desiredPlayers
    }
  });
  if (settingsModal?.open) settingsModal.close();
  await loadState();
}

async function saveTimezone(event) {
  event.preventDefault();
  if (!appState.user?.email) {
    joinTheTest();
    return;
  }
  const data = Object.fromEntries(new FormData(timezoneForm).entries());
  const result = await api("/api/signup", {
    method: "POST",
    body: {
      email: appState.user.email,
      handle: appState.user.handle,
      timezone: data.timezone,
      discord: appState.user.discord,
      characterStatus: appState.user.characterStatus
    }
  });
  appState.user = result.user;
  if (timezoneModal?.open) timezoneModal.close();
  await loadState();
  if (pendingTimesScroll) scrollToTimes();
}

function partySlotCounts(session = appState.session) {
  let max = Number(session?.maxPartyPcs);
  let play = Number(session?.playPartyPcs);
  let perPlayer = Number(session?.maxPcsPerPlayer);
  max = Number.isFinite(max) && max > 0 ? Math.min(16, Math.round(max)) : 8;
  play = Number.isFinite(play) && play > 0 ? Math.min(16, Math.round(play)) : 4;
  perPlayer = Number.isFinite(perPlayer) && perPlayer > 0 ? Math.min(6, Math.round(perPlayer)) : 2;
  if (play > max) play = max;
  return { maxPartyPcs: max, playPartyPcs: play, maxPcsPerPlayer: perPlayer };
}

function placeSettingsMenu() {
  const settingsMenu = document.querySelector("#settingsMenu");
  const accountButton = document.querySelector("#accountButton");
  if (!settingsMenu || !accountButton || settingsMenu.hidden) return;
  const box = accountButton.getBoundingClientRect();
  settingsMenu.style.top = `${Math.round(box.bottom + 8)}px`;
  settingsMenu.style.right = `${Math.round(Math.max(8, window.innerWidth - box.right))}px`;
  settingsMenu.style.left = "auto";
}

function toggleSettingsMenu() {
  const settingsMenu = document.querySelector("#settingsMenu");
  const accountButton = document.querySelector("#accountButton");
  if (!settingsMenu || !accountButton) return;
  settingsMenu.hidden = !settingsMenu.hidden;
  accountButton.setAttribute("aria-expanded", String(!settingsMenu.hidden));
  placeSettingsMenu();
}

function closeSettingsMenu() {
  const settingsMenu = document.querySelector("#settingsMenu");
  const accountButton = document.querySelector("#accountButton");
  if (!settingsMenu || !accountButton) return;
  settingsMenu.hidden = true;
  accountButton.setAttribute("aria-expanded", "false");
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    method: options.method || "GET",
    headers: options.body ? { "content-type": "application/json" } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const error = new Error(body.error || `Request failed: ${response.status}`);
    error.status = response.status;
    error.code = body.error;
    throw error;
  }
  return response.json();
}

function initialsForHandle(handle) {
  const parts = String(handle || "")
    .split(/[^a-z0-9]+/i)
    .filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function renderPcs() {
  const bodies = document.querySelectorAll("#pcsTableBody, #signupPcsBody");
  if (!bodies.length) return;
  const empty = document.querySelector("#pcsEmpty");
  const wrap = document.querySelector(".pcs-table-wrap");
  const slots = partySlotCounts();
  const pcs = (appState.pcs || []).slice(0, slots.maxPartyPcs);
  const slotNote = document.querySelector("#pcsSlotNote");
  if (slotNote) {
    slotNote.textContent = `${pcs.length} / ${slots.maxPartyPcs} listed · ${slots.playPartyPcs} to play · ${slots.maxPcsPerPlayer} per player`;
  }
  if (empty) empty.hidden = pcs.length > 0;
  if (wrap) wrap.hidden = pcs.length === 0;
  const copyBtn = document.querySelector("#copyWgUrls");
  if (copyBtn) copyBtn.disabled = !wgUrlsClipboardText(pcs);
  for (const body of bodies) {
    body.replaceChildren();
    if (!pcs.length && body.id === "signupPcsBody") {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 5;
      td.className = "status-table-empty";
      const link = document.createElement("a");
      link.href = "wg.html";
      link.textContent = "WG";
      td.append("No PCs yet. Add yours on ", link, ".");
      tr.append(td);
      body.append(tr);
      continue;
    }
    for (const pc of pcs) {
      body.append(pcRow(pc, { canRemove: true }));
    }
  }
}

function ownsPc(pc) {
  const user = appState.user;
  if (!user?.email) return false;
  const urls = new Set((user.wgSheets || []).map((sheet) => sheet.url).filter(Boolean));
  const privateNames = new Set((user.wgSheets || []).map((sheet) => sheet.privateExportName).filter(Boolean));
  if (pc?.privateExportName && privateNames.has(pc.privateExportName)) return true;
  if (pc?.url && urls.has(pc.url)) return true;
  return Boolean(user.handle && pc?.handle && user.handle === pc.handle);
}

function canRemovePartyPc(pc) {
  return ownsPc(pc) || Boolean(appState.session?.gmIsMe);
}

function closePcContextMenu() {
  const menu = document.querySelector("#pcContextMenu");
  if (menu) menu.hidden = true;
}

function wirePcContextMenu() {
  if (document.querySelector("#pcContextMenu")) return;
  if (!document.querySelector("#signupPcsBody, #pcsTableBody, #wgSheetList")) return;
  const menu = document.createElement("div");
  menu.id = "pcContextMenu";
  menu.className = "schedule-context-menu";
  menu.hidden = true;
  menu.setAttribute("role", "menu");
  const item = document.createElement("button");
  item.type = "button";
  item.setAttribute("role", "menuitem");
  item.textContent = "Remove";
  item.addEventListener("mousedown", (event) => event.preventDefault());
  item.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const url = menu.dataset.url || "";
    const privateExportName = menu.dataset.privateExportName || "";
    const handle = menu.dataset.handle || "";
    const name = menu.dataset.name || "this PC";
    const action = menu.dataset.action || "remove";
    closePcContextMenu();
    if (!url && !privateExportName) return;
    window.setTimeout(async () => {
      if (action === "add") {
        await includePartyPc({ url, privateExportName }, name);
        return;
      }
      const ok = await askConfirm(
        `Remove ${name} from this adventure's party? WG sheet links stay. The table is ${partySlotCounts().maxPartyPcs} max / ${partySlotCounts().playPartyPcs} to play.`,
        {
          title: "Remove from party?",
          ok: "Remove"
        }
      );
      if (ok) await excludePartyPc({ url, privateExportName, handle });
    }, 0);
  });
  menu.append(item);
  document.body.append(menu);
  document.addEventListener("mousedown", (event) => {
    if (!menu.contains(event.target)) closePcContextMenu();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closePcContextMenu();
  });
  window.addEventListener("scroll", closePcContextMenu, true);
}

function openPcContextMenu(event, pc, action = "remove") {
  event.preventDefault();
  const menu = document.querySelector("#pcContextMenu");
  if (!menu) return;
  const item = menu.querySelector("button");
  menu.dataset.url = pc.url || "";
  menu.dataset.privateExportName = pc.privateExportName || "";
  menu.dataset.handle = pc.handle || "";
  menu.dataset.name = pc.name || `Sheet ${pc.id || ""}`.trim() || "this PC";
  menu.dataset.action = action;
  if (item) item.textContent = action === "add" ? "Add to party" : "Remove";
  menu.hidden = false;
  menu.style.left = `${event.clientX}px`;
  menu.style.top = `${event.clientY}px`;
}

function pcRow(pc, { canRemove = false } = {}) {
  const tr = document.createElement("tr");
  if (canRemove && canRemovePartyPc(pc)) {
    tr.classList.add("pc-owned");
    tr.addEventListener("contextmenu", (event) => openPcContextMenu(event, pc, "remove"));
  }
  const hero = document.createElement("td");
  if (pc.imageUrl) {
    const img = document.createElement("img");
    img.className = "pc-portrait";
    img.src = pc.imageUrl;
    img.alt = pc.name ? `${pc.name} portrait` : "Hero portrait";
    hero.append(img);
  } else {
    const ph = document.createElement("span");
    ph.className = "pc-portrait pc-portrait-empty";
    ph.setAttribute("aria-hidden", "true");
    hero.append(ph);
  }
  const name = document.createElement("td");
  const label = pc.name || `Sheet ${pc.id || ""}`.trim() || "Sheet";
  if (pc.url) {
    const link = document.createElement("a");
    link.href = pc.url;
    link.target = "_blank";
    link.rel = "noreferrer";
    link.textContent = label;
    name.append(link);
  } else {
    name.textContent = label;
  }
  const abc = document.createElement("td");
  abc.textContent = pc.abc || "—";
  const level = document.createElement("td");
  level.textContent = pc.level === "" || pc.level == null ? "—" : String(pc.level);
  const player = document.createElement("td");
  const avatar = document.createElement("span");
  avatar.className = "grid-avatar";
  avatar.title = pc.handle || "";
  avatar.textContent = initialsForHandle(pc.handle);
  applyTokenEl(avatar, tokenIndexFor(tokenMap, pc.handle));
  player.append(avatar);
  tr.append(hero, name, abc, level, player);
  return tr;
}

function renderWgSheetList() {
  const list = document.querySelector("#wgSheetList");
  if (!list) {
    renderPrivateCharacterChoices();
    return;
  }
  list.replaceChildren();
  const sheets = appState.user?.wgSheets || [];
  for (const sheet of sheets) {
    const item = document.createElement("li");
    const isPrivate = Boolean(sheet.privateExportName || sheet.type === "private");
    const title = isPrivate ? document.createElement("strong") : document.createElement("a");
    if (isPrivate) {
      title.textContent = sheet.name || "Private character";
    } else {
      title.href = sheet.url;
      title.target = "_blank";
      title.rel = "noreferrer";
      title.textContent = sheet.name || sheet.url;
    }
    const meta = document.createElement("span");
    const inParty = sheet.inParty !== false;
    meta.textContent = [
      isPrivate ? sheet.privateExportName : sheet.abc,
      !isPrivate && sheet.level !== "" ? `Lv ${sheet.level}` : "",
      inParty ? "in party" : "not in party"
    ].filter(Boolean).join(" · ");
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "file-remove";
    remove.setAttribute("aria-label", `Delete ${sheet.name || sheet.url || sheet.privateExportName}`);
    remove.textContent = "×";
    remove.addEventListener("click", () => {
      if (isPrivate) deletePrivateCharacter(sheet.privateExportName);
      else deleteWgSheet(sheet.url);
    });
    if (!inParty) {
      item.classList.add("sheet-addable");
      item.addEventListener("contextmenu", (event) => openPcContextMenu(event, sheet, "add"));
    }
    item.append(title, meta);
    if (!isPrivate) {
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "button";
      edit.textContent = "Edit";
      edit.addEventListener("click", () => beginEditWgSheet(sheet.url));
      item.append(edit);
    }
    item.append(remove);
    list.append(item);
  }
  renderPrivateCharacterChoices();
}

function renderPrivateCharacterChoices() {
  const wrap = document.querySelector("#privateCharacterChoices");
  const note = document.querySelector("#privateCharacterNote");
  if (!wrap) return;
  wrap.replaceChildren();
  const files = (appState.wgExports?.files || []).filter((file) => file.mine);
  const selected = new Set((appState.user?.wgSheets || [])
    .filter((sheet) => sheet.privateExportName || sheet.type === "private")
    .map((sheet) => sheet.privateExportName));
  if (!appState.user?.email) {
    if (note) note.textContent = "";
    return;
  }
  if (!files.length) {
    const upload = document.createElement("a");
    upload.href = "upload.html";
    upload.textContent = "Uploads";
    wrap.append("No saved private WG JSON archives yet. Add one on ", upload, " first, then come back here.");
    if (note) note.textContent = "";
    return;
  }
  const list = document.createElement("ul");
  list.className = "file-list private-character-list";
  for (const file of files) {
    const item = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = file.name;
    const meta = document.createElement("span");
    meta.textContent = [formatLocalBytes(file.size), file.updatedAt ? new Date(file.updatedAt).toLocaleDateString() : ""]
      .filter(Boolean)
      .join(" · ");
    const button = document.createElement("button");
    button.type = "button";
    button.className = selected.has(file.name) ? "button" : "button primary";
    button.textContent = selected.has(file.name) ? "Remove choice" : "Use this private character";
    button.addEventListener("click", () => {
      if (selected.has(file.name)) deletePrivateCharacter(file.name);
      else savePrivateCharacter(file.name);
    });
    item.append(name, meta, button);
    list.append(item);
  }
  wrap.append(list);
  if (note) note.textContent = "";
}

function beginEditWgSheet(url) {
  const form = document.querySelector("#wgSheetForm");
  const cancel = document.querySelector("#wgSheetCancel");
  if (!form) return;
  form.url.value = url;
  form.replaceUrl.value = url;
  if (cancel) cancel.hidden = false;
  form.url.focus();
}

function cancelEditWgSheet() {
  const form = document.querySelector("#wgSheetForm");
  const cancel = document.querySelector("#wgSheetCancel");
  if (!form) return;
  form.reset();
  form.replaceUrl.value = "";
  if (cancel) cancel.hidden = true;
}

function wireWgSheets() {
  const form = document.querySelector("#wgSheetForm");
  const cancel = document.querySelector("#wgSheetCancel");
  if (!form) return;
  form.addEventListener("submit", saveWgSheet);
  cancel?.addEventListener("click", cancelEditWgSheet);
}

function wireCopyWgUrls() {
  const button = document.querySelector("#copyWgUrls");
  if (!button) return;
  button.addEventListener("click", copyWgUrls);
}

async function copyWgUrls() {
  const note = document.querySelector("#copyWgUrlsNote");
  const slots = partySlotCounts();
  const text = wgUrlsClipboardText((appState.pcs || []).slice(0, slots.maxPartyPcs));
  if (!text) {
    if (note) note.textContent = "No public WG sheet URLs in the party list.";
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    const count = text.split("\r\n").length;
    if (note) note.textContent = `Copied ${count} WG URL${count === 1 ? "" : "s"} (one per line).`;
  } catch {
    if (note) note.textContent = "Could not copy. Select the URLs another way.";
  }
}

async function saveWgSheet(event) {
  event.preventDefault();
  const note = document.querySelector("#wgSheetNote");
  if (!appState.user?.email) {
    joinTheTest();
    return;
  }
  const data = Object.fromEntries(new FormData(event.target).entries());
  try {
    const result = await api("/api/wg-sheets", {
      method: "POST",
      body: {
        email: appState.user.email,
        url: data.url,
        replaceUrl: data.replaceUrl
      }
    });
    appState.user = result.user;
    appState.pcs = result.pcs;
    cancelEditWgSheet();
    renderWgSheetList();
    refreshTokenColors();
    renderPcs();
    if (note) note.textContent = "Saved.";
  } catch (error) {
    if (note) {
      note.textContent = error.code === "sheet_limit"
        ? "Six sheet links max. Delete one before adding another."
        : error.status === 400
        ? "Need a public /sheet/ link on amba or wgui, and Public Character must be on. Six links max."
        : "Could not save that sheet link.";
    }
  }
}

async function includePartyPc(pc, name = "this PC") {
  const note = document.querySelector("#wgSheetNote");
  if (!appState.user?.email) return;
  const perPlayer = partySlotCounts().maxPcsPerPlayer;
  const inPartyCount = (appState.user.wgSheets || []).filter((sheet) => sheet.inParty !== false).length;
  if (inPartyCount >= perPlayer) {
    const message = `You already have ${perPlayer} PC${perPlayer === 1 ? "" : "s"} in the party. Remove one from Signup before adding ${name}.`;
    if (note) note.textContent = message;
    window.alert(message);
    return;
  }
  try {
    const result = await api("/api/party-pcs", {
      method: "POST",
      body: {
        email: appState.user.email,
        url: pc.url || "",
        privateExportName: pc.privateExportName || ""
      }
    });
    appState.user = result.user;
    appState.pcs = result.pcs;
    renderWgSheetList();
    refreshTokenColors();
    renderPcs();
    if (note) note.textContent = `Added ${name} to the party.`;
  } catch (error) {
    const message = error.code === "party_per_player_limit"
      ? `You already have ${perPlayer} PC${perPlayer === 1 ? "" : "s"} in the party. Remove one from Signup before adding another.`
      : "Could not add that PC to the party.";
    if (note) note.textContent = message;
    window.alert(message);
  }
}

async function excludePartyPc(pc) {
  if (!appState.user?.email) return;
  const params = new URLSearchParams({
    email: appState.user.email
  });
  if (pc.url) params.set("url", pc.url);
  if (pc.privateExportName) params.set("privateExportName", pc.privateExportName);
  if (pc.handle) params.set("handle", pc.handle);
  try {
    const result = await api(
      `/api/party-pcs?${params.toString()}`,
      { method: "DELETE" }
    );
    appState.user = result.user;
    appState.pcs = result.pcs;
    renderWgSheetList();
    refreshTokenColors();
    renderPcs();
  } catch {
    window.alert("Could not remove that PC from the party.");
  }
}

async function deleteWgSheet(url) {
  const note = document.querySelector("#wgSheetNote");
  if (!appState.user?.email) return;
  const ok = await askConfirm("Remove this sheet link from WG? It will also leave the party list.", {
    title: "Remove sheet link?",
    ok: "Remove"
  });
  if (!ok) return;
  try {
    const result = await api(
      `/api/wg-sheets?email=${encodeURIComponent(appState.user.email)}&url=${encodeURIComponent(url)}`,
      { method: "DELETE" }
    );
    appState.user = result.user;
    appState.pcs = result.pcs;
    cancelEditWgSheet();
    renderWgSheetList();
    refreshTokenColors();
    renderPcs();
    if (note) note.textContent = "Deleted.";
  } catch {
    if (note) note.textContent = "Could not delete that link.";
  }
}

async function savePrivateCharacter(name) {
  const note = document.querySelector("#privateCharacterNote") || document.querySelector("#wgSheetNote");
  if (!appState.user?.email) return;
  try {
    const result = await api("/api/private-characters", {
      method: "POST",
      body: {
        email: appState.user.email,
        name
      }
    });
    appState.user = result.user;
    appState.pcs = result.pcs;
    renderWgSheetList();
    refreshTokenColors();
    renderPcs();
    const saved = (appState.user.wgSheets || []).find((sheet) => sheet.privateExportName === name);
    if (note) {
      note.textContent = saved?.inParty === false
        ? "Saved private character. It is outside the party list until there is room."
        : "Added private character.";
    }
  } catch (error) {
    const perPlayer = partySlotCounts().maxPcsPerPlayer;
    const message = error.code === "sheet_limit"
      ? "Six character options max. Remove one before adding another."
      : error.code === "party_per_player_limit"
      ? `You already have ${perPlayer} PC${perPlayer === 1 ? "" : "s"} in the party. Remove one from Signup before adding another.`
      : error.code === "forbidden"
      ? "That upload belongs to another player."
      : "Could not add that private character.";
    if (note) note.textContent = message;
    window.alert(message);
  }
}

async function deletePrivateCharacter(name) {
  const note = document.querySelector("#privateCharacterNote") || document.querySelector("#wgSheetNote");
  if (!appState.user?.email) return;
  const ok = await askConfirm("Remove this private character choice from WG? The uploaded JSON file stays in Uploads.", {
    title: "Remove private choice?",
    ok: "Remove"
  });
  if (!ok) return;
  try {
    const result = await api(
      `/api/private-characters?email=${encodeURIComponent(appState.user.email)}&name=${encodeURIComponent(name)}`,
      { method: "DELETE" }
    );
    appState.user = result.user;
    appState.pcs = result.pcs;
    renderWgSheetList();
    refreshTokenColors();
    renderPcs();
    if (note) note.textContent = "Removed private character.";
  } catch {
    if (note) note.textContent = "Could not remove that private character.";
  }
}

function wireWgDrop() {
  const drop = document.querySelector("#wgDrop");
  const input = document.querySelector("#wgDropInput");
  if (!drop || !input) return;
  drop.addEventListener("click", (event) => {
    if (!appState.user?.email) {
      event.preventDefault();
      joinTheTest();
    }
  });
  input.addEventListener("change", () => {
    uploadWgFiles(input.files);
    input.value = "";
  });
  drop.addEventListener("dragover", (event) => {
    event.preventDefault();
    drop.classList.add("is-over");
  });
  drop.addEventListener("dragleave", () => drop.classList.remove("is-over"));
  drop.addEventListener("drop", (event) => {
    event.preventDefault();
    drop.classList.remove("is-over");
    if (!appState.user?.email) {
      joinTheTest();
      return;
    }
    uploadWgFiles(event.dataTransfer.files);
  });
}

async function uploadWgFiles(fileList) {
  const note = document.querySelector("#wgDropNote");
  if (!appState.user?.email) {
    joinTheTest();
    return;
  }
  const files = [...fileList || []].filter((file) => /\.json$/i.test(file.name));
  if (!files.length) {
    if (note) note.textContent = "JSON files only.";
    return;
  }
  try {
    let listing = null;
    for (const file of files) {
      const content = await file.text();
      listing = await api("/api/wg-exports", {
        method: "POST",
        body: {
          email: appState.user.email,
          filename: file.name,
          content
        }
      });
    }
    renderWgExports(listing);
    if (note) note.textContent = `Saved. ${listing.usedLabel} of ${listing.capLabel} used.`;
  } catch (error) {
    if (note) {
      note.textContent = String(error.message || "").includes("413")
        ? "File upload space is full."
        : "Could not save that file.";
    }
  }
}

async function refreshWgExports() {
  const list = document.querySelector("#wgFileList");
  const privateChoices = document.querySelector("#privateCharacterChoices");
  if (!list && !privateChoices) return;
  if (!appState.user?.email) {
    appState.wgExports = null;
    list?.replaceChildren();
    renderPrivateCharacterChoices();
    const note = document.querySelector("#wgDropNote");
    if (note) note.textContent = "";
    return;
  }
  try {
    const listing = await api(`/api/wg-exports?email=${encodeURIComponent(appState.user.email)}`);
    renderWgExports(listing);
  } catch {
    appState.wgExports = null;
    list?.replaceChildren();
    renderPrivateCharacterChoices();
  }
}

function renderWgExports(listing) {
  const list = document.querySelector("#wgFileList");
  const note = document.querySelector("#wgDropNote");
  if (!listing) return;
  appState.wgExports = listing;
  if (list) {
    list.replaceChildren();
    for (const file of listing.files || []) {
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.href = `/api/wg-exports/file?name=${encodeURIComponent(file.name)}&email=${encodeURIComponent(appState.user.email)}`;
      link.textContent = file.name;
      const meta = document.createElement("span");
      meta.textContent = [file.handle, formatLocalBytes(file.size)].filter(Boolean).join(" · ");
      item.append(link, meta);
      if (file.mine) {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "file-remove";
        remove.setAttribute("aria-label", `Delete ${file.name}`);
        remove.textContent = "×";
        remove.addEventListener("click", () => deleteOwnedWgExport(file.name));
        item.append(remove);
      }
      list.append(item);
    }
  }
  renderPrivateCharacterChoices();
  if (note && listing.usedLabel) {
    note.textContent = `${listing.usedLabel} of ${listing.capLabel} used.`;
  }
}

async function deleteOwnedWgExport(name) {
  const note = document.querySelector("#wgDropNote");
  if (!appState.user?.email) return;
  if (!confirm(`Delete ${name}?`)) return;
  try {
    const listing = await api(
      `/api/wg-exports/file?name=${encodeURIComponent(name)}&email=${encodeURIComponent(appState.user.email)}`,
      { method: "DELETE" }
    );
    renderWgExports(listing);
    appState.user.wgSheets = (appState.user.wgSheets || []).filter((sheet) => sheet.privateExportName !== name);
    appState.pcs = (appState.pcs || []).filter((pc) => pc.privateExportName !== name);
    renderWgSheetList();
    renderPcs();
    if (note) note.textContent = `Deleted. ${listing.usedLabel} of ${listing.capLabel} used.`;
  } catch {
    if (note) note.textContent = "Could not delete that file.";
  }
}

function formatLocalBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

start();
