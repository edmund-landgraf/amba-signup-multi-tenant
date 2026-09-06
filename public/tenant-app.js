const root = document.querySelector("#app");
const boot = JSON.parse(root.dataset.state || "{}");
let ctx = boot;
let current = null;
let mySheets = [];

const slots = [
  ["signup", "Signup"],
  ["videos", "Videos"],
  ["session", "Session"],
  ["vtt", "VTT"],
  ["character", "Character"],
  ["combat", "Combat"],
  ["custom", "Campaign Notes"],
  ["questionnaire", "Questionnaire"],
  ["feedback", "Feedback"]
];

start().catch(showError);

async function start() {
  const path = location.pathname.split("/").filter(Boolean);
  if (!path.length) return loadEntry();
  if (path[0] === "gm") return loadGmManager();
  if (path[0] === "admin") return loadAdminManager();
  if (path[0] === "user" && path[2] === "campaign" && path[3]) return loadAdventure(path[1], path[3]);
  if (path.length >= 2) return loadAdventure(path[0], path[1]);
  return loadEntry();
}

function loadEntry() {
  root.innerHTML = layout(`<main class="entry-page"><div class="entry-mark">${esc(ctx.community.name)}</div><p class="eyebrow">Signup Play control plane</p><h1>Choose your workspace</h1><p class="entry-copy">Manage campaign instances or review every host and signup site from one place.</p><div class="entry-actions"><a class="entry-choice" href="/gm"><strong>GMs</strong><span>Manage your signup sites and campaigns</span></a><div class="entry-choice entry-choice-disabled" aria-disabled="true"><strong>Admin</strong><span>Super-admin review is next</span><small>Coming next</small></div></div></main>`);
}

async function loadGmManager() {
  if (!ctx.user) return authPage("GM sign in", "Sign in to manage your signup sites.", "/gm");
  const mine = await api("/api/my/signup-sheets");
  mySheets = mine.sheets || [];
  root.innerHTML = layout(`<section class="manager-header"><div><p class="eyebrow">GM workspace</p><h1>Your campaigns</h1><p>Each campaign is one isolated AMBA signup site. You can provision up to ${mine.limit || 3}.</p></div><div class="account"><span>${esc(ctx.user.handle || ctx.user.email)}</span></div></section><section class="manager-toolbar"><div><p class="eyebrow">Signup sheets</p><strong>${mySheets.length}/${mine.limit || 3} sheets</strong></div><button class="button" id="openNewCampaign" type="button">Create signup sheet</button></section><section class="campaign-manager-grid">${mySheets.map(gmCampaignCard).join("") || `<div class="empty-state"><h2>No campaigns yet</h2><p>Provision your first AMBA signup site to get started.</p></div>`}</section>${createAdventureForm(mine)}`);
  bindCommon();
  const newCampaignModal = document.querySelector("#newCampaignModal");
  document.querySelector("#openNewCampaign")?.addEventListener("click", async () => { resetNewCampaignForm(); newCampaignModal?.showModal(); await loadAmbaModules(); });
  document.querySelector("#closeNewCampaign")?.addEventListener("click", () => newCampaignModal?.close());
  document.querySelector("#cancelNewCampaign")?.addEventListener("click", () => newCampaignModal?.close());
  newCampaignModal?.addEventListener("click", (event) => { if (event.target === newCampaignModal) newCampaignModal.close(); });
  document.querySelector("#createAdventure")?.addEventListener("submit", createAdventure);
  newCampaignModal?.addEventListener('show', loadAmbaModules);
  document.querySelector('#setupSource')?.addEventListener('change', () => { updateSetupSourceMode(); loadAmbaModules(); });
  document.querySelector('#ambaModuleId')?.addEventListener('change', loadSelectedAmbaModule);
  document.querySelectorAll("[data-delete-campaign]").forEach((button) => button.addEventListener("click", deleteCampaign));
}

async function loadAdminManager() {
  if (!ctx.user) return authPage("Admin sign in", "Sign in with the super-admin account to review the control plane.", "/admin");
  if (!ctx.user.roles?.includes("super_admin")) return showError(new Error("This workspace is restricted to the super admin."));
  const users = await api("/api/super/users");
  const status = await api("/api/super/adventure-status");
  root.innerHTML = layout(`<section class="manager-header"><div><p class="eyebrow">Super admin</p><h1>Platform overview</h1><p>Review every GM, campaign instance, approval, and signup status.</p></div><div class="account"><span>${esc(ctx.user.handle || ctx.user.email)}</span></div></section>${superAdminPanelMarkup(users, status)}`);
  bindCommon();
  document.querySelector("#communityPolicyForm")?.addEventListener("submit", saveCommunityPolicy);
  document.querySelectorAll("[data-approval]").forEach((button) => button.addEventListener("click", decideApproval));
  document.querySelectorAll("[data-super-tab]").forEach((button) => button.addEventListener("click", switchSuperTab));
}

function authPage(title, copy, destination) {
  root.innerHTML = layout(`<main class="auth-page"><a class="back-link" href="/">← Back</a><p class="eyebrow">${esc(ctx.community.name)}</p><h1>${esc(title)}</h1><p>${esc(copy)}</p><form id="loginForm" class="auth-form" data-destination="${esc(destination)}"><label>Email<input type="email" name="email" placeholder="you@example.com" required></label><label>Password<input type="password" name="password" minlength="8" required></label><p id="authError" class="auth-error" role="alert" hidden></p><div class="auth-actions"><button name="intent" value="login">Log in</button><button class="secondary" name="intent" value="register">Create account</button><button class="secondary" id="googleAuth" type="button">Google</button></div></form></main>`);
  bindCommon();
}

