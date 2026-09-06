const http = require("node:http");
const fs = require("node:fs/promises");
const fsSync = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const store = require("./lib/tenant-store");

const root = __dirname;

loadEnv();
const signupSitesRoot = path.resolve(process.env.SIGNUP_SITES_ROOT || path.join(root, "..", "signup-sites"));
const siteAssetFiles = ["admin.html", "admin.js", "styles.css", "layout.js", "theme.js", "header.js", "markdown-toolbar.js", "site.js", "index.html"];
const port = Number(process.env.PORT || 3010);
const COOKIE = "signupPlaySession";
const secret = process.env.SESSION_SECRET || "dev-session-secret-change-me";
const seedSuperAdmin = process.env.SUPER_ADMIN_SEED || "admin@example.com";
const jsonLimit = 1024 * 1024;

const mime = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".mp4", "video/mp4"],
  [".svg", "image/svg+xml"]
]);

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    if (url.pathname === "/" || url.pathname === "/gm") return await page(req, res, url);
    if (await staticFile(req, res, url, false)) return;
    if (tenantPath(url.pathname)) return await page(req, res, url);
    return await staticFile(req, res, url);
  } catch (error) {
    const status = error.status || 500;
    sendJson(res, status, { error: status === 500 ? "server_error" : error.message });
    if (status === 500) console.error(error);
  }
});

server.listen(port, async () => {
  try {
    const data = await store.readStore();
    await Promise.all(data.adventures.map(provisionSignupSite));
    console.log(`amba-signup-play signup-sites root: ${signupSitesRoot}`);
  } catch (error) {
    console.error("signup site provisioning bootstrap failed", error);
  }
  console.log(`amba-signup-play tenant gateway running on http://localhost:${port}`);
});

function tenantPath(pathname) {
  const parts = pathname.split("/").filter(Boolean);
  return parts.length >= 2;
}

function signupSiteDir(ownerUserId, adventureId) {
  return path.join(signupSitesRoot, String(ownerUserId), String(adventureId));
}

async function provisionSignupSite(adventure, adminPassword = "") {
  const dir = signupSiteDir(adventure.ownerUserId, adventure.id);
  await fs.mkdir(dir, { recursive: true });
  await Promise.all(siteAssetFiles.map(async (file) => {
    const source = path.join(root, file);
    if (fsSync.existsSync(source)) await fs.copyFile(source, path.join(dir, file));
  }));
  const sourceImages = path.join(root, "images");
  if (fsSync.existsSync(sourceImages)) await fs.cp(sourceImages, path.join(dir, "images"), { recursive: true, force: true });
  await fs.writeFile(path.join(dir, "site.json"), `${JSON.stringify({ version: 1, ownerUserId: adventure.ownerUserId, campaignId: adventure.id, slug: adventure.slug, title: adventure.title, provisionedAt: new Date().toISOString(), storage: "signup-site-folder" }, null, 2)}\n`);
  if (String(adminPassword || '').trim()) {
    const envValue = String(adminPassword).replace(/[\\r\\n]/g, '');
    await fs.writeFile(path.join(dir, '.env'), 'ADMIN_PASSWORD=' + envValue + '\\n', { encoding: 'utf8', mode: 0o600 });
  }
  return dir;
}

async function removeProvisionedSignupSite(ownerUserId, adventureId) {
  const dir = signupSiteDir(ownerUserId, adventureId);
  if (dir.startsWith(signupSitesRoot)) await fs.rm(dir, { recursive: true, force: true });
}
async function page(req, res, url) {
  const parts = url.pathname.split("/").filter(Boolean);
  if ((parts.length >= 3 && parts[2] === "admin") || (parts.length >= 5 && parts[0] === "user" && parts[2] === "campaign" && parts[4] === "admin")) {
    return adminPage(req, res, url, parts);
  }
  const state = await requestContext(req);
  send(res, 200, renderShell(state, url.pathname), { "content-type": "text/html; charset=utf-8" });
}

