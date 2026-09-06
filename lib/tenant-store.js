const fs = require("node:fs/promises");
const fsSync = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const root = path.join(__dirname, "..");
const runtimeDir = path.join(root, "data", "runtime");
const storeFile = path.join(runtimeDir, "tenants.json");
const uploadsDir = path.join(runtimeDir, "uploads");
const MAX_SIGNUP_SHEETS_PER_USER = 3;

const SYSTEM_HOSTS = new Map([
  ["localhost", "amba-play"],
  ["127.0.0.1", "amba-play"],
  ["amba-play.unwhelm.online", "amba-play"],
  ["amba-test.unwhelm.online", "amba-test"],
  ["cg-play.unwhelm.online", "chaos-goblins"]
]);

function now() {
  return new Date().toISOString();
}

function slug(value, fallback = "item") {
  const clean = String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return clean || fallback;
}

function id(prefix) {
  return `${prefix}_${crypto.randomBytes(8).toString("hex")}`;
}

function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function normalizePassword(value) {
  return String(value || "");
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const normalized = normalizePassword(password);
  if (normalized.length < 8) throw Object.assign(new Error("password must be at least 8 characters"), { status: 400 });
  const hash = crypto.pbkdf2Sync(normalized, salt, 210000, 32, "sha256").toString("hex");
  return `pbkdf2_sha256$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  const parts = String(stored || "").split("$");
  if (parts.length !== 3 || parts[0] !== "pbkdf2_sha256") return false;
  let candidate;
  try {
    candidate = hashPassword(password, parts[1]);
  } catch {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(stored));
}

function hostApprovalMode(community) {
  return community?.hostApprovalMode === "approval_required" ? "approval_required" : "self_serve";
}

function defaultTemplates() {
  return [
    { id: "session-default", communityId: null, slot: "session", provider: "generic", title: "Session", format: "html", body: "<h2>Session table rules</h2><p>Add how this table plays, safety notes, voice details, and house rules.</p>" },
    { id: "vtt-default", communityId: null, slot: "vtt", provider: "generic", title: "VTT", format: "markdown", body: "## VTT\n\nAdd the room link and explain how maps, tokens, fog, and backups work at this table." },
    { id: "character-default", communityId: null, slot: "character", provider: "generic", title: "Character Management", format: "markdown", body: "## Character Management\n\nExplain where characters live, how players share them, and what the GM needs before play." },
    { id: "character-pathbuilder", communityId: null, slot: "character", provider: "pathbuilder", title: "Pathbuilder", format: "markdown", body: "## Pathbuilder\n\nPaste character links and explain export/share expectations. Links populate Party So Far." },
    { id: "combat-default", communityId: null, slot: "combat", provider: "generic", title: "Combat", format: "markdown", body: "## Combat Tracker\n\nAdd the tracker link and how initiative, conditions, and reactions are handled." },
    { id: "notes-default", communityId: null, slot: "custom", provider: "generic", title: "Campaign Notes", format: "markdown", body: "## Campaign Notes\n\nTell players how you like to run this campaign and what they should know before play." }
  ];
}

function seedStore() {
  const at = now();
  const communities = [
    { id: "amba-play", hostnames: ["localhost", "127.0.0.1", "amba-play.unwhelm.online"], name: "Amba Play", signupPolicy: "open", hostApprovalMode: "self_serve", branding: { accent: "#2f7d7b", banner: "/images/hosted-by-amba-half.png" }, oauth: { email: true, reddit: false, discord: false }, createdAt: at, updatedAt: at },
    { id: "amba-test", hostnames: ["amba-test.unwhelm.online"], name: "Amba Test", signupPolicy: "open", hostApprovalMode: "approval_required", branding: { accent: "#3b68b8", banner: "/images/hosted-by-amba-half.png" }, oauth: { email: true, reddit: false, discord: false }, createdAt: at, updatedAt: at },
    { id: "chaos-goblins", hostnames: ["cg-play.unwhelm.online"], name: "Chaos Goblins", signupPolicy: "open", hostApprovalMode: "approval_required", branding: { accent: "#8a4b2d", banner: "/images/hosted-by-chaos-goblins-half.jpg" }, oauth: { email: true, reddit: false, discord: false }, createdAt: at, updatedAt: at }
  ];
  const ownerId = "user_amba_demo";
  const adventureId = "palakar-preview";
  return {
    version: 1,
    communities,
    users: [{ id: ownerId, communityId: "amba-play", email: "gm@example.com", handle: "demo-gm", roles: ["member", "signup_creator"], authProviders: ["password"], passwordHash: null, createdAt: at, updatedAt: at }],
    adventures: [{
      id: adventureId,
      communityId: "amba-play",
      ownerUserId: ownerId,
      slug: adventureId,
      title: "Palakar Preview",
      subtitle: "A community-hosted AMBA signup site",
      hook: "Seed adventure copied from the original single-table mental model into the tenant harness.",
      setupSource: "manual",
      ambaModuleId: "amba-workflow-test-1",
      syndicationUrl: "",
      playerHookUrl: "",
      status: "live",
      approvalStatus: "approved",
      submittedAt: at,
      approvedAt: at,
      approvedByUserId: ownerId,
      pageFlags: { videos: false, discord: true, amba: true, questionnaire: true, feedback: true, uploads: true, vtt: true, character: true, combat: true, custom: true },
      quotas: { maxFilesPerUser: 8, maxFileBytes: 5242880, maxTotalBytesPerUser: 52428800, maxCustomPages: 1 },
      providers: { vtt: "generic", character: "generic", combat: "generic" },
      signupSettings: { playerPasswordRequired: false },
      targetPlayers: 4,
      createdAt: at,
      updatedAt: at
    }],
    times: [{ id: id("time"), communityId: "amba-play", adventureId, label: "Session option", date: "2026-09-12", time: "18:00", timezone: "Pacific", cap: 4, signupsDisabled: false, createdAt: at, updatedAt: at }],
    signups: [],
    votes: [],
    feedback: [],
    questionnaires: [{ id: "questionnaire_demo", communityId: "amba-play", adventureId, questions: [{ id: "experience", label: "What should the GM know before session?", type: "textarea", required: false }], createdAt: at, updatedAt: at }],
    questionnaireResponses: [],
    pages: [
      { id: id("page"), communityId: "amba-play", adventureId, slot: "session", title: "Session", format: "html", body: "<h2>Session table rules</h2><p>Voice on Discord. VTT. Bring questions and two character ideas.</p>", sort: 10, provider: "generic", createdAt: at, updatedAt: at },
      { id: id("page"), communityId: "amba-play", adventureId, slot: "vtt", title: "VTT", format: "markdown", body: "## VTT\n\nAdd the room link before play. Use this page for map controls and token norms.", sort: 20, provider: "generic", createdAt: at, updatedAt: at },
      { id: id("page"), communityId: "amba-play", adventureId, slot: "character", title: "Character Management", format: "markdown", body: "## Character Management\n\nAdd public character links and explain how players should keep them current.", sort: 30, provider: "generic", createdAt: at, updatedAt: at },
      { id: id("page"), communityId: "amba-play", adventureId, slot: "combat", title: "Combat Management", format: "markdown", body: "## Combat Management\n\nTrack initiative here or link to the campaign's combat tool.", sort: 40, provider: "generic", createdAt: at, updatedAt: at },
      { id: id("page"), communityId: "amba-play", adventureId, slot: "custom", title: "Campaign Notes", format: "markdown", body: "## Campaign Notes\n\nDescribe how you like to run the campaign.", sort: 50, provider: "generic", createdAt: at, updatedAt: at }
    ],
    pageTemplates: defaultTemplates(),
    files: [],
    toolBindings: [
      { id: id("tool"), communityId: "amba-play", adventureId, slot: "vtt", provider: "generic", config: { url: "" }, createdAt: at, updatedAt: at },
      { id: id("tool"), communityId: "amba-play", adventureId, slot: "character", provider: "generic", config: { publicSheets: [], pathbuilderUrls: [] }, createdAt: at, updatedAt: at },
      { id: id("tool"), communityId: "amba-play", adventureId, slot: "combat", provider: "generic", config: { url: "" }, createdAt: at, updatedAt: at }
    ]
  };
}

async function ensureStore() {
  await fs.mkdir(runtimeDir, { recursive: true });
  await fs.mkdir(uploadsDir, { recursive: true });
  if (!fsSync.existsSync(storeFile)) await writeStore(seedStore());
}

async function readStore() {
  await ensureStore();
  return JSON.parse(await fs.readFile(storeFile, "utf8"));
}

async function writeStore(store) {
  await fs.mkdir(runtimeDir, { recursive: true });
  await fs.writeFile(storeFile, `${JSON.stringify(store, null, 2)}\n`);
}

async function mutate(mutator) {
  const draft = await readStore();
  const result = await mutator(draft);
  await writeStore(draft);
  return result;
}

function publicCommunity(community) {
  if (!community) return null;
  return { id: community.id, name: community.name, hostnames: community.hostnames, signupPolicy: community.signupPolicy, hostApprovalMode: hostApprovalMode(community), branding: community.branding, oauth: community.oauth };
}

function publicUser(user) {
  if (!user) return null;
  return { id: user.id, communityId: user.communityId, email: user.email, handle: user.handle, roles: user.roles || [] };
}

function publicAdventure(adventure) {
  if (!adventure) return null;
  return { ...adventure, status: adventure.status || "live", approvalStatus: adventure.approvalStatus || "approved" };
}

function hostName(reqHost) {
  return String(reqHost || "").split(":")[0].toLowerCase() || "localhost";
}

function resolveCommunity(draft, reqHost) {
  const host = hostName(reqHost);
  const mapped = SYSTEM_HOSTS.get(host);
  return draft.communities.find((community) => community.hostnames.includes(host) || community.id === mapped) || draft.communities[0];
}

function adventureByPath(draft, communityId, userId, adventureKey) {
  return draft.adventures.find((adventure) => adventure.communityId === communityId && adventure.ownerUserId === userId && (adventure.id === adventureKey || adventure.slug === adventureKey));
}

function userOwnsAdventure(user, adventure) {
  return user && adventure && user.communityId === adventure.communityId && user.id === adventure.ownerUserId;
}

function hasRole(user, role) {
  return Boolean(user && Array.isArray(user.roles) && user.roles.includes(role));
}

function requireRole(user, role) {
  if (!hasRole(user, role)) throw Object.assign(new Error("forbidden"), { status: 403 });
}

function templateFor(draft, slot, provider) {
  return draft.pageTemplates.find((tpl) => tpl.slot === slot && tpl.provider === provider) || draft.pageTemplates.find((tpl) => tpl.slot === slot) || null;
}

function ensurePageCopies(draft, adventure) {
  const wanted = ["session"];
  for (const slot of ["vtt", "character", "combat", "custom"]) {
    if (adventure.pageFlags?.[slot]) wanted.push(slot);
  }
  for (const slot of wanted) {
    if (draft.pages.some((page) => page.adventureId === adventure.id && page.slot === slot)) continue;
    const provider = adventure.providers?.[slot] || "generic";
    const tpl = templateFor(draft, slot, provider) || templateFor(draft, slot, "generic");
    draft.pages.push({
      id: id("page"),
      communityId: adventure.communityId,
      adventureId: adventure.id,
      slot,
      title: tpl?.title || slot,
      format: tpl?.format || "markdown",
      body: tpl?.body || `## ${slot}`,
      provider,
      sort: draft.pages.length * 10,
      createdAt: now(),
      updatedAt: now()
    });
  }
}