function gmCampaignCard(sheet) {
  const base = campaignPath(sheet);
  const previewOnly = sheet.status !== "live";
  return `<article class="campaign-manager-card"><div class="campaign-card-top"><div><p class="eyebrow">${previewOnly ? "Preview" : "Live campaign"}</p><h2>${esc(sheet.title)}</h2><p>${esc(sheet.setupSource || "manual")} setup</p></div><span class="status-pill">${previewOnly ? esc(sheet.approvalStatus || "pending") : "live"}</span></div><div class="campaign-card-stats"><span><strong>${sheet.playerCount}</strong> players</span><span><strong>${sheet.slotCount}</strong> slots</span><span><strong>${sheet.yesVotes}</strong> yes</span></div><div class="campaign-card-actions"><a class="button" href="${base}/admin">Open admin</a><a class="button secondary" href="${base}/signup">Preview site</a><button class="danger-button" data-delete-campaign="${esc(sheet.id)}">Delete</button></div></article>`;
}
function campaignPath(item) { return `/user/${encodeURIComponent(item.ownerUserId || ctx.user.id)}/campaign/${encodeURIComponent(item.id)}`; }
async function deleteCampaign(event) {
  const id = event.currentTarget.dataset.deleteCampaign;
  const sheet = mySheets.find((item) => item.id === id);
  if (!sheet || !confirm(`Delete ${sheet.title}? This removes its signup site and player data.`)) return;
  await api(`/api/my/signup-sheets/${encodeURIComponent(id)}`, { method: "DELETE" });
  await loadGmManager();
}
function superAdminPanelMarkup(users, status) {
  const pending = status.adventures.filter((a) => a.approvalStatus === "pending");
  return `<section class="band super-admin"><nav class="super-tabs"><button type="button" class="super-tab active" data-super-tab="approvals">Approvals</button><button type="button" class="super-tab" data-super-tab="campaigns">Campaign status</button><button type="button" class="super-tab" data-super-tab="users">Users & settings</button></nav><section class="super-panel" data-super-panel="approvals"><h2>Approval queue</h2>${pending.map((a) => `<article class="approval-row"><div><strong>${esc(a.title)}</strong><small>${esc(a.ownerHandle || "Unknown GM")}</small></div><div class="campaign-actions"><a class="button secondary" href="${esc(a.previewUrl)}">Preview</a><button data-approval="approve" data-adventure="${esc(a.id)}">Approve</button><button class="danger-button" data-approval="reject" data-adventure="${esc(a.id)}">Reject</button></div></article>`).join("") || "<p>No pending approvals.</p>"}</section><section class="super-panel" data-super-panel="campaigns" hidden><h2>Campaign status</h2><div class="campaign-status-table">${status.adventures.map(campaignStatusRow).join("") || "<p>No campaigns yet.</p>"}</div></section><section class="super-panel" data-super-panel="users" hidden><h2>Platform settings</h2><form id="communityPolicyForm" class="policy-form"><label>Host provisioning<select name="hostApprovalMode"><option value="self_serve" ${ctx.community.hostApprovalMode === "self_serve" ? "selected" : ""}>Self serve</option><option value="approval_required" ${ctx.community.hostApprovalMode === "approval_required" ? "selected" : ""}>Require approval</option></select></label><button>Save setting</button></form><h2>Users</h2><div class="admin-grid">${users.users.map((u) => `<p><strong>${esc(u.handle)}</strong><small>${esc(u.email)} · ${esc(u.roles.join(", "))}</small></p>`).join("")}</div></section></section>`;
}
async function loadAdventure(userId, adventureId) {
  current = await api(`/api/${userId}/${adventureId}/state`);
  const adv = current.adventure;
  const routeParts = location.pathname.split("/").filter(Boolean);
  const routeMode = routeParts[0] === "user" ? (routeParts[4] || "signup") : (routeParts[2] || "signup");
  const slot = routeMode === "admin" ? "signup" : routeMode;
  const enabledSlots = slots.filter(([key]) => key === "signup" || key === "session" || key === "videos" || adv.pageFlags?.[key]);
  root.innerHTML = layout(`
    <section class="toolbar adventure-head">
      <div>
        <p class="eyebrow">${esc(current.community.name)} / ${esc(current.owner.handle)}</p>
        <h1>${esc(adv.title)}</h1>
        <p>${esc(adv.subtitle || adv.hook || "Community-hosted adventure signup")}</p>${adv.status === "live" ? "" : `<p class="status-pill">Preview only · ${esc(adv.approvalStatus || "pending")}</p>`}
      </div>
      ${accountControls()}
    </section>
    <nav class="tabs">${enabledSlots.map(([key, label]) => `<button class="tab ${key === slot ? "active" : ""}" data-slot="${key}">${esc(labelFor(key, adv, label))}</button>`).join("")}</nav>
    <main id="slotView"></main>
  `);
  bindCommon();
  document.querySelectorAll(".tab").forEach((button) => button.addEventListener("click", () => renderSlot(button.dataset.slot)));
  await renderSlot(slot);
}

async function renderSlot(slot) {
  document.querySelectorAll(".tab").forEach((button) => button.classList.toggle("active", button.dataset.slot === slot));
  const view = document.querySelector("#slotView");
  if (slot === "videos") {
    view.innerHTML = videoView(current.adventure.videoUrl);
    return;
  }  if (slot === "signup") {
    view.innerHTML = signupView();
    document.querySelectorAll("[data-vote]").forEach((button) => button.addEventListener("click", vote));
    return;
  }
  if (slot === "questionnaire") {
    const q = await api(`/api/${current.owner.id}/${current.adventure.slug}/questionnaire`);
    view.innerHTML = questionnaireView(q);
    document.querySelector("#questionnaireForm")?.addEventListener("submit", submitQuestionnaire);
    document.querySelector("#questionsForm")?.addEventListener("submit", saveQuestions);
    return;
  }
  if (slot === "feedback") {
    const feedback = await api(`/api/${current.owner.id}/${current.adventure.slug}/feedback`);
    view.innerHTML = feedbackView(feedback);
    document.querySelector("#feedbackForm")?.addEventListener("submit", submitFeedback);
    return;
  }
  const page = await api(`/api/${current.owner.id}/${current.adventure.slug}/pages/${slot}`);
  view.innerHTML = pageView(page);
  document.querySelector("#pageForm")?.addEventListener("submit", savePage);
}