async function adminPage(req, res, url, parts) {
  let adminFile = path.join(root, "admin.html");
  if (parts[0] === "user" && parts[2] === "campaign") adminFile = path.join(signupSiteDir(parts[1], parts[3]), "admin.html");
  if (!fsSync.existsSync(adminFile)) adminFile = path.join(root, "admin.html");
  let html = await fs.readFile(adminFile, "utf8");
  for (const asset of ["styles.css", "layout.js", "theme.js", "header.js", "markdown-toolbar.js", "admin.js", "site.js"]) {
    html = html.replaceAll(`src="${asset}`, `src="/${asset}`);
    html = html.replaceAll(`href="${asset}`, `href="/${asset}`);
  }
  if (parts[0] === "user" && parts[2] === "campaign") {
    html = html.replace('href="/index.html"', `href="/user/${encodeURIComponent(parts[1])}/campaign/${encodeURIComponent(parts[3])}/signup"`);
  }
  const campaignCookie = parts[0] === "user" && parts[2] === "campaign" ? `signupPlayCampaign=${encodeURIComponent(`${parts[1]}:${parts[3]}`)}; Path=/; SameSite=Lax` : "";
  send(res, 200, html, { "content-type": "text/html; charset=utf-8", ...(campaignCookie ? { "set-cookie": campaignCookie } : {}) });
}
async function api(req, res, url) {
  const ctx = await requestContext(req);
  const parts = url.pathname.split("/").filter(Boolean);

  if (req.method === "GET" && (url.pathname === "/api/amba/modules" || url.pathname.startsWith("/api/amba/modules/"))) {
    return await proxyAmbaModules(req, res, url);
  }
  if (req.method === "GET" && url.pathname === "/api/amba/player-hook") {
    return await renderAmbaPlayerHook(req, res, url);
  }
  if (url.pathname === "/api/state" || url.pathname.startsWith("/api/admin/")) return await adminApi(req, res, url, ctx);
  if (req.method === "GET" && url.pathname === "/api/community") {
    return sendJson(res, 200, { community: ctx.community, me: ctx.user });
  }
  if (req.method === "GET" && url.pathname === "/api/auth/config") {
    return sendJson(res, 200, authConfig());
  }
  if (req.method === "POST" && (url.pathname === "/api/auth/register" || url.pathname === "/api/login")) {
    const body = await readBody(req);
    const result = await store.registerPasswordHost(req.headers.host, body.email, body.password, seedSuperAdmin);
    const token = signSession(result.user.id);
    return sendJson(res, 200, result, { "set-cookie": cookieHeader(token) });
  }
  if (req.method === "POST" && url.pathname === "/api/auth/login") {
    const body = await readBody(req);
    const result = await store.loginPasswordHost(req.headers.host, body.email, body.password, seedSuperAdmin);
    const token = signSession(result.user.id);
    return sendJson(res, 200, result, { "set-cookie": cookieHeader(token) });
  }
  if (req.method === "GET" && url.pathname === "/api/auth/google") {
    return sendJson(res, 501, { error: "google auth is stubbed until client credentials are configured", configured: false });
  }
  if (req.method === "POST" && url.pathname === "/api/auth/google/callback") {
    const body = await readBody(req);
    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
      return sendJson(res, 501, { error: "google auth is stubbed until client credentials are configured", configured: false });
    }
    const result = await store.loginGoogleStub(req.headers.host, body.email, seedSuperAdmin);
    const token = signSession(result.user.id);
    return sendJson(res, 200, result, { "set-cookie": cookieHeader(token) });
  }
  if (req.method === "POST" && url.pathname === "/api/logout") {
    return sendJson(res, 200, { ok: true }, { "set-cookie": `${COOKIE}=; Path=/; Max-Age=0; SameSite=Lax; HttpOnly` });
  }
  if (req.method === "GET" && url.pathname === "/api/me") {
    return sendJson(res, 200, { community: ctx.community, user: ctx.user });
  }
  const deleteMatch = url.pathname.match(/^\/api\/my\/signup-sheets\/([^/]+)$/);
  if (req.method === "DELETE" && deleteMatch) {
    requireLogin(ctx.user);
    const result = await store.mutate((draft) => {
      const adventure = draft.adventures.find((item) => item.communityId === ctx.community.id && item.id === deleteMatch[1] && item.ownerUserId === ctx.user.id);
      if (!adventure) throw Object.assign(new Error("signup sheet not found"), { status: 404 });
      for (const key of ["times", "signups", "votes", "questionnaires", "questionnaireResponses", "pages", "toolBindings", "files"]) {
        if (Array.isArray(draft[key])) draft[key] = draft[key].filter((item) => item.adventureId !== adventure.id);
      }
      draft.adventures = draft.adventures.filter((item) => item.id !== adventure.id);
      return { id: adventure.id };
    });
    await removeProvisionedSignupSite(ctx.user.id, result.id);
    return sendJson(res, 200, { ok: true, ...result });
  }  if (req.method === "GET" && url.pathname === "/api/my/signup-sheets") {
    requireLogin(ctx.user);
    const data = await store.readStore();
    const sheets = data.adventures
      .filter((item) => item.communityId === ctx.community.id && item.ownerUserId === ctx.user.id)
      .map((item) => sheetGridRow(data, item));
    return sendJson(res, 200, { limit: store.MAX_SIGNUP_SHEETS_PER_USER || 3, sheets });
  }  if (req.method === "GET" && url.pathname === "/api/adventures") {
    const data = await store.readStore();
    const adventures = data.adventures
      .filter((item) => item.communityId === ctx.community.id && canPreview(ctx.user, item))
      .map((item) => withUrls(store.publicAdventure(item)));
    return sendJson(res, 200, { adventures });
  }
  if (req.method === "POST" && url.pathname === "/api/adventures") {
    const adventure = await store.createAdventure(req.headers.host, ctx.user, await readBody(req));
    await provisionSignupSite(adventure, body.adminPassword);
    return sendJson(res, 201, { adventure: withUrls(adventure) });
  }
  if (parts[1] === "super") return await superApi(req, res, url, ctx, parts);

  const scoped = parseScopedApi(parts);
  if (!scoped) throw Object.assign(new Error("not found"), { status: 404 });
  const data = await store.readStore();
  const adventure = store.adventureByPath(data, ctx.community.id, scoped.userId, scoped.adventureId);
  if (!adventure) throw Object.assign(new Error("adventure not found"), { status: 404 });

  if (req.method === "GET" && scoped.tail === "state") {
    if (!canPreview(ctx.user, adventure)) throw Object.assign(new Error("adventure is not live yet"), { status: 403 });
    return sendJson(res, 200, publicState(data, ctx, adventure));
  }
  if (req.method === "PATCH" && scoped.tail === "settings") {
    requireGm(ctx.user, adventure);
    const body = await readBody(req);
    const updated = await store.mutate((draft) => {
      const adv = draft.adventures.find((item) => item.id === adventure.id);
      applyAdventureSettings(adv, body);
      store.ensurePageCopies(draft, adv);
      return store.publicAdventure(adv);
    });
    return sendJson(res, 200, { adventure: updated });
  }
  if (req.method === "POST" && scoped.tail === "times") {
    requireGm(ctx.user, adventure);
    const body = await readBody(req);
    const time = await store.mutate((draft) => {
      const row = { id: store.id("time"), communityId: adventure.communityId, adventureId: adventure.id, label: String(body.label || "Session option").slice(0, 80), date: String(body.date || "").slice(0, 20), time: String(body.time || "").slice(0, 20), timezone: String(body.timezone || "Pacific").slice(0, 80), cap: Number(body.cap) || adventure.targetPlayers || 4, signupsDisabled: false, createdAt: store.now(), updatedAt: store.now() };
      draft.times.push(row);
      return row;
    });
    return sendJson(res, 201, { time });
  }
  if (req.method === "POST" && scoped.tail === "votes") {
    if (!isLive(adventure)) throw Object.assign(new Error("preview only until approved"), { status: 403 });
    const body = await readBody(req);
    const result = await store.mutate((draft) => {
      const player = ctx.user || guestPlayer(draft, adventure, body);
      const time = draft.times.find((item) => item.adventureId === adventure.id && item.id === body.timeId);
      if (!time || time.signupsDisabled) throw Object.assign(new Error("slot unavailable"), { status: 400 });
      let signup = draft.signups.find((item) => item.adventureId === adventure.id && item.userId === player.id);
      if (!signup) {
        signup = { id: store.id("signup"), communityId: adventure.communityId, adventureId: adventure.id, userId: player.id, handle: player.handle, playerEmail: player.email || "", guest: Boolean(player.guest), createdAt: store.now(), updatedAt: store.now() };
        draft.signups.push(signup);
      }
      let vote = draft.votes.find((item) => item.adventureId === adventure.id && item.timeId === time.id && item.userId === player.id);
      if (!vote) {
        vote = { id: store.id("vote"), communityId: adventure.communityId, adventureId: adventure.id, timeId: time.id, userId: player.id, vote: "maybe", note: "", createdAt: store.now(), updatedAt: store.now() };
        draft.votes.push(vote);
      }
      vote.vote = ["yes", "maybe", "no"].includes(body.vote) ? body.vote : "maybe";
      vote.note = String(body.note || "").slice(0, 500);
      vote.updatedAt = store.now();
      signup.updatedAt = store.now();
      return publicState(draft, ctx, adventure);
    });
    return sendJson(res, 200, result);
  }
  if (req.method === "GET" && scoped.tail === "feedback") {
    const own = ctx.user ? (data.feedback || []).find((item) => item.adventureId === adventure.id && item.userId === ctx.user.id) : null;
    return sendJson(res, 200, { choices: feedbackChoices(adventure), feedback: own ? { choices: own.choices, note: own.note } : null });
  }
  if (req.method === "POST" && scoped.tail === "feedback") {
    const body = await readBody(req);
    const player = ctx.user || guestPlayer(data, adventure, body);
    const allowed = feedbackChoices(adventure);
    const choices = Array.isArray(body.choices) ? body.choices.map((item) => String(item).slice(0, 120)).filter((item) => allowed.includes(item)).slice(0, 8) : [];
    const note = String(body.note || "").slice(0, 2000);
    await store.mutate((draft) => {
      draft.feedback = draft.feedback || [];
      let row = draft.feedback.find((item) => item.adventureId === adventure.id && item.userId === player.id);
      if (!row) {
        row = { id: store.id("feedback"), communityId: adventure.communityId, adventureId: adventure.id, userId: player.id, playerEmail: player.email || "", guest: Boolean(player.guest), choices: [], note: "", createdAt: store.now(), updatedAt: store.now() };
        draft.feedback.push(row);
      }
      row.choices = choices;
      row.note = note;
      row.updatedAt = store.now();
      return row;
    });
    return sendJson(res, 200, { ok: true, choices });
  }  if (req.method === "GET" && scoped.tail === "questionnaire") {
    const questionnaire = data.questionnaires.find((item) => item.adventureId === adventure.id) || { questions: [] };
    const response = ctx.user ? data.questionnaireResponses.find((item) => item.adventureId === adventure.id && item.userId === ctx.user.id) : null;
    return sendJson(res, 200, { questionnaire, response });
  }
  if (req.method === "PUT" && scoped.tail === "questionnaire") {
    requireGm(ctx.user, adventure);
    const body = await readBody(req);
    const questionnaire = await store.mutate((draft) => {
      let row = draft.questionnaires.find((item) => item.adventureId === adventure.id);
      if (!row) {
        row = { id: store.id("questionnaire"), communityId: adventure.communityId, adventureId: adventure.id, questions: [], createdAt: store.now(), updatedAt: store.now() };
        draft.questionnaires.push(row);
      }
      row.questions = coerceQuestions(body.questions);
      row.updatedAt = store.now();
      return row;
    });
    return sendJson(res, 200, { questionnaire });
  }
  if (req.method === "POST" && scoped.tail === "questionnaire/responses") {
    const body = await readBody(req);
    const response = await store.mutate((draft) => {
      const player = ctx.user || guestPlayer(draft, adventure, body);
      let row = draft.questionnaireResponses.find((item) => item.adventureId === adventure.id && item.userId === player.id);
      if (!row) {
        row = { id: store.id("qr"), communityId: adventure.communityId, adventureId: adventure.id, userId: player.id, playerEmail: player.email || "", guest: Boolean(player.guest), answers: {}, createdAt: store.now(), updatedAt: store.now() };
        draft.questionnaireResponses.push(row);
      }
      row.answers = typeof body.answers === "object" && body.answers ? body.answers : {};
      row.updatedAt = store.now();
      return row;
    });
    return sendJson(res, 200, { response });
  }
  if (scoped.tail.startsWith("pages/")) {
    const slot = scoped.tail.slice("pages/".length);
    if (req.method === "GET") {
      if (!canPreview(ctx.user, adventure)) throw Object.assign(new Error("adventure is not live yet"), { status: 403 });
      return sendJson(res, 200, pagePayload(data, adventure, slot));
    }
    if (req.method === "PATCH") {
      requireGm(ctx.user, adventure);
      const body = await readBody(req);
      const result = await store.mutate((draft) => {
        const adv = draft.adventures.find((item) => item.id === adventure.id);
        store.ensurePageCopies(draft, adv);
        const page = draft.pages.find((item) => item.adventureId === adventure.id && item.slot === slot);
        if (!page) throw Object.assign(new Error("page not found"), { status: 404 });
        if (slot === "custom" && body.title) page.title = String(body.title).slice(0, 80);
        page.format = body.format === "html" ? "html" : "markdown";
        page.body = String(body.body || "").slice(0, 50000);
        page.updatedAt = store.now();
        return pagePayload(draft, adv, slot);
      });
      return sendJson(res, 200, result);
    }
  }

  throw Object.assign(new Error("not found"), { status: 404 });
}

function hashPlayerPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const normalized = String(password || "");
  if (normalized.length < 8) throw Object.assign(new Error("player password must be at least 8 characters"), { status: 400 });
  const hash = crypto.pbkdf2Sync(normalized, salt, 210000, 32, "sha256").toString("hex");
  return `pbkdf2_sha256$${salt}$${hash}`;
}

function verifyPlayerPassword(password, stored) {
  const parts = String(stored || "").split("$");
  if (parts.length !== 3 || parts[0] !== "pbkdf2_sha256") return false;
  let candidate;
  try {
    candidate = hashPlayerPassword(password, parts[1]);
  } catch {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(stored));
}
function authConfig() {
  return {
    hostAuthRequired: true,
    playerAuthRequired: false,
    emailPassword: true,
    google: {
      configured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
      stubbed: !(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
    },
    mail: {
      smtpConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER),
      pop3Configured: Boolean(process.env.POP3_HOST && process.env.POP3_USER),
      deliveryStubbed: !(process.env.SMTP_HOST && process.env.SMTP_USER)
    }
  };
}

function guestPlayer(draft, adventure, body) {
  const handle = String(body.handle || body.playerHandle || "").trim().slice(0, 80);
  if (!handle) throw Object.assign(new Error("player handle required"), { status: 400 });
  const email = store.normalizeEmail(body.email || body.playerEmail || "");
  const password = String(body.password || body.playerPassword || "");
  const passwordRequired = Boolean(adventure.signupSettings?.playerPasswordRequired);
  if (passwordRequired && !email) throw Object.assign(new Error("player email required when password is enabled"), { status: 400 });
  if (passwordRequired && !password) throw Object.assign(new Error("player password required"), { status: 400 });
  const key = email || handle.toLowerCase();
  let user = draft.users.find((item) => item.communityId === adventure.communityId && item.guestKey === key);
  if (!user) {
    user = { id: store.id("guest"), communityId: adventure.communityId, email, handle, roles: ["player"], guest: true, guestKey: key, authProviders: [], playerPasswordHash: null, createdAt: store.now(), updatedAt: store.now() };
    draft.users.push(user);
  }
  if (email && password) {
    if (user.playerPasswordHash && !verifyPlayerPassword(password, user.playerPasswordHash)) {
      throw Object.assign(new Error("invalid player email or password"), { status: 401 });
    }
    if (!user.playerPasswordHash) {
      user.playerPasswordHash = hashPlayerPassword(password);
      user.authProviders = Array.from(new Set([...(user.authProviders || []), "player_password"]));
    }
  }
  user.handle = handle;
  if (email) user.email = email;
  user.updatedAt = store.now();
  return user;
}
async function superApi(req, res, url, ctx, parts) {
  requireSuperAdmin(ctx.user);
  if (req.method === "GET" && url.pathname === "/api/super/users") {
    const data = await store.readStore();
    const users = data.users.filter((user) => user.communityId === ctx.community.id).map(store.publicUser);
    return sendJson(res, 200, { users });
  }
  if (req.method === "GET" && url.pathname === "/api/super/adventure-status") {
    const data = await store.readStore();
    const rows = data.adventures.filter((adv) => adv.communityId === ctx.community.id).map((adv) => {
      const owner = data.users.find((user) => user.id === adv.ownerUserId);
      const times = data.times.filter((item) => item.adventureId === adv.id);
      const signups = data.signups.filter((item) => item.adventureId === adv.id);
      const votes = data.votes.filter((item) => item.adventureId === adv.id);
      const voteCounts = countVotes(votes);
      return {
        id: adv.id,
        ownerUserId: adv.ownerUserId,
        ownerHandle: owner?.handle || "Unknown GM",
        ownerEmail: owner?.email || "",
        slug: adv.slug,
        title: adv.title,
        status: adv.status || "live",
        approvalStatus: adv.approvalStatus || "approved",
        previewUrl: `/user/${adv.ownerUserId}/campaign/${adv.id}/signup`,
        liveUrl: (adv.status || "live") === "live" ? `/user/${adv.ownerUserId}/campaign/${adv.id}/signup` : null,
        targetPlayers: adv.targetPlayers || 4,
        signupCount: signups.length,
        yesVotes: voteCounts.yes,
        maybeVotes: voteCounts.maybe,
        noVotes: voteCounts.no,
        slots: times.map((time) => {
          const slotVotes = votes.filter((vote) => vote.timeId === time.id);
          const slotCounts = countVotes(slotVotes);
          return {
            id: time.id,
            label: time.label,
            date: time.date,
            time: time.time,
            timezone: time.timezone,
            cap: time.cap || adv.targetPlayers || 4,
            status: time.signupsDisabled ? "closed" : slotCounts.yes >= (time.cap || adv.targetPlayers || 4) ? "full" : "open",
            yes: slotCounts.yes,
            maybe: slotCounts.maybe,
            no: slotCounts.no
          };
        }),
        signups: signups.map((signup) => {
          const user = data.users.find((item) => item.id === signup.userId);
          const userVotes = votes.filter((vote) => vote.userId === signup.userId);
          return {
            id: signup.id,
            userId: signup.userId,
            handle: user?.handle || signup.handle || "Player",
            email: user?.email || "",
            status: signupStatus(userVotes),
            votes: userVotes.map((vote) => ({ timeId: vote.timeId, vote: vote.vote, note: vote.note || "" }))
          };
        }),
        updatedAt: adv.updatedAt
      };
    });
    return sendJson(res, 200, { adventures: rows });
  }
  const roleMatch = url.pathname.match(/^\/api\/super\/users\/([^/]+)\/roles$/);
  if (req.method === "PATCH" && roleMatch) {
    const body = await readBody(req);
    const result = await store.mutate((draft) => {
      const user = draft.users.find((item) => item.communityId === ctx.community.id && item.id === roleMatch[1]);
      if (!user) throw Object.assign(new Error("user not found"), { status: 404 });
      const roles = new Set(user.roles || ["member"]);
      const role = String(body.role || "");
      if (!["member", "signup_creator", "super_admin"].includes(role)) throw Object.assign(new Error("bad role"), { status: 400 });
      if (body.enabled === false) roles.delete(role); else roles.add(role);
      roles.add("member");
      user.roles = Array.from(roles);
      user.updatedAt = store.now();
      return store.publicUser(user);
    });
    return sendJson(res, 200, { user: result });
  }
  const approvalMatch = url.pathname.match(/^\/api\/super\/adventures\/([^/]+)\/approval$/);
  if (req.method === "PATCH" && approvalMatch) {
    const body = await readBody(req);
    const result = await store.mutate((draft) => {
      const adv = draft.adventures.find((item) => item.communityId === ctx.community.id && item.id === approvalMatch[1]);
      if (!adv) throw Object.assign(new Error("adventure not found"), { status: 404 });
      const approved = body.decision !== "reject";
      adv.status = approved ? "live" : "rejected_preview";
      adv.approvalStatus = approved ? "approved" : "rejected";
      adv.approvedAt = approved ? store.now() : null;
      adv.approvedByUserId = approved ? ctx.user.id : null;
      adv.rejectedAt = approved ? null : store.now();
      adv.updatedAt = store.now();
      return withUrls(store.publicAdventure(adv));
    });
    return sendJson(res, 200, { adventure: result });
  }
  if (req.method === "PATCH" && url.pathname === "/api/super/community") {
    const body = await readBody(req);
    const result = await store.mutate((draft) => {
      const community = draft.communities.find((item) => item.id === ctx.community.id);
      if (body.name) community.name = String(body.name).slice(0, 100);
      if (["open", "members_only"].includes(body.signupPolicy)) community.signupPolicy = body.signupPolicy;
      if (["self_serve", "auto", "approval_required"].includes(body.hostApprovalMode)) community.hostApprovalMode = body.hostApprovalMode === "auto" ? "self_serve" : body.hostApprovalMode;
      if (body.branding && typeof body.branding === "object") community.branding = { ...community.branding, ...body.branding };
      if (body.oauth && typeof body.oauth === "object") community.oauth = { ...community.oauth, ...body.oauth };
      community.updatedAt = store.now();
      return store.publicCommunity(community);
    });
    return sendJson(res, 200, { community: result });
  }
  throw Object.assign(new Error("not found"), { status: 404 });
}

