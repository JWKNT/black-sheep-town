(() => {
  "use strict";

  const state = {
    index: null,
    glossary: null,
    progression: null,
    chapter: null,
    query: "",
    order: "vn",
  };

  const elements = {
    chapterPicker: document.querySelector("#glossary-chapter-picker"),
    chapterButton: document.querySelector("#glossary-chapter-button"),
    chapterValue: document.querySelector("#glossary-chapter-value"),
    chapterMenu: document.querySelector("#glossary-chapter-menu"),
    chapterOptions: document.querySelector("#glossary-chapter-options"),
    vnOrder: document.querySelector("#glossary-vn-order"),
    groupOrder: document.querySelector("#glossary-group-order"),
    search: document.querySelector("#glossary-search"),
    count: document.querySelector("#glossary-count"),
    list: document.querySelector("#glossary-list"),
    index: document.querySelector("#entry-index"),
    empty: document.querySelector("#glossary-empty"),
    template: document.querySelector("#glossary-entry-template"),
  };

  const number = new Intl.NumberFormat("en-US");

  async function fetchJson(path) {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`Could not load ${path}`);
    return response.json();
  }

  function chapterPosition(slug) {
    return state.index.chapters.findIndex((chapter) => chapter.slug === slug);
  }

  function currentChapterOrder() {
    if (state.order === "group") return state.index.chapters;
    const bySlug = new Map(state.index.chapters.map((chapter) => [chapter.slug, chapter]));
    const ordered = state.progression.vnOrder.map((slug) => bySlug.get(slug)).filter(Boolean);
    const included = new Set(ordered.map((chapter) => chapter.slug));
    return ordered.concat(state.index.chapters.filter((chapter) => !included.has(chapter.slug)));
  }

  function completedChapters(chapterSlug) {
    const completed = new Set();
    const visit = (slug) => {
      const normalized = String(slug || "").toUpperCase();
      if (!normalized || completed.has(normalized)) return;
      completed.add(normalized);
      for (const required of state.progression.chapters[normalized] || []) visit(required);
    };
    visit(chapterSlug);
    return completed;
  }

  function recordIsUnlocked(record) {
    const completed = completedChapters(state.chapter);
    const results = record.requires.map((slug) => completed.has(slug.toUpperCase()));
    return record.requireAll ? results.every(Boolean) : results.some(Boolean);
  }

  function activeEntry(group) {
    const record = [...group.records]
      .filter(recordIsUnlocked)
      .sort((a, b) => b.priority - a.priority)[0];
    return record ? { ...group, record } : null;
  }

  function unlockedEntries() {
    return state.glossary.groups.map(activeEntry).filter(Boolean);
  }

  function matches(entry) {
    const query = state.query.trim().toLocaleLowerCase();
    if (!query) return true;
    return [
      entry.id,
      entry.enTitle,
      entry.record.jpTitle,
      entry.record.pronunciation,
      entry.record.jpDescription,
      entry.record.enDescription,
    ].some((value) => String(value || "").toLocaleLowerCase().includes(query));
  }

  function makeEntry(entry) {
    const article = elements.template.content.firstElementChild.cloneNode(true);
    article.id = `tip-${entry.id}`;
    article.querySelector(".glossary-en-title").textContent = entry.enTitle;
    article.querySelector(".glossary-jp-title").textContent = entry.record.jpTitle;
    article.querySelector(".glossary-reading").textContent = entry.record.pronunciation
      ? entry.record.pronunciation
      : "";
    article.querySelector(".glossary-jp-description").textContent = entry.record.jpDescription;
    article.querySelector(".glossary-en-description").textContent = entry.record.enDescription;
    return article;
  }

  function entryLink(entry) {
    const link = document.createElement("a");
    link.href = `#tip-${encodeURIComponent(entry.id)}`;
    link.textContent = entry.enTitle;
    if (entry.record.jpTitle !== entry.enTitle) {
      const source = document.createElement("span");
      source.lang = "ja";
      source.textContent = entry.record.jpTitle;
      link.append(source);
    }
    return link;
  }

  // The list and index have the same order, including after a progress change.
  let currentLink;
  let pending = false;
  function trackEntry() {
    if (pending || elements.index.hidden) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      const index = elements.index;
      if (!index.clientHeight) return;
      const entries = elements.list.children;
      const edge = index.getBoundingClientRect().top + 20;
      let low = 0, high = entries.length;
      while (low < high) {
        const mid = Math.floor((low + high) / 2);
        if (entries[mid].getBoundingClientRect().top <= edge) low = mid + 1;
        else high = mid;
      }
      // Short final definitions cannot all reach the top of the viewport.
      const atEnd = window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      const target = atEnd && fragmentTarget();
      const last = target && target.getBoundingClientRect().top >= edge - 24
        ? [...entries].indexOf(target) : entries.length - 1;
      const item = index.children[atEnd ? Math.max(0, last) : Math.max(0, low - 1)];
      if (!item || item === currentLink) return;
      currentLink?.removeAttribute("aria-current");
      currentLink = item;
      item.setAttribute("aria-current", "location");
      if (index.contains(document.activeElement)) return;
      const { offsetTop: top, offsetHeight: height } = item;
      if (top < index.scrollTop || top + height > index.scrollTop + index.clientHeight) {
        index.scrollTop = top - index.clientHeight / 3;
      }
    });
  }

  function fragmentTarget() {
    if (!window.location.hash) return null;
    try {
      return document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
    } catch {
      // A malformed percent escape is an unknown address, not a loading failure.
      return null;
    }
  }

  function updateUrl(reset = false) {
    const url = new URL(window.location.href);
    if (reset) url.hash = "";
    url.searchParams.set("chapter", state.chapter);
    if (state.query) url.searchParams.set("q", state.query);
    else url.searchParams.delete("q");
    if (state.order === "group") url.searchParams.set("order", "group");
    else url.searchParams.delete("order");
    history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }

  function render({ reset = false } = {}) {
    const unlocked = unlockedEntries();
    const visible = unlocked.filter(matches);
    const fragment = document.createDocumentFragment();
    const links = document.createDocumentFragment();
    for (const entry of visible) {
      fragment.append(makeEntry(entry));
      links.append(entryLink(entry));
    }
    elements.index.replaceChildren(links);
    elements.index.hidden = visible.length < 2;
    currentLink = null;
    trackEntry();
    elements.list.replaceChildren(fragment);
    elements.list.hidden = visible.length === 0;
    elements.empty.hidden = visible.length !== 0;
    elements.count.textContent = `${number.format(visible.length)} of ${number.format(unlocked.length)} unlocked entries`;
    updateChapterPicker();
    updateUrl(reset);
    if (reset && elements.list.parentElement.getBoundingClientRect().top < 0) {
      elements.list.parentElement.scrollIntoView({ behavior: "instant" });
    } else if (window.location.hash) {
      requestAnimationFrame(() => fragmentTarget()?.scrollIntoView());
    }
  }

  function chapterOptions() {
    return [...elements.chapterOptions.querySelectorAll(".chapter-menu-option")];
  }

  function updateChapterPicker() {
    const chapter = state.index.chapters.find((candidate) => candidate.slug === state.chapter);
    elements.chapterValue.textContent = chapter.title;
    chapterOptions().forEach((option) => {
      option.setAttribute("aria-selected", String(option.dataset.slug === state.chapter));
    });
    elements.vnOrder.setAttribute("aria-pressed", String(state.order === "vn"));
    elements.groupOrder.setAttribute("aria-pressed", String(state.order === "group"));
  }

  function closeChapterMenu({ restoreFocus = false } = {}) {
    elements.chapterMenu.hidden = true;
    elements.chapterButton.setAttribute("aria-expanded", "false");
    if (restoreFocus) elements.chapterButton.focus();
  }

  function openChapterMenu({ focus = true } = {}) {
    elements.chapterMenu.hidden = false;
    elements.chapterButton.setAttribute("aria-expanded", "true");
    if (focus) {
      const options = chapterOptions();
      (options.find((option) => option.dataset.slug === state.chapter) || options[0])?.focus();
    }
  }

  function makeChapterGroup(label, chapters, id) {
    const group = document.createElement("section");
    group.className = "chapter-menu-group";
    group.setAttribute("role", "group");
    const heading = document.createElement("h3");
    heading.className = "chapter-menu-heading";
    heading.id = id;
    heading.textContent = label;
    group.setAttribute("aria-labelledby", id);
    group.append(heading);
    for (const chapter of chapters) {
      const option = document.createElement("button");
      option.className = "chapter-menu-option";
      option.type = "button";
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", String(chapter.slug === state.chapter));
      option.dataset.slug = chapter.slug;
      option.textContent = chapter.title;
      group.append(option);
    }
    return group;
  }

  function populateChapters() {
    const fragment = document.createDocumentFragment();
    if (state.order === "vn") {
      const chapters = currentChapterOrder();
      const groupSize = Math.ceil(chapters.length / 3);
      for (let start = 0; start < chapters.length; start += groupSize) {
        const end = Math.min(start + groupSize, chapters.length);
        fragment.append(makeChapterGroup(
          `VN order · ${start + 1}–${end}`,
          chapters.slice(start, end),
          `glossary-vn-${start + 1}`,
        ));
      }
      elements.chapterOptions.replaceChildren(fragment);
      updateChapterPicker();
      return;
    }

    const groups = new Map();
    for (const chapter of state.index.chapters) {
      if (!groups.has(chapter.part)) groups.set(chapter.part, []);
      groups.get(chapter.part).push(chapter);
    }
    for (const [part, chapters] of groups) {
      fragment.append(makeChapterGroup(`Part ${part}`, chapters, `glossary-part-${part}`));
    }
    elements.chapterOptions.replaceChildren(fragment);
    updateChapterPicker();
  }

  function setChapterOrder(order) {
    state.order = order;
    populateChapters();
    updateUrl();
  }

  function bindEvents() {
    window.addEventListener("scroll", trackEntry, { passive: true });
    window.addEventListener("resize", trackEntry);
    window.addEventListener("hashchange", trackEntry);
    elements.chapterButton.addEventListener("click", () => {
      if (elements.chapterMenu.hidden) openChapterMenu();
      else closeChapterMenu();
    });
    elements.chapterButton.addEventListener("keydown", (event) => {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key) && elements.chapterMenu.hidden) {
        event.preventDefault();
        openChapterMenu();
      }
    });
    elements.chapterOptions.addEventListener("click", (event) => {
      const option = event.target.closest(".chapter-menu-option");
      if (!option) return;
      state.chapter = option.dataset.slug;
      closeChapterMenu({ restoreFocus: true });
      render({ reset: true });
    });
    elements.chapterOptions.addEventListener("keydown", (event) => {
      const options = chapterOptions();
      const position = options.indexOf(document.activeElement);
      if (event.key === "Escape") {
        event.preventDefault();
        closeChapterMenu({ restoreFocus: true });
      } else if (["ArrowDown", "ArrowRight"].includes(event.key)) {
        event.preventDefault();
        options[(position + 1) % options.length]?.focus();
      } else if (["ArrowUp", "ArrowLeft"].includes(event.key)) {
        event.preventDefault();
        options[(position - 1 + options.length) % options.length]?.focus();
      } else if (event.key === "Home") {
        event.preventDefault();
        options[0]?.focus();
      } else if (event.key === "End") {
        event.preventDefault();
        options.at(-1)?.focus();
      }
    });
    document.addEventListener("click", (event) => {
      if (!elements.chapterPicker.contains(event.target)) closeChapterMenu();
    });
    elements.vnOrder.addEventListener("click", () => setChapterOrder("vn"));
    elements.groupOrder.addEventListener("click", () => setChapterOrder("group"));
    let debounce;
    elements.search.addEventListener("input", () => {
      clearTimeout(debounce);
      state.query = elements.search.value;
      debounce = setTimeout(() => render({ reset: true }), 120);
    });
  }

  async function init() {
    const params = new URLSearchParams(window.location.search);
    elements.search.value = params.get("q") || "";
    try {
      [state.index, state.glossary, state.progression] = await Promise.all([
        fetchJson(`data/index.json?v=${Date.now()}`),
        fetchJson(`data/glossary.json?v=${Date.now()}`),
        fetchJson(`data/scenario-progression.json?v=${Date.now()}`),
      ]);
      const requested = params.get("chapter");
      state.order = params.get("order") === "group" ? "group" : "vn";
      state.chapter = chapterPosition(requested) >= 0
        ? requested
        : currentChapterOrder().at(-1).slug;
      state.query = elements.search.value;
      elements.search.value = state.query;
      populateChapters();
      bindEvents();
      render();
    } catch (error) {
      elements.count.textContent = "Glossary unavailable";
      elements.empty.hidden = false;
      elements.empty.querySelector("h2").textContent = "The glossary could not be loaded";
      elements.empty.querySelector("p").textContent = "Refresh the page to try again.";
      console.error(error);
    }
  }

  init();
})();