function ensureUser(draft, community, email) {
  const normalized = normalizeEmail(email);
  if (!normalized || !normalized.includes("@")) throw Object.assign(new Error("valid email required"), { status: 400 });
  let user = draft.users.find((item) => item.communityId === community.id && item.email === normalized);
  if (!user) {
    user = { id: id("user"), communityId: community.id, email: normalized, handle: normalized.split("@")[0].replace(/[^a-z0-9_-]/gi, "-").toLowerCase(), roles: ["member"], authProviders: [], passwordHash: null, createdAt: now(), updatedAt: now() };
    draft.users.push(user);
  }
  return user;
}

function applySeedSuperAdmin(user, seedEmail) {
  if (normalizeEmail(user.email) === normalizeEmail(seedEmail) && !user.roles.includes("super_admin")) {
    user.roles.push("super_admin");
  }
}

async function registerPasswordHost(reqHost, email, password, seedEmail) {
  return mutate((draft) => {
    const community = resolveCommunity(draft, reqHost);
    const user = ensureUser(draft, community, email);
    user.passwordHash = hashPassword(password);
    user.authProviders = Array.from(new Set([...(user.authProviders || []), "password"]));
    applySeedSuperAdmin(user, seedEmail);
    user.updatedAt = now();
    return { community: publicCommunity(community), user: publicUser(user) };
  });
}