function extractAmbaElementByClass(html, className) {
  const attr = html.search(new RegExp(`class=["'][^"']*\b${className}\b[^"']*["']`, "i"));
  if (attr < 0) return "";
  const start = html.lastIndexOf("<", attr);
  const tagMatch = html.slice(start).match(/^<([a-z][a-z0-9]*)/i);
  if (!tagMatch) return "";
  return extractAmbaBalancedTag(html, start, tagMatch[1]);
}

function extractAmbaBalancedTag(html, start, tag) {
  const lower = html.toLowerCase();
  const openRe = new RegExp(`<${tag}\b`, "ig");
  const closeToken = `</${tag}>`;
  openRe.lastIndex = start;
  const first = openRe.exec(html);
  if (!first) return "";
  let depth = 1;
  let index = first.index + first[0].length;
  while (index < html.length && depth > 0) {
    const nextOpen = lower.indexOf(`<${tag}`, index);
    const nextClose = lower.indexOf(closeToken, index);
    if (nextClose < 0) return html.slice(start);
    if (nextOpen >= 0 && nextOpen < nextClose && html[nextOpen + 1] !== "/") {
      depth += 1;
      index = nextOpen + tag.length + 1;
    } else {
      depth -= 1;
      index = nextClose + closeToken.length;
    }
  }
  return html.slice(start, index);
}

