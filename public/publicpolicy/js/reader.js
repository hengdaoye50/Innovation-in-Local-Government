/* Linear book reader + single chapter page */
(function () {
  const { fetchJSON, qs, chapterHref, el } = window.PP;

  function asBlockHtml(htmlOrText) {
    const s = String(htmlOrText || "").trim();
    if (!s) return "";
    if (/<(p|ul|ol|aside|figure|h2|h3|div|table|section)\b/i.test(s)) {
      return s;
    }
    return s
      .split(/\n\s*\n/)
      .filter(Boolean)
      .map((p) => `<p>${p.replace(/\n/g, "<br>\n")}</p>`)
      .join("\n");
  }

  function volumeIntroHtml(vol) {
    if (!vol?.intro?.html) return "";
    return `<section class="volume-intro" id="${vol.id}">
      <h2>${vol.title}</h2>
      <div class="body">${asBlockHtml(vol.intro.html)}</div>
    </section>`;
  }

  function chapterShell(ch, book, { withPager = true } = {}) {
    const vol = book.volumes.find((v) => v.id === ch.volume_id);
    const goals = (ch.learning_goals || [])
      .map((g) => `<li>${g}</li>`)
      .join("");
    const lede = ch.lede_html
      ? `<div class="lede-box"><span class="label">章首导引</span>${asBlockHtml(ch.lede_html)}</div>`
      : "";
    const goalsBox = goals
      ? `<div class="goals-box"><span class="label">学习目标</span><ol>${goals}</ol></div>`
      : "";

    let pager = "";
    if (withPager) {
      const prev = book.chapters.find((c) => c.id === ch.id - 1);
      const next = book.chapters.find((c) => c.id === ch.id + 1);
      pager = `<nav class="chapter-pager" aria-label="章节导航">
        ${
          prev
            ? `<a class="pager-link" href="${chapterHref(prev.id)}"><span>上一章</span><strong>${prev.short_title}</strong></a>`
            : `<span></span>`
        }
        ${
          next
            ? `<a class="pager-link" href="${chapterHref(next.id)}"><span>下一章</span><strong>${next.short_title}</strong></a>`
            : `<a class="pager-link" href="book.html"><span>读完本章</span><strong>返回全书目录</strong></a>`
        }
      </nav>`;
    }

    return `
      <article class="prose" id="chapter-content" data-chapter="${ch.id}">
        <p class="eyebrow" style="margin-bottom:8px">${vol?.title || ""}</p>
        <h1>${ch.title}</h1>
        ${goalsBox}
        ${lede}
        ${ch.html || ""}
        ${pager}
      </article>
    `;
  }

  function buildSideToc(entries, activeId) {
    const ul = el("ul", { class: "side-toc" });
    entries.forEach((e) => {
      const lvl = e.level === 1 ? "lvl-1" : e.level === 3 ? "lvl-3" : "lvl-2";
      const a = el("a", {
        href: e.href,
        class: lvl,
        text: e.title,
      });
      if (e.id && e.id === activeId) a.classList.add("is-active");
      ul.appendChild(el("li", {}, [a]));
    });
    return ul;
  }

  function outlineEntries(ch) {
    return (ch.outline || [])
      .filter((o) => o.level >= 2)
      .map((o) => ({
        level: o.level,
        title: o.title,
        href: `#sec-${slugify(o.title)}`,
        id: `sec-${slugify(o.title)}`,
      }));
  }

  function slugify(s) {
    return String(s)
      .replace(/[^\w一-鿿]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 80);
  }

  function setupScrollSpy(container) {
    const links = [...container.querySelectorAll(".side-toc a[href^='#']")];
    if (!links.length) return;
    const map = new Map();
    links.forEach((a) => {
      const id = a.getAttribute("href").slice(1);
      const target = document.getElementById(id);
      if (target) map.set(target, a);
    });
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (!en.isIntersecting) return;
          links.forEach((a) => a.classList.remove("is-active"));
          map.get(en.target)?.classList.add("is-active");
        });
      },
      { rootMargin: "-20% 0px -70% 0px", threshold: 0 }
    );
    map.forEach((_, el) => io.observe(el));
  }

  function setupProgress() {
    const bar = document.getElementById("progress");
    if (!bar) return;
    const onScroll = () => {
      const doc = document.documentElement;
      const max = doc.scrollHeight - doc.clientHeight;
      const p = max > 0 ? (doc.scrollTop / max) * 100 : 0;
      bar.style.width = `${p}%`;
    };
    document.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  const FONT_STEPS = [18, 20, 22, 24, 26];
  const FONT_DEFAULT = 22;
  const FONT_KEY = "pp-prose-size";

  function currentFontIndex() {
    const saved = Number(localStorage.getItem(FONT_KEY));
    const idx = FONT_STEPS.indexOf(saved);
    return idx >= 0 ? idx : FONT_STEPS.indexOf(FONT_DEFAULT);
  }

  function applyFontIndex(idx) {
    const size = FONT_STEPS[Math.max(0, Math.min(FONT_STEPS.length - 1, idx))];
    document.documentElement.style.setProperty("--prose-size", `${size}px`);
    try {
      localStorage.setItem(FONT_KEY, String(size));
    } catch (_) {
      /* ignore */
    }
    const label = document.getElementById("rt-size-label");
    const minus = document.getElementById("rt-minus");
    const plus = document.getElementById("rt-plus");
    if (label) label.textContent = `${size}px`;
    if (minus) minus.disabled = size <= FONT_STEPS[0];
    if (plus) plus.disabled = size >= FONT_STEPS[FONT_STEPS.length - 1];
  }

  function mountReadTools() {
    if (document.getElementById("read-tools")) return;
    const tools = el("div", {
      class: "read-tools",
      id: "read-tools",
      role: "group",
      "aria-label": "正文字号",
    });
    const minus = el("button", {
      type: "button",
      id: "rt-minus",
      class: "rt-a",
      text: "A−",
      title: "缩小正文",
      "aria-label": "缩小正文字号",
    });
    const label = el("span", { class: "rt-label", id: "rt-size-label", text: `${FONT_DEFAULT}px` });
    const plus = el("button", {
      type: "button",
      id: "rt-plus",
      class: "rt-a-plus",
      text: "A+",
      title: "放大正文",
      "aria-label": "放大正文字号",
    });
    tools.append(minus, label, plus);
    document.body.appendChild(tools);

    let idx = currentFontIndex();
    applyFontIndex(idx);
    minus.addEventListener("click", () => {
      idx -= 1;
      applyFontIndex(idx);
    });
    plus.addEventListener("click", () => {
      idx += 1;
      applyFontIndex(idx);
    });
  }

  async function initBook() {
    const book = await fetchJSON("data/book.json");
    const main = document.getElementById("reader-main");
    const side = document.getElementById("reader-side");
    if (!main || !side) return;

    document.title = `全书阅读 · ${book.title}`;

    const tocEntries = [];
    tocEntries.push({ level: 1, title: "前言", href: "#preface", id: "preface" });
    book.volumes.forEach((vol) => {
      tocEntries.push({ level: 1, title: vol.title, href: `#${vol.id}`, id: vol.id });
      vol.chapter_ids.forEach((id) => {
        const ch = book.chapters.find((c) => c.id === id);
        if (!ch) return;
        tocEntries.push({
          level: 2,
          title: ch.title,
          href: `#ch-${id}`,
          id: `ch-${id}`,
        });
      });
    });
    tocEntries.push({ level: 1, title: book.epilogue?.title || "结语", href: "#epilogue", id: "epilogue" });

    side.innerHTML = "";
    side.appendChild(el("h2", { text: "全书目录" }));
    side.appendChild(buildSideToc(tocEntries));

    // Load preface + all chapters + epilogue
    const chapterFiles = await Promise.all(
      book.chapters.map((c) => fetchJSON(`data/chapters/${String(c.id).padStart(2, "0")}.json`))
    );

    const parts = [];
    parts.push(`
      <article class="prose" id="preface">
        <p class="eyebrow">Preface</p>
        <h1>${book.preface?.title || "前言"}</h1>
        ${asBlockHtml(book.preface?.html || book.preface?.markdown)}
      </article>
    `);

    const byId = new Map(chapterFiles.map((c) => [c.id, c]));
    book.volumes.forEach((vol) => {
      parts.push(
        `<div class="prose" style="max-width:min(var(--prose),var(--prose-measure));margin:64px auto 0">${volumeIntroHtml(vol)}</div>`
      );
      vol.chapter_ids.forEach((id) => {
        const ch = byId.get(id);
        if (!ch) return;
        parts.push(
          `<section id="ch-${id}" style="margin-top:64px;scroll-margin-top:80px">${chapterShell(ch, book, {
            withPager: false,
          })}</section>`
        );
      });
    });

    parts.push(`
      <article class="prose" id="epilogue" style="margin-top:72px">
        <p class="eyebrow">Epilogue</p>
        <h1>${book.epilogue?.title || "结语"}</h1>
        ${asBlockHtml(book.epilogue?.html || book.epilogue?.markdown)}
      </article>
    `);

    main.innerHTML = parts.join("\n");
    // re-link figure paths relative to site root (already assets/fig/...)
    setupScrollSpy(side);
    setupProgress();
  }

  async function initChapter() {
    const book = await fetchJSON("data/book.json");
    const id = Number(qs("id", "1"));
    const ch = await fetchJSON(`data/chapters/${String(id).padStart(2, "0")}.json`);
    const main = document.getElementById("reader-main");
    const side = document.getElementById("reader-side");
    if (!main || !side || !ch) return;

    document.title = `${ch.title} · ${book.title}`;

    // side: book TOC + this chapter outline
    side.innerHTML = "";
    side.appendChild(el("h2", { text: "本章大纲" }));
    side.appendChild(buildSideToc(outlineEntries(ch)));
    const back = el("div", { style: "margin-top:18px;padding:0 8px" });
    back.appendChild(
      el("a", { href: "index.html#toc", class: "btn btn--ghost btn--sm", text: "全书目录" })
    );
    back.appendChild(
      el("a", { href: "book.html", class: "btn btn--ghost btn--sm", text: "线性阅读", style: "margin-left:8px" })
    );
    side.appendChild(back);

    main.innerHTML = chapterShell(ch, book, { withPager: true });
    setupScrollSpy(side);
    setupProgress();
  }

  const page = document.body.dataset.page;
  if (page === "book" || page === "chapter") mountReadTools();
  if (page === "book") {
    initBook().catch((e) => {
      console.error(e);
      document.getElementById("reader-main").textContent = `加载失败：${e.message}`;
    });
  } else if (page === "chapter") {
    initChapter().catch((e) => {
      console.error(e);
      document.getElementById("reader-main").textContent = `加载失败：${e.message}`;
    });
  }
})();