async function loginPasswordHost(reqHost, email, password, seedEmail) {
  return mutate((draft) => {
    const community = resolveCommunity(draft, reqHost);
    const user = draft.users.find((item) => item.communityId === community.id && item.email === normalizeEmail(email));
    if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      throw Object.assign(new Error("invalid email or password"), { status: 401 });
    }
    applySeedSuperAdmin(user, seedEmail);
    user.updatedAt = now();
    return { community: publicCommunity(community), user: publicUser(user) };
  });
}

async function loginGoogleStub(reqHost, email, seedEmail) {
  return mutate((draft) => {
    const community = resolveCommunity(draft, reqHost);
    const user = ensureUser(draft, community, email);
    user.authProviders = Array.from(new Set([...(user.authProviders || []), "google"]));
    applySeedSuperAdmin(user, seedEmail);
    user.updatedAt = now();
    return { community: publicCommunity(community), user: publicUser(user) };
  });
}
async function createAdventure(reqHost, user, input) {
  return mutate((draft) => {
    const community = resolveCommunity(draft, reqHost);
    if (!user || user.communityId !== community.id) throw Object.assign(new Error("login required"), { status: 401 });
    const ownedCount = draft.adventures.filter((adventure) => adventure.communityId === community.id && adventure.ownerUserId === user.id).length;
    if (ownedCount >= MAX_SIGNUP_SHEETS_PER_USER) {
      throw Object.assign(new Error("signup sheet limit reached"), { status: 409 });
    }
    const at = now();
    const mode = hostApprovalMode(community);
    const title = String(input.title || "Untitled Adventure").trim().slice(0, 120);
    const adv = {
      id: id("adv"),
      communityId: community.id,
      ownerUserId: user.id,
      slug: slug(input.slug || title, "adventure"),
      title,
      subtitle: String(input.subtitle || "").slice(0, 200),
      hook: String(input.hook || "").slice(0, 5000),
      setupSource: input.setupSource === "connect" ? "connect" : "manual",
      ambaModuleId: String(input.ambaModuleId || "").slice(0, 120),
      syndicationUrl: String(input.syndicationUrl || "").slice(0, 500),
      playerHookUrl: String(input.playerHookUrl || "").slice(0, 500),
      status: mode === "approval_required" ? "pending_approval" : "live",
      approvalStatus: mode === "approval_required" ? "pending" : "approved",
      submittedAt: at,
      approvedAt: mode === "approval_required" ? null : at,
      approvedByUserId: mode === "approval_required" ? null : user.id,
      pageFlags: { videos: true, discord: false, amba: Boolean(input.ambaModuleId), questionnaire: true, feedback: true, uploads: true, vtt: true, character: true, combat: true, custom: true, ...(input.pageFlags || {}) },
      quotas: { maxFilesPerUser: 8, maxFileBytes: 5242880, maxTotalBytesPerUser: 52428800, maxCustomPages: 1 },
      providers: { vtt: input.vttProvider || "generic", character: input.characterProvider || "generic", combat: input.combatProvider || "generic" },
      signupSettings: { playerPasswordRequired: false },
      targetPlayers: Number(input.targetPlayers) || 4,
      createdAt: at,
      updatedAt: at
    };
    draft.adventures.push(adv);
    draft.questionnaires.push({ id: id("questionnaire"), communityId: community.id, adventureId: adv.id, questions: [], createdAt: at, updatedAt: at });
    for (const slot of ["vtt", "character", "combat"]) {
      draft.toolBindings.push({ id: id("tool"), communityId: community.id, adventureId: adv.id, slot, provider: adv.providers[slot], config: {}, createdAt: at, updatedAt: at });
    }
    if (!user.roles.includes("signup_creator")) user.roles.push("signup_creator");
    ensurePageCopies(draft, adv);
    return publicAdventure(adv);
  });
}

module.exports = {
  id,
  slug,
  now,
  normalizeEmail,
  hostApprovalMode,
  readStore,
  writeStore,
  mutate,
  resolveCommunity,
  publicCommunity,
  publicUser,
  publicAdventure,
  registerPasswordHost,
  loginPasswordHost,
  loginGoogleStub,
  createAdventure,
  adventureByPath,
  hasRole,
  requireRole,
  userOwnsAdventure,
  MAX_SIGNUP_SHEETS_PER_USER,
  ensurePageCopies
};