function rewriteAmbaHookUrls(html, baseUrl) {
  return String(html || "").replace(/\\s(href|src)=["']([^"']+)["']/gi, (full, attr, value) => {
    if (!value || value.startsWith("#") || value.startsWith("data:") || value.startsWith("mailto:") || value.startsWith("javascript:")) return full;
    try { return ` ${attr}="${new URL(value, baseUrl).toString()}"`; } catch { return full; }
  });
}

async function renderAmbaPlayerHook(req, res, url) {
  const raw = url.searchParams.get("url") || "";
  let target;
  try { target = new URL(raw); } catch { return sendJson(res, 400, { error: "invalid_hook_url" }); }
  const allowedHosts = new Set(["localhost", "127.0.0.1", "[::1]", "amba.unwhelm.online"]);
  if (!allowedHosts.has(target.hostname) || !target.pathname.includes("/syndicate/")) return sendJson(res, 400, { error: "unsupported_hook_url" });
  try {
    const upstream = await fetch(target, { headers: { accept: "text/html", "user-agent": "amba-signup-play-hook-preview" } });
    if (!upstream.ok) return sendJson(res, upstream.status, { error: "hook_unavailable" });
    const html = await upstream.text();
    const extracted = extractAmbaElementByClass(html, "embedded-document-root") || extractAmbaElementByClass(html, "synd-content");
    const fallbackBody = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] || html;
    const pageHeader = extractAmbaElementByClass(fallbackBody, "page-header");
    let body = extracted || fallbackBody.replace(pageHeader, "") || "<p>Could not find the player hook HTML.</p>";
    if (/HANDOUT/i.test(body)) {
      const beforeHandout = body.slice(0, body.search(/HANDOUT/i));
      const heading = beforeHandout.match(/<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>/i);
      if (heading) body = body.replace(heading[0], "");
    }
    const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((match) => match[1]).filter((style) => style.includes("embedded-document-root") || style.includes("lore-box")).join("\\n");
    const content = rewriteAmbaHookUrls(body, target.toString());
    const document = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;min-height:100%;background:#f0e4c9;color:#1a1612}body{padding:24px;box-sizing:border-box;font-family:Georgia,"Times New Roman",serif;font-size:16px;line-height:1.6}${styles}</style></head><body>${content}</body></html>`;
    return send(res, 200, document, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  } catch { return sendJson(res, 502, { error: "hook_unavailable" }); }
}
async function proxyAmbaModules(req, res, url) {
  const query = url.search || "?status=published";
  const origins = ["http://localhost:5190", "http://localhost:3101"];
  let lastStatus = 502;
  for (const origin of origins) {
    try {
      const ambaPath = url.pathname.replace("/api/amba", "");
      const upstream = await fetch(`${origin}${ambaPath}${query}`, {
        headers: { accept: "application/json", ...(req.headers.cookie ? { cookie: req.headers.cookie } : {}) }
      });
      lastStatus = upstream.status;
      const body = await upstream.text();
      const contentType = upstream.headers.get("content-type") || "";
      if (contentType.includes("json") && upstream.status !== 404 && upstream.status !== 502 && !body.includes("\\\"error\\\"")) {
        return send(res, upstream.status, body, { "content-type": contentType, "cache-control": "no-store" });
      }
    } catch {}
  }
  return sendJson(res, lastStatus === 200 ? 401 : lastStatus, { error: "amba_unavailable" });
}

