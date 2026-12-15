/* Knowledge graph: sector ring layout + slow rotation, labels outside nodes */
(function () {
  const { prefersReducedMotion, chapterHref } = window.PP;

  const VOLUME_COLOR = {
    "vol-1": "#7e0c6e",
    "vol-2": "#9a1f88",
    "vol-3": "#c45bb0",
    "vol-4": "#5a0a50",
  };

  const VOLUME_LABEL = {
    "vol-1": "第一编 基础理论",
    "vol-2": "第二编 方法与伦理",
    "vol-3": "第三编 政策过程",
    "vol-4": "第四编 中国与前沿",
  };

  const GROUP_COLOR = {
    core: "#7e0c6e",
    discipline: "#9a1f88",
    structure: "#8b3a9a",
    boundary: "#b0892e",
    method: "#a04090",
    process: "#c45bb0",
    china: "#5a0a50",
    frontier: "#6d4d9c",
    public: "#3d6b8f",
  };

  const GROUP_LABEL = {
    core: "公共政策",
    discipline: "政策科学",
    structure: "政策系统",
    boundary: "行为边界",
    method: "政策分析",
    process: "政策过程",
    china: "中国实践",
    frontier: "数字时代",
    public: "政策与公众",
  };

  function shortLabel(s, n = 8) {
    const t = String(s || "").replace(/^第[一二三四五六七八九十]+章\s*/, "");
    return t.length > n ? t.slice(0, n - 1) + "…" : t;
  }

  /** Place items evenly on an arc, with optional gap at sector edges. */
  function arcAngles(count, start, end) {
    if (count <= 0) return [];
    if (count === 1) return [(start + end) / 2];
    const pad = (end - start) * 0.08;
    const a0 = start + pad;
    const a1 = end - pad;
    const step = (a1 - a0) / (count - 1);
    return Array.from({ length: count }, (_, i) => a0 + i * step);
  }

  function buildChapterGraph(book) {
    const volumes = book.volumes || [];
    const nodes = [];
    const TAU = Math.PI * 2;
    // start from top, four equal sectors
    const sector = TAU / Math.max(1, volumes.length);

    volumes.forEach((vol, vi) => {
      const ids = vol.chapter_ids || [];
      const start = -Math.PI / 2 + vi * sector;
      const end = start + sector;
      const angles = arcAngles(ids.length, start, end);
      // stagger radius slightly per volume so adjacent sectors don't collide at borders
      const ring = 0.72 + (vi % 2) * 0.08;

      ids.forEach((id, i) => {
        const ch = book.chapters.find((c) => c.id === id);
        if (!ch) return;
        nodes.push({
          id: String(id),
          label: shortLabel(ch.short_title || ch.title, 10),
          full: ch.title,
          kind: "chapter",
          href: chapterHref(id),
          color: VOLUME_COLOR[vol.id] || VOLUME_COLOR["vol-1"],
          r: 13,
          angle: angles[i],
          ring,
          volumeId: vol.id,
          meta: VOLUME_LABEL[vol.id] || vol.short || "",
        });
      });
    });

    const byId = new Map(nodes.map((n) => [n.id, n]));
    const links = [];

    // backbone: sequential chapters in each volume
    volumes.forEach((vol) => {
      const ids = vol.chapter_ids || [];
      for (let i = 0; i < ids.length - 1; i++) {
        const a = byId.get(String(ids[i]));
        const b = byId.get(String(ids[i + 1]));
        if (a && b) links.push({ source: a.id, target: b.id, label: "", soft: true });
      }
    });

    // cross-chapter conceptual edges
    (book.chapter_edges || []).forEach((e) => {
      const s = String(e.source);
      const t = String(e.target);
      if (byId.has(s) && byId.has(t)) {
        links.push({ source: s, target: t, label: e.label || "", soft: false });
      }
    });

    return { nodes, links, mode: "chapter" };
  }

  function buildConceptGraph(book) {
    const concepts = book.concepts || [];
    const TAU = Math.PI * 2;
    const l1s = concepts.filter((c) => c.level === 1 || !c.parent);
    const l2s = concepts.filter((c) => c.level === 2 || c.parent);
    const nodes = [];

    // L1: inner ring, evenly spaced
    const l1Angles = arcAngles(l1s.length, -Math.PI / 2, -Math.PI / 2 + TAU * 0.985);
    l1s.forEach((c, i) => {
      nodes.push({
        id: c.id,
        label: shortLabel(c.name, 8),
        full: c.name,
        kind: "concept-l1",
        level: 1,
        href: c.chapters?.length ? chapterHref(c.chapters[0]) : "book.html",
        color: GROUP_COLOR[c.group] || GROUP_COLOR.core,
        r: 18,
        angle: l1Angles[i] ?? 0,
        ring: 0.28,
        group: c.group,
        meta: "一级概念 · " + (GROUP_LABEL[c.group] || c.group),
        chapters: c.chapters || [],
      });
    });

    const byParent = new Map();
    l2s.forEach((c) => {
      const p = c.parent || "L1-policy";
      if (!byParent.has(p)) byParent.set(p, []);
      byParent.get(p).push(c);
    });

    // L2: outer fan around parent angle
    l1s.forEach((parent, pi) => {
      const kids = byParent.get(parent.id) || [];
      const pAngle = l1Angles[pi] ?? 0;
      const half = Math.min(0.55, 0.16 + kids.length * 0.09);
      const kidAngles = arcAngles(kids.length, pAngle - half, pAngle + half);
      kids.forEach((c, i) => {
        const ring = 0.68 + (i % 2) * 0.1;
        nodes.push({
          id: c.id,
          label: shortLabel(c.name, 8),
          full: c.name,
          kind: "concept-l2",
          level: 2,
          parent: c.parent,
          href: c.chapters?.length ? chapterHref(c.chapters[0]) : "book.html",
          color: GROUP_COLOR[c.group] || GROUP_COLOR.core,
          r: 10,
          angle: kidAngles[i],
          ring,
          group: c.group,
          meta: "二级概念 · 隶属「" + parent.name + "」",
          chapters: c.chapters || [],
        });
      });
    });

    const byId = new Map(nodes.map((n) => [n.id, n]));
    const links = (book.concept_edges || [])
      .filter((e) => byId.has(e.source) && byId.has(e.target))
      .map((e) => ({
        source: e.source,
        target: e.target,
        label: e.label || "",
        kind: e.kind || "cross",
      }));

    return { nodes, links, mode: "concept" };
  }

  function legendFor(mode, book) {
    if (mode === "chapter") {
      return (book.volumes || []).map((v) => ({
        color: VOLUME_COLOR[v.id],
        label: VOLUME_LABEL[v.id] || v.title,
      }));
    }
    // concept mode: L1 anchors only
    return (book.concepts || [])
      .filter((c) => c.level === 1 || !c.parent)
      .map((c) => ({
        color: GROUP_COLOR[c.group] || GROUP_COLOR.core,
        label: c.name,
      }));
  }

  class RingGraph {
    constructor(canvas, tipEl) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.tip = tipEl;
      this.nodes = [];
      this.links = [];
      this.mode = "chapter";
      this.running = false;
      this.hover = null;
      this.drag = null;
      this.rotation = 0;
      this.rotSpeed = 0.00085;
      this.reduced = prefersReducedMotion();
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this._raf = 0;
      this.w = 0;
      this.h = 0;
      this._lastAngle = null;
      this._downPos = null;
      this._moved = false;
      this._bind();
    }

    _bind() {
      const c = this.canvas;
      window.addEventListener("resize", () => this.resize());
      c.addEventListener("pointermove", (e) => this._onMove(e));
      c.addEventListener("pointerdown", (e) => this._onDown(e));
      c.addEventListener("pointerup", () => this._onUp());
      c.addEventListener("pointercancel", () => this._onUp());
      c.addEventListener("pointerleave", () => {
        if (this.drag) return;
        this.hover = null;
        this.tip.classList.remove("is-on");
        this.canvas.style.cursor = "grab";
      });
      c.addEventListener("click", (e) => this._onClick(e));
    }

    resize() {
      const parent = this.canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const w = Math.max(360, rect.width);
      const h = Math.max(420, rect.height);
      this.w = w;
      this.h = h;
      this.canvas.width = Math.floor(w * this.dpr);
      this.canvas.height = Math.floor(h * this.dpr);
      this.canvas.style.width = `${w}px`;
      this.canvas.style.height = `${h}px`;
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this._layout();
    }

    setData(mode, graph) {
      this.mode = mode;
      this.nodes = graph.nodes.map((n) => ({ ...n, x: 0, y: 0, bx: 0, by: 0 }));
      this.links = graph.links
        .map((l) => ({
          source: String(l.source),
          target: String(l.target),
          label: l.label,
          kind: l.kind || (l.soft ? "soft" : "cross"),
        }))
        .filter((l) => l.source && l.target);
      this.resize();
      this.start();
    }

    _usableRadius() {
      // leave room for external labels
      return Math.min(this.w, this.h) * 0.38;
    }

    _layout() {
      const cx = this.w / 2;
      const cy = this.h / 2;
      const R = this._usableRadius();
      for (const n of this.nodes) {
        const rr = R * Math.min(1.05, n.ring);
        n.bx = cx + Math.cos(n.angle) * rr;
        n.by = cy + Math.sin(n.angle) * rr;
      }
    }

    _rotatePoint(x, y) {
      const cx = this.w / 2;
      const cy = this.h / 2;
      const dx = x - cx;
      const dy = y - cy;
      const c = Math.cos(this.rotation);
      const s = Math.sin(this.rotation);
      return { x: cx + dx * c - dy * s, y: cy + dx * s + dy * c };
    }

    _placeNodes() {
      for (const n of this.nodes) {
        const p = this._rotatePoint(n.bx, n.by);
        n.x = p.x;
        n.y = p.y;
        // world-space angle after rotation, for label orientation
        n.drawAngle = n.angle + this.rotation;
      }
    }

    _pos(e) {
      const rect = this.canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    _hit(x, y) {
      for (let i = this.nodes.length - 1; i >= 0; i--) {
        const n = this.nodes[i];
        const dx = x - n.x;
        const dy = y - n.y;
        const rad = n.r + 8;
        if (dx * dx + dy * dy <= rad * rad) return n;
      }
      return null;
    }

    _onMove(e) {
      const { x, y } = this._pos(e);
      if (this.drag) {
        const cx = this.w / 2;
        const cy = this.h / 2;
        if (this._downPos) {
          const dx = x - this._downPos.x;
          const dy = y - this._downPos.y;
          if (dx * dx + dy * dy > 36) this._moved = true;
        }
        const a1 = Math.atan2(y - cy, x - cx);
        if (this._lastAngle == null) this._lastAngle = a1;
        this.rotation += a1 - this._lastAngle;
        this._lastAngle = a1;
        return;
      }
      const n = this._hit(x, y);
      this.hover = n;
      if (n) {
        this.tip.innerHTML = `<strong>${n.full}</strong>${n.meta || ""}`;
        const tw = this.tip.offsetWidth || 200;
        const th = this.tip.offsetHeight || 56;
        this.tip.style.left = `${Math.min(this.w - tw - 8, Math.max(8, x + 14))}px`;
        this.tip.style.top = `${Math.min(this.h - th - 8, Math.max(8, y + 14))}px`;
        this.tip.classList.add("is-on");
        this.canvas.style.cursor = "pointer";
      } else {
        this.tip.classList.remove("is-on");
        this.canvas.style.cursor = "grab";
      }
    }

    _onDown(e) {
      const { x, y } = this._pos(e);
      this.drag = true;
      this._moved = false;
      this._downPos = { x, y };
      this._lastAngle = Math.atan2(y - this.h / 2, x - this.w / 2);
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch (_) {
        /* ignore */
      }
    }

    _onUp() {
      this.drag = null;
      this._lastAngle = null;
      this._downPos = null;
    }

    _onClick(e) {
      if (this._moved) return;
      const { x, y } = this._pos(e);
      const n = this._hit(x, y);
      if (n?.href) location.href = n.href;
    }

    start() {
      if (this.running) return;
      this.running = true;
      const loop = () => {
        if (!this.running) return;
        if (!this.reduced && !this.drag) this.rotation += this.rotSpeed;
        this._layout();
        this._placeNodes();
        this.draw();
        this._raf = requestAnimationFrame(loop);
      };
      this._raf = requestAnimationFrame(loop);
    }

    stop() {
      this.running = false;
      cancelAnimationFrame(this._raf);
    }

    _drawLabel(n) {
      const ctx = this.ctx;
      const a = n.drawAngle || n.angle;
      const pad = n.r + 10;
      const lx = n.x + Math.cos(a) * pad;
      const ly = n.y + Math.sin(a) * pad;
      const right = Math.cos(a) >= -0.15;

      ctx.font = n.kind === "chapter" ? "600 12px system-ui, sans-serif" : "11px system-ui, sans-serif";
      ctx.textAlign = right ? "left" : "right";
      ctx.textBaseline = "middle";
      const text = n.label;
      const metrics = ctx.measureText(text);
      const tw = metrics.width;

      // soft plate for readability
      const plateX = right ? lx - 4 : lx - tw - 4;
      const plateY = ly - 9;
      ctx.fillStyle = "rgba(250,248,246,0.82)";
      ctx.fillRect(plateX, plateY, tw + 8, 18);

      ctx.fillStyle = n === this.hover ? "#7e0c6e" : "rgba(26,21,32,0.82)";
      ctx.fillText(text, lx, ly);
    }

    draw() {
      const ctx = this.ctx;
      const cx = this.w / 2;
      const cy = this.h / 2;
      ctx.clearRect(0, 0, this.w, this.h);

      const R = this._usableRadius();
      const rings =
        this.mode === "chapter"
          ? [0.72, 0.8]
          : [0.22, 0.62, 0.78];

      ctx.save();
      ctx.strokeStyle = "rgba(126,12,110,0.07)";
      ctx.lineWidth = 1;
      rings.forEach((f) => {
        ctx.beginPath();
        ctx.arc(cx, cy, R * f, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.restore();

      const byId = new Map(this.nodes.map((n) => [n.id, n]));

      // links
      for (const l of this.links) {
        const a = byId.get(l.source);
        const b = byId.get(l.target);
        if (!a || !b) continue;
        const active = this.hover && (a === this.hover || b === this.hover);
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const kx = mx + (cx - mx) * 0.18;
        const ky = my + (cy - my) * 0.18;

        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(kx, ky, b.x, b.y);
        const kind = l.kind || "cross";
        if (kind === "parent") {
          ctx.strokeStyle = active ? "rgba(126,12,110,0.4)" : "rgba(126,12,110,0.12)";
          ctx.lineWidth = active ? 1.3 : 0.8;
          ctx.setLineDash([3, 3]);
        } else if (kind === "l1") {
          ctx.strokeStyle = active ? "rgba(126,12,110,0.7)" : "rgba(126,12,110,0.28)";
          ctx.lineWidth = active ? 2 : 1.4;
          ctx.setLineDash([]);
        } else if (kind === "chain" || kind === "soft") {
          ctx.strokeStyle = active ? "rgba(126,12,110,0.55)" : "rgba(126,12,110,0.18)";
          ctx.lineWidth = active ? 1.6 : 1.1;
          ctx.setLineDash([]);
        } else {
          ctx.strokeStyle = active ? "rgba(126,12,110,0.5)" : "rgba(126,12,110,0.14)";
          ctx.lineWidth = active ? 1.4 : 0.9;
          ctx.setLineDash([]);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (this.hover) {
        ctx.font = "11px system-ui, sans-serif";
        ctx.fillStyle = "rgba(92,84,100,0.95)";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (const l of this.links) {
          const a = byId.get(l.source);
          const b = byId.get(l.target);
          if (!a || !b) continue;
          if (a !== this.hover && b !== this.hover) continue;
          if (!l.label) continue;
          ctx.fillText(l.label, (a.x + b.x) / 2, (a.y + b.y) / 2 - 8);
        }
      }

      // center
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "600 11px system-ui, sans-serif";
      ctx.fillStyle = "rgba(126,12,110,0.28)";
      ctx.fillText(this.mode === "chapter" ? "章节网络" : "概念网络", cx, cy);
      ctx.restore();

      // nodes then labels
      for (const n of this.nodes) {
        const active = n === this.hover;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = n.color;
        ctx.globalAlpha = active ? 1 : 0.92;
        ctx.fill();
        ctx.globalAlpha = 1;
        if (active) {
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = "rgba(255,255,255,0.8)";
          ctx.stroke();
        }
        // tiny chapter number / concept level mark
        if (n.kind === "chapter") {
          ctx.font = "600 9px ui-monospace, monospace";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "rgba(255,255,255,0.92)";
          ctx.fillText(String(n.id).padStart(2, "0"), n.x, n.y);
        } else if (n.kind === "concept-l1") {
          ctx.font = "600 10px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "rgba(255,255,255,0.95)";
          const t = shortLabel(n.label, 4);
          ctx.fillText(t, n.x, n.y);
        }
      }

      for (const n of this.nodes) this._drawLabel(n);
    }
  }

  window.PPGraph = {
    RingGraph,
    ForceGraph: RingGraph,
    buildChapterGraph,
    buildConceptGraph,
    legendFor,
    VOLUME_COLOR,
    VOLUME_LABEL,
  };
})();
