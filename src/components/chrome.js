/** 全站共享外壳：顶栏、页脚、印章图标 */
import { el, esc, qs } from "../lib/dom.js";
import { getState, subscribe } from "../lib/store.js";
import { avatarSvg } from "../lib/avatar.js";
import { currentPath, navigate, scrollToSection } from "../lib/router.js";

const NAV_ITEMS = [
  { label: "案例地图", target: "atlas" },
  { label: "协作工作台", target: "studio" },
  { label: "课堂展示", target: "slides" },
  { label: "材料提交", route: "/works" },
  { label: "文献共读", target: "blog" },
  { label: "调研足迹", target: "field" },
  // 静态收录的交互展陈（public/watergovernance/）：整页跳转，不走站内 hash 路由
  { label: "水治理展陈", href: "/watergovernance/" },
  // 静态收录的新形态教材（public/publicpolicy/）：同样整页跳转
  { label: "公共政策分析", href: "/publicpolicy/" },
];

/** 待滚动的目标区块：从详情页、后台点导航时先回首页，渲染完再滚过去 */
let pendingSection = "";
/** document 级代理只挂一次（顶栏整页只挂一次，路由来回不重复） */
let chromeClickBound = false;

export function flushPendingSection() {
  const id = pendingSection;
  pendingSection = "";
  if (id) scrollToSection(id);
}

/**
 * 顶栏、页脚与正文里的「回到某区块」都指向首页里的区块。
 * 不在首页时这些区块根本不存在，直接让锚点生效会落到 404，
 * 所以所有这类链接必须带 data-target 走这里（document 上统一代理，见 mountNav）。
 */
export function goToSection(id) {
  if (scrollToSection(id)) return;
  pendingSection = id;
  if (currentPath() !== "/") {
    navigate("/");
    return;
  }
  // 已经在首页却找不到区块：多半是首屏还在挂载（各屏都是异步渲染的），
  // 这时 navigate("/") 不会触发 hashchange，点了等于没点。隔一小会重试几次，
  // 期间若路由挂载的 flush 已经把它接走（pendingSection 被清），就直接收手。
  const retry = (left) => {
    setTimeout(() => {
      if (pendingSection !== id) return;
      if (scrollToSection(id)) pendingSection = "";
      else if (left > 1) retry(left - 1);
      else pendingSection = "";
    }, 350);
  };
  retry(3);
}

export const SITE = {
  // 顶栏把站名拆成词标与说明两段：词标两个字用毛笔楷书，说明用正文字体
  mark: "图治",
  sub: "公共政策创新协作平台",
  name: "图治·公共政策创新协作平台",
  // 浏览器标题用短名，全称只在首页标题里出现
  short: "图治",
  latin: "Public Policy Innovation",
  course: "MPA · 公共政策分析 / 地方政府创新",
};

