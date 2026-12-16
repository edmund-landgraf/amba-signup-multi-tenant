const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const root = path.join(__dirname, "..");

function read(name) {
  return fs.readFileSync(path.join(root, name), "utf8");
}

function htmlPages() {
  return fs.readdirSync(root).filter((name) => name.endsWith(".html"));
}

function detectLayout({ search = "", userAgent = "" } = {}) {
  const documentElement = { dataset: {} };
  vm.runInNewContext(read("layout.js"), {
    URLSearchParams,
    location: { search },
    navigator: { userAgent },
    document: { documentElement }
  });
  return documentElement.dataset.layout;
}

function cssDeclarations(css) {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [];
  for (const match of stripped.matchAll(/([^{}]+)\{([^{}]+)\}/g)) {
    rules.push({
      selectors: match[1].replace(/@media[^{]+$/i, "").trim(),
      body: match[2]
    });
  }
  return rules;
}

function mediaBlock(css, query) {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const start = stripped.indexOf(`@media ${query}`);
  assert.notEqual(start, -1, `missing @media ${query}`);
  const brace = stripped.indexOf("{", start);
  let depth = 0;
  for (let i = brace; i < stripped.length; i += 1) {
    if (stripped[i] === "{") depth += 1;
    else if (stripped[i] === "}") {
      depth -= 1;
      if (depth === 0) return stripped.slice(brace + 1, i);
    }
  }
  assert.fail(`unclosed @media ${query}`);
}

describe("phone layout detection", () => {
  it("treats iPhone and iPod as phone", () => {
    assert.equal(detectLayout({
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15"
    }), "phone");
    assert.equal(detectLayout({
      userAgent: "Mozilla/5.0 (iPod touch; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15"
    }), "phone");
  });

  it("treats Android phones as phone and Android tablets as desktop", () => {
    assert.equal(detectLayout({
      userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36"
    }), "phone");
    assert.equal(detectLayout({
      userAgent: "Mozilla/5.0 (Linux; Android 13; SM-X810) AppleWebKit/537.36 Safari/537.36"
    }), "desktop");
  });

  it("keeps iPad and desktop Chrome on the desktop layout", () => {
    assert.equal(detectLayout({
      userAgent: "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15"
    }), "desktop");
    assert.equal(detectLayout({
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36"
    }), "desktop");
    assert.equal(detectLayout({ userAgent: "" }), "desktop");
  });

  it("lets ?layout=phone and ?layout=desktop override the user-agent", () => {
    assert.equal(detectLayout({
      search: "?layout=phone",
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/128.0.0.0"
    }), "phone");
    assert.equal(detectLayout({
      search: "?layout=desktop",
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)"
    }), "desktop");
  });

  it("ignores unknown layout query values", () => {
    assert.equal(detectLayout({
      search: "?layout=tablet",
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)"
    }), "phone");
    assert.equal(detectLayout({
      search: "?layout=auto",
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"
    }), "desktop");
  });
});

describe("phone layout is included on every page", () => {
  it("loads layout.js in the head of every HTML page", () => {
    const pages = htmlPages();
    assert.ok(pages.length >= 10, "expected the public HTML pages");
    for (const page of pages) {
      const html = read(page);
      const head = html.match(/<head[\s\S]*?<\/head>/i)?.[0] || "";
      assert.match(head, /<script src="layout\.js"><\/script>/, `${page} must load layout.js in <head>`);
      const layoutAt = head.indexOf('src="layout.js"');
      const themeAt = head.indexOf('src="theme.js"');
      if (themeAt !== -1) {
        assert.ok(layoutAt < themeAt, `${page} must run layout.js before theme.js`);
      }
    }
  });

  it("sets a mobile viewport on every HTML page", () => {
    for (const page of htmlPages()) {
      assert.match(
        read(page),
        /<meta name="viewport" content="width=device-width, initial-scale=1">/,
        `${page} needs a mobile viewport`
      );
    }
  });
});