function feedbackView(data) {
  const choices = data.choices || [];
  const selected = new Set(data.feedback?.choices || []);
  return `<section class="band"><h2>Feedback</h2><p>Share a quick note with the GM about how this campaign is working for you.</p><form id="feedbackForm">${ctx.user ? "" : playerIdentityFields()}<div class="feedback-choices">${choices.map((choice) => `<label class="check-row"><input type="checkbox" name="choice" value="${esc(choice)}" ${selected.has(choice) ? "checked" : ""}> ${esc(choice)}</label>`).join("")}</div><label>Notes<textarea name="note" rows="6" placeholder="Anything else?">${esc(data.feedback?.note || "")}</textarea></label><button>Save feedback</button></form></section>`;
}
function videoView(url) {
  const source = String(url || "").trim();
  if (!source) return `<section class="band video-panel"><h2>Videos</h2><div class="video-frame video-frame-empty"><span>Video coming soon</span></div></section>`;
  const safeUrl = esc(source);
  return `<section class="band video-panel"><h2>Videos</h2><div class="video-frame"><iframe src="${safeUrl}" title="Campaign video" loading="lazy" allowfullscreen></iframe></div></section>`;
}
function signupView() {
  const rows = current.times.map((time) => {
    const yes = current.signups.filter((signup) => signup.votes?.[time.id] === "yes").length;
    const mine = current.signups.find((signup) => signup.userId === ctx.user?.id)?.votes?.[time.id] || "";
    return `<article class="card time-row"><div><h3>${esc(time.label)}</h3><p>${esc(time.date)} ${esc(time.time)} ${esc(time.timezone)} · ${yes}/${time.cap || current.adventure.targetPlayers} yes</p></div><div class="vote-row">${["yes", "maybe", "no"].map((v) => `<button data-vote="${v}" data-time="${time.id}" class="${mine === v ? "selected" : ""}">${v}</button>`).join("")}</div></article>`;
  }).join("");
  const hook = current.adventure.hook || "Pick the sessions that work for you.";
  const hookContent = current.adventure.playerHookUrl
    ? `<div class="player-hook-frame"><iframe src="${esc(current.adventure.playerHookUrl)}" title="Player Hook" loading="lazy"></iframe></div>` 
    : `<div class="player-hook-reading">${markdown(hook)}</div>`;
  return `<section class="band signup-intro"><div class="section-kicker">The invitation</div><h2>Signup</h2>${hookContent}${ctx.user ? "" : playerIdentityFields()}</section><section class="list">${rows || "<p>No session times yet.</p>"}</section>${signupSettingsForm()}${gmTimeForm()}`;
}

function playerIdentityFields() {
  const requiresPassword = Boolean(current?.adventure?.signupSettings?.playerPasswordRequired);
  return `<div class="player-identity"><label>Player name <input id="playerHandle" name="handle" placeholder="Display name" required></label><label>Email <input id="playerEmail" name="email" type="email" placeholder="${requiresPassword ? "Required" : "Optional"}" ${requiresPassword ? "required" : ""}></label>${requiresPassword ? `<label>Password <input id="playerPassword" name="password" type="password" minlength="8" required></label>` : ""}</div>`;
}

function playerIdentityBody() {
  if (ctx.user) return {};
  const requiresPassword = Boolean(current?.adventure?.signupSettings?.playerPasswordRequired);
  const handle = document.querySelector("#playerHandle")?.value?.trim();
  const email = document.querySelector("#playerEmail")?.value?.trim();
  const password = document.querySelector("#playerPassword")?.value || "";
  if (!handle) throw new Error("Enter a player name first.");
  if (requiresPassword && !email) throw new Error("Enter an email for this signup sheet.");
  if (requiresPassword && !password) throw new Error("Enter your player password.");
  return { handle, email, password };
}
function pageView(result) {
  const page = result.payload.page;
  const rendered = page.format === "html" ? page.body : markdown(page.body);
  return `<section class="band page-body"><div class="page-title"><div><p class="eyebrow">${esc(result.provider)}</p><h2>${esc(page.title)}</h2></div></div><div class="content">${rendered}</div></section>${current.canManage ? `<section class="band"><h2>Edit page</h2><form id="pageForm" data-slot="${esc(page.slot)}"><input name="title" value="${esc(page.title)}" ${page.slot === "custom" ? "" : "readonly"}><select name="format"><option value="markdown" ${page.format === "markdown" ? "selected" : ""}>Markdown</option><option value="html" ${page.format === "html" ? "selected" : ""}>HTML</option></select><textarea name="body" rows="12">${esc(page.body)}</textarea><button>Save page</button></form></section>` : ""}`;
}

function questionnaireView(q) {
  const questions = q.questionnaire.questions || [];
  return `<section class="band"><h2>Questionnaire</h2>${questions.length ? `<form id="questionnaireForm">${ctx.user ? "" : playerIdentityFields()}${questions.map((item) => `<label>${esc(item.label)}${item.type === "textarea" ? `<textarea name="${esc(item.id)}"></textarea>` : `<input name="${esc(item.id)}" ${item.required ? "required" : ""}>`}</label>`).join("")}<button>Submit</button></form>` : `<p>No questions yet.</p>`}</section>${current.canManage ? `<section class="band"><h2>GM questions</h2><form id="questionsForm"><textarea name="questions" rows="8" placeholder="One question per line">${esc(questions.map((item) => item.label).join("\n"))}</textarea><button>Save questions</button></form></section>` : ""}`;
}