export function mountNav(actions = {}) {
  const host = el("header", { class: "nav" });
  host.innerHTML = `
    <div class="nav__inner">
      <a class="nav__brand" href="#/" aria-label="${esc(SITE.name)} 首页">
        <img class="nav__emblem" src="./brand/zhou-emblem.png" alt="" width="34" height="34" />
        <span class="nav__lockup">
          <span class="nav__brand-mark">${esc(SITE.mark)}</span>
          <span class="nav__brand-rule" aria-hidden="true"></span>
          <span class="nav__brand-sub">${esc(SITE.sub)}</span>
        </span>
      </a>
      <nav class="nav__links" aria-label="主导航">
        ${NAV_ITEMS.map((item) => {
          if (item.href) {
            return `<a class="nav__link nav__link--exhibit" href="${item.href}">${item.label}</a>`;
          }
          return item.route
            ? `<a class="nav__link" href="#${item.route}" data-route="${item.route}">${item.label}</a>`
            : `<a class="nav__link" href="#${item.target}" data-target="${item.target}">${item.label}</a>`;
        }).join("")}
        <a class="nav__link nav__link--mobile" href="#/login">登录 / 注册</a>
        <a class="nav__link nav__link--mobile" href="#/homework">MPA 作业</a>
        <a class="nav__link nav__link--mobile" href="#/connect">师生互联</a>
        <a class="nav__link nav__link--mobile" href="#/me">个人页</a>
        <a class="nav__link nav__link--mobile" href="#/admin">教师后台</a>
        <button class="nav__link nav__link--mobile" type="button" data-action="logout">登出</button>
      </nav>
      <div class="nav__actions">
        <a class="nav__connect" href="#/connect" data-route="/connect">师生互联</a>
        <span class="nav__user-slot"></span>
        <button class="nav__toggle" aria-label="展开菜单" aria-expanded="false">
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.3">
            <path d="M2 5h14M2 9h14M2 13h14" stroke-linecap="round"/>
          </svg>
        </button>
      </div>
    </div>
  `;
  document.body.prepend(host);

  const toggle = host.querySelector(".nav__toggle");
  const links = host.querySelector(".nav__links");

  const closeMenu = () => {
    if (!links.classList.contains("is-open")) return;
    links.classList.remove("is-open");
    toggle.setAttribute("aria-expanded", "false");
  };

  toggle.addEventListener("click", () => {
    const open = links.classList.toggle("is-open");
    toggle.setAttribute("aria-expanded", String(open));
  });

  // 菜单收起的三条路：点了别的路由、按 Esc、点菜单外面。
  // 少任何一条，手机上都会出现「跳过去了但菜单还盖在新页面顶部」。
  window.addEventListener("hashchange", closeMenu);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu();
  });
  document.addEventListener("click", (event) => {
    if (!links.classList.contains("is-open")) return;
    if (host.contains(event.target)) return;
    closeMenu();
  });

  const onScroll = () => {
    host.classList.toggle("is-solid", window.scrollY > 24);
    const atlas = document.getElementById("atlas");
    // 首屏是深色制图台，顶栏需要反色才看得见。
    // 只有首页才有 #atlas，别处必须回到浅色，否则白字压在纸底上等于消失
    const onHome = currentPath() === "/";
    const overDark = onHome && !!atlas && window.scrollY < atlas.offsetHeight - 80;
    host.classList.toggle("is-dark", overDark);
    updateActive();
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  host.addEventListener("click", (event) => {
    // 手机菜单里的「登出」：顶栏的账号槽位在窄屏是隐藏的，
    // 这里是手机上唯一的登出入口，不接就等于登录后走不掉
    const logout = event.target.closest('[data-action="logout"]');
    if (logout) {
      closeMenu();
      actions.onLogout?.();
      return;
    }
    const link = event.target.closest("[data-target]");
    if (!link) return;
    event.preventDefault();
    closeMenu();
    goToSection(link.dataset.target);
  });

  // 页脚与正文里的「回到某区块」不在顶栏里头，统一在 document 上接一次，
  // 免得每个页面各自挂监听、漏一个就掉进 404
  if (!chromeClickBound) {
    chromeClickBound = true;
    document.addEventListener("click", (event) => {
      const link = event.target.closest("a[data-target]");
      if (!link || host.contains(link)) return;
      event.preventDefault();
      goToSection(link.dataset.target);
    });
  }

  function updateActive() {
    const probe = 140;
    let current = "";
    for (const item of NAV_ITEMS) {
      if (!item.target) continue;
      const section = document.getElementById(item.target);
      if (!section) continue;
      // 取「已经越过检测线」的最后一屏，而不是「正卡在检测线上」的那一屏。
      // 后者在区块之间会有一段谁都对不上，高亮于是闪断、看着像跳错了。
      if (section.getBoundingClientRect().top - probe <= 0) current = item.target;
    }
    const path = currentPath();
    host.querySelectorAll(".nav__link, .nav__connect").forEach((node) => {
      // 独立路由（材料提交）按路径判，首页区块按滚动位置判
      if (node.dataset.route) {
        node.classList.toggle("is-active", path.startsWith(node.dataset.route));
        return;
      }
      if (!node.dataset.target) return;
      node.classList.toggle("is-active", node.dataset.target === current);
    });
  }

  renderUser(host, actions);
  // 个人页改完昵称或头像后，顶栏要立刻跟着变，不必等下一次路由挂载。
  // 顶栏一开机挂一次、整页期间不再重建，所以不需要保存退订。
  subscribe(() => renderUser(host, actions));

  return {
    refreshUser: () => renderUser(host, actions),
    updateActive,
    // 路由渲染完成后要重算一次：首屏挂载时 #atlas 还不存在，
    // 不重算的话顶栏会一直停在浅色主题，压在深色地图上几乎看不清
    sync: onScroll,
  };
}