describe("phone CSS stays additive", () => {
  it("hides the AG Grid and desktop signup copy only under data-layout=phone", () => {
    const css = read("styles.css");
    assert.match(css, /\[data-layout="phone"\] \.scheduler-grid \{\s*display:\s*none;/);
    assert.match(css, /\[data-layout="phone"\] \.desktop-signup-copy \{\s*display:\s*none;/);
    assert.match(css, /\[data-layout="phone"\] \.phone-signup-copy \{\s*display:\s*block;/);
    assert.match(css, /\[data-layout="phone"\] \.phone-glance-hint \{\s*display:\s*block;/);
    assert.match(css, /\[data-layout="phone"\] \.nav-toggle \{[\s\S]*?min-height:\s*44px;/);
    assert.match(css, /\[data-layout="phone"\] \.site-header nav \{\s*display:\s*none;/);
    assert.match(css, /\[data-layout="phone"\] \.site-header\.nav-open nav \{\s*display:\s*flex;/);
  });

  it("does not collapse nav or hide the grid at the 860px breakpoint", () => {
    const block = mediaBlock(read("styles.css"), "(max-width: 860px)");
    assert.doesNotMatch(block, /\.scheduler-grid/);
    assert.doesNotMatch(block, /\.nav-toggle/);
    assert.doesNotMatch(block, /\.site-header nav/);
    assert.doesNotMatch(block, /\.desktop-signup-copy/);
    assert.doesNotMatch(block, /data-layout/);
  });

  it("keeps phone tap targets and safe-area padding on phone layout only", () => {
    const css = read("styles.css");
    assert.match(css, /\[data-layout="phone"\] \{\s*padding:\s*env\(safe-area-inset-top\)/);
    assert.match(css, /\[data-layout="phone"\] \.admin-gate \{[\s\S]*?min-height:\s*44px;/);
    assert.match(css, /\[data-layout="phone"\] \.modal-close \{\s*width:\s*44px;\s*height:\s*44px;/);
    assert.match(css, /\[data-layout="phone"\] \.glance-vote \{[\s\S]*?min-height:\s*52px;/);
    assert.match(css, /\[data-layout="phone"\] dialog\.modal \{[\s\S]*?100dvh/);
    const phoneRules = cssDeclarations(css).filter((rule) => rule.selectors.includes('[data-layout="phone"]'));
    assert.ok(phoneRules.length > 20, "phone layout should have its own interactive rule set");
  });
});

describe("phone signup markup and scheduler", () => {
  it("keeps glance voting, add-row portal, and phone copy on the signup page", () => {
    const html = read("index.html");
    assert.match(html, /id="schedule-status"/);
    assert.match(html, /id="schedule-add-row"/);
    assert.match(html, /class="phone-glance-hint"/);
    assert.match(html, /class="wide-copy phone-signup-copy"/);
    assert.match(html, /class="wide-copy desktop-signup-copy"/);
    assert.match(html, /href="#mark-times"/);
    assert.match(html, /id="player-hook"/);
  });

  it("uses html data-layout=phone, not matchMedia, to drop the grid", () => {
    const src = read("src/scheduler.jsx");
    assert.match(src, /function isPhoneLayout\(\) \{\s*return typeof document !== "undefined" && document\.documentElement\.dataset\.layout === "phone";/);
    assert.match(src, /phoneLayout \? VOTE_COLS\.map\(\(status\) => \(\s*<GlanceVoteCell/);
    assert.match(src, /phoneLayout \? null : \(\s*<div className="ag-theme-quartz scheduler-grid"/);
    assert.match(src, /phoneLayout && addRowMount \? createPortal\(addRowForm, addRowMount\)/);
    assert.match(src, /if \(phoneLayout\) \{\s*setNarrowHook\(true\);/);
    assert.match(src, /const compact = isPhoneLayout\(\);/);
    assert.match(src, /live-countdown\$\{compact \? " is-compact" : ""\}/);
  });

  it("votes from a press-and-hold or double-tap on glance cells", () => {
    const src = read("src/scheduler.jsx");
    assert.match(src, /holdTimer\.current = setTimeout\(\(\) => \{\s*armed\.current = true;/);
    assert.match(src, /\}, 400\);/);
    assert.match(src, /if \(now - lastTap\.current < 450\)/);
    assert.match(src, /if \(Math\.abs\(event\.clientX - startX\.current\) > 12\) moved\.current = true;/);
    assert.match(src, /aria-label=\{row\.signupsDisabled[\s\S]*Press and hold or double-tap to set/);
    assert.match(src, /data-vote=\{status\}/);
    assert.match(src, /function statusFromPoint\(/);
  });
});

describe("phone header drawer", () => {
  it("wires a hamburger that toggles nav-open and closes on Escape or a nav link", () => {
    const header = read("header.js");
    assert.match(header, /class="nav-toggle" id="navToggle"/);
    assert.match(header, /aria-controls="siteNav"/);
    assert.match(header, /header\.classList\.toggle\("nav-open", open\)/);
    assert.match(header, /document\.body\.classList\.toggle\("nav-drawer-open", open\)/);
    assert.match(header, /if \(event\.key === "Escape"\) setNavOpen\(false\)/);
    assert.match(header, /link\.addEventListener\("click", \(\) => setNavOpen\(false\)\)/);
  });
});
