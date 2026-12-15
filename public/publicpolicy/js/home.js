/* Homepage wiring: graph mode switch, TOC, QA, contribute */
(function () {
  const { fetchJSON, el, chapterHref, bookHref } = window.PP;
  const graphHost = document.getElementById("graph-root");
  const tocHost = document.getElementById("toc-root");
  const qaHost = document.getElementById("qa-root");
  const cvHost = document.getElementById("contribute-root");
  const statsHost = document.getElementById("stats-root");

  let book = null;
  let graph = null;

  function renderStats() {
    /* stats removed from homepage */
  }

  function renderTOC() {
    if (!tocHost || !book) return;
    tocHost.innerHTML = "";
    book.volumes.forEach((vol) => {
      const block = el("section", { class: "volume-block", id: vol.id });
      block.appendChild(
        el("div", { class: "volume-block__head" }, [
          el("h3", { class: "volume-block__title", text: vol.title }),
          el("p", { class: "volume-block__blurb", text: vol.blurb || "" }),
        ])
      );
      const ul = el("ul", { class: "chapter-list" });
      vol.chapter_ids.forEach((id) => {
        const ch = book.chapters.find((c) => c.id === id);
        if (!ch) return;
        ul.appendChild(
          el("li", {}, [
            el("a", { href: chapterHref(ch.id) }, [
              el("span", { class: "chapter-num", text: `0${ch.number}`.slice(-2) }),
              el("span", { class: "chapter-title", text: ch.title }),
              el("span", { class: "chapter-go", text: "阅读 →" }),
            ]),
          ])
        );
      });
      block.appendChild(ul);
      tocHost.appendChild(block);
    });

    // preface / epilogue quick links
    const extra = el("div", { class: "volume-block", style: "margin-top:18px" });
    extra.appendChild(
      el("div", { class: "volume-block__head" }, [
        el("h3", { class: "volume-block__title", text: "前言与结语" }),
        el("p", { class: "volume-block__blurb", text: "全书起点与未决问题" }),
      ])
    );
    const ulx = el("ul", { class: "chapter-list" });
    ulx.appendChild(
      el("li", {}, [
        el("a", { href: bookHref("#preface") }, [
          el("span", { class: "chapter-num", text: "00" }),
          el("span", { class: "chapter-title", text: book.preface?.title || "前言" }),
          el("span", { class: "chapter-go", text: "阅读 →" }),
        ]),
      ])
    );
    ulx.appendChild(
      el("li", {}, [
        el("a", { href: bookHref("#epilogue") }, [
          el("span", { class: "chapter-num", text: "END" }),
          el("span", { class: "chapter-title", text: book.epilogue?.title || "结语" }),
          el("span", { class: "chapter-go", text: "阅读 →" }),
        ]),
      ])
    );
    extra.appendChild(ulx);
    tocHost.appendChild(extra);
  }

  function setGraphMode(mode) {
    if (!graph || !book) return;
    const data =
      mode === "concept"
        ? window.PPGraph.buildConceptGraph(book)
        : window.PPGraph.buildChapterGraph(book);
    graph.setData(mode, data);
    document.querySelectorAll("[data-graph-mode]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-graph-mode") === mode);
    });
    const hint = document.getElementById("graph-hint");
    if (hint) {
      hint.textContent =
        mode === "concept" ? "点击概念节点跳转相关章节" : "点击章节节点进入阅读页";
    }
    const legend = document.getElementById("graph-legend");
    if (legend) {
      legend.innerHTML = "";
      (window.PPGraph.legendFor(mode, book) || []).forEach((item) => {
        const span = el("span", {}, [
          el("i", { class: "legend-dot", style: `background:${item.color}` }),
          item.label,
        ]);
        legend.appendChild(span);
      });
    }
  }

  async function init() {
    book = await fetchJSON("data/book.json");
    renderStats();
    renderTOC();

    if (graphHost) {
      const canvas = el("canvas", { "aria-label": "知识图谱" });
      const tip = el("div", { class: "graph-tip" });
      const stage = el("div", { class: "graph-stage" }, [canvas, tip]);
      graphHost.appendChild(stage);
      graph = new window.PPGraph.RingGraph(canvas, tip);
      graph.resize();
      setGraphMode("chapter");
      document.querySelectorAll("[data-graph-mode]").forEach((btn) => {
        btn.addEventListener("click", () => setGraphMode(btn.getAttribute("data-graph-mode")));
      });
    }

    if (qaHost) window.PPQA.mount(qaHost);
    if (cvHost) window.PPContribute.mount(cvHost);
  }

  init().catch((err) => {
    console.error(err);
    if (tocHost) tocHost.textContent = `数据加载失败：${err.message}`;
  });
})();