function signupSettingsForm() {
  if (!current.canManage) return "";
  const checked = current.adventure.signupSettings?.playerPasswordRequired ? "checked" : "";
  return `<section class="band"><h2>Signup settings</h2><form id="signupSettingsForm"><label class="check-row"><input type="checkbox" name="playerPasswordRequired" ${checked}> Require password when players use email</label><p class="form-note">Default is off. Handles stay passwordless; when enabled, player email submissions attach to a password hash.</p><button>Save signup settings</button></form></section>`;
}
function gmTimeForm() {
  if (!current.canManage) return "";
  return `<section class="band"><h2>Add session time</h2><form id="timeForm" class="grid-form"><input name="label" placeholder="Label"><input name="date" type="date"><input name="time" type="time"><input name="timezone" value="Pacific"><input name="cap" type="number" min="1" max="12" value="4"><button>Add</button></form></section>`;
}

function mySignupSheetsGrid(mine) {
  const sheets = mine.sheets || [];
  const rows = sheets.map((sheet) => `<tr data-sheet-row="${esc(sheet.id)}" data-href="${esc(sheet.previewUrl)}" tabindex="0"><td><strong>${esc(sheet.title)}</strong><small>${esc(sheet.slug)}</small></td><td>${esc(sheet.status)} / ${esc(sheet.approvalStatus)}</td><td>${sheet.playerCount}</td><td>${sheet.yesVotes} yes · ${sheet.maybeVotes} maybe · ${sheet.noVotes} no</td><td>${sheet.slotCount}</td><td>${sheet.nextSlot ? `${esc(sheet.nextSlot.date || "")} ${esc(sheet.nextSlot.time || "")}` : "-"}</td></tr>`).join("");
  return `<section class="band"><div class="section-head"><div><h2>My signup sheets</h2><p>${sheets.length}/${mine.limit || 3} signup sheets used</p></div></div><div class="sheet-grid-wrap"><table class="sheet-grid"><thead><tr><th>Signup sheet</th><th>Status</th><th>Players</th><th>Responses</th><th>Slots</th><th>Next slot</th></tr></thead><tbody>${rows || `<tr><td colspan="6">No signup sheets yet.</td></tr>`}</tbody></table></div></section>`;
}

function createAdventureForm(mine = { limit: 3, sheets: [] }) {
  const atLimit = (mine.sheets || []).length >= (mine.limit || 3);
  if (atLimit) return `<dialog id="newCampaignModal" class="campaign-modal"><form method="dialog" class="modal-panel"><button class="modal-close" value="cancel">Close</button><p class="eyebrow">GM workspace</p><h2>Campaign limit reached</h2><p>You have reached the three signup sheet limit.</p></form></dialog>`;
  return `<dialog id="newCampaignModal" class="campaign-modal"><form id="createAdventure" class="modal-panel"><button class="modal-close" id="closeNewCampaign" type="button">Close</button><p class="eyebrow">New signup sheet</p><h2>Create a signup sheet</h2><p>Choose a published adventure from your connected AMBA account.</p><p class="amba-connection" id="ambaModuleStatus">Checking AMBA connection...</p><label>Setup source<select id="setupSource" name="setupSource"><option value="connect">AMBA connected</option><option value="manual">Manual setup</option></select></label><label>Admin Password<input name="adminPassword" type="password" minlength="8" autocomplete="new-password" placeholder="At least 8 characters" required></label><div class="grid-form"><label>Adventure title<select id="ambaModuleId" name="ambaModuleId" required><option value="">Select a published adventure</option></select></label><label>Subtitle<textarea id="ambaSubtitle" name="subtitle" rows="2" placeholder="Loaded from AMBA"></textarea></label></div><label>Player hook / intro<div class="hook-tools" id="manualHookTools" hidden><button type="button" data-md="**bold**">Bold</button><button type="button" data-md="*italic*">Italic</button><button type="button" data-md="# Heading">Heading</button><button type="button" data-md="- List item">List</button><button type="button" data-md="[link text](https://)">Link</button><button type="button" data-popout>Pop out</button></div><textarea id="manualHookEditor" class="manual-hook-editor" placeholder="Write the player hook in Markdown..."></textarea><div id="ambaHookEditor" class="hook-editor" contenteditable="true" data-placeholder="Loaded from AMBA" aria-label="Player hook / intro"></div><textarea id="ambaHook" name="hook" hidden></textarea></label><div class="grid-form"><label>Adventure summary URL<input id="ambaSummaryUrl" name="adventureSummaryUrl" readonly></label><label>Player hook URL<input id="ambaHookUrl" name="playerHookUrl" readonly></label></div><p class="form-note" id="createAdventureNote" aria-live="polite"></p><div class="modal-actions"><button class="secondary" id="cancelNewCampaign" type="button">Cancel</button><button type="submit">Create signup sheet</button></div></form></dialog>`;
}

function resetNewCampaignForm() {
  const form = document.querySelector("#createAdventure");
  if (!form) return;
  form.reset();
  form.querySelector("input[name=title]")?.remove();
  document.querySelector("#manualHookEditor")?.replaceChildren();
  const manualHook = document.querySelector("#manualHookEditor"); if (manualHook) manualHook.value = "";
  const hiddenHook = document.querySelector("#ambaHook"); if (hiddenHook) hiddenHook.value = "";
  setHookPreview("");
  ["#ambaSubtitle", "#ambaSummaryUrl", "#ambaHookUrl"].forEach((selector) => { const field = document.querySelector(selector); if (field) field.value = ""; });
  const status = document.querySelector("#ambaModuleStatus");
  if (status) status.textContent = "Checking AMBA connection...";
  const note = document.querySelector("#createAdventureNote");
  if (note) note.textContent = "";  updateSetupSourceMode();
}