function renderUser(host, actions) {
  const slot = host.querySelector(".nav__user-slot");
  if (!slot) return;
  const { user } = getState();
  // 手机菜单里的这两条是写死在模板里的，按登录状态与角色决定要不要露出来：
  // 登录之后不该还看到「登录 / 注册」，学生也不该看到「教师后台」
  const mobileLogin = host.querySelector('.nav__link--mobile[href="#/login"]');
  const mobileAdmin = host.querySelector('.nav__link--mobile[href="#/admin"]');
  const mobileLogout = host.querySelector('.nav__link--mobile[data-action="logout"]');
  const mobileHomework = host.querySelector('.nav__link--mobile[href="#/homework"]');
  if (mobileLogin) mobileLogin.hidden = !!user;
  if (mobileHomework) mobileHomework.hidden = !user || user.role === "observer";
  if (mobileAdmin) {
    mobileAdmin.hidden = !user || (user.role !== "admin" && user.role !== "teacher");
  }
  if (mobileLogout) mobileLogout.hidden = !user;
  if (!user) {
    slot.innerHTML = `<a class="nav__link" href="#/login">登录</a>`;
    return;
  }
  // 用展开取首字符：直接 [0] 会把 emoji 之类的代理对切成半个字
  const initial = [...(user.displayName || user.username || "?")][0] || "?";
  // 选过预设头像就画标记，没选过仍是首字母章
  const mark = avatarSvg(user.avatar, 16);
  slot.innerHTML = `
    <a class="nav-user" href="#/me" title="${esc(user.username)} · 个人页" aria-label="个人页">
      <span class="nav-user__badge" data-role="${esc(user.role)}">${mark || esc(initial)}</span>
    </a>
    ${
      user.role === "admin" || user.role === "teacher"
        ? `<a class="nav__link" href="#/admin">管理</a>`
        : ""
    }
    ${
      user.role === "observer"
        ? `<span class="nav__role-mark mono" aria-label="观察员账号">观察员</span>`
        : ""
    }
    <button class="nav__link" data-action="logout">登出</button>
  `;
  slot.querySelector('[data-action="logout"]')?.addEventListener("click", () => {
    actions.onLogout?.();
  });
}

export function mountFooter() {
  const host = el("footer", { class: "footer" });
  host.innerHTML = `
    <div class="shell">
      <div class="footer__grid">
        <div>
          <img class="footer__wordmark" src="./brand/zhou-wordmark.png"
            alt="南开大学周恩来政府管理学院" />
          <div class="footer__brand">${esc(SITE.name)}</div>
          <p class="footer__note">
            由 ${esc(SITE.course)} 课程共建。案例由学生依据公开新闻独立撰写，版权归作者本人，
            引用请注明来源。
          </p>
        </div>
        <div class="footer__links">
          <a href="#atlas" data-target="atlas">案例地图</a>
          <a href="#studio" data-target="studio">协作工作台</a>
          <a href="#slides" data-target="slides">课堂展示</a>
          <a href="#/works">材料提交</a>
          <a href="#/homework">MPA 作业</a>
          <a href="#blog" data-target="blog">文献共读</a>
          <a href="#field" data-target="field">调研足迹</a>
          <a href="/watergovernance/">水治理展陈</a>
          <a href="/publicpolicy/">公共政策分析</a>
        </div>
      </div>
      <div class="footer__bottom">
        <span>${esc(SITE.latin)} · 课程协作平台</span>
        <span class="mono" data-footer-year></span>
      </div>
    </div>
  `;
  host.querySelector("[data-footer-year]").textContent = String(new Date().getFullYear());
  document.body.append(host);
  return host;
}

/** 通用图标 */
export const ICONS = {
  reset: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6.2A6 6 0 1 1 2 9.6" stroke-linecap="round"/><path d="M2.2 2.6v3.8h3.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  rotate: `<svg viewBox="0 0 16 16" aria-hidden="true"><ellipse cx="8" cy="8" rx="6" ry="2.6"/><path d="M8 1.8v12.4" stroke-linecap="round" opacity=".45"/><path d="M2.6 5.4c1 1.6 3 2.6 5.4 2.6s4.4-1 5.4-2.6" stroke-linecap="round" opacity=".6"/></svg>`,
  zoom: `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.6"/><path d="M10.4 10.4L14 14" stroke-linecap="round"/><path d="M4.8 7h4.4" stroke-linecap="round"/><path d="M7 4.8v4.4" stroke-linecap="round"/></svg>`,
  zoomOut: `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.6"/><path d="M10.4 10.4L14 14" stroke-linecap="round"/><path d="M4.8 7h4.4" stroke-linecap="round"/></svg>`,
  arrowDown: `<svg viewBox="0 0 14 6" aria-hidden="true"><path d="M1 1l6 4 6-4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};