async function adminApi(req, res, url, ctx) {
  requireLogin(ctx.user);
  const campaignKey = parseCookies(req).signupPlayCampaign || "";
  const separator = campaignKey.indexOf(":");
  if (separator < 1) throw Object.assign(new Error("campaign context required"), { status: 401 });
  const ownerUserId = campaignKey.slice(0, separator);
  const adventureKey = campaignKey.slice(separator + 1);
  const data = await store.readStore();
  const adventure = store.adventureByPath(data, ctx.community.id, ownerUserId, adventureKey);
  if (!adventure || !canManage(ctx.user, adventure)) throw Object.assign(new Error("forbidden"), { status: 403 });
  const owner = data.users.find((user) => user.id === adventure.ownerUserId);
  const times = data.times.filter((time) => time.adventureId === adventure.id);
  const signups = data.signups.filter((signup) => signup.adventureId === adventure.id);
  const votes = data.votes.filter((vote) => vote.adventureId === adventure.id);
  const emails = signups.map((signup) => {
    const user = data.users.find((item) => item.id === signup.userId);
    return { id: signup.id, email: user?.email || signup.playerEmail || "", handle: user?.handle || signup.handle || "" };
  }).filter((row) => row.email);
  if (url.pathname === "/api/admin/ok") return sendJson(res, 200, { ok: true });
  if (url.pathname === "/api/state") return sendJson(res, 200, legacyAdminState(data, adventure, owner, times, signups, votes));
  if (req.method === "GET" && url.pathname === "/api/admin/yes-emails") return sendJson(res, 200, { selfEmail: owner?.email || "", slot: times[0] || null, title: adventure.title, subtitle: adventure.subtitle, setupSource: adventure.setupSource, ambaModuleId: adventure.ambaModuleId, syndicationUrl: adventure.syndicationUrl, playerHookUrl: adventure.playerHookUrl, videoUrl: adventure.videoUrl || "", playerHookText: adventure.hook, displayHostedByBanner: true, hostedByBannerHeight: "half", emails });
  if (req.method === "GET" && url.pathname === "/api/admin/promote") return sendJson(res, 200, { templates: {}, settings: {}, previews: {} });
  if (req.method === "GET" && url.pathname === "/api/admin/questionnaire") {
    const questionnaire = data.questionnaires.find((item) => item.adventureId === adventure.id) || { questions: [] };
    const responses = data.questionnaireResponses.filter((item) => item.adventureId === adventure.id);
    return sendJson(res, 200, { questions: questionnaire.questions || [], responses });
  }
  if (req.method === "GET" && url.pathname === "/api/admin/party-slots") return sendJson(res, 200, { maxPartyPcs: adventure.maxPartyPcs || 8, playPartyPcs: adventure.playPartyPcs || adventure.targetPlayers || 4, maxPcsPerPlayer: adventure.maxPcsPerPlayer || 2 });
  if (req.method === "GET" && url.pathname === "/api/admin/users") return sendJson(res, 200, { users: emails });
  if (req.method === "POST" && url.pathname === "/api/admin/delete-email") {
    const body = await readBody(req);
    await store.mutate((draft) => {
      const target = String(body.email || "").trim().toLowerCase();
      const userIds = new Set(draft.users.filter((user) => user.email === target).map((user) => user.id));
      const signupIds = new Set(draft.signups.filter((signup) => signup.adventureId === adventure.id && (signup.playerEmail || "").toLowerCase() === target).map((signup) => signup.id));
      draft.votes = draft.votes.filter((vote) => !(vote.adventureId === adventure.id && (userIds.has(vote.userId) || signupIds.has(vote.signupId))));
      draft.signups = draft.signups.filter((signup) => !(signup.adventureId === adventure.id && (userIds.has(signup.userId) || (signup.playerEmail || "").toLowerCase() === target)));
    });
    const fresh = await store.readStore();
    const freshAdventure = store.adventureByPath(fresh, ctx.community.id, ownerUserId, adventureKey);
    const freshOwner = fresh.users.find((user) => user.id === freshAdventure.ownerUserId);
    return sendJson(res, 200, { selfEmail: freshOwner?.email || "", title: freshAdventure.title, subtitle: freshAdventure.subtitle, setupSource: freshAdventure.setupSource, emails: fresh.signups.filter((signup) => signup.adventureId === freshAdventure.id).map((signup) => ({ email: signup.playerEmail || "", handle: signup.handle || "" })).filter((row) => row.email) });
  }
  if (req.method === "GET" && url.pathname === "/api/admin/session") return sendJson(res, 200, { session: { ...adventure, playerHookText: adventure.hook, times } });
  if (req.method === "POST" && url.pathname === "/api/admin/session/refresh") return sendJson(res, 200, { session: { ...adventure, playerHookText: adventure.hook, times } });  if (req.method === "POST" && url.pathname === "/api/admin/session") {
    const body = await readBody(req);
    const updated = await store.mutate((draft) => {
      const adv = draft.adventures.find((item) => item.id === adventure.id);
      applyAdventureSettings(adv, body);
      if (body.playerHookText != null) adv.hook = String(body.playerHookText).slice(0, 5000);
      if (body.setupSource) adv.setupSource = body.setupSource === "connect" ? "connect" : "manual";
      adv.updatedAt = store.now();
      return adv;
    });
    await provisionSignupSite(updated);
    return sendJson(res, 200, { session: { ...updated, playerHookText: updated.hook } });
  }
  if (req.method === "POST" && url.pathname === "/api/admin/party-slots") {
    const body = await readBody(req);
    const updated = await store.mutate((draft) => {
      const adv = draft.adventures.find((item) => item.id === adventure.id);
      adv.maxPartyPcs = Number(body.maxPartyPcs) || 8; adv.playPartyPcs = Number(body.playPartyPcs) || adventure.targetPlayers || 4; adv.maxPcsPerPlayer = Number(body.maxPcsPerPlayer) || 2; adv.updatedAt = store.now(); return adv;
    });
    return sendJson(res, 200, { ...updated });
  }

  if (req.method === "PUT" && url.pathname === "/api/admin/questionnaire") {
    const body = await readBody(req);
    const questions = Array.isArray(body.questions) ? body.questions : [];
    const questionnaire = await store.mutate((draft) => {
      let row = draft.questionnaires.find((item) => item.adventureId === adventure.id);
      if (!row) {
        row = { id: store.id("questionnaire"), communityId: adventure.communityId, adventureId: adventure.id, questions: [], createdAt: store.now(), updatedAt: store.now() };
        draft.questionnaires.push(row);
      }
      row.questions = questions;
      row.updatedAt = store.now();
      return row;
    });
    return sendJson(res, 200, { questions: questionnaire.questions, responses: data.questionnaireResponses.filter((item) => item.adventureId === adventure.id) });
  }
  if (req.method === "GET" && url.pathname === "/api/admin/reading") return sendJson(res, 200, { readingLinks: adventure.readingLinks || [] });
  if (req.method === "PUT" && url.pathname === "/api/admin/reading") {
    const body = await readBody(req);
    const readingLinks = Array.isArray(body.readingLinks) ? body.readingLinks.map((link) => ({ id: link.id || store.id("reading"), url: String(link.url || "").trim(), title: link.title || link.url, description: link.description || "", kind: link.kind || "web" })).filter((link) => link.url) : [];
    const updated = await store.mutate((draft) => { const adv = draft.adventures.find((item) => item.id === adventure.id); adv.readingLinks = readingLinks; adv.updatedAt = store.now(); return adv; });
    return sendJson(res, 200, { readingLinks: updated.readingLinks });
  }
  if (req.method === "POST" && url.pathname === "/api/admin/reading/refresh") return sendJson(res, 200, { readingLinks: adventure.readingLinks || [] });
  if (req.method === "GET" && url.pathname === "/api/admin/discord-host") return sendJson(res, 200, { discordHost: adventure.discordHost || null, discordHostChoices: adventure.discordHost ? [adventure.discordHost] : [] });
  if (req.method === "POST" && url.pathname === "/api/admin/discord-host") {
    const body = await readBody(req);
    const discordHost = body.name || body.url ? { name: String(body.name || "").slice(0, 120), url: String(body.url || "").slice(0, 500), bannerUrl: body.bannerUrl || null, bannerHalfUrl: body.bannerHalfUrl || null } : null;
    const updated = await store.mutate((draft) => { const adv = draft.adventures.find((item) => item.id === adventure.id); adv.discordHost = discordHost; adv.updatedAt = store.now(); return adv; });
    return sendJson(res, 200, { discordHost: updated.discordHost, discordHostChoices: updated.discordHost ? [updated.discordHost] : [] });
  }
  if (req.method === "POST" && url.pathname === "/api/admin/hosted-art") {
    const body = await readBody(req);
    const updated = await store.mutate((draft) => { const adv = draft.adventures.find((item) => item.id === adventure.id); adv.discordHost = body.clear ? null : { ...(adv.discordHost || {}), name: body.name || adv.discordHost?.name || "", url: body.url || adv.discordHost?.url || "", bannerUrl: body.bannerUrl || null, bannerHalfUrl: body.bannerHalfUrl || null }; adv.updatedAt = store.now(); return adv; });
    return sendJson(res, 200, { discordHost: updated.discordHost, discordHostChoices: updated.discordHost ? [updated.discordHost] : [] });
  }
  throw Object.assign(new Error("not found"), { status: 404 });
}
function legacyAdminState(data, adventure, owner, times, signups, votes) {
  return { session: { ...adventure, title: adventure.title, subtitle: adventure.subtitle, playerHookText: adventure.hook, times }, user: owner ? store.publicUser(owner) : null, emails: signups.map((signup) => ({ email: signup.playerEmail || data.users.find((user) => user.id === signup.userId)?.email || "", handle: signup.handle || data.users.find((user) => user.id === signup.userId)?.handle || "", votes: votes.filter((vote) => vote.userId === signup.userId) })).filter((row) => row.email), pcs: [] };
}
function sheetGridRow(data, adventure) {
  const times = data.times.filter((time) => time.adventureId === adventure.id);
  const signups = data.signups.filter((signup) => signup.adventureId === adventure.id);
  const votes = data.votes.filter((vote) => vote.adventureId === adventure.id);
  const counts = countVotes(votes);
  const previewUrl = `/user/${adventure.ownerUserId}/campaign/${adventure.id}/signup`;
  return {
    id: adventure.id,
    title: adventure.title,
    slug: adventure.slug,
    status: adventure.status || "live",
    approvalStatus: adventure.approvalStatus || "approved",
    setupSource: adventure.setupSource || "manual",
    previewUrl,
    liveUrl: isLive(adventure) ? previewUrl : null,
    playerCount: signups.length,
    yesVotes: counts.yes,
    maybeVotes: counts.maybe,
    noVotes: counts.no,
    slotCount: times.length,
    nextSlot: times.find((time) => !time.signupsDisabled) || times[0] || null,
    updatedAt: adventure.updatedAt
  };
}
function countVotes(votes) {
  return votes.reduce((counts, vote) => {
    if (vote.vote === "yes") counts.yes += 1;
    else if (vote.vote === "maybe") counts.maybe += 1;
    else if (vote.vote === "no") counts.no += 1;
    return counts;
  }, { yes: 0, maybe: 0, no: 0 });
}