async function loadAmbaModules() {
  const select = document.querySelector("#ambaModuleId");
  const status = document.querySelector("#ambaModuleStatus");
  if (!select || !status || document.querySelector("#setupSource")?.value === "manual") return;
  try {
    const response = await fetch("http://localhost:5190/api/modules?status=published", { credentials: "include", mode: "cors", headers: { accept: "application/json" } });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "AMBA is not connected");
    const modules = Array.isArray(data) ? data : (data.modules || data.items || []);
    select.innerHTML = `<option value="">Select a published adventure</option>${modules.map((module) => `<option value="${esc(module.id || module._id || "")}">${esc(module.title || module.name || "Untitled adventure")}</option>`).join("")}`;
    status.textContent = "AMBA connected";
    if (modules.length === 1) { select.value = select.options[1].value; await loadSelectedAmbaModule(); }
  } catch (error) { status.textContent = "AMBA not connected. Open AMBA, log in, then refresh."; }
}

function setHookPreview(url) {
  const editor = document.querySelector("#ambaHookEditor");
  if (!editor) return;
  editor.contentEditable = "false";
  const previewUrl = url ? `/api/amba/player-hook?url=${encodeURIComponent(url)}` : "";
  editor.innerHTML = previewUrl ? `<iframe src="${previewUrl}" title="Player Hook preview" loading="lazy"></iframe>` : "";
}

function syncManualHook() {
  const editor = document.querySelector("#manualHookEditor");
  const field = document.querySelector("#ambaHook");
  if (editor && field) field.value = editor.value;
}

function insertMarkdown(text) {
  const editor = document.querySelector("#manualHookEditor");
  if (!editor) return;
  const start = editor.selectionStart;
  const end = editor.selectionEnd;
  const selected = editor.value.slice(start, end) || text;
  const value = editor.value.slice(0, start) + text.replace(text, selected) + editor.value.slice(end);
  editor.value = value;
  editor.focus();
  editor.setSelectionRange(start + text.length, start + text.length + selected.length);
  syncManualHook();
}

function updateSetupSourceMode() {
  const manual = document.querySelector("#setupSource")?.value === "manual";
  const status = document.querySelector("#ambaModuleStatus");
  const tools = document.querySelector("#manualHookTools");
  const manualEditor = document.querySelector("#manualHookEditor");
  const ambaEditor = document.querySelector("#ambaHookEditor");
  const select = document.querySelector("#ambaModuleId");
  const titleField = select?.closest("label");
  const summaryFields = document.querySelectorAll("#ambaSummaryUrl, #ambaHookUrl");
  if (status) status.textContent = manual ? "Manual setup" : "Checking AMBA connection...";
  if (tools) tools.hidden = !manual;
  if (manualEditor) manualEditor.hidden = !manual;
  if (ambaEditor) { ambaEditor.hidden = manual; ambaEditor.contentEditable = manual ? "false" : "true"; }
  summaryFields.forEach((field) => { const label = field.closest("label"); if (label) label.hidden = manual; });
  if (manual && select && titleField) {
    const input = document.createElement("input");
    input.id = "ambaModuleId"; input.name = "title"; input.placeholder = "Adventure title"; input.required = true;
    select.replaceWith(input);
  }
  if (!manual) { const input = document.querySelector("#ambaModuleId"); if (input?.tagName === "INPUT") { const next = document.createElement("select"); next.id = "ambaModuleId"; next.name = "ambaModuleId"; next.required = true; next.innerHTML = `<option value="">Select a published adventure</option>`; input.replaceWith(next); } }
  document.querySelectorAll("#manualHookTools [data-md]").forEach((button) => {
    button.onclick = () => insertMarkdown(button.dataset.md || "");
  });
  document.querySelector("#manualHookTools [data-popout]")?.addEventListener("click", (event) => {
    const panel = document.querySelector("#newCampaignModal");
    const open = panel?.classList.toggle("editor-popout");
    event.currentTarget.textContent = open ? "Close pop-out" : "Pop out";
  });
  manualEditor?.addEventListener("input", syncManualHook);
}
function setHookEditor(value) {
  const text = String(value || "");
  const field = document.querySelector("#ambaHook");
  const editor = document.querySelector("#ambaHookEditor");
  if (field) field.value = text;
  if (editor) editor.innerHTML = markdown(text);
}

function ambaPlayerHookContent(module) {
  const pageId = module?.playerHookPageId || "";
  const narratives = Array.isArray(module?.narratives) ? module.narratives : [];
  const narrative = narratives.find((item) => item.id === pageId);
  if (narrative) return narrative.content || narrative.body || narrative.markdown || "";
  const walk = (nodes) => {
    for (const node of Array.isArray(nodes) ? nodes : []) {
      if (node.id === pageId) return node.content || node.body || node.markdown || node.html || "";
      const nested = walk(node.children || node.containers);
      if (nested) return nested;
    }
    return "";
  };
  return walk(module?.containers) || "";
}

