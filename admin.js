window.mountAmbaAdmin = function mountAmbaAdmin(root, options = {}) {
  const q = (sel) => root.querySelector(sel);
  if (!root || root.dataset.adminMounted === "1") return;
  root.dataset.adminMounted = "1";
  let promoteState = null;
  let questionnaireState = { questions: [], responses: [] };
  let readingLinks = [];
    const token = (() => {
      const cookie = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("ambaAdminToken="));
      if (cookie) {
        try {
          return decodeURIComponent(cookie.slice("ambaAdminToken=".length));
        } catch {
          return cookie.slice("ambaAdminToken=".length);
        }
      }
      return localStorage.getItem("ambaAdminToken") || sessionStorage.getItem("ambaAdminToken") || "";
    })();
    if (token) {
      localStorage.setItem("ambaAdminToken", token);
      sessionStorage.removeItem("ambaAdminToken");
      document.cookie = `ambaAdminToken=${encodeURIComponent(token)}; Path=/; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax`;
    }
    function clearAdminToken() {
      localStorage.removeItem("ambaAdminToken");
      sessionStorage.removeItem("ambaAdminToken");
      document.cookie = "ambaAdminToken=; Path=/; Max-Age=0; SameSite=Lax";
    }

    const yesList = q("#yesList");
    const yesStatus = q("#yesStatus");
    const copyNote = q("#copyNote");
    const syndicationUrl = q("#syndicationUrl");
    const playerHookUrl = q("#playerHookUrl");
    const summaryPreview = q("#summaryPreview");
    const playerHookPreview = q("#playerHookPreview");
    const adventureSelect = q("#adventureSelect");
    const adventureName = q("#adventureName");
    const adventurePickerNote = q("#adventurePickerNote");
    const sessionLinksToggle = q("#sessionLinksToggle");
    const sessionLinksNote = q("#sessionLinksNote");
    const ambaConnectNote = q("#ambaConnectNote");
    const ambaLinkedFields = q("#ambaLinkedFields");
    const manualWritePanel = q("#manualWritePanel");
    const setupAdventureTitle = q("#setupAdventureTitle");
    const setupAdventureSubtitle = q("#setupAdventureSubtitle");
    const manualHook = q("#manualHook");
    const manualHookToolbar = q("#manualHookToolbar");
    if (window.attachMarkdownToolbar) window.attachMarkdownToolbar(manualHookToolbar, manualHook);
    function ambaApiOrigins() {
      const host = String(location.hostname || "");
      if (host === "localhost" || host === "127.0.0.1") {
        const proto = location.protocol;
        return [`${proto}//${host}:5190`, `${proto}//${host}:3101`];
      }
      if (host === "amba.unwhelm.online") return [location.origin];
      return ["https://amba.unwhelm.online"];
    }

    function ambaApiOrigin() {
      return ambaApiOrigins()[0];
    }
    let linksEditing = false;
    let ambaModules = null;
    let liveAmbaModuleId = "";
    let setupMode = "connect";
    let lastAdventureData = null;
    let people = [];
    let selfEmail = "";
    let slot = null;
    let adventureTitle = "";
    const defaultTemplates = {
      reddit: {
        title: "[Online] [PF2e] looking for {{players}} players — {{adventureTitle}}",
        body: "We're looking for players for **{{adventureTitle}}** ({{scope}}, {{playFormat}} Pathfinder 2e). Sheets in Wanderer's Guide, map in Owlbear, prep in AMBA, voice on Discord.\n\n**{{hookTitle}}**\n{{hook}}\n\n{{when}}\n\nSign up on the test site (email login, no AMBA account):\n{{signupUrl}}\n\nDiscord: {{discordInvite}}"
      },
      discord: {
        body: "Looking for players for **{{adventureTitle}}** — {{hookTitle}}.\n{{hookShort}}\n\nSign up on the test site (join list, not an AMBA login):\n{{signupUrl}}\n\n{{when}}"
      },
      facebook: {
        body: "Looking for a few players for {{adventureTitle}} ({{playFormat}} Pathfinder 2e, {{scope}}). {{hookTitle}}: {{hook}}\n\nSign up on our test site (not AMBA itself): {{signupUrl}}\n\n{{when}}"
      }
    };
    const discordInvite = "https://discord.com/channels/1534196054944121074/";

    const headers = () => ({
      authorization: `Bearer ${token}`,
      "content-type": "application/json"
    });

    function bindPreview(link, href) {
      const url = String(href || "").trim();
      const ok = /^https?:\/\//i.test(url);
      link.classList.toggle("is-empty", !ok);
      if (ok) {
        link.href = url;
        link.title = url;
        link.removeAttribute("aria-disabled");
        link.onclick = null;
      } else {
        link.removeAttribute("href");
        link.removeAttribute("title");
        link.setAttribute("aria-disabled", "true");
        link.onclick = (event) => event.preventDefault();
      }
    }

    function refreshPreviews() {
      bindPreview(summaryPreview, syndicationUrl.value);
      bindPreview(playerHookPreview, playerHookUrl.value);
      const summary = String(syndicationUrl.value || "").trim();
      const hook = String(playerHookUrl.value || "").trim();
      syndicationUrl.title = summary;
      playerHookUrl.title = hook;
    }

    function setLinksEditing(on) {
      linksEditing = Boolean(on);
      syndicationUrl.readOnly = !linksEditing;
      playerHookUrl.readOnly = !linksEditing;
      sessionLinksToggle.textContent = linksEditing ? "Save" : "Edit";
      sessionLinksToggle.type = "button";
    }

    function setAmbaConnectionStatus(connected) {
      const el = q("#ambaStatus");
      if (!el) return;
      el.textContent = connected ? "Connected" : "Not connected";
      el.classList.toggle("status-pill--on", connected);
      el.classList.toggle("status-pill--off", !connected);
      const refreshBtn = q("#refreshAmba");
      if (refreshBtn) refreshBtn.disabled = !connected;
    }

    function setAmbaConnectNote(message) {
      if (ambaConnectNote) ambaConnectNote.textContent = message;
    }

    function setSetupMode(mode, options = {}) {
      setupMode = mode === "manual" || mode === "write" ? mode : "connect";
      const connectBtn = q("#connectAmba");
      const manualBtn = q("#manualAmba");
      const writeBtn = q("#writeManual");
      const isManual = setupMode === "manual";
      const isWrite = setupMode === "write";
      const isConnect = setupMode === "connect";
      if (sessionLinksToggle) sessionLinksToggle.hidden = !isManual;
      if (ambaLinkedFields) ambaLinkedFields.hidden = isWrite;
      if (manualWritePanel) manualWritePanel.hidden = !isWrite;
      if (connectBtn) {
        connectBtn.classList.toggle("primary", isConnect);
        connectBtn.classList.toggle("secondary", !isConnect);
        connectBtn.classList.toggle("is-active", isConnect);
      }
      if (manualBtn) {
        manualBtn.classList.toggle("primary", isManual);
        manualBtn.classList.toggle("secondary", !isManual);
        manualBtn.classList.toggle("is-active", isManual);
      }
      if (writeBtn) {
        writeBtn.classList.toggle("primary", isWrite);
        writeBtn.classList.toggle("secondary", !isWrite);
        writeBtn.classList.toggle("is-active", isWrite);
      }
      if (isWrite) {
        setLinksEditing(false);
        syncAdventurePicker();
        setAmbaConnectNote("Manual. Pick a published module to fill title and subtitle, then you can edit them. The markdown below is the player hook on signup.");
        return;
      }
      if (isManual) {
        ambaModules = null;
        setAmbaConnectionStatus(false);
        if (adventureSelect) adventureSelect.dataset.source = "manual";
        setLinksEditing(true);
        syncAdventurePicker();
        syncTitleSubtitleFields();
        setAmbaConnectNote("Manual AMBA. Paste the adventure summary and player-hook syndication links, then Save.");
        return;
      }
      setLinksEditing(false);
      if (lastAdventureData) fillAdventureSelect(lastAdventureData);
      syncAdventurePicker();
      syncTitleSubtitleFields();
      if (!options.silent && !ambaModules) {
        setAmbaConnectNote(ambaConnectCopy());
      }
    }

    function displayAdventureTitle(value) {
      return String(value || "").replace(/\s*\([^)]*\)\s*$/g, "").replace(/\s+/g, " ").trim();
    }

    function displayAdventureSubtitle(value) {
      if (value == null) return "";
      return String(value).trim();
    }

    function isArtifactTitle(value) {
      const title = displayAdventureTitle(value).toLowerCase();
      return !title || title === "player hook" || title === "adventure summary";
    }

    function selectedAmbaModule() {
      if (!ambaModules || !adventureSelect?.value) return null;
      return ambaModules.find((module) => module.id === adventureSelect.value) || null;
    }

    function fillTitleSubtitleFrom(source) {
      if (!source) return;
      const title = displayAdventureTitle(source.title) || String(source.title || "").trim();
      if (setupAdventureTitle && (title || source.title != null)) setupAdventureTitle.value = title;
      if (setupAdventureSubtitle && source.subtitle != null) {
        setupAdventureSubtitle.value = displayAdventureSubtitle(source.subtitle);
      }
    }

    function syncTitleSubtitleFields() {
      const module = selectedAmbaModule();
      const hasModuleChoice = Boolean(module || liveAmbaModuleId || adventureSelect?.value);
      const editable = setupMode === "write" && hasModuleChoice;
      const lockedFill = Boolean(ambaModules && module);
      if (module && !editable) fillTitleSubtitleFrom(module);
      else if (!editable && setupAdventureTitle && !setupAdventureTitle.value) {
        setupAdventureTitle.value = displayAdventureTitle(adventureTitle) || adventureTitle || "";
      }
      const greyed = !lockedFill && !editable;
      for (const el of [setupAdventureTitle, setupAdventureSubtitle]) {
        if (!el) continue;
        el.readOnly = !editable;
        el.disabled = greyed;
      }
    }

    function syncAdventurePicker() {
      const connected = Boolean(ambaModules);
      if (adventureSelect) adventureSelect.hidden = !connected;
      if (adventureName) {
        adventureName.hidden = connected;
        adventureName.disabled = true;
        adventureName.readOnly = true;
        if (!connected) adventureName.value = displayAdventureTitle(adventureTitle) || adventureTitle || "";
      }
      if (adventurePickerNote) adventurePickerNote.hidden = !connected;
      syncTitleSubtitleFields();
    }

    function fillAdventureSelect(data) {
      lastAdventureData = data;
      adventureTitle = displayAdventureTitle(data.title) || String(data.title || "").trim();
      if (adventureName) adventureName.value = adventureTitle;
      syncAdventurePicker();
      if (!ambaModules) return;
      fillAmbaModuleSelect(ambaModules, preferredAmbaModule(ambaModules)?.id || "");
    }

    function parseAmbaModules(payload) {
      const list = Array.isArray(payload) ? payload : payload?.modules || [];
      return list.filter((module) => module && module.id && (!module.publicationStatus || module.publicationStatus === "published"));
    }

    function preferredAmbaModule(modules) {
      return modules.find((module) => module.id === liveAmbaModuleId)
        || modules.find((module) => module.adventureSummaryUrl && module.adventureSummaryUrl === syndicationUrl.value)
        || modules.find((module) => module.playerHookUrl && module.playerHookUrl === playerHookUrl.value)
        || modules[0]
        || null;
    }

    function isPlayerHookPath(url) {
      try {
        return /\/p\/[0-9a-f-]{36}\/?$/i.test(new URL(url).pathname);
      } catch {
        return /\/p\/[0-9a-f-]{36}\/?$/i.test(String(url || ""));
      }
    }

    function adventureUrlFromHook(hook) {
      try {
        const parsed = new URL(hook);
        parsed.search = "";
        parsed.hash = "";
        parsed.pathname = parsed.pathname.replace(/\/p\/[0-9a-f-]{36}\/?$/i, "");
        return parsed.toString();
      } catch {
        return String(hook || "").trim();
      }
    }

    function applyAmbaModule(module) {
      if (!module) return;
      let summary = String(module.adventureSummaryUrl || "").trim();
      let hook = String(module.playerHookUrl || "").trim();
      if (isPlayerHookPath(summary) && !isPlayerHookPath(hook)) {
        const swapped = summary;
        summary = hook || adventureUrlFromHook(swapped);
        hook = swapped;
      } else if (isPlayerHookPath(summary)) {
        hook = hook || summary;
        summary = adventureUrlFromHook(summary);
      } else if (!summary && hook) {
        summary = adventureUrlFromHook(hook);
      }
      syndicationUrl.value = summary;
      playerHookUrl.value = hook;
      adventureTitle = displayAdventureTitle(module.title) || module.title || adventureTitle;
      fillTitleSubtitleFrom(module);
      refreshPreviews();
      syncTitleSubtitleFields();
    }

    function fillAmbaModuleSelect(modules, selectedId) {
      adventureSelect.replaceChildren();
      for (const module of modules) {
        const option = document.createElement("option");
        option.value = module.id;
        option.textContent = displayAdventureTitle(module.title) || module.title || module.id;
        option.selected = module.id === selectedId;
        adventureSelect.append(option);
      }
      adventureSelect.dataset.source = "amba";
      adventureSelect.dataset.liveId = selectedId || "";
      adventureSelect.disabled = !modules.length;
      syncAdventurePicker();
    }

    function ambaConnectCopy() {
      const origin = ambaApiOrigin();
      const local = /localhost|127\.0\.0\.1/.test(origin);
      return local
        ? `This page talks to AMBA at ${origin} (same browser login as Adventure Maker). Log in there, then try Connect to AMBA again. Or use Manual AMBA to paste the two links.`
        : `This page talks to AMBA at ${origin}, which trusts amba-play and amba-test. Log in to AMBA, then try Connect to AMBA again. Or use Manual AMBA to paste the two links.`;
    }

    function ambaLoginHint(detail) {
      setAmbaConnectNote(detail || ambaConnectCopy());
    }

    async function fetchPublishedModules(origin) {
      const response = await fetch(`${origin}/api/modules?status=published`, {
        credentials: "include",
        mode: "cors",
        headers: { accept: "application/json" }
      });
      return { origin, response };
    }

    async function connectToAmba(options = {}) {
      const origins = ambaApiOrigins();
      if (!options.restore) setAmbaConnectNote(`Connecting to AMBA (${origins.join(", ")})…`);
      let lastOrigin = origins[0];
      let lastStatus = 0;
      let lastKind = "network";
      try {
        let matched = null;
        for (const origin of origins) {
          lastOrigin = origin;
          try {
            const { response } = await fetchPublishedModules(origin);
            lastStatus = response.status;
            const contentType = response.headers.get("content-type") || "";
            if (response.status === 401 || response.status === 403) {
              lastKind = "auth";
              continue;
            }
            if (!response.ok || !contentType.includes("json")) {
              lastKind = "http";
              continue;
            }
            matched = { origin, modules: parseAmbaModules(await response.json()) };
            break;
          } catch {
            lastKind = "network";
          }
        }
        if (!matched) {
          ambaModules = null;
          setAmbaConnectionStatus(false);
          syncAdventurePicker();
          if (lastKind === "auth") {
            ambaLoginHint(`AMBA did not see a logged-in session (${lastOrigin}). Log in at ${origins[0]}/app, then try again.`);
            return;
          }
          ambaLoginHint(`Could not reach AMBA API at /api/modules (not /app) via ${origins.join(" or ")}. Restart Adventure Maker so CORS allows ${location.origin}.`);
          return;
        }
        ambaModules = matched.modules;
        setAmbaConnectionStatus(true);
        setSetupMode("connect", { silent: true });
        const selected = preferredAmbaModule(matched.modules);
        fillAmbaModuleSelect(matched.modules, selected?.id || "");
        if (selected) {
          applyAmbaModule(selected);
        }
        setAmbaConnectNote(
          matched.modules.length
            ? `Connected to ${matched.origin}. ${matched.modules.length} published module${matched.modules.length === 1 ? "" : "s"}.`
            : `Connected to ${matched.origin}, but there are no published modules yet.`
        );
        try {
          await saveSessionLinks();
          sessionLinksNote.textContent = "Saved. Signup shows the player hook from this AMBA module.";
        } catch (error) {
          sessionLinksNote.textContent = error.message;
        }
      } catch {
        ambaModules = null;
        setAmbaConnectionStatus(false);
        syncAdventurePicker();
        ambaLoginHint(`Could not reach AMBA API at /api/modules via ${lastOrigin}${lastStatus ? ` (${lastStatus})` : ""}.`);
      }
    }

    

    async function load() {
      try {
        const response = await fetch("/api/admin/yes-emails", {
          headers: { authorization: `Bearer ${token}` }
        });
        if (!response.ok) {
          yesStatus.textContent = response.status === 401
            ? "Admin session expired. Close this and open +a again."
            : `Could not load yes emails (${response.status}).`;
          if (options.page) window.location.href = "index.html";
          else options.onUnauthorized?.();
          return;
        }
        const data = await response.json();
        fillAdmin(data);
        if (data.setupSource !== "manual") await connectToAmba({ restore: true });
        await loadPromote();
        const hash = location.hash.replace("#", "");
        if (hash === "setup" || hash === "party" || hash === "discord" || hash === "comms" || hash === "promote" || hash === "backup" || hash === "questionnaire" || hash === "users" || hash === "reading") showTab(hash);
      } catch (error) {
        yesStatus.textContent = error.message || "Could not load yes emails.";
      }
    }

    function fillAdmin(data) {
      selfEmail = data.selfEmail || "";
      slot = data.slot || null;
      adventureTitle = String(data.title || "").trim();
      liveAmbaModuleId = String(data.ambaModuleId || "").trim();
      syndicationUrl.value = data.syndicationUrl || "";
      playerHookUrl.value = data.playerHookUrl || "";
      if (manualHook) manualHook.value = data.playerHookText || "";
      fillTitleSubtitleFrom({ title: data.title, subtitle: data.subtitle });
      refreshPreviews();
      render(data.emails || []);
      fillAdventureSelect(data);
      setSetupMode(data.setupSource === "manual" ? "write" : setupMode, { silent: true });
      const hostedCheck = q("#displayHostedByBanner");
      if (hostedCheck) hostedCheck.checked = data.displayHostedByBanner !== false;
      fillHostedByHeight(data.hostedByBannerHeight);
      syncHostedByHeightUi();
    }

    function render(nextPeople) {
      people = nextPeople;
      q("#mailVia").disabled = !people.length;
      yesStatus.textContent = people.length ? `${people.length} yes` : "No yes emails yet.";
      yesList.replaceChildren();
      if (!people.length) return;

      const header = document.createElement("div");
      header.className = "email-row email-head";
      header.innerHTML = "<span>Handle</span><span>Email</span><span>Discord</span><span></span>";
      yesList.append(header);

      for (const person of people) {
        const row = document.createElement("div");
        row.className = "email-row";
        if (person.gm) row.classList.add("is-gm");
        const handle = document.createElement("span");
        handle.textContent = person.handle || "—";
        if (person.gm) {
          const badge = document.createElement("span");
          badge.className = "gm-badge";
          badge.textContent = "GM";
          handle.append(" ", badge);
        }
        const email = document.createElement("span");
        email.textContent = person.email;
        const discord = document.createElement("span");
        discord.textContent = person.discord || "—";
        const remove = document.createElement("button");
        remove.className = "button danger";
        remove.type = "button";
        remove.textContent = "Delete";
        remove.addEventListener("click", () => deleteEmail(person));
        row.addEventListener("contextmenu", (event) => {
          event.preventDefault();
          openGmRoleMenu(event, person);
        });
        row.append(handle, email, discord, remove);
        yesList.append(row);
      }
    }

    function closeGmRoleMenu() {
      const menu = q("#gmRoleMenu");
      if (menu) menu.hidden = true;
    }

    function ensureGmRoleMenu() {
      let menu = q("#gmRoleMenu");
      if (!menu) {
        menu = document.createElement("div");
        menu.id = "gmRoleMenu";
        menu.className = "schedule-context-menu";
        menu.hidden = true;
        menu.setAttribute("role", "menu");
        const item = document.createElement("button");
        item.type = "button";
        item.setAttribute("role", "menuitem");
        item.textContent = "Assign GM role";
        item.addEventListener("mousedown", (event) => event.preventDefault());
        item.addEventListener("click", () => {
          const handle = menu.dataset.handle || "";
          closeGmRoleMenu();
          if (handle) assignGmRole(handle);
        });
        menu.appendChild(item);
        document.addEventListener("mousedown", (event) => {
          if (!menu.contains(event.target)) closeGmRoleMenu();
        });
        document.addEventListener("keydown", (event) => {
          if (event.key === "Escape") closeGmRoleMenu();
        });
        window.addEventListener("scroll", closeGmRoleMenu, true);
      }
      const host = menuHost();
      if (menu.parentNode !== host) host.appendChild(menu);
      return menu;
    }

    function openGmRoleMenu(event, person) {
      const handle = String(person.handle || "").trim();
      const menu = ensureGmRoleMenu();
      const item = menu.querySelector("button");
      menu.dataset.handle = handle;
      item.disabled = !handle || Boolean(person.gm);
      item.textContent = person.gm ? "Already the GM" : "Assign GM role";
      menu.hidden = false;
      menu.style.left = `${event.clientX}px`;
      menu.style.top = `${event.clientY}px`;
    }

    async function assignGmRole(handle) {
      const response = await fetch("/api/admin/assign-gm", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ handle })
      });
      if (!response.ok) {
        copyNote.textContent = "Could not assign the GM role.";
        return;
      }
      const data = await response.json();
      fillAdmin(data);
      copyNote.textContent = `${data.gmHandle || handle} is now the GM.`;
    }

    async function deleteEmail(person) {
      if (!confirm(`Delete ${person.email} from this site?`)) return;
      const response = await fetch("/api/admin/delete-email", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ email: person.email })
      });
      if (!response.ok) {
        copyNote.textContent = "Could not delete that email.";
        return;
      }
      const data = await response.json();
      fillAdmin(data);
      copyNote.textContent = `Deleted ${person.email}.`;
    }

    function slotWhen(nextSlot) {
      if (!nextSlot?.date) return "";
      const length = nextSlot.lengthMinutes ? `${nextSlot.lengthMinutes} min` : "";
      return [nextSlot.date, nextSlot.time, nextSlot.timezone, length].filter(Boolean).join(" ");
    }

    function mailDraft() {
      const when = slotWhen(slot);
      const handles = [...new Set((slot?.handles || people.map((person) => person.handle)).filter(Boolean))];
      const yesEmails = people.map((person) => person.email).filter(Boolean);
      const bcc = yesEmails.filter((email) => email !== selfEmail);
      const to = selfEmail || bcc[0] || yesEmails[0] || "";
      const packet = String(syndicationUrl.value || "").trim();
      const origin = window.location.origin;
      const subject = adventureTitle || "An AMBA Adventure";
      const body = [
        "Hi,",
        "",
        when ? `We have critical mass for ${when}.` : "We have critical mass for a sit-down.",
        handles.length ? `Yes so far: ${handles.join(", ")}.` : "",
        "",
        "An indie way for GMs to play adventures: sheets in WG, the map in Owlbear, GM prep in AMBA. Bring two public characters; on Discord we'll pick four of eight to play.",
        "",
        packet ? `Player packet: ${packet}` : "",
        `Signup: ${origin}/`,
        `Session order: ${origin}/session.html`,
        "",
        "See you then."
      ].filter((line, index, lines) => line !== "" || lines[index - 1] !== "").join("\r\n");

      if (!to) {
        copyNote.textContent = "No email address to open a draft with.";
        return false;
      }

      const parts = [];
      if (selfEmail) parts.push(`cc=${encodeURIComponent(selfEmail)}`);
      if (bcc.length) parts.push(`bcc=${encodeURIComponent(bcc.join(","))}`);
      parts.push(`subject=${encodeURIComponent(subject)}`);
      parts.push(`body=${encodeURIComponent(body)}`);
      const href = `mailto:${encodeURIComponent(to)}?${parts.join("&")}`;
      const link = document.createElement("a");
      link.href = href;
      document.body.append(link);
      link.click();
      link.remove();

      const eml = [
        "X-Unsent: 1",
        `To: ${to}`,
        selfEmail ? `Cc: ${selfEmail}` : "",
        bcc.length ? `Bcc: ${bcc.join(", ")}` : "",
        `Subject: ${subject}`,
        "MIME-Version: 1.0",
        "Content-Type: text/plain; charset=utf-8",
        "",
        body
      ].filter((line, index, lines) => line !== "" || lines[index - 1] !== "").join("\r\n");
      const file = new Blob([eml], { type: "message/rfc822" });
      const fileUrl = URL.createObjectURL(file);
      const download = document.createElement("a");
      download.href = fileUrl;
      download.download = "amba-yes-invite.eml";
      document.body.append(download);
      download.click();
      download.remove();
      window.setTimeout(() => URL.revokeObjectURL(fileUrl), 2000);
      return { bccCount: bcc.length };
    }

    function clipText(text, max) {
      const value = String(text || "").replace(/\s+/g, " ").trim();
      if (value.length <= max) return value;
      const cut = value.slice(0, max - 1);
      const space = cut.lastIndexOf(" ");
      return `${(space > 40 ? cut.slice(0, space) : cut).trim()}…`;
    }

    function adventureVars(session) {
      const adventureTitle = String(session?.title || "An AMBA Adventure").trim();
      const hookText = String(session?.playerHookText || "").trim();
      const parts = hookText
        .split(/\n\s*\n/)
        .map((part) => part.replace(/\s+/g, " ").trim())
        .filter(Boolean);
      const hookTitle = parts[0] || adventureTitle;
      const hookRest = parts.slice(1).join(" ");
      const format = String(session?.format || "").trim();
      const playFormat = /remote|online/i.test(format) || !format ? "Online" : format;
      return {
        adventureTitle,
        hookTitle,
        hook: clipText(hookRest || hookTitle, 450),
        hookShort: clipText(hookRest || hookTitle, 220),
        playFormat,
        scope: String(session?.scope || "Short adventure").trim(),
        players: String(session?.targetPlayers || 4),
        discordInvite,
        when: slotWhen(slot)
      };
    }

    function expandTemplate(text, vars) {
      return String(text || "").replace(/\{\{(\w+)\}\}/g, (_, key) => (
        vars[key] == null ? "" : String(vars[key])
      ));
    }

    function signupUrl(platform) {
      return `${location.origin}/?utm_source=${encodeURIComponent(platform)}&utm_medium=promote&utm_campaign=lfg`;
    }

    function filledFrom(templates, session) {
      const base = adventureVars(session);
      const reddit = { ...base, signupUrl: signupUrl("reddit") };
      const discord = { ...base, signupUrl: signupUrl("discord") };
      const facebook = { ...base, signupUrl: signupUrl("facebook") };
      const source = {
        reddit: {
          title: templates?.reddit?.title || defaultTemplates.reddit.title,
          body: templates?.reddit?.body || defaultTemplates.reddit.body
        },
        discord: { body: templates?.discord?.body || defaultTemplates.discord.body },
        facebook: { body: templates?.facebook?.body || defaultTemplates.facebook.body }
      };
      return {
        source,
        reddit: {
          title: expandTemplate(source.reddit.title, reddit),
          body: expandTemplate(source.reddit.body, reddit)
        },
        discord: { body: expandTemplate(source.discord.body, discord) },
        facebook: { body: expandTemplate(source.facebook.body, facebook) }
      };
    }

    const DEFAULT_REMINDER_BODY = "Reminder: {{adventureTitle}} starts {{when}}.\n{{signupUrl}}";

    function syncCommsRuleFields() {
      const on = q("#commsRemindersEnabled")?.value === "yes";
      const fields = q("#commsRuleFields");
      if (fields) fields.hidden = !on;
    }

    function formatPingList(isoList) {
      return (isoList || []).map((iso) => {
        const date = new Date(iso);
        if (Number.isNaN(date.getTime())) return iso;
        return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
      }).join(" and ");
    }

    function fillComms(data) {
      const rem = data?.reminders || {};
      const enabled = q("#commsRemindersEnabled");
      const first = q("#commsFirstHours");
      const interval = q("#commsIntervalValue");
      const unit = q("#commsIntervalUnit");
      const body = q("#commsReminderBody");
      if (enabled) enabled.value = rem.enabled ? "yes" : "no";
      if (first) first.value = String(rem.firstHoursBefore || 4);
      if (interval) interval.value = String(rem.intervalValue || 2);
      if (unit) unit.value = rem.intervalUnit === "minutes" ? "minutes" : "hours";
      if (body && !body.value) body.value = rem.body || DEFAULT_REMINDER_BODY;
      if (body && rem.body) body.value = rem.body;
      const webhookNote = q("#commsWebhookNote");
      if (webhookNote) {
        webhookNote.textContent = data?.webhookConfigured
          ? `Discord webhook ready (${data.webhookHint || "saved"}).`
          : "Save a Discord webhook on the Promote tab first.";
      }
      const preview = q("#commsUpcomingPreview");
      if (preview) {
        const next = (data?.upcoming || [])[0];
        if (!next) preview.textContent = "No scheduled-to-play session in the future, so nothing will ping yet.";
        else if (!next.pings?.length) preview.textContent = `Next scheduled session: ${next.when}. No remaining pings before start (already sent or the window was missed).`;
        else preview.textContent = `Next scheduled session: ${next.when} · will ping at ${formatPingList(next.pings)}.`;
      }
      syncCommsRuleFields();
    }

    async function loadComms() {
      try {
        const data = await promoteFetch("/api/admin/comms", { headers: headers() });
        fillComms(data);
      } catch (error) {
        const note = q("#commsRemindersNote");
        if (note) note.textContent = error.message;
      }
    }

    async function loadPromote() {
      let data = null;
      try {
        const response = await fetch("/api/admin/promote", {
          headers: { authorization: `Bearer ${token}` }
        });
        if (response.ok) data = await response.json();
      } catch {
        data = null;
      }
      let session = null;
      try {
        const state = await (await fetch("/api/state")).json();
        session = state.session || null;
      } catch {
        session = null;
      }
      fillPromote(data, session);
    }

    function fillPromote(data, session) {
      promoteState = data;
      const filled = filledFrom(data?.templates || defaultTemplates, session);
      const redditTitle = data?.previews?.reddit?.title || filled.reddit.title;
      const redditBody = data?.previews?.reddit?.body || filled.reddit.body;
      const discordBody = data?.previews?.discord?.body || filled.discord.body;
      const facebookBody = data?.previews?.facebook?.body || filled.facebook.body;
      q("#tplRedditTitle").value = redditTitle;
      q("#tplRedditBody").value = redditBody;
      q("#tplDiscordBody").value = discordBody;
      q("#tplFacebookBody").value = facebookBody;
      q("#redditSubreddit").value = data?.settings?.redditSubreddit || "lfg";
      q("#redditTitle").value = redditTitle;
      q("#redditBody").value = redditBody;
      q("#discordBody").value = discordBody;
      q("#facebookBody").value = facebookBody;
      q("#promoteSignupPreview").textContent =
        `Filled from ${session?.title || data?.adventure?.title || "the loaded adventure"}. Signup links point at this site. Discord invite ${data?.discordInvite || discordInvite}`;
      q("#discordWebhookHint").textContent = data?.settings?.discordWebhookSet
        ? `A webhook is saved (${data.settings.discordWebhookHint}). Paste a new URL only to replace it.`
        : "Paste a channel webhook URL. Stored on the server when you save.";
      q("#redditNote").textContent = data?.redditCanPost
        ? "Reddit API credentials are set. Post will submit a self post."
        : "No Reddit API credentials. Use Copy and open Reddit, then paste.";
      if (q("#redditPost")) {
        q("#redditPost").disabled = !data?.redditCanPost;
      }
      if (!data) {
        q("#templatesNote").textContent =
          "Showing the adventure on this site. Restart the Node server to save or post.";
      }
      renderPosts(data?.posts || []);
    }

    function renderPosts(posts) {
      const list = q("#postsList");
      list.replaceChildren();
      if (!posts.length) {
        q("#postsNote").textContent = "No posts yet.";
        return;
      }
      q("#postsNote").textContent = `${posts.length} recorded post(s).`;
      const head = document.createElement("div");
      head.className = "email-row email-head promote-post-row";
      head.innerHTML = "<span>Platform</span><span>Where</span><span>Status</span><span></span>";
      list.append(head);
      for (const post of posts) {
        const row = document.createElement("div");
        row.className = "email-row promote-post-row";
        const platform = document.createElement("span");
        platform.textContent = post.platform;
        const dest = document.createElement("span");
        dest.textContent = post.permalink || post.destination || "—";
        const status = document.createElement("span");
        status.textContent = post.status;
        const actions = document.createElement("span");
        actions.className = "promote-actions";
        const addBtn = (label, className, fn) => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = className;
          button.textContent = label;
          button.addEventListener("click", fn);
          actions.append(button);
        };
        if (post.status !== "deleted" && (post.platform === "discord" || (post.platform === "reddit" && promoteState?.redditCanPost))) {
          addBtn("Edit", "button secondary", () => editPost(post));
          addBtn("Delete remote", "button danger", () => deletePost(post, false));
        }
        if (post.status !== "filled" && post.status !== "deleted") {
          addBtn("Mark filled", "button secondary", () => markFilled(post));
        }
        addBtn("Permalink", "button secondary", () => setPermalink(post));
        addBtn("Forget", "button danger", () => deletePost(post, true));
        row.append(platform, dest, status, actions);
        list.append(row);
      }
    }

    async function promoteFetch(url, options) {
      const response = await fetch(url, options);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.detail || data.error || response.statusText || `HTTP ${response.status}`);
      }
      return data;
    }

    function readingApiError(error) {
      const code = String(error.message || "");
      if (code === "not_found") {
        return "Restart the Node process for amba-test (the Reading API is not loaded yet), then add the link again.";
      }
      return code || "Could not update reading links.";
    }

    async function loadReading() {
      const note = q("#readingNote");
      try {
        const data = await promoteFetch("/api/admin/reading", {
          headers: { authorization: `Bearer ${token}` }
        });
        readingLinks = data.readingLinks || [];
        renderReadingList();
        if (note) note.textContent = "";
      } catch (error) {
        if (note) note.textContent = readingApiError(error);
      }
    }

    function renderReadingList() {
      const list = q("#readingList");
      if (!list) return;
      list.replaceChildren();
      if (!readingLinks.length) {
        const empty = document.createElement("p");
        empty.className = "form-note";
        empty.textContent = "No reading links yet.";
        list.append(empty);
        return;
      }
      for (const link of readingLinks) {
        const row = document.createElement("div");
        row.className = "email-row reading-admin-row";
        const thumb = document.createElement(link.image ? "img" : "span");
        thumb.className = "reading-admin-thumb";
        if (link.image) {
          thumb.src = link.image;
          thumb.alt = "";
        }
        const copy = document.createElement("div");
        copy.className = "reading-admin-copy";
        const title = document.createElement("strong");
        title.textContent = link.title || link.url;
        const meta = document.createElement("p");
        meta.className = "form-note";
        meta.textContent = [link.kind === "syndication" ? "AMBA" : (link.siteName || "Web"), link.description || link.url].filter(Boolean).join(" · ");
        copy.append(title, meta);
        const actions = document.createElement("div");
        actions.className = "reading-admin-actions";
        const badge = document.createElement("span");
        badge.className = "status-pill";
        badge.textContent = link.kind === "syndication" ? "AMBA" : "Web";
        const refresh = document.createElement("button");
        refresh.type = "button";
        refresh.className = "button secondary";
        refresh.textContent = "Refresh";
        refresh.addEventListener("click", async () => {
          const note = q("#readingNote");
          if (note) note.textContent = "Refreshing…";
          try {
            const data = await promoteFetch("/api/admin/reading/refresh", {
              method: "POST",
              headers: { ...headers(), "content-type": "application/json" },
              body: JSON.stringify({ id: link.id })
            });
            readingLinks = data.readingLinks || [];
            renderReadingList();
            const updated = readingLinks.find((row) => row.id === link.id);
            if (note) note.textContent = updated?.fetchError || "Preview updated.";
          } catch (error) {
            if (note) note.textContent = readingApiError(error);
          }
        });
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "button danger";
        remove.textContent = "Remove";
        remove.addEventListener("click", () => {
          readingLinks = readingLinks.filter((row) => row.id !== link.id);
          renderReadingList();
        });
        actions.append(badge, refresh, remove);
        row.append(thumb, copy, actions);
        list.append(row);
      }
    }

    q("#readingAddForm")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const note = q("#readingNote");
      const input = q("#readingUrl");
      const url = String(input?.value || "").trim();
      if (!url) {
        if (note) note.textContent = "Paste a URL first.";
        return;
      }
      if (note) note.textContent = "Fetching preview…";
      try {
        const data = await promoteFetch("/api/admin/reading", {
          method: "PUT",
          headers: { ...headers(), "content-type": "application/json" },
          body: JSON.stringify({
            readingLinks: [...readingLinks.map((row) => ({ id: row.id, url: row.url })), { url }]
          })
        });
        readingLinks = data.readingLinks || [];
        renderReadingList();
        if (input) input.value = "";
        const last = readingLinks[readingLinks.length - 1];
        if (note) note.textContent = last?.fetchError ? last.fetchError : "Added.";
      } catch (error) {
        if (note) note.textContent = readingApiError(error);
      }
    });

    q("#readingSave")?.addEventListener("click", async () => {
      const note = q("#readingNote");
      if (note) note.textContent = "Saving…";
      try {
        const data = await promoteFetch("/api/admin/reading", {
          method: "PUT",
          headers: { ...headers(), "content-type": "application/json" },
          body: JSON.stringify({
            readingLinks: readingLinks.map((row) => ({ id: row.id, url: row.url }))
          })
        });
        readingLinks = data.readingLinks || [];
        renderReadingList();
        if (note) note.textContent = "Reading list saved.";
      } catch (error) {
        if (note) note.textContent = readingApiError(error);
      }
    });

    async function loadQuestionnaire() {
      const note = q("#questionnaireBuilderNote");
      try {
        questionnaireState = await promoteFetch("/api/admin/questionnaire", {
          headers: { authorization: `Bearer ${token}` }
        });
        renderQuestionnaireBuilder();
        renderQuestionnaireResponses();
        if (note) note.textContent = "";
      } catch (error) {
        if (note) note.textContent = error.message;
      }
    }

    function blankQuestion(type = "text") {
      const id = `question-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      return {
        id,
        type,
        label: "",
        required: false,
        gmPersonalChoice: false,
        gmPreference: type === "checkbox" ? [] : "",
        options: type === "text" ? [] : ["Option 1", "Option 2"],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
    }

    function renderQuestionnaireBuilder() {
      const list = q("#questionnaireBuilderList");
      if (!list) return;
      list.replaceChildren();
      const questions = questionnaireState.questions || [];
      if (!questions.length) {
        const empty = document.createElement("p");
        empty.className = "form-note";
        empty.textContent = "No questions yet. Add one to start.";
        list.append(empty);
        return;
      }
      questions.forEach((question, index) => {
        list.append(questionEditor(question, index));
      });
    }

    function questionEditor(question, index) {
      const card = document.createElement("section");
      card.className = "question-editor";
      card.dataset.index = String(index);

      const top = document.createElement("div");
      top.className = "question-editor-top";
      const title = document.createElement("strong");
      title.textContent = `Question ${index + 1}`;
      const actions = document.createElement("p");
      actions.className = "question-editor-actions";
      const up = smallButton("Up", () => moveQuestion(index, -1));
      const down = smallButton("Down", () => moveQuestion(index, 1));
      const remove = smallButton("Remove", () => removeQuestion(index));
      up.disabled = index === 0;
      down.disabled = index === (questionnaireState.questions || []).length - 1;
      actions.append(up, down, remove);
      top.append(title, actions);

      const label = document.createElement("label");
      label.textContent = "Prompt";
      const prompt = document.createElement("input");
      prompt.value = question.label || "";
      prompt.placeholder = "Ask the player something useful";
      prompt.addEventListener("input", () => updateQuestion(index, { label: prompt.value }));
      label.append(prompt);

      const controls = document.createElement("div");
      controls.className = "question-editor-controls";
      const typeLabel = document.createElement("label");
      typeLabel.textContent = "Type";
      const type = document.createElement("select");
      for (const [value, text] of [
        ["text", "Free form"],
        ["select", "Dropdown"],
        ["checkbox", "Checkboxes"],
        ["radio", "Radio buttons"]
      ]) {
        type.append(new Option(text, value));
      }
      type.value = question.type || "text";
      type.addEventListener("change", () => {
        const next = { type: type.value };
        if (type.value === "text") next.options = [];
        else if (!question.options?.length) next.options = ["Option 1", "Option 2"];
        if (type.value === "select") {
          next.gmPersonalChoice = false;
          next.gmPreference = "";
        } else if (type.value === "checkbox") {
          next.gmPreference = Array.isArray(question.gmPreference) ? question.gmPreference : [];
        } else if (Array.isArray(question.gmPreference)) {
          next.gmPreference = question.gmPreference[0] || "";
        }
        updateQuestion(index, next);
        renderQuestionnaireBuilder();
      });
      typeLabel.append(type);

      const flags = document.createElement("div");
      flags.className = "question-editor-flags";
      const required = document.createElement("label");
      required.className = "questionnaire-preview-toggle";
      const requiredInput = document.createElement("input");
      requiredInput.type = "checkbox";
      requiredInput.checked = Boolean(question.required);
      requiredInput.addEventListener("change", () => updateQuestion(index, { required: requiredInput.checked }));
      required.append(requiredInput, document.createTextNode("Required"));
      flags.append(required);
      if (question.type !== "select") {
        const gmChoice = document.createElement("label");
        gmChoice.className = "questionnaire-preview-toggle";
        const gmInput = document.createElement("input");
        gmInput.type = "checkbox";
        gmInput.checked = Boolean(question.gmPersonalChoice);
        gmInput.addEventListener("change", () => {
          updateQuestion(index, { gmPersonalChoice: gmInput.checked });
          renderQuestionnaireBuilder();
        });
        gmChoice.append(gmInput, document.createTextNode("GM personal choice"));
        flags.append(gmChoice);
      }
      controls.append(typeLabel, flags);

      card.append(top, label, controls);
      if (question.type !== "text") card.append(optionEditor(question, index));
      if (question.type !== "select" && question.gmPersonalChoice) {
        card.append(gmPreferenceEditor(question, index));
      }
      return card;
    }

    function gmPreferenceEditor(question, index) {
      const wrap = document.createElement("div");
      wrap.className = "question-gm-preference";
      if (question.type === "text") {
        const label = document.createElement("label");
        label.textContent = "GM preference";
        const textarea = document.createElement("textarea");
        textarea.rows = 2;
        textarea.placeholder = "What you would pick, for players to see";
        textarea.value = typeof question.gmPreference === "string" ? question.gmPreference : "";
        textarea.addEventListener("input", () => updateQuestion(index, { gmPreference: textarea.value }));
        label.append(textarea);
        wrap.append(label);
        return wrap;
      }
      const heading = document.createElement("p");
      heading.className = "form-note";
      heading.textContent = "GM preference";
      wrap.append(heading);
      const selected = new Set(
        Array.isArray(question.gmPreference)
          ? question.gmPreference
          : [question.gmPreference].filter(Boolean)
      );
      const group = document.createElement("div");
      group.className = "questionnaire-options";
      for (const option of question.options || []) {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = question.type === "checkbox" ? "checkbox" : "radio";
        input.name = `gm-pref-${question.id || index}`;
        input.value = option;
        input.checked = selected.has(option);
        input.addEventListener("change", () => {
          if (question.type === "checkbox") {
            const next = [...group.querySelectorAll("input:checked")].map((item) => item.value);
            updateQuestion(index, { gmPreference: next });
          } else {
            updateQuestion(index, { gmPreference: input.value });
          }
        });
        label.append(input, document.createTextNode(option));
        group.append(label);
      }
      wrap.append(group);
      return wrap;
    }

    function optionEditor(question, index) {
      const wrap = document.createElement("div");
      wrap.className = "question-options-editor";
      const label = document.createElement("label");
      label.textContent = "Options";
      const textarea = document.createElement("textarea");
      textarea.rows = 4;
      textarea.value = (question.options || []).join("\n");
      textarea.placeholder = "One option per line";
      textarea.addEventListener("input", () => {
        updateQuestion(index, {
          options: textarea.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
        });
      });
      label.append(textarea);
      wrap.append(label);
      return wrap;
    }

    function smallButton(text, onClick) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button secondary";
      button.textContent = text;
      button.addEventListener("click", onClick);
      return button;
    }

    function updateQuestion(index, patch) {
      const questions = [...(questionnaireState.questions || [])];
      questions[index] = {
        ...questions[index],
        ...patch,
        updatedAt: new Date().toISOString()
      };
      questionnaireState = { ...questionnaireState, questions };
    }

    function moveQuestion(index, delta) {
      const questions = [...(questionnaireState.questions || [])];
      const next = index + delta;
      if (next < 0 || next >= questions.length) return;
      [questions[index], questions[next]] = [questions[next], questions[index]];
      questionnaireState = { ...questionnaireState, questions };
      renderQuestionnaireBuilder();
    }

    function removeQuestion(index) {
      const questions = [...(questionnaireState.questions || [])];
      questions.splice(index, 1);
      questionnaireState = { ...questionnaireState, questions };
      renderQuestionnaireBuilder();
    }

    function addQuestion() {
      questionnaireState = {
        ...questionnaireState,
        questions: [...(questionnaireState.questions || []), blankQuestion()]
      };
      renderQuestionnaireBuilder();
    }

    function draftQuestions() {
      return (questionnaireState.questions || [])
        .map((question) => ({
          ...question,
          label: String(question.label || "").trim(),
          options: question.type === "text" ? [] : [...new Set((question.options || []).map((option) => String(option || "").trim()).filter(Boolean))]
        }))
        .filter((question) => question.label && (question.type === "text" || question.options.length));
    }

    function renderQuestionnaireResponses() {
      const list = q("#questionnaireResponses");
      const note = q("#questionnaireResponsesNote");
      if (!list) return;
      list.replaceChildren();
      const questions = questionnaireState.questions || [];
      const byId = new Map(questions.map((question) => [question.id, question]));
      const responses = questionnaireState.responses || [];
      if (note) note.textContent = responses.length
        ? `${responses.length} response${responses.length === 1 ? "" : "s"} saved.`
        : "No responses yet.";
      if (!responses.length) {
        const empty = document.createElement("p");
        empty.className = "empty-row";
        empty.textContent = "No responses yet.";
        list.append(empty);
        return;
      }
      for (const response of responses) {
        const row = document.createElement("article");
        row.className = "questionnaire-response-row";
        const title = document.createElement("h3");
        title.textContent = response.handle || response.email || "Unknown";
        const meta = document.createElement("p");
        meta.className = "form-note";
        meta.textContent = response.updatedAt ? `Updated ${new Date(response.updatedAt).toLocaleString()}` : "";
        row.append(title, meta);
        for (const [id, value] of Object.entries(response.answers || {})) {
          const item = document.createElement("p");
          const label = document.createElement("strong");
          label.textContent = byId.get(id)?.label || `Removed question: ${id}`;
          item.append(label, document.createTextNode(` ${formatAnswer(value)}`));
          row.append(item);
        }
        list.append(row);
      }
    }

    function formatAnswer(value) {
      if (Array.isArray(value)) return value.join(", ");
      return String(value || "");
    }

    async function copyAndOpen(text, url, note) {
      await navigator.clipboard.writeText(text);
      window.open(url, "_blank", "noopener,noreferrer");
      note.textContent = "Copied. Paste into the compose window.";
    }

    async function editPost(post) {
      const body = prompt("Updated body", post.body);
      if (body == null) return;
      try {
        const data = await promoteFetch(`/api/admin/promote/posts/${post.id}`, {
          method: "PATCH",
          headers: headers(),
          body: JSON.stringify({ body })
        });
        fillPromote(data.promote);
      } catch (error) {
        q("#postsNote").textContent = error.message;
      }
    }

    async function markFilled(post) {
      try {
        const data = await promoteFetch(`/api/admin/promote/posts/${post.id}`, {
          method: "PATCH",
          headers: headers(),
          body: JSON.stringify({ status: "filled" })
        });
        fillPromote(data.promote);
      } catch (error) {
        q("#postsNote").textContent = error.message;
      }
    }

    async function setPermalink(post) {
      const permalink = prompt("Post URL", post.permalink || "");
      if (permalink == null) return;
      try {
        const data = await promoteFetch(`/api/admin/promote/posts/${post.id}/permalink`, {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({ permalink })
        });
        fillPromote(data.promote);
      } catch (error) {
        q("#postsNote").textContent = error.message;
      }
    }

    async function deletePost(post, forget) {
      if (!confirm(forget ? "Remove this row from the list?" : "Delete the remote post if possible?")) return;
      try {
        const data = await promoteFetch(`/api/admin/promote/posts/${post.id}?forget=${forget ? "1" : "0"}`, {
          method: "DELETE",
          headers: { authorization: `Bearer ${token}` }
        });
        fillPromote(data.promote);
      } catch (error) {
        q("#postsNote").textContent = error.message;
      }
    }

    root.querySelectorAll(".admin-tab").forEach((button) => {
      button.addEventListener("click", () => showTab(button.dataset.tab));
    });
    q("#addQuestionnaireQuestion")?.addEventListener("click", addQuestion);
    q("#questionnaireBuilderForm")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const note = q("#questionnaireBuilderNote");
      if (note) note.textContent = "Saving...";
      try {
        questionnaireState = await promoteFetch("/api/admin/questionnaire", {
          method: "PUT",
          headers: headers(),
          body: JSON.stringify({ questions: draftQuestions() })
        });
        renderQuestionnaireBuilder();
        renderQuestionnaireResponses();
        if (note) note.textContent = "Questionnaire saved.";
      } catch (error) {
        if (note) note.textContent = error.message;
      }
    });
    q("#questionnaireExport")?.addEventListener("click", async () => {
      const response = await fetch("/api/admin/questionnaire/export.json", {
        headers: { authorization: `Bearer ${token}` }
      });
      const blob = await response.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "amba-questionnaire.json";
      document.body.append(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });

    syndicationUrl.addEventListener("input", refreshPreviews);
    playerHookUrl.addEventListener("input", refreshPreviews);
    setLinksEditing(false);
    refreshPreviews();

    function hostedByPayload() {
      return {
        displayHostedByBanner: Boolean(q("#displayHostedByBanner")?.checked),
        hostedByBannerHeight: hostedByHeightValue()
      };
    }

    function hostedByHeightValue() {
      return q('input[name="hostedByBannerHeight"]:checked')?.value === "half" ? "half" : "full";
    }

    function fillHostedByHeight(height) {
      const next = height === "half" ? "half" : "full";
      root.querySelectorAll('input[name="hostedByBannerHeight"]').forEach((input) => {
        input.checked = input.value === next;
      });
    }

    function adminBannerUrls() {
      const select = q("#adminDiscordHostSelect");
      const name = select?.value || "";
      const choice = adminDiscordChoices.find((item) => item.name === name);
      const fallback = DEFAULT_ADMIN_DISCORD_HOSTS.find((item) => item.name === name);
      return {
        full: choice?.bannerUrl || fallback?.bannerUrl || "",
        half: choice?.bannerHalfUrl || fallback?.bannerHalfUrl || ""
      };
    }

    function adminPickBannerUrl() {
      const urls = adminBannerUrls();
      if (hostedByHeightValue() === "half") return urls.half || urls.full;
      return urls.full || urls.half;
    }

    function syncHostedByHeightUi() {
      const wrap = q("#hostedByHeightWrap");
      const urls = adminBannerUrls();
      const hasArt = Boolean(urls.full || urls.half);
      const show = Boolean(q("#displayHostedByBanner")?.checked && hasArt);
      if (wrap) wrap.hidden = !show;
    }

    async function saveHostedByBanner() {
      const note = q("#adminDiscordHostNote");
      if (note) note.textContent = "Saving…";
      const data = await promoteFetch("/api/admin/session", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ mode: "hostedBy", ...hostedByPayload() })
      });
      const hostedCheck = q("#displayHostedByBanner");
      if (hostedCheck) hostedCheck.checked = (data.session?.displayHostedByBanner ?? data.displayHostedByBanner) !== false;
      fillHostedByHeight(data.session?.hostedByBannerHeight || data.hostedByBannerHeight);
      if (note) {
        note.textContent = hostedCheck?.checked
          ? `Saved. Signup will show the ${hostedByHeightValue() === "half" ? "1/2-height" : "full-height"} hosted-by banner when a Discord host has art.`
          : "Saved. Signup will use stylized Hosted by text only.";
      }
      syncAdminDiscordFields();
      return data;
    }

    async function saveManualWrite() {
      sessionLinksNote.textContent = "Saving…";
      const response = await fetch("/api/admin/session", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          mode: "write",
          setupSource: "manual",
          title: setupAdventureTitle?.value || "",
          subtitle: displayAdventureSubtitle(setupAdventureSubtitle?.value),
          playerHookText: manualHook?.value || "",
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const why = data.detail || data.error || response.statusText || String(response.status);
        throw new Error(`Could not save (${why}).`);
      }
      adventureTitle = displayAdventureTitle(data.session?.title) || data.session?.title || adventureTitle;
      fillTitleSubtitleFrom(data.session || { title: adventureTitle, subtitle: setupAdventureSubtitle?.value });
      if (manualHook) manualHook.value = data.session?.playerHookText || manualHook.value;
      syncTitleSubtitleFields();
      sessionLinksNote.textContent = "Saved. Signup shows this markdown as the hook and summary.";
      await options.onSaved?.();
    }

    async function saveSessionLinks() {
      sessionLinksNote.textContent = "Saving…";
      const module = selectedAmbaModule();
      const response = await fetch("/api/admin/session", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          syndicationUrl: syndicationUrl.value,
          playerHookUrl: playerHookUrl.value,
          ...(module ? { ambaModuleId: module.id } : {}),
          title: displayAdventureTitle(setupAdventureTitle?.value) || displayAdventureTitle(module?.title) || undefined,
          subtitle: displayAdventureSubtitle(setupAdventureSubtitle?.value ?? module?.subtitle)
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const why = data.detail || data.error || response.statusText || String(response.status);
        throw new Error(`Could not save links (${why}). Re-open admin with +a if this says unauthorized.`);
      }
      syndicationUrl.value = data.session?.syndicationUrl || "";
      playerHookUrl.value = data.session?.playerHookUrl || "";
      adventureTitle = displayAdventureTitle(data.session?.title) || data.session?.title || adventureTitle;
      if (adventureName) adventureName.value = adventureTitle;
      fillTitleSubtitleFrom(data.session || {});
      setLinksEditing(setupMode === "manual");
      refreshPreviews();
      syncAdventurePicker();
      sessionLinksNote.textContent = "Saved. Signup shows the player hook from these AMBA links.";
      await options.onSaved?.();
    }

    adventureSelect.addEventListener("change", async () => {
      const previous = adventureSelect.dataset.liveId || "";
      const id = adventureSelect.value;
      if (!id || id === previous || adventureSelect.dataset.source !== "amba") return;
      const module = ambaModules?.find((item) => item.id === id);
      applyAmbaModule(module);
      liveAmbaModuleId = id;
      adventureSelect.dataset.liveId = id;
      if (setupMode === "write") {
        sessionLinksNote.textContent = `Filled title and subtitle from ${displayAdventureTitle(module?.title) || "the selected module"}. You can edit them, then Save.`;
        return;
      }
      try {
        await saveSessionLinks();
        sessionLinksNote.textContent = `Bound syndication links from ${displayAdventureTitle(module?.title) || "the selected AMBA module"}.`;
      } catch (error) {
        sessionLinksNote.textContent = error.message;
      }
    });

    q("#connectAmba")?.addEventListener("click", () => connectToAmba());
    q("#refreshAmba")?.addEventListener("click", async () => {
      if (!ambaModules) {
        sessionLinksNote.textContent = "Connect to AMBA first. Refresh needs the AMBA API.";
        return;
      }
      sessionLinksNote.textContent = "Refreshing published modules and syndication…";
      await connectToAmba();
      if (!ambaModules) return;
      try {
        const response = await fetch("/api/admin/session/refresh", {
          method: "POST",
          headers: headers(),
          body: "{}"
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          sessionLinksNote.textContent = data.error || "Could not refresh syndication from the API.";
          return;
        }
        syndicationUrl.value = data.session?.syndicationUrl || syndicationUrl.value;
        playerHookUrl.value = data.session?.playerHookUrl || playerHookUrl.value;
        adventureTitle = displayAdventureTitle(data.session?.title) || data.session?.title || adventureTitle;
        if (adventureName) adventureName.value = adventureTitle;
        const selected = ambaModules?.find((module) => module.id === adventureSelect.value);
        fillTitleSubtitleFrom(selected || data.session || {});
        refreshPreviews();
        syncAdventurePicker();
        sessionLinksNote.textContent = "Refreshed from the AMBA API and syndication pages.";
      } catch (error) {
        sessionLinksNote.textContent = error.message;
      }
    });
    q("#manualAmba")?.addEventListener("click", () => setSetupMode("manual"));
    q("#writeManual")?.addEventListener("click", () => setSetupMode("write"));
    q("#saveManualWrite")?.addEventListener("click", async () => {
      try {
        await saveManualWrite();
      } catch (error) {
        sessionLinksNote.textContent = error.message;
      }
    });

    function closeUrlCopyMenu() {
      const menu = q("#urlCopyMenu");
      if (menu) menu.hidden = true;
    }

    function menuHost() {
      return document.querySelector("dialog.admin-shell[open]") || document.body;
    }

    function ensureUrlCopyMenu() {
      let menu = q("#urlCopyMenu");
      if (!menu) {
      menu = document.createElement("div");
      menu.id = "urlCopyMenu";
      menu.className = "schedule-context-menu";
      menu.hidden = true;
      menu.setAttribute("role", "menu");
      const item = document.createElement("button");
      item.type = "button";
      item.setAttribute("role", "menuitem");
      item.textContent = "Copy URL";
      item.addEventListener("mousedown", (event) => event.preventDefault());
      item.addEventListener("click", async () => {
        const url = menu.dataset.url || "";
        closeUrlCopyMenu();
        if (!url) {
          sessionLinksNote.textContent = "Nothing to copy.";
          return;
        }
        try {
          await navigator.clipboard.writeText(url);
          sessionLinksNote.textContent = "Copied URL.";
        } catch {
          window.prompt("Copy URL:", url);
        }
      });
      menu.appendChild(item);
      document.addEventListener("mousedown", (event) => {
        if (!menu.contains(event.target)) closeUrlCopyMenu();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") closeUrlCopyMenu();
      });
      window.addEventListener("scroll", closeUrlCopyMenu, true);
      }
      const host = menuHost();
      if (menu.parentNode !== host) host.appendChild(menu);
      return menu;
    }

    function attachUrlCopyMenu(input) {
      if (!input) return;
      input.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        const url = String(input.value || "").trim();
        const menu = ensureUrlCopyMenu();
        const item = menu.querySelector("button");
        menu.dataset.url = url;
        item.disabled = !url;
        menu.hidden = false;
        menu.style.left = `${event.clientX}px`;
        menu.style.top = `${event.clientY}px`;
      });
    }

    attachUrlCopyMenu(syndicationUrl);
    attachUrlCopyMenu(playerHookUrl);

    sessionLinksToggle.addEventListener("click", async () => {
      if (!linksEditing) {
        setLinksEditing(true);
        syndicationUrl.focus();
        sessionLinksNote.textContent = "Edit the summary and player-hook URLs, then Save.";
        return;
      }
      try {
        await saveSessionLinks();
      } catch (error) {
        sessionLinksNote.textContent = error.message;
      }
    });

    q("#sessionLinksForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      if (setupMode === "write") {
        try {
          await saveManualWrite();
        } catch (error) {
          sessionLinksNote.textContent = error.message;
        }
        return;
      }
      try {
        await saveSessionLinks();
      } catch (error) {
        sessionLinksNote.textContent = error.message;
      }
    });

    q("#adminLogout")?.addEventListener("click", () => {
      clearAdminToken();
      delete root.dataset.adminMounted;
      if (options.page) {
        window.location.href = "index.html";
        return;
      }
      options.onLogout?.();
    });
    q("#copyAll").addEventListener("click", async () => {
      await navigator.clipboard.writeText(people.map((person) => person.email).join("; "));
      copyNote.textContent = "Copied as a mail list (semicolon-separated).";
    });

    q("#mailVia").addEventListener("click", () => {
      if (!people.length) return;
      const result = mailDraft();
      if (!result) return;
      copyNote.textContent = result.bccCount
        ? "Opened a mail draft and downloaded amba-yes-invite.eml. Other yes players are on BCC; you are on CC."
        : "Opened a mail draft to you (you are the only yes so far). Also downloaded amba-yes-invite.eml if the mail app did not open.";
    });

    q("#fillFromAdventure").addEventListener("click", async () => {
      const note = q("#templatesNote");
      note.textContent = "Filling…";
      try {
        const state = await (await fetch("/api/state")).json();
        fillPromote({
          ...(promoteState || {}),
          templates: defaultTemplates,
          previews: null
        }, state.session);
        note.textContent = `Filled from ${state.session?.title || "the loaded adventure"}.`;
      } catch (error) {
        note.textContent = error.message;
      }
    });

    q("#templatesForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const note = q("#templatesNote");
      note.textContent = "Saving…";
      try {
        const data = await promoteFetch("/api/admin/promote/templates", {
          method: "PUT",
          headers: headers(),
          body: JSON.stringify({
            reddit: {
              title: q("#tplRedditTitle").value,
              body: q("#tplRedditBody").value
            },
            discord: { body: q("#tplDiscordBody").value },
            facebook: { body: q("#tplFacebookBody").value }
          })
        });
        fillPromote(data);
        note.textContent = "Templates saved.";
      } catch (error) {
        note.textContent = error.message;
      }
    });

    q("#saveWebhook").addEventListener("click", async () => {
      const note = q("#discordNote");
      note.textContent = "Saving…";
      try {
        const data = await promoteFetch("/api/admin/promote/settings", {
          method: "PUT",
          headers: headers(),
          body: JSON.stringify({
            redditSubreddit: q("#redditSubreddit").value,
            discordWebhookUrl: q("#discordWebhook").value
          })
        });
        fillPromote(data);
        q("#discordWebhook").value = "";
        note.textContent = "Settings saved.";
      } catch (error) {
        note.textContent = error.message;
      }
    });

    q("#redditForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const note = q("#redditNote");
      note.textContent = "Posting…";
      try {
        await promoteFetch("/api/admin/promote/settings", {
          method: "PUT",
          headers: headers(),
          body: JSON.stringify({ redditSubreddit: q("#redditSubreddit").value })
        });
        const data = await promoteFetch("/api/admin/promote/post", {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({
            platform: "reddit",
            subreddit: q("#redditSubreddit").value,
            title: q("#redditTitle").value,
            body: q("#redditBody").value
          })
        });
        fillPromote(data.promote);
        note.textContent = data.mode === "posted" ? "Posted to Reddit." : "Copied path — use Copy and open Reddit if you have no API keys.";
      } catch (error) {
        note.textContent = error.message;
      }
    });

    q("#redditCopy").addEventListener("click", async () => {
      const note = q("#redditNote");
      try {
        const data = await promoteFetch("/api/admin/promote/post", {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({
            platform: "reddit",
            copyOnly: true,
            subreddit: q("#redditSubreddit").value,
            title: q("#redditTitle").value,
            body: q("#redditBody").value
          })
        });
        fillPromote(data.promote);
        const text = `${q("#redditTitle").value}\n\n${q("#redditBody").value}`;
        await copyAndOpen(text, data.openUrl, note);
      } catch (error) {
        note.textContent = error.message;
      }
    });

    q("#discordForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const note = q("#discordNote");
      note.textContent = "Posting…";
      try {
        const data = await promoteFetch("/api/admin/promote/post", {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({
            platform: "discord",
            webhookUrl: q("#discordWebhook").value,
            body: q("#discordBody").value
          })
        });
        fillPromote(data.promote);
        q("#discordWebhook").value = "";
        note.textContent = "Posted to Discord.";
      } catch (error) {
        note.textContent = error.message;
      }
    });

    q("#facebookForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const note = q("#facebookNote");
      try {
        const data = await promoteFetch("/api/admin/promote/post", {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({
            platform: "facebook",
            body: q("#facebookBody").value
          })
        });
        fillPromote(data.promote);
        await copyAndOpen(q("#facebookBody").value, data.openUrl, note);
      } catch (error) {
        note.textContent = error.message;
      }
    });

    q("#commsRemindersEnabled")?.addEventListener("change", syncCommsRuleFields);
    q("#commsRemindersForm")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const note = q("#commsRemindersNote");
      if (note) note.textContent = "Saving…";
      try {
        const data = await promoteFetch("/api/admin/comms", {
          method: "PUT",
          headers: headers(),
          body: JSON.stringify({
            enabled: q("#commsRemindersEnabled")?.value === "yes",
            firstHoursBefore: q("#commsFirstHours")?.value,
            intervalValue: q("#commsIntervalValue")?.value,
            intervalUnit: q("#commsIntervalUnit")?.value,
            body: q("#commsReminderBody")?.value
          })
        });
        fillComms(data);
        if (note) note.textContent = "Reminders saved.";
      } catch (error) {
        if (note) note.textContent = error.message;
      }
    });
    q("#commsTestSend")?.addEventListener("click", async () => {
      const note = q("#commsRemindersNote");
      if (note) note.textContent = "Sending test…";
      try {
        const data = await promoteFetch("/api/admin/comms/test", {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({ body: q("#commsReminderBody")?.value })
        });
        fillComms(data);
        if (note) note.textContent = "Test message posted to Discord.";
      } catch (error) {
        if (note) note.textContent = error.message;
      }
    });


    const titles = {
      yes: ["Emails that said yes", "Open a draft with yes players on BCC so they cannot see each other. You are on CC."],
      users: ["Browse all users", "Everyone with a login on this site: generated handle, time zone, email, and Discord handle."],
      setup: ["Setup", "Connect to AMBA, paste syndication links, or write a manual markdown hook for signup."],
      party: ["Party", "Set max party PC slots, how many will play, and how many PCs each player can put forward."],
      discord: ["Discord", "Choose Chaos Goblins, AMBA, or paste a Discord URL. This updates the public Discord page widget."],
      comms: ["Comms", "Discord reminders for sessions that are already scheduled to play. Channel posts use the Promote webhook."],
      promote: ["Promote", "Push looking-for-players posts. Every template sends people back here to sign up."],
      questionnaire: ["Questionnaire", "Build player questions and review submitted answers."],
      reading: ["Reading", "Links players should look at before the table. AMBA syndication pages get a handout-style preview."],
      backup: ["Backup", "Save a timestamped JSON snapshot of this site. Restore replaces live data after you confirm."]
    };
    const ADMIN_DISCORD_MANUAL = "__manual__";
    const DEFAULT_ADMIN_DISCORD_HOSTS = [
      {
        name: "Chaos Goblins",
        desc: "Chaos Goblins Discord. Enable Server Widget there to load the in-page bot.",
        inviteLink: "https://discord.com/channels/1499020422358896660/1499022016148144208",
        bannerUrl: "/images/hosted-by-chaos-goblins.jpg",
        bannerHalfUrl: "/images/hosted-by-chaos-goblins-half.jpg"
      },
      {
        name: "AMBA",
        desc: "AMBA Discord. Enable Server Widget there to load the in-page bot.",
        inviteLink: "https://discord.com/channels/1534196054944121074/1534196055430795277",
        bannerUrl: "/images/hosted-by-amba.jpg",
        bannerHalfUrl: "/images/hosted-by-amba-half.png"
      }
    ];
    let adminDiscordChoices = DEFAULT_ADMIN_DISCORD_HOSTS;
    function mergeAdminDiscordChoices(choices) {
      const byName = new Map(DEFAULT_ADMIN_DISCORD_HOSTS.map((item) => [item.name, { ...item }]));
      for (const item of Array.isArray(choices) ? choices : []) {
        if (!item?.name) continue;
        const prev = byName.get(item.name) || {};
        byName.set(item.name, {
          ...prev,
          ...item,
          bannerUrl: item.bannerUrl || prev.bannerUrl || null,
          bannerHalfUrl: item.bannerHalfUrl || prev.bannerHalfUrl || null
        });
      }
      return [...byName.values()];
    }
    function fillAdminDiscordFields(host) {
      const select = q("#adminDiscordHostSelect");
      const url = q("#adminDiscordHostUrl");
      if (!select) return;
      select.replaceChildren();
      select.append(new Option("Not set", ""));
      for (const choice of adminDiscordChoices) {
        const option = new Option(choice.name, choice.name);
        option.title = choice.desc || "";
        if (choice.bannerUrl) option.dataset.banner = choice.bannerUrl;
        if (choice.bannerHalfUrl) option.dataset.bannerHalf = choice.bannerHalfUrl;
        select.append(option);
      }
      select.append(new Option("Enter URL manually", ADMIN_DISCORD_MANUAL));
      const matched = adminDiscordChoices.find((choice) => choice.name === host?.name);
      if (!host?.inviteLink) select.value = "";
      else if (matched) select.value = matched.name;
      else select.value = ADMIN_DISCORD_MANUAL;
      if (url) url.value = host?.inviteLink || matched?.inviteLink || "";
      syncAdminDiscordFields();
    }
    function syncAdminDiscordFields() {
      const select = q("#adminDiscordHostSelect");
      const url = q("#adminDiscordHostUrl");
      const desc = q("#adminDiscordHostDesc");
      const bannerInput = q("#adminDiscordHostBannerUrl");
      const previewWrap = q("#adminDiscordHostBannerPreviewWrap");
      const preview = q("#adminDiscordHostBannerPreview");
      const halfPreview = q("#adminDiscordHostBannerHalfPreview");
      const halfCard = root.querySelector('[data-banner-height="half"]');
      const fullCard = root.querySelector('[data-banner-height="full"]');
      const name = select?.value || "";
      const choice = adminDiscordChoices.find((item) => item.name === name);
      const urls = adminBannerUrls();
      const height = hostedByHeightValue();
      const bannerUrl = height === "half" ? (urls.half || urls.full) : (urls.full || urls.half);
      if (desc) {
        desc.textContent = choice?.desc
          || (name === ADMIN_DISCORD_MANUAL ? "Paste a Discord server, channel, or invite URL." : "");
      }
      if (select) select.title = choice?.desc || "";
      if (url) {
        url.readOnly = Boolean(choice);
        if (choice) url.value = choice.inviteLink || "";
      }
      if (bannerInput) bannerInput.value = bannerUrl || "";
      if (preview) {
        if (urls.full) preview.src = urls.full;
        else preview.removeAttribute("src");
      }
      if (halfPreview) {
        if (urls.half) halfPreview.src = urls.half;
        else halfPreview.removeAttribute("src");
      }
      if (halfCard) halfCard.hidden = !urls.half;
      if (fullCard) {
        fullCard.hidden = !urls.full;
        fullCard.classList.toggle("is-selected", height === "full");
      }
      if (halfCard) halfCard.classList.toggle("is-selected", height === "half" && Boolean(urls.half));
      if (previewWrap) previewWrap.hidden = !(urls.full || urls.half);
      window.paintDiscordHostPicker?.(select);
      syncHostedByHeightUi();
    }
    async function loadAdminDiscord() {
      const select = q("#adminDiscordHostSelect");
      if (!select) return;
      const note = q("#adminDiscordHostNote");
      if (note) note.textContent = "";
      try {
        const response = await fetch("/api/state");
        const data = await response.json().catch(() => ({}));
        const choices = Array.isArray(data.discordHostChoices) ? data.discordHostChoices : [];
        adminDiscordChoices = mergeAdminDiscordChoices(choices);
        fillAdminDiscordFields(data.session?.discordHost);
        fillHostedByHeight(data.session?.hostedByBannerHeight);
        syncHostedByHeightUi();
      } catch {
        adminDiscordChoices = DEFAULT_ADMIN_DISCORD_HOSTS;
        fillAdminDiscordFields(null);
      }
    }
    async function loadAdminPartySlots() {
      const note = q("#adminPartyNote");
      try {
        const data = await promoteFetch("/api/admin/party-slots", { headers: headers() });
        fillAdminPartySlots(data);
        if (note && !note.textContent) note.textContent = "";
      } catch {
        fillAdminPartySlots({ maxPartyPcs: 8, playPartyPcs: 4, maxPcsPerPlayer: 2 });
        if (note) note.textContent = "Could not load party slots. Restart the Node server if Save fails.";
      }
    }

    function fillAdminPartySlots(slots) {
      const maxInput = q("#adminMaxPartyPcs");
      const playInput = q("#adminPlayPartyPcs");
      const perInput = q("#adminMaxPcsPerPlayer");
      if (maxInput) maxInput.value = String(slots?.maxPartyPcs || 8);
      if (playInput) playInput.value = String(slots?.playPartyPcs || 4);
      if (perInput) perInput.value = String(slots?.maxPcsPerPlayer || 2);
      syncAdminPartySliders();
    }

    function syncAdminPartySliders() {
      const maxInput = q("#adminMaxPartyPcs");
      const playInput = q("#adminPlayPartyPcs");
      const perInput = q("#adminMaxPcsPerPlayer");
      if (!maxInput || !playInput) return;
      let max = Number(maxInput.value) || 8;
      let play = Number(playInput.value) || 4;
      let perPlayer = Number(perInput?.value) || 2;
      if (play > max) {
        if (document.activeElement === maxInput) play = max;
        else max = play;
        maxInput.value = String(max);
        playInput.value = String(play);
      }
      const maxOut = q("#adminMaxPartyPcsValue");
      const playOut = q("#adminPlayPartyPcsValue");
      const perOut = q("#adminMaxPcsPerPlayerValue");
      const readout = q("#adminPartySlotsReadout");
      const perReadout = q("#adminPerPlayerSlotsReadout");
      if (maxOut) maxOut.textContent = String(max);
      if (playOut) playOut.textContent = String(play);
      if (perOut) perOut.textContent = String(perPlayer);
      if (readout) readout.textContent = `${max} / ${play}`;
      if (perReadout) perReadout.textContent = String(perPlayer);
    }

    function showTab(name) {
      const tab = titles[name] ? name : "yes";
      const panels = {
        yes: q("#panelYes"),
        users: q("#panelUsers"),
        setup: q("#panelSetup"),
        party: q("#panelParty"),
        discord: q("#panelDiscord"),
        comms: q("#panelComms"),
        promote: q("#panelPromote"),
        questionnaire: q("#panelQuestionnaire"),
        reading: q("#panelReading"),
        backup: q("#panelBackup")
      };
      Object.entries(panels).forEach(([key, panel]) => {
        if (!panel) return;
        panel.hidden = key !== tab;
      });
      root.querySelectorAll(".admin-tab").forEach((button) => {
        const on = button.dataset.tab === tab;
        button.classList.toggle("is-active", on);
        if (on) button.setAttribute("aria-current", "page");
        else button.removeAttribute("aria-current");
      });
      const heading = q("#adminTitle");
      const lede = q("#adminLede");
      if (heading) heading.textContent = titles[tab][0];
      if (lede) lede.textContent = titles[tab][1];
      history.replaceState(null, "", "#" + tab);
      if (tab === "backup") refreshBackups();
      if (tab === "users") refreshUsers();
      if (tab === "questionnaire") loadQuestionnaire();
      if (tab === "reading") loadReading();
      if (tab === "discord") loadAdminDiscord();
      if (tab === "comms") loadComms();
      if (tab === "party") loadAdminPartySlots();
    }
    q("#adminMaxPartyPcs")?.addEventListener("input", syncAdminPartySliders);
    q("#adminPlayPartyPcs")?.addEventListener("input", syncAdminPartySliders);
    q("#adminMaxPcsPerPlayer")?.addEventListener("input", syncAdminPartySliders);
    q("#adminPartyForm")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const note = q("#adminPartyNote");
      if (note) note.textContent = "Saving…";
      syncAdminPartySliders();
      const payload = {
        maxPartyPcs: q("#adminMaxPartyPcs")?.value,
        playPartyPcs: q("#adminPlayPartyPcs")?.value,
        maxPcsPerPlayer: q("#adminMaxPcsPerPlayer")?.value
      };
      try {
        const data = await promoteFetch("/api/admin/party-slots", {
          method: "POST",
          headers: headers(),
          body: JSON.stringify(payload)
        });
        fillAdminPartySlots(data);
        if (note) {
          note.textContent = `Saved. Party PCs ${data.maxPartyPcs} / ${data.playPartyPcs}, ${data.maxPcsPerPlayer} per player.`;
        }
      } catch (error) {
        if (note) note.textContent = error.message || "Could not save party slots. Restart the Node server, then save again.";
      }
    });
    q("#adminDiscordHostSelect")?.addEventListener("change", syncAdminDiscordFields);
    q("#adminDiscordHostForm")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const note = q("#adminDiscordHostNote");
      if (note) note.textContent = "Saving…";
      const payload = adminDiscordHostPayload();
      try {
        const data = await promoteFetch("/api/admin/discord-host", {
          method: "POST",
          headers: headers(),
          body: JSON.stringify(payload)
        });
        adminDiscordChoices = mergeAdminDiscordChoices(data.discordHostChoices);
        fillAdminDiscordFields(data.discordHost);
        if (note) {
          note.textContent = data.discordHost?.name
            ? `Saved. Discord page uses ${data.discordHost.name}.`
            : "Saved. Discord page has no host.";
        }
      } catch (error) {
        const code = String(error.message || "");
        if (note) {
          note.textContent = code === "not_found"
            ? "Restart the Node process for amba-test, then save again."
            : (code || "Could not save the Discord server.");
        }
      }
    });
    function adminDiscordHostPayload() {
      const urls = adminBannerUrls();
      return {
        name: q("#adminDiscordHostSelect")?.value || "",
        url: q("#adminDiscordHostUrl")?.value || "",
        bannerUrl: urls.full || null,
        bannerHalfUrl: urls.half || null
      };
    }
    function bannerExtFromFile(file) {
      const fromName = String(file?.name || "").toLowerCase().match(/\.(png|jpe?g|webp)$/);
      if (fromName) return fromName[1] === "jpeg" ? "jpg" : fromName[1];
      return ({ "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg", "image/webp": "webp" })[String(file?.type || "").toLowerCase()] || "";
    }
    function fileToDataUrl(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Could not read that image."));
        reader.readAsDataURL(file);
      });
    }
    async function postDiscordBanner(body) {
      const note = q("#adminDiscordHostNote");
      if (note) note.textContent = "Saving hosted-by art…";
      try {
        const data = await promoteFetch("/api/admin/hosted-art", {
          method: "POST",
          headers: headers(),
          credentials: "same-origin",
          body: JSON.stringify({ ...adminDiscordHostPayload(), ...body })
        });
        adminDiscordChoices = mergeAdminDiscordChoices(data.discordHostChoices);
        fillAdminDiscordFields(data.discordHost);
        if (note) {
          note.textContent = body.clear
            ? "Hosted-by art removed. Signup uses stylized Hosted by text unless you choose a file again."
            : "Hosted-by art saved. Turn on Display hosted by banner? below to show it on signup.";
        }
      } catch (error) {
        const code = String(error.message || "");
        const messages = {
          not_found: "Restart the Node process for amba-test, then try again.",
          discord_host_unknown: "Pick Chaos Goblins or AMBA (or paste a URL), then choose the file.",
          discord_url_required: "Paste a Discord URL, then choose the file.",
          bad_filename: "Use a PNG, JPEG, or WebP image.",
          payload_too_large: "Image must be under 2 MB.",
          unauthorized: "Log in to Admin again, then try Remove."
        };
        const unreachable = /failed to fetch|networkerror|load failed/i.test(code);
        if (note) {
          note.textContent = unreachable
            ? "The hosted-art request never reached Node. Hard-refresh this Admin tab (Ctrl+F5) and click Remove again."
            : (messages[code] || code || "Could not update the hosted-by image.");
        }
      }
    }
    q("#adminDiscordBannerFile")?.addEventListener("change", async (event) => {
      const input = event.currentTarget;
      const file = input?.files?.[0];
      if (!file) return;
      const ext = bannerExtFromFile(file);
      if (!ext) {
        const note = q("#adminDiscordHostNote");
        if (note) note.textContent = "Use a PNG, JPEG, or WebP image.";
        input.value = "";
        return;
      }
      try {
        await postDiscordBanner({ ext, file: await fileToDataUrl(file) });
      } finally {
        input.value = "";
      }
    });
    q("#adminDiscordBannerRemove")?.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      postDiscordBanner({ clear: true });
    });
    q("#displayHostedByBanner")?.addEventListener("change", async () => {
      syncHostedByHeightUi();
      try {
        await saveHostedByBanner();
      } catch (error) {
        const note = q("#adminDiscordHostNote");
        if (note) note.textContent = error.message || "Could not save the banner display setting.";
      }
    });
    root.querySelectorAll('input[name="hostedByBannerHeight"]').forEach((input) => {
      input.addEventListener("change", async () => {
        syncAdminDiscordFields();
        try {
          await saveHostedByBanner();
        } catch (error) {
          const note = q("#adminDiscordHostNote");
          if (note) note.textContent = error.message || "Could not save banner height.";
        }
      });
    });
    function formatBackupBytes(bytes) {
      const n = Number(bytes) || 0;
      if (n < 1024) return `${n} B`;
      if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
      return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    }
    function formatBackupWhen(iso) {
      if (!iso) return "";
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return iso;
      return date.toLocaleString();
    }
    function cellText(value) {
      const text = String(value || "").trim();
      return text || "—";
    }
    function fillUsersGrid(rows) {
      const host = q("#usersGrid");
      if (!host) return;
      const list = Array.isArray(rows) ? rows : [];
      const table = document.createElement("table");
      table.className = "backup-table users-table";
      table.innerHTML = "<thead><tr><th>Username</th><th>Handle</th><th>Timezone</th><th>Email</th><th>Discord</th></tr></thead>";
      const tbody = document.createElement("tbody");
      if (!list.length) {
        const empty = document.createElement("tr");
        empty.innerHTML = '<td colspan="5" class="backup-empty">No users yet.</td>';
        tbody.append(empty);
      } else {
        for (const row of list) {
          const tr = document.createElement("tr");
          for (const key of ["username", "handle", "timezone", "email", "discord"]) {
            const td = document.createElement("td");
            td.textContent = cellText(row[key]);
            tr.append(td);
          }
          tbody.append(tr);
        }
      }
      table.append(tbody);
      host.replaceChildren(table);
    }
    async function refreshUsers() {
      const note = q("#usersNote");
      if (!q("#usersGrid")?.querySelector("table")) fillUsersGrid([]);
      try {
        const data = await promoteFetch("/api/admin/users", { headers: { authorization: "Bearer " + token } });
        const users = data.users || [];
        fillUsersGrid(users);
        if (note) note.textContent = users.length === 1 ? "1 user." : `${users.length} users.`;
      } catch (error) {
        if (note) note.textContent = error.message;
      }
    }
    function fillBackupGrid(rows) {
      const host = q("#backupGrid");
      if (!host) return;
      const list = Array.isArray(rows) ? rows : [];
      const table = document.createElement("table");
      table.className = "backup-table";
      table.innerHTML = "<thead><tr><th>File name</th><th>Created</th><th>Size</th><th></th></tr></thead>";
      const tbody = document.createElement("tbody");
      if (!list.length) {
        const empty = document.createElement("tr");
        empty.innerHTML = '<td colspan="4" class="backup-empty">No backups yet.</td>';
        tbody.append(empty);
      } else {
        for (const row of list) {
          const tr = document.createElement("tr");
          const name = document.createElement("td");
          name.textContent = row.name || "";
          const created = document.createElement("td");
          created.textContent = formatBackupWhen(row.exportedAt);
          const size = document.createElement("td");
          size.textContent = formatBackupBytes(row.bytes);
          const actions = document.createElement("td");
          const wrap = document.createElement("div");
          wrap.className = "backup-actions";
          const restore = document.createElement("button");
          restore.type = "button";
          restore.className = "button secondary";
          restore.textContent = "Restore";
          restore.addEventListener("click", async () => {
            const ok = await (window.askAmbaConfirm
              ? window.askAmbaConfirm(`Overwrite all live AMBA Test data with ${row.name}?`)
              : Promise.resolve(confirm(`Overwrite all live AMBA Test data with ${row.name}?`)));
            if (!ok) return;
            const note = q("#backupNote");
            try {
              await promoteFetch("/api/admin/backups/restore", {
                method: "POST",
                headers: headers(),
                body: JSON.stringify({ name: row.name })
              });
              if (note) note.textContent = "Restored " + row.name;
            } catch (error) {
              if (note) note.textContent = error.message;
            }
          });
          const download = document.createElement("button");
          download.type = "button";
          download.className = "button secondary";
          download.textContent = "Download";
          download.addEventListener("click", async () => {
            const response = await fetch(`/api/admin/backups/file?name=${encodeURIComponent(row.name)}`, {
              headers: { authorization: `Bearer ${token}` }
            });
            const blob = await response.blob();
            const a = document.createElement("a");
            a.href = URL.createObjectURL(blob);
            a.download = row.name;
            document.body.append(a);
            a.click();
            a.remove();
            window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
          });
          const remove = document.createElement("button");
          remove.type = "button";
          remove.className = "button danger";
          remove.textContent = "Delete";
          remove.addEventListener("click", async () => {
            if (!confirm(`Delete ${row.name}?`)) return;
            const note = q("#backupNote");
            try {
              await promoteFetch(`/api/admin/backups/file?name=${encodeURIComponent(row.name)}`, {
                method: "DELETE",
                headers: { authorization: `Bearer ${token}` }
              });
              if (note) note.textContent = "Deleted " + row.name;
              await refreshBackups();
            } catch (error) {
              if (note) note.textContent = error.message;
            }
          });
          wrap.append(restore, download, remove);
          actions.append(wrap);
          tr.append(name, created, size, actions);
          tbody.append(tr);
        }
      }
      table.append(tbody);
      host.replaceChildren(table);
    }
    async function refreshBackups() {
      const note = q("#backupNote");
      if (!q("#backupGrid")?.querySelector("table")) fillBackupGrid([]);
      try {
        const data = await promoteFetch("/api/admin/backups", { headers: { authorization: "Bearer " + token } });
        fillBackupGrid(data.backups || []);
      } catch (error) {
        if (note) note.textContent = error.message;
      }
    }
    fillBackupGrid([]);
    q("#makeBackup")?.addEventListener("click", async () => {
      const note = q("#backupNote");
      if (note) note.textContent = "Saving backup…";
      try {
        const created = await promoteFetch("/api/admin/backups", { method: "POST", headers: headers() });
        if (note) note.textContent = "Saved " + created.name;
        await refreshBackups();
      } catch (error) {
        if (note) note.textContent = error.message;
      }
    });
    q("#restoreFile")?.addEventListener("change", async (event) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) return;
      if (!(await (window.askAmbaConfirm
        ? window.askAmbaConfirm("Overwrite all live AMBA Test data with this backup JSON?")
        : Promise.resolve(confirm("Overwrite all live AMBA Test data with this backup JSON?"))))) return;
      const note = q("#backupNote");
      try {
        const text = await file.text();
        let payload = {};
        try { payload = JSON.parse(text); } catch { payload = text; }
        await promoteFetch("/api/admin/import", { method: "POST", headers: headers(), body: JSON.stringify(payload) });
        if (note) note.textContent = "Restored from " + file.name;
      } catch (error) {
        if (note) note.textContent = error.message;
      }
    });
    load();
};
