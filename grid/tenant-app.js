const root = document.querySelector("#app");
const boot = JSON.parse(root.dataset.state || "{}");
let ctx = boot;
let current = null;
let mySheets = [];

const slots = [
  ["signup", "Signup"],
  ["session", "Session"],
  ["vtt", "VTT"],
  ["character", "Character"],
  ["combat", "Combat"],
  ["custom", "Custom"],
  ["questionnaire", "Questionnaire"]
];

start().catch(showError);

async function start() {
  const path = location.pathname.split("/").filter(Boolean);
  if (path.length >= 2) {
    await loadAdventure(path[0], path[1]);
  } else {
    await loadHub();
  }
}

async function loadHub() {
  const data = await api("/api/adventures");
  const mine = ctx.user ? await api("/api/my/signup-sheets") : { limit: 3, sheets: [] };
  mySheets = mine.sheets || [];
  root.innerHTML = layout(`
    <section class="toolbar">
      <div>
        <p class="eyebrow">${esc(ctx.community.name)}</p>
        <h1>Adventures</h1>
      </div>
      ${accountControls()}
    </section>
    <section class="band">
      <div class="split">
        <div>
          <h2>Community host</h2>
          <p>${esc(ctx.community.name)} is resolved from this hostname. Game hosting is <strong>${ctx.community.hostApprovalMode === "approval_required" ? "approval required" : "self serve"}</strong>. Hosts/GMs sign in; players can sign up without an account.</p>
        </div>
        <form id="loginForm" class="inline-form host-auth-form">
          <input type="email" name="email" placeholder="host@example.com" required>
          <input type="password" name="password" placeholder="Password" minlength="8" required>
          <button name="intent" value="login">Log in</button>
          <button name="intent" value="register">Create host account</button>
          <button id="googleAuth" type="button">Google</button>
        </form>
      </div>
    </section>
    ${ctx.user ? mySignupSheetsGrid(mine) + createAdventureForm(mine) : `<section class="band"><p>Log in to create signup sheets. Each GM can manage up to three.</p></section>`}
    <section class="list">
      ${data.adventures.map(adventureCard).join("") || `<p>No adventures yet.</p>`}
    </section>
    ${ctx.user?.roles?.includes("super_admin") ? await superAdminPanel() : ""}
  `);
  bindCommon();
  document.querySelector("#createAdventure")?.addEventListener("submit", createAdventure);
  document.querySelector("#communityPolicyForm")?.addEventListener("submit", saveCommunityPolicy);
  document.querySelectorAll("[data-approval]").forEach((button) => button.addEventListener("click", decideApproval));
  document.querySelectorAll("[data-super-tab]").forEach((button) => button.addEventListener("click", switchSuperTab));
  document.querySelectorAll("[data-sheet-row]").forEach((row) => {
    row.addEventListener("click", () => { location.href = row.dataset.href; });
    row.addEventListener("contextmenu", openSheetContextMenu);
  });
  document.addEventListener("click", closeSheetContextMenu, { once: true });
}