function signupStatus(votes) {
  if (votes.some((vote) => vote.vote === "yes")) return "yes";
  if (votes.some((vote) => vote.vote === "maybe")) return "maybe";
  if (votes.some((vote) => vote.vote === "no")) return "no";
  return "no response";
}
function isLive(adventure) {
  return (adventure?.status || "live") === "live";
}

function canPreview(user, adventure) {
  return Boolean(isLive(adventure) || canManage(user, adventure));
}

function withUrls(adventure) {
  if (!adventure) return null;
  const previewUrl = `/user/${adventure.ownerUserId}/campaign/${adventure.id}/signup`;
  return { ...adventure, previewUrl, liveUrl: isLive(adventure) ? previewUrl : null };
}
function parseScopedApi(parts) {
  if (parts[0] !== "api" || parts.length < 4) return null;
  return { userId: parts[1], adventureId: parts[2], tail: parts.slice(3).join("/") };
}

function publicState(data, ctx, adventure) {
  const owner = data.users.find((user) => user.id === adventure.ownerUserId);
  const times = data.times.filter((time) => time.adventureId === adventure.id);
  const votes = data.votes.filter((vote) => vote.adventureId === adventure.id);
  const signups = data.signups.filter((signup) => signup.adventureId === adventure.id).map((signup) => {
    const user = data.users.find((item) => item.id === signup.userId);
    return { id: signup.id, userId: signup.userId, handle: user?.handle || signup.handle, votes: Object.fromEntries(votes.filter((vote) => vote.userId === signup.userId).map((vote) => [vote.timeId, vote.vote])) };
  });
  const pages = data.pages.filter((page) => page.adventureId === adventure.id).map(({ body, ...page }) => page);
  const toolBindings = data.toolBindings.filter((tool) => tool.adventureId === adventure.id);
  return { community: ctx.community, me: ctx.user, owner: store.publicUser(owner), adventure: withUrls(store.publicAdventure(adventure)), times, signups, pages, toolBindings, canManage: canManage(ctx.user, adventure), canPreview: canPreview(ctx.user, adventure), isLive: isLive(adventure) };
}