async function loadSelectedAmbaModule() {
  const select = document.querySelector("#ambaModuleId");
  if (!select?.value) return;
  try {
    const response = await fetch(`http://localhost:5190/api/modules/${encodeURIComponent(select.value)}`, { credentials: "include", mode: "cors", headers: { accept: "application/json" } });
    const module = await response.json();
    if (!response.ok) throw new Error("Module details unavailable");
    const form = document.querySelector("#createAdventure");
    if (form && !form.querySelector("input[name=title]")) form.insertAdjacentHTML("afterbegin", `<input type="hidden" name="title" value="${esc(module.title || module.name || select.options[select.selectedIndex].textContent)}">`);
    document.querySelector("#ambaSubtitle").value = module.subtitle || module.subTitle || module.tagline || "";
    const hookUrl = module.playerHookUrl || "";
    setHookPreview(hookUrl);
    document.querySelector("#ambaSummaryUrl").value = module.adventureSummaryUrl || module.summaryUrl || "";
    document.querySelector("#ambaHookUrl").value = hookUrl;
  } catch (error) { document.querySelector("#createAdventureNote").textContent = error.message; }
}
function openSheetContextMenu(event) {
  event.preventDefault();
  const row = event.currentTarget;
  const sheet = mySheets.find((item) => item.id === row.dataset.sheetRow);
  if (!sheet) return;
  closeSheetContextMenu();
  const menu = document.createElement("div");
  menu.className = "context-menu";
  menu.style.left = `${event.clientX}px`;
  menu.style.top = `${event.clientY}px`;
  menu.innerHTML = `<button data-action="open">Open signup sheet</button><button data-action="copy">Copy preview URL</button><button data-action="status">Show status</button>`;
  menu.addEventListener("click", async (click) => {
    const action = click.target?.dataset?.action;
    if (action === "open") location.href = sheet.previewUrl;
    if (action === "copy") await navigator.clipboard?.writeText(location.origin + sheet.previewUrl);
    if (action === "status") alert(`${sheet.title}\n${sheet.status} / ${sheet.approvalStatus}\n${sheet.playerCount} players\n${sheet.yesVotes} yes, ${sheet.maybeVotes} maybe, ${sheet.noVotes} no`);
    closeSheetContextMenu();
  });
  document.body.append(menu);
}

function closeSheetContextMenu() {
  document.querySelector(".context-menu")?.remove();
}
async function superAdminPanel() {
  const users = await api("/api/super/users");
  const status = await api("/api/super/adventure-status");
  const pending = status.adventures.filter((a) => a.approvalStatus === "pending");
  return `<section class="band super-admin"><h2>Super admin</h2>
    <nav class="super-tabs" aria-label="Super admin sections">
      <button type="button" class="super-tab active" data-super-tab="approvals">Approvals</button>
      <button type="button" class="super-tab" data-super-tab="campaigns">Campaign status</button>
      <button type="button" class="super-tab" data-super-tab="users">Users & settings</button>
    </nav>
    <section class="super-panel" data-super-panel="approvals">
      <h3>Approval table</h3>
      ${pending.map((a) => `<article class="approval-row"><div><strong>${esc(a.title)}</strong><small>${esc(a.ownerHandle || "Unknown GM")} · ${esc(a.previewUrl)}</small></div><div class="vote-row"><a class="button" href="${esc(a.previewUrl)}">Preview</a><button data-approval="approve" data-adventure="${esc(a.id)}">Approve</button><button data-approval="reject" data-adventure="${esc(a.id)}">Reject</button></div></article>`).join("") || "<p>No pending host approvals.</p>"}
    </section>
    <section class="super-panel" data-super-panel="campaigns" hidden>
      <h3>Campaign status</h3>
      <div class="campaign-status-table">${status.adventures.map(campaignStatusRow).join("") || "<p>No campaigns yet.</p>"}</div>
    </section>
    <section class="super-panel" data-super-panel="users" hidden>
      <h3>Host setting</h3>
      <form id="communityPolicyForm" class="inline-form"><select name="hostApprovalMode"><option value="self_serve" ${ctx.community.hostApprovalMode === "self_serve" ? "selected" : ""}>Self serve</option><option value="approval_required" ${ctx.community.hostApprovalMode === "approval_required" ? "selected" : ""}>Require approval before live</option></select><button>Save setting</button></form>
      <h3>Users</h3>
      <div class="admin-grid">${users.users.map((u) => `<p><strong>${esc(u.handle)}</strong> ${esc(u.email)} <small>${esc(u.roles.join(", "))}</small></p>`).join("")}</div>
    </section>
  </section>`;
}

function campaignStatusRow(campaign) {
  const slots = campaign.slots.map((slot) => `<li><strong>${esc(slot.label || "Session")}</strong> <span>${esc(slot.status)}</span> <small>${esc(slot.date || "")}${slot.time ? ` ${esc(slot.time)}` : ""} · ${slot.yes}/${slot.cap} yes · ${slot.maybe} maybe · ${slot.no} no</small></li>`).join("") || "<li><span>No session slots</span></li>";
  const signups = campaign.signups.map((signup) => `<li><strong>${esc(signup.handle)}</strong> <span>${esc(signup.status)}</span></li>`).join("") || "<li><span>No player signups</span></li>";
  return `<article class="campaign-row">
    <div class="campaign-main"><h4>${esc(campaign.title)}</h4><p>${esc(campaign.ownerHandle || "Unknown GM")} · ${esc(campaign.status)} / ${esc(campaign.approvalStatus)}</p><a href="${esc(campaign.previewUrl)}">Preview</a></div>
    <div class="campaign-metrics"><strong>${campaign.signupCount}</strong><span>players</span><strong>${campaign.yesVotes}</strong><span>yes</span><strong>${campaign.maybeVotes}</strong><span>maybe</span><strong>${campaign.noVotes}</strong><span>no</span></div>
    <div><h5>Signup slots</h5><ul>${slots}</ul></div>
    <div><h5>Player status</h5><ul>${signups}</ul></div>
  </article>`;
}