async function loadAdventure(userId, adventureId) {
  current = await api(`/api/${userId}/${adventureId}/state`);
  const adv = current.adventure;
  const slot = location.pathname.split("/").filter(Boolean)[2] || "signup";
  const enabledSlots = slots.filter(([key]) => key === "signup" || key === "session" || adv.pageFlags?.[key]);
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
  if (slot === "signup") {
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
  const page = await api(`/api/${current.owner.id}/${current.adventure.slug}/pages/${slot}`);
  view.innerHTML = pageView(page);
  document.querySelector("#pageForm")?.addEventListener("submit", savePage);
}

function signupView() {
  const rows = current.times.map((time) => {
    const yes = current.signups.filter((signup) => signup.votes?.[time.id] === "yes").length;
    const mine = current.signups.find((signup) => signup.userId === ctx.user?.id)?.votes?.[time.id] || "";
    return `<article class="card time-row"><div><h3>${esc(time.label)}</h3><p>${esc(time.date)} ${esc(time.time)} ${esc(time.timezone)} · ${yes}/${time.cap || current.adventure.targetPlayers} yes</p></div><div class="vote-row">${["yes", "maybe", "no"].map((v) => `<button data-vote="${v}" data-time="${time.id}" class="${mine === v ? "selected" : ""}">${v}</button>`).join("")}</div></article>`;
  }).join("");
  return `<section class="band"><h2>Signup</h2><p>${esc(current.adventure.hook || "Pick the sessions that work for you.")}</p>${ctx.user ? "" : playerIdentityFields()}</section><section class="list">${rows || "<p>No session times yet.</p>"}</section>${signupSettingsForm()}${gmTimeForm()}`;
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
  const approvalCopy = ctx.community.hostApprovalMode === "approval_required" ? "Creates a preview immediately; the super admin approves it before it goes live." : "GMs manage their signup fully themselves and can go live immediately.";
  if (atLimit) return `<section class="band"><h2>Host an adventure</h2><p>You have reached the three signup sheet limit.</p></section>`;
  return `<section class="band"><h2>Host an adventure</h2><p>${approvalCopy}</p><form id="createAdventure" class="grid-form"><input name="title" placeholder="Adventure title" required><input name="slug" placeholder="URL slug"><select name="setupSource"><option value="manual">Manual</option><option value="connect">AMBA connect</option></select><input name="ambaModuleId" placeholder="AMBA module id"><textarea name="hook" placeholder="Hook"></textarea><button>Create signup sheet</button></form></section>`;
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
  return `<article class="card"><h2>${esc(adv.title)}</h2><p>${esc(adv.hook || adv.subtitle || "Signup and session are live.")}</p>${previewOnly ? `<p class="status-pill">Preview only · ${esc(adv.approvalStatus || "pending")}</p>` : ""}<a class="button" href="${esc(adv.previewUrl || `/${adv.ownerUserId}/${adv.slug}/signup`)}">${previewOnly ? "Preview" : "Open"}</a></article>`;
}

function accountControls() {
  return `<div class="account">${ctx.user ? `<span>${esc(ctx.user.handle)}</span><button id="logout">Log out</button>` : `<button id="loginButton">Log in</button>`}</div>`;
}

function layout(body) {
  return `<div class="shell"><header><a href="/" class="brand">${esc(ctx.community.name)}</a><span>Signup Play</span></header>${body}</div>`;
}

function bindCommon() {
  document.querySelector("#loginButton")?.addEventListener("click", () => document.querySelector("#loginForm input")?.focus());
  document.querySelector("#loginForm")?.addEventListener("submit", login);
  document.querySelector("#googleAuth")?.addEventListener("click", googleAuthStub);
  document.querySelector("#logout")?.addEventListener("click", async () => { await api("/api/logout", { method: "POST" }); location.href = "/"; });
  document.querySelector("#timeForm")?.addEventListener("submit", addTime);
}

async function saveCommunityPolicy(event) {
  event.preventDefault();
  const body = Object.fromEntries(new FormData(event.currentTarget).entries());
  const result = await api("/api/super/community", { method: "PATCH", body });
  ctx.community = result.community;
  await loadHub();
}

async function decideApproval(event) {
  const decision = event.currentTarget.dataset.approval === "reject" ? "reject" : "approve";
  await api(`/api/super/adventures/${event.currentTarget.dataset.adventure}/approval`, { method: "PATCH", body: { decision } });
  await loadHub();
}
async function login(event) {
  event.preventDefault();
  const submitter = event.submitter?.value || "login";
  const form = new FormData(event.currentTarget);
  const body = { email: form.get("email"), password: form.get("password") };
  const result = await api(submitter === "register" ? "/api/auth/register" : "/api/auth/login", { method: "POST", body });
  ctx = { community: result.community, user: result.user };
  location.reload();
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
  const result = await api("/api/adventures", { method: "POST", body });
  location.href = result.adventure.previewUrl || `/${result.adventure.ownerUserId}/${result.adventure.slug}/signup`;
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

async function saveQuestions(event) {
  event.preventDefault();
  const lines = String(new FormData(event.currentTarget).get("questions") || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  await api(`/api/${current.owner.id}/${current.adventure.slug}/questionnaire`, { method: "PUT", body: { questions: lines.map((label, index) => ({ id: `q-${index + 1}`, label, type: "textarea" })) } });
  await renderSlot("questionnaire");
}

async function api(url, options = {}) {
  const init = { method: options.method || "GET", headers: {} };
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
  if (key === "vtt") return adv.providers?.vtt === "owlbear" ? "Owlbear" : "VTT";
  if (key === "character") return adv.providers?.character === "wg" ? "WG" : adv.providers?.character === "pathbuilder" ? "Pathbuilder" : "Character";
  if (key === "combat") return "Combat";
  if (key === "custom") return "Notes";
  return fallback;
}

function markdown(value) {
  return esc(value).replace(/^### (.*)$/gm, "<h3>$1</h3>").replace(/^## (.*)$/gm, "<h2>$1</h2>").replace(/^# (.*)$/gm, "<h1>$1</h1>").replace(/\n\n+/g, "</p><p>").replace(/^/, "<p>").replace(/$/, "</p>");
}

function showError(error) {
  root.innerHTML = `<main class="shell"><section class="band"><h1>Something needs attention</h1><p>${esc(error.message)}</p><p><a href="/">Back home</a></p></section></main>`;
}

function esc(value) {
  return String(value ?? "").replace(/[&<>\"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));
}