function feedbackChoices(adventure) {
  const choices = ["Loved the pacing", "Too slow", "Too fast", "More combat", "More roleplay", "Technical issue", "Other"];
  if (adventure.pageFlags?.amba) choices.splice(5, 0, "AMBA module link was helpful", "AMBA content issue");
  return choices;
}function pagePayload(data, adventure, slot) {
  const page = data.pages.find((item) => item.adventureId === adventure.id && item.slot === slot);
  const tool = data.toolBindings.find((item) => item.adventureId === adventure.id && item.slot === slot);
  if (!page) throw Object.assign(new Error("page not found"), { status: 404 });
  return { kind: slot, provider: page.provider || tool?.provider || "generic", menu: { title: page.title, slot, enabled: true }, payload: { page, toolBinding: tool || null } };
}

function applyAdventureSettings(adv, body) {
  for (const key of ["title", "subtitle", "hook", "ambaModuleId", "syndicationUrl", "playerHookUrl", "videoUrl"]) {
    if (key in body) adv[key] = String(body[key] || "").slice(0, key === "hook" ? 5000 : 500);
  }
  if (["manual", "connect"].includes(body.setupSource)) adv.setupSource = body.setupSource;
  if (body.pageFlags && typeof body.pageFlags === "object") adv.pageFlags = { ...adv.pageFlags, ...body.pageFlags, signup: true, session: true };
  if (body.signupSettings && typeof body.signupSettings === "object") {
    adv.signupSettings = { ...adv.signupSettings, playerPasswordRequired: Boolean(body.signupSettings.playerPasswordRequired) };
  }
  if (body.providers && typeof body.providers === "object") adv.providers = { ...adv.providers, ...body.providers };
  if (body.targetPlayers) adv.targetPlayers = Math.max(1, Math.min(12, Number(body.targetPlayers) || 4));
  adv.updatedAt = store.now();
}

function coerceQuestions(questions) {
  return Array.isArray(questions) ? questions.slice(0, 30).map((q) => ({
    id: store.slug(q.id || q.label || store.id("q"), "question"),
    label: String(q.label || "Question").slice(0, 180),
    type: ["text", "textarea", "select", "checkbox"].includes(q.type) ? q.type : "text",
    required: Boolean(q.required),
    options: Array.isArray(q.options) ? q.options.map((opt) => String(opt).slice(0, 80)).slice(0, 20) : []
  })) : [];
}

function requireLogin(user) {
  if (!user) throw Object.assign(new Error("login required"), { status: 401 });
}

function isSuperAdmin(user) {
  return Boolean(user && ((user.roles || []).includes("super_admin") || store.normalizeEmail(user.email) === store.normalizeEmail(seedSuperAdmin)));
}

function requireSuperAdmin(user) {
  if (!isSuperAdmin(user)) throw Object.assign(new Error("forbidden"), { status: 403 });
}
function requireGm(user, adventure) {
  requireLogin(user);
  if (!canManage(user, adventure)) throw Object.assign(new Error("forbidden"), { status: 403 });
}

function canManage(user, adventure) {
  return Boolean(user && adventure && user.communityId === adventure.communityId && (user.id === adventure.ownerUserId || isSuperAdmin(user)));
}

async function requestContext(req) {
  const data = await store.readStore();
  const community = store.resolveCommunity(data, req.headers.host);
  const session = verifySession(parseCookies(req)[COOKIE]);
  const user = session ? data.users.find((item) => item.id === session.userId && item.communityId === community.id) : null;
  return { community: store.publicCommunity(community), user: store.publicUser(user) };
}

function signSession(userId) {
  const payload = Buffer.from(JSON.stringify({ userId, exp: Date.now() + 1000 * 60 * 60 * 24 * 30 })).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifySession(token) {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  if (Buffer.byteLength(sig) !== Buffer.byteLength(expected)) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  return data.exp > Date.now() ? data : null;
}

function cookieHeader(token) {
  return `${COOKIE}=${token}; Path=/; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax; HttpOnly`;
}

function parseCookies(req) {
  return Object.fromEntries(String(req.headers.cookie || "").split(";").map((part) => part.trim()).filter(Boolean).map((part) => {
    const index = part.indexOf("=");
    return index === -1 ? [part, ""] : [part.slice(0, index), decodeURIComponent(part.slice(index + 1))];
  }));
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > jsonLimit) throw Object.assign(new Error("body too large"), { status: 413 });
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw Object.assign(new Error("invalid json"), { status: 400 });
  }
}

async function staticFile(req, res, url, throwOnMissing = true) {
  const clean = path.normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, "");
  const file = path.join(root, clean);
  const found = file.startsWith(root) && fsSync.existsSync(file) && !fsSync.statSync(file).isDirectory();
  if (!found) {
    if (throwOnMissing) throw Object.assign(new Error("not found"), { status: 404 });
    return false;
  }
  send(res, 200, await fs.readFile(file), { "content-type": mime.get(path.extname(file).toLowerCase()) || "application/octet-stream" });
  return true;
}

function renderShell(ctx) {
  const state = escapeHtml(JSON.stringify(ctx));
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(ctx.community.name)} Signup Play</title>
  <link rel="stylesheet" href="/public/tenant.css">
</head>
<body>
  <div id="app" data-state="${state}"></div>
  <script src="/public/tenant-app.js"></script>
</body>
</html>`;
}

function sendJson(res, status, value, extra = {}) {
  send(res, status, `${JSON.stringify(value, null, 2)}\n`, { "content-type": "application/json; charset=utf-8", ...extra });
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "cache-control": "no-store", ...headers });
  res.end(body);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));
}

function loadEnv() {
  const envFile = path.join(root, ".env");
  if (!fsSync.existsSync(envFile)) return;
  for (const line of fsSync.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const [key, ...rest] = trimmed.split("=");
    if (!(key in process.env)) process.env[key] = rest.join("=").trim();
  }
}






