function switchSuperTab(event) {
  const tab = event.currentTarget.dataset.superTab;
  document.querySelectorAll("[data-super-tab]").forEach((button) => button.classList.toggle("active", button.dataset.superTab === tab));
  document.querySelectorAll("[data-super-panel]").forEach((panel) => { panel.hidden = panel.dataset.superPanel !== tab; });
}
function adventureCard(adv) {
  const previewOnly = adv.status !== "live";
  const base = `/${adv.ownerUserId}/${adv.slug}`;
  return `<article class="card campaign-card"><div class="section-head"><div><p class="eyebrow">${previewOnly ? "Pending approval" : "Active campaign"}</p><h2>${esc(adv.title)}</h2><p>${esc(adv.hook || adv.subtitle || "AMBA campaign instance")}</p></div><span class="status-pill">${previewOnly ? "Preview" : "Live"}</span></div><div class="campaign-card-footer"><small>${esc(adv.setupSource || "manual")} setup · one AMBA adventure instance</small><div class="campaign-actions"><a class="button secondary" href="${base}/signup">Preview</a>${ctx.user && (ctx.user.id === adv.ownerUserId || ctx.user.roles?.includes("super_admin")) ? `<a class="button" href="${base}/admin">Manage</a>` : ""}</div></div></article>`;
}

function accountControls() {
  return `<div class="account">${ctx.user ? `<span>${esc(ctx.user.handle)}</span><button id="logout">Log out</button>` : `<button id="loginButton">Log in</button>`}</div>`;
}

function layout(body) {
  const authControl = ctx.user ? `<button id="headerLogout" class="header-login" type="button">Log out</button>` : `<a class="header-login" href="/gm">Log in</a>`;
  return `<div class="shell"><header><a href="/" class="brand">${esc(ctx.community.name)}</a><div class="header-menu"><div class="header-menu-row"><span>Signup Play</span>${authControl}<button id="themeToggle" class="theme-toggle" type="button" aria-label="Switch color mode"></button></div><div class="header-menu-row header-menu-sub"><button id="ambaPortalConnect" class="secondary" type="button">Connect AMBA</button></div></div></header>${body}</div>`;
}
function ambaPortalOrigins() {
  const host = String(location.hostname || "");
  if (host === "localhost" || host === "127.0.0.1") return [`${location.protocol}//${host}:5190`, `${location.protocol}//${host}:3101`];
  return ["https://amba.unwhelm.online"];
}

function setAmbaPortalConnection(connected, detail = "") {
  const button = document.querySelector("#ambaPortalConnect");
  if (!button) return;
  button.textContent = connected ? "Disconnect AMBA" : "Connect AMBA";
  button.classList.toggle("primary", connected);
  button.classList.toggle("secondary", !connected);
  button.title = detail || (connected ? "AMBA is connected in this browser" : "Connect to AMBA using the existing browser login");
  button.dataset.connected = connected ? "1" : "0";
}

async function probeAmbaPortal() {
  try {
    const response = await fetch("http://localhost:5190/api/modules?status=published", { credentials: "include", mode: "cors", headers: { accept: "application/json" } });
    if (response.ok && (response.headers.get("content-type") || "").includes("json")) return "Signup Play gateway";
  } catch {}
  return "";
}

async function bindAmbaPortalConnection() {
  const button = document.querySelector("#ambaPortalConnect");
  if (!button) return;
  const forcedOff = sessionStorage.getItem("ambaPortalDisconnected") === "1";
  const origin = forcedOff ? "" : await probeAmbaPortal();
  if (origin) setAmbaPortalConnection(true, `Connected to ${origin}`);
  else setAmbaPortalConnection(false);
  button.addEventListener("click", async () => {
    const connected = button.dataset.connected === "1";
    if (connected) {
      sessionStorage.setItem("ambaPortalDisconnected", "1");
      setAmbaPortalConnection(false, "Disconnected from this Signup Play session");
      return;
    }
    button.disabled = true;
    button.textContent = "Checking AMBA…";
    sessionStorage.removeItem("ambaPortalDisconnected");
    const origin = await probeAmbaPortal();
    button.disabled = false;
    if (origin) setAmbaPortalConnection(true, `Connected to ${origin}`);
    else {
      setAmbaPortalConnection(false, "Open AMBA, log in, then press Connect AMBA again");
      alert("Open AMBA in this browser, log in, then press Connect AMBA again.");
    }
  }, { once: false });
}
function bindThemeToggle() {
  const button = document.querySelector("#themeToggle");
  if (!button) return;
  const saved = localStorage.getItem("signupPlayTheme");
  document.documentElement.dataset.theme = saved === "dark" ? "dark" : "light";
  const update = () => {
    const dark = document.documentElement.dataset.theme === "dark";
    button.textContent = dark ? "Light" : "Dark";
    button.title = dark ? "Switch to light mode" : "Switch to dark mode";
    button.setAttribute("aria-pressed", dark ? "true" : "false");
  };
  update();
  button.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("signupPlayTheme", next);
    update();
  });
}
function bindCommon() {
  document.querySelector("#loginButton")?.addEventListener("click", () => document.querySelector("#loginForm input")?.focus());
  document.querySelector("#headerLogout")?.addEventListener("click", async () => { await api("/api/logout", { method: "POST" }); location.href = "/"; });
  bindThemeToggle();
  document.querySelector("#loginForm")?.addEventListener("submit", login);
  document.querySelector("#googleAuth")?.addEventListener("click", googleAuthStub);
  document.querySelector("#logout")?.addEventListener("click", async () => { await api("/api/logout", { method: "POST" }); location.href = "/"; });
  document.querySelector("#timeForm")?.addEventListener("submit", addTime);
  bindAmbaPortalConnection();
}

async function saveCommunityPolicy(event) {
  event.preventDefault();
  const body = Object.fromEntries(new FormData(event.currentTarget).entries());
  const result = await api("/api/super/community", { method: "PATCH", body });
  ctx.community = result.community;
  await loadAdminManager();
}

