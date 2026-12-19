/* PanoGrow project page: renders video sections from data/manifest.json */
(() => {
  "use strict";

  const MANIFEST_URL = "data/manifest.json";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (sel, root = document) => root.querySelector(sel);

  const ICONS = {
    expand: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>',
    pause: '<svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>',
    play: '<svg class="i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z"/></svg>',
  };

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    // "loading" must be set before "src", otherwise images are fetched eagerly
    if (attrs.loading) node.setAttribute("loading", attrs.loading);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") node.className = v;
      else if (k === "text") node.textContent = v;
      else if (k === "html") node.innerHTML = v;
      else if (k === "style") node.style.cssText = v;
      else node.setAttribute(k, v === true ? "" : v);
    }
    for (const c of [].concat(children)) if (c) node.append(c);
    return node;
  }

  const label = (item) => [item.title, item.subtitle].filter(Boolean).join(" · ");
  const visible = (items) => (items || []).filter((i) => !i.hidden);

  /* Poster images load only when their card approaches the viewport. */
  const Posters = (() => {
    const obs = new IntersectionObserver((list) => {
      for (const e of list) if (e.isIntersecting) { e.target.src = e.target.dataset.src; obs.unobserve(e.target); }
    }, { rootMargin: "600px 0px" });
    return {
      observe: (img) => obs.observe(img),
      swap: (img, src) => { img.dataset.src = src; if (img.getAttribute("src")) img.src = src; },
    };
  })();

  function lazyImg(src) {
    const img = el("img", { "data-src": src, alt: "", decoding: "async" });
    Posters.observe(img);
    return img;
  }

  /* ------------------------------------------------------------------ *
   * Playback manager: lazy-load sources, autoplay only while on screen,
   * pause off-screen videos and release far-away ones.
   * ------------------------------------------------------------------ */
  const Player = (() => {
    const entries = new Map(); // video -> state
    let suspended = false;     // true while the viewer is open or the tab is hidden

    const playObs = new IntersectionObserver((list) => {
      for (const e of list) {
        const st = entries.get(e.target); if (!st) continue;
        st.inView = e.isIntersecting && e.intersectionRatio >= 0.35;
        update(e.target);
      }
    }, { threshold: [0, 0.35, 0.6] });

    const keepObs = new IntersectionObserver((list) => {
      for (const e of list) {
        const st = entries.get(e.target); if (!st) continue;
        st.near = e.isIntersecting;
        if (!st.near) release(e.target);
      }
    }, { rootMargin: "150% 0px 150% 0px" });

    function attach(video) {
      const st = entries.get(video);
      if (!video.getAttribute("src") && st.src) {
        const img = st.media.querySelector(".poster");
        if (img) video.poster = img.dataset.src || img.src; // set late to avoid eager poster downloads
        video.src = st.src;
        st.media.classList.add("is-loading");
      }
    }
    function release(video) {
      const st = entries.get(video);
      if (!video.getAttribute("src")) return;
      video.pause();
      video.removeAttribute("src");
      video.load();
      st.media.classList.remove("is-playing", "is-loading");
    }
    function update(video) {
      const st = entries.get(video);
      if (!st || !st.src) return;
      const shouldPlay = st.inView && !suspended && !st.userPaused && (st.autoplay && !reduceMotion);
      if (shouldPlay) {
        attach(video);
        const p = video.play();
        if (p && p.catch) p.catch(() => { st.media.classList.add("is-paused"); });
      } else if (!video.paused) {
        video.pause();
      }
    }

    function register(video, media, src, opts = {}) {
      const st = { media, src, autoplay: opts.autoplay !== false, inView: false, near: false, userPaused: false };
      entries.set(video, st);
      video.addEventListener("playing", () => { media.classList.add("is-playing"); media.classList.remove("is-loading", "is-paused"); });
      video.addEventListener("pause", () => media.classList.add("is-paused"));
      video.addEventListener("play", () => media.classList.remove("is-paused"));
      video.addEventListener("waiting", () => media.classList.add("is-loading"));
      video.addEventListener("canplay", () => media.classList.remove("is-loading"));
      if (reduceMotion || !st.autoplay) media.classList.add("is-paused");
      playObs.observe(video); keepObs.observe(video);
    }
    function setSource(video, src) {
      const st = entries.get(video); if (!st) return;
      release(video); st.src = src; st.userPaused = false; update(video);
    }
    function toggle(video) {
      const st = entries.get(video); if (!st) return;
      if (video.paused) { st.userPaused = false; attach(video); video.play().catch(() => {}); }
      else { st.userPaused = true; video.pause(); }
    }
    function suspend(on) {
      suspended = on;
      for (const v of entries.keys()) update(v);
    }
    function unregister(video) {
      release(video); playObs.unobserve(video); keepObs.unobserve(video); entries.delete(video);
    }
    document.addEventListener("visibilitychange", () => suspend(document.hidden || Viewer.isOpen()));
    return { register, unregister, setSource, toggle, suspend, update, entries };
  })();

  /* ------------------------------------------------------------------ *
   * Video card
   * ------------------------------------------------------------------ */
  function videoDescription(item, section) {
    return `Rendered video of a 3D scene generated with PanoGrow: ${label(item)}` + (section ? ` (${section.kicker || section.title})` : "");
  }

  function createMedia(item, section, { controls = false, autoplay = true, expandable = true, onExpand } = {}) {
    const media = el("div", { class: "media", style: `--ar:${item.width} / ${item.height}` });
    const poster = el("img", { class: "poster", "data-src": item.poster, alt: "", decoding: "async", width: item.width, height: item.height });
    Posters.observe(poster);
    const video = el("video", {
      muted: true, playsinline: true, "webkit-playsinline": true, preload: "none",
      controls, disablepictureinpicture: !controls,
      "aria-label": videoDescription(item, section),
      width: item.width, height: item.height,
    });
    video.muted = true; video.loop = item.loop !== false;
    const ui = el("div", { class: "media-ui" });
    if (!controls) {
      const pp = el("button", { type: "button", class: "chip-btn", "aria-label": "Play or pause", title: "Play / pause", html: ICONS.pause + ICONS.play });
      pp.addEventListener("click", (ev) => { ev.stopPropagation(); Player.toggle(video); });
      ui.append(pp);
    }
    if (expandable) {
      const ex = el("button", { type: "button", class: "chip-btn", "aria-label": `Enlarge ${label(item)}`, title: "Enlarge", html: ICONS.expand });
      ex.addEventListener("click", (ev) => { ev.stopPropagation(); onExpand && onExpand(); });
      ui.append(ex);
    }
    if (controls) ui.style.cssText = "inset:10px 10px auto auto";
    media.append(video, poster, ui, el("div", { class: "loading-bar", "aria-hidden": "true" }));
    Player.register(video, media, item.src, { autoplay });
    return { media, video };
  }

  function createCard(item, section, list, index) {
    const open = () => Viewer.open(list, index, section.kicker || section.title);
    const { media } = createMedia(item, section, { onExpand: open });
    const card = el("figure", { class: "card is-clickable" }, [
      media,
      el("figcaption", {}, [
        el("span", { class: "cap-title", text: item.title }),
        item.subtitle ? el("span", { class: "cap-sub", text: item.subtitle }) : null,
      ]),
    ]);
    media.addEventListener("click", open);
    return card;
  }

  /* ------------------------------------------------------------------ *
   * Section layouts
   * ------------------------------------------------------------------ */
  const Layouts = {
    grid(section, body) {
      const items = visible(section.items);
      const grid = el("div", { class: "grid", style: `--cols:${section.columns || 3}` });
      items.forEach((it, i) => grid.append(createCard(it, section, items, i)));
      body.append(grid);
    },

    // Large player with a thumbnail strip; advances to the next demo when one ends.
    showcase(section, body) {
      const items = visible(section.items);
      let idx = 0;
      const stage = el("div", { class: "stage" });
      const { media, video } = createMedia(items[0], section, {
        controls: true, onExpand: () => Viewer.open(items, idx, section.kicker || section.title),
      });
      video.loop = items.length === 1 || reduceMotion;
      stage.append(media);

      const thumbs = el("ul", { class: "thumbs", role: "tablist", "aria-label": `${section.title}: choose a video`, style: `--n:${Math.min(items.length, 5)}` });
      const buttons = items.map((it, i) => {
        const b = el("button", { type: "button", class: "thumb", role: "tab", "aria-selected": i === 0 ? "true" : "false", "aria-label": label(it) }, [
          el("span", { class: "thumb-img" }, [lazyImg(it.poster), el("span", { class: "thumb-progress" })]),
          el("span", { class: "thumb-label", text: it.title }, it.tag ? [el("small", { text: it.tag })] : []),
        ]);
        b.addEventListener("click", () => select(i));
        thumbs.append(el("li", {}, b));
        return b;
      });

      function select(i) {
        idx = (i + items.length) % items.length;
        const it = items[idx];
        buttons.forEach((b, j) => { b.setAttribute("aria-selected", j === idx ? "true" : "false"); b.style.setProperty("--p", 0); });
        media.style.setProperty("--ar", `${it.width} / ${it.height}`);
        Posters.swap($(".poster", media), it.poster);
        video.setAttribute("aria-label", videoDescription(it, section));
        Player.setSource(video, it.src);
      }
      video.addEventListener("timeupdate", () => {
        if (video.duration) buttons[idx].style.setProperty("--p", (video.currentTime / video.duration).toFixed(3));
      });
      video.addEventListener("ended", () => { if (!video.loop) select(idx + 1); });
      select(0);
      body.append(stage);
      if (items.length > 1) body.append(thumbs);
    },

    // Pill tabs above one large player (for long, narrated sequences).
    tabs(section, body) {
      const items = visible(section.items);
      let idx = 0;
      const picker = el("div", { class: "picker", role: "tablist", "aria-label": `${section.title}: choose a scene` });
      const stage = el("div", { class: "stage" });
      const { media, video } = createMedia(items[0], section, {
        controls: true, onExpand: () => Viewer.open(items, idx, section.kicker || section.title),
      });
      stage.append(media);
      const pills = items.map((it, i) => {
        const b = el("button", { type: "button", class: "pick", role: "tab", "aria-selected": i === 0 ? "true" : "false" }, [
          lazyImg(it.poster), el("span", { text: label(it) }),
        ]);
        b.addEventListener("click", () => {
          idx = i;
          pills.forEach((p, j) => p.setAttribute("aria-selected", j === i ? "true" : "false"));
          media.style.setProperty("--ar", `${it.width} / ${it.height}`);
          Posters.swap($(".poster", media), it.poster);
          video.setAttribute("aria-label", videoDescription(it, section));
          Player.setSource(video, it.src);
        });
        picker.append(b);
        return b;
      });
      body.append(picker, stage);
    },

    // Items grouped by `group`: pill per group, grid of that group's videos.
    // Moves on to the next group once every video on screen has played through.
    groups(section, body) {
      const items = visible(section.items);
      const groups = [];
      for (const it of items) {
        let g = groups.find((x) => x.name === it.group);
        if (!g) groups.push((g = { name: it.group, items: [] }));
        g.items.push(it);
      }
      const picker = el("div", { class: "picker", role: "tablist", "aria-label": `${section.title}: choose a scene` });
      const gridWrap = el("div", { role: "tabpanel" });
      let current = [];
      let active = 0;
      const auto = groups.length > 1 && !reduceMotion;
      function advance(ev) {
        const states = current.map((v) => ({ v, st: Player.entries.get(v) }));
        if (!states.some(({ v }) => v === ev.target)) return; // video of a group that was already replaced
        // stay on this group while a video is paused by the visitor or a control in the grid has keyboard focus
        if (states.some(({ st }) => st.userPaused) || gridWrap.querySelector(":focus-visible")) {
          if (ev.target.ended) Player.update(ev.target); // keep looping meanwhile
          return;
        }
        const onScreen = states.filter(({ st }) => st.inView);
        if (onScreen.length && onScreen.every(({ v }) => v.ended)) show((active + 1) % groups.length);
      }
      function show(gi) {
        active = gi;
        current.forEach((v) => Player.unregister(v));
        const g = groups[gi];
        const grid = el("div", { class: "grid", style: `--cols:${section.columns || 2}` });
        g.items.forEach((it, i) => grid.append(createCard(it, section, g.items, i)));
        gridWrap.replaceChildren(grid);
        current = [...grid.querySelectorAll("video")];
        if (auto) current.forEach((v) => {
          v.loop = false;
          v.addEventListener("ended", advance);
          v.addEventListener("pause", advance); // a video scrolled out of view no longer holds the group
        });
        pills.forEach((p, j) => p.setAttribute("aria-selected", j === gi ? "true" : "false"));
      }
      const pills = groups.map((g, gi) => {
        const b = el("button", { type: "button", class: "pick", role: "tab", "aria-selected": "false" }, [
          lazyImg(g.items[0].poster),
          el("span", { text: g.name }),
        ]);
        b.addEventListener("click", () => show(gi));
        picker.append(b);
        return b;
      });
      body.append(picker, gridWrap);
      show(0);
    },

    // Text section for future content (abstract, method, BibTeX ...). `html` is trusted markup written by the site maintainers.
    prose(section, body) {
      body.append(el("div", { class: "prose", html: section.html || "" }));
    },
  };

  /* ------------------------------------------------------------------ *
   * Viewer (enlarged playback + fullscreen)
   * ------------------------------------------------------------------ */
  const Viewer = (() => {
    const dlg = $("#viewer");
    const video = $("#viewer-video");
    let list = [], idx = 0;

    function show(i) {
      idx = (i + list.length) % list.length;
      const it = list[idx];
      $("#viewer-title").textContent = label(it);
      video.poster = it.poster;
      video.src = it.src;
      video.setAttribute("aria-label", videoDescription(it));
      video.muted = true;
      video.play().catch(() => {});
      $("#viewer-count").textContent = list.length > 1 ? `${idx + 1} / ${list.length}` : "";
    }
    function open(items, i, kicker) {
      list = items; $("#viewer-kicker").textContent = kicker || "";
      dlg.classList.toggle("is-single", items.length < 2);
      Player.suspend(true);
      show(i);
      if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
    }
    function close() { if (dlg.open) dlg.close(); }
    function fullscreen() {
      if (document.fullscreenElement) return document.exitFullscreen();
      if (video.requestFullscreen) video.requestFullscreen().catch(() => {});
      else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
    }
    dlg.addEventListener("close", () => {
      video.pause(); video.removeAttribute("src"); video.load();
      Player.suspend(document.hidden);
    });
    dlg.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (btn) {
        const a = btn.dataset.action;
        if (a === "close") close(); else if (a === "prev") show(idx - 1); else if (a === "next") show(idx + 1); else if (a === "fullscreen") fullscreen();
      } else if (e.target === dlg) close(); // backdrop click
    });
    dlg.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight" && list.length > 1) { e.preventDefault(); show(idx + 1); }
      else if (e.key === "ArrowLeft" && list.length > 1) { e.preventDefault(); show(idx - 1); }
      else if (e.key === "f" || e.key === "F") fullscreen();
    });
    return { open, close, isOpen: () => dlg.open };
  })();

  /* ------------------------------------------------------------------ *
   * Page assembly
   * ------------------------------------------------------------------ */
  const revealObs = "IntersectionObserver" in window
    ? new IntersectionObserver((list) => list.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("is-in"); revealObs.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" })
    : null;
  const reveal = (node) => (revealObs && !reduceMotion ? revealObs.observe(node) : node.classList.add("is-in"));

  function renderSection(section, i) {
    const s = el("section", { class: `section is-${section.layout}` + (i % 2 === 0 ? " is-tinted" : ""), id: section.id, "aria-labelledby": `${section.id}-title` });
    const inner = el("div", { class: "section-inner" + (section.layout === "grid" && (section.columns || 3) >= 3 ? " is-wide" : "") });
    const head = el("header", { class: "section-head reveal" }, [
      section.kicker ? el("p", { class: "kicker", text: section.kicker }) : null,
      el("h2", { id: `${section.id}-title`, text: section.title }),
      section.description ? el("p", { class: "section-desc", text: section.description }) : null,
    ]);
    const body = el("div", { class: "section-body" });
    inner.append(head, body);
    s.append(inner);
    (Layouts[section.layout] || Layouts.grid)(section, body);
    reveal(head);
    return s;
  }

  function buildNav(sections) {
    const ul = $("#nav-links");
    ul.replaceChildren();
    const links = sections.filter((s) => s.nav).map((s) => {
      const a = el("a", { href: `#${s.id}`, text: s.nav });
      ul.append(el("li", {}, a));
      return [s.id, a];
    });
    const map = new Map(links);
    const obs = new IntersectionObserver((list) => {
      for (const e of list) if (e.isIntersecting) {
        map.forEach((a) => a.classList.remove("is-active"));
        const a = map.get(e.target.id);
        if (a) {
          a.classList.add("is-active");
          // keep the active link visible in the (horizontally scrollable) nav without scrolling the page
          const nav = ul.parentElement, nr = nav.getBoundingClientRect(), ar = a.getBoundingClientRect();
          if (ar.left < nr.left || ar.right > nr.right) nav.scrollBy({ left: ar.left - nr.left - 16, behavior: "smooth" });
        }
      }
    }, { rootMargin: "-45% 0px -50% 0px" });
    links.forEach(([id]) => { const n = document.getElementById(id); if (n) obs.observe(n); });
  }

  async function init() {
    const topbar = $("#topbar");
    const onScroll = () => topbar.classList.toggle("is-scrolled", window.scrollY > 8);
    window.addEventListener("scroll", onScroll, { passive: true }); onScroll();

    let manifest;
    try {
      const res = await fetch(MANIFEST_URL, { cache: "no-cache" }); // revalidate so manifest edits show up immediately
      if (!res.ok) throw new Error(res.status);
      manifest = await res.json();
    } catch (err) {
      $("#sections").append(el("p", { class: "noscript", text: "The video demonstrations could not be loaded. Please reload the page." }));
      return;
    }
    const sections = (manifest.sections || []).filter((s) => s.enabled !== false && (s.layout === "prose" || visible(s.items).length));
    const root = $("#sections");
    root.replaceChildren(...sections.map((s, i) => renderSection(s, i))); // replaces the crawlable copy from tools/prerender.py
    buildNav(sections);
    // sections are rendered after first paint, so honour a #section link once they exist
    if (location.hash) {
      const t = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (t) { t.scrollIntoView(); window.addEventListener("load", () => t.scrollIntoView(), { once: true }); }
    }
  }

  init();
})();