async function decideApproval(event) {
  const decision = event.currentTarget.dataset.approval === "reject" ? "reject" : "approve";
  await api(`/api/super/adventures/${event.currentTarget.dataset.adventure}/approval`, { method: "PATCH", body: { decision } });
  await loadAdminManager();
}
async function login(event) {
  event.preventDefault();
  const formElement = event.currentTarget;
  const errorElement = formElement.querySelector("#authError");
  const submitter = event.submitter?.value || "login";
  const form = new FormData(formElement);
  const body = { email: form.get("email"), password: form.get("password") };
  if (errorElement) { errorElement.hidden = true; errorElement.textContent = ""; }
  try {
    const result = await api(submitter === "register" ? "/api/auth/register" : "/api/auth/login", { method: "POST", body });
    ctx = { community: result.community, user: result.user };
    location.href = formElement.dataset.destination || "/gm";
  } catch (error) {
    if (errorElement) { errorElement.hidden = false; errorElement.textContent = error.message || "Could not sign in."; }
  }
}

async function googleAuthStub() {
  try {
    await api("/api/auth/google");
  } catch (error) {
    alert(error.message);
  }
}

async function createAdventure(event) {
  event.preventDefault();
  const body = Object.fromEntries(new FormData(event.currentTarget).entries());
  const note = document.querySelector("#createAdventureNote");
  try {
    const result = await api("/api/adventures", { method: "POST", body });
    location.href = `/user/${result.adventure.ownerUserId}/campaign/${result.adventure.id}/admin`;
  } catch (error) {
    if (note) note.textContent = error.message || "Could not create the signup site.";
  }
}

async function saveSignupSettings(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  await api(`/api/${current.owner.id}/${current.adventure.slug}/settings`, { method: "PATCH", body: { signupSettings: { playerPasswordRequired: form.has("playerPasswordRequired") } } });
  await loadAdventure(current.owner.id, current.adventure.slug);
}
async function addTime(event) {
  event.preventDefault();
  const body = Object.fromEntries(new FormData(event.currentTarget).entries());
  await api(`/api/${current.owner.id}/${current.adventure.slug}/times`, { method: "POST", body });
  await loadAdventure(current.owner.id, current.adventure.slug);
}

async function vote(event) {
  let identity;
  try { identity = playerIdentityBody(); } catch (error) { return alert(error.message); }
  await api(`/api/${current.owner.id}/${current.adventure.slug}/votes`, { method: "POST", body: { ...identity, timeId: event.currentTarget.dataset.time, vote: event.currentTarget.dataset.vote } });
  await loadAdventure(current.owner.id, current.adventure.slug);
}

async function savePage(event) {
  event.preventDefault();
  const body = Object.fromEntries(new FormData(event.currentTarget).entries());
  await api(`/api/${current.owner.id}/${current.adventure.slug}/pages/${event.currentTarget.dataset.slot}`, { method: "PATCH", body });
  await renderSlot(event.currentTarget.dataset.slot);
}

async function submitQuestionnaire(event) {
  event.preventDefault();
  let identity;
  try { identity = playerIdentityBody(); } catch (error) { return alert(error.message); }
  const answers = Object.fromEntries(new FormData(event.currentTarget).entries());
  delete answers.handle;
  delete answers.email;
  await api(`/api/${current.owner.id}/${current.adventure.slug}/questionnaire/responses`, { method: "POST", body: { ...identity, answers } });
  alert("Saved.");
}

async function submitFeedback(event) {
  event.preventDefault();
  let identity;
  try { identity = playerIdentityBody(); } catch (error) { return alert(error.message); }
  const form = new FormData(event.currentTarget);
  const choices = form.getAll("choice");
  await api(`/api/${current.owner.id}/${current.adventure.slug}/feedback`, { method: "POST", body: { ...identity, choices, note: form.get("note") || "" } });
  alert("Feedback saved.");
}
async function saveQuestions(event) {
  event.preventDefault();
  const lines = String(new FormData(event.currentTarget).get("questions") || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  await api(`/api/${current.owner.id}/${current.adventure.slug}/questionnaire`, { method: "PUT", body: { questions: lines.map((label, index) => ({ id: `q-${index + 1}`, label, type: "textarea" })) } });
  await renderSlot("questionnaire");
}

async function api(url, options = {}) {
  const init = { method: options.method || "GET", headers: {}, credentials: "same-origin" };
  if (options.body) {
    init.headers["content-type"] = "application/json";
    init.body = JSON.stringify(options.body);
  }
  const response = await fetch(url, init);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || response.statusText);
  return data;
}

function labelFor(key, adv, fallback) {
  if (key === "vtt") return "VTT";
  if (key === "character") return adv.providers?.character === "wg" ? "WG" : adv.providers?.character === "pathbuilder" ? "Pathbuilder" : "Character";
  if (key === "combat") return "Combat Management";
  if (key === "custom") return "Campaign Notes";
  return fallback;
}

function markdown(value) {
  return esc(value).replace(/^### (.*)$/gm, "<h3>$1</h3>").replace(/^## (.*)$/gm, "<h2>$1</h2>").replace(/^# (.*)$/gm, "<h1>$1</h1>").replace(/^[-*] (.*)$/gm, "<li>$1</li>").replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>").replace(/\*(.*?)\*/g, "<em>$1</em>").replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, "<a href=\"$2\" target=\"_blank\" rel=\"noopener\">$1</a>").replace(/\n\n+/g, "</p><p>").replace(/\n/g, "<br>").replace(/^/, "<p>").replace(/$/, "</p>");
}
function showError(error) {
  root.innerHTML = `<main class="shell"><section class="band"><h1>Something needs attention</h1><p>${esc(error.message)}</p><p><a href="/">Back home</a></p></section></main>`;
}

function esc(value) {
  return String(value ?? "").replace(/[&<>\"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));
}







