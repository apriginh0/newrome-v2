(function () {
  "use strict";

  const sections = window.NEWROME_DOCS_SECTIONS || [];
  const faqs = window.NEWROME_DOCS_FAQS || [];

  const sectionsContainer = document.getElementById("sections-container");
  const tocList = document.getElementById("toc-list");
  const faqContainer = document.getElementById("faq-container");
  const faqSection = document.getElementById("faq");
  const searchInput = document.getElementById("doc-search");
  const searchStatus = document.getElementById("search-status");
  const searchStatusText = document.getElementById("search-status-text");
  const clearSearchBtn = document.getElementById("clear-search-btn");
  const themeToggle = document.getElementById("theme-toggle");
  const printBtn = document.getElementById("print-btn");
  const toggleAllFaqBtn = document.getElementById("toggle-all-faq");
  const sidebar = document.getElementById("sidebar");
  const sidebarBackdrop = document.getElementById("sidebar-backdrop");
  const mobileMenuBtn = document.getElementById("mobile-menu-btn");
  const closeSidebarBtn = document.getElementById("close-sidebar-btn");
  const rolePills = Array.from(document.querySelectorAll(".role-pill"));

  let activeRole = "all";
  let searchQuery = "";
  let allFaqsOpen = false;

  // 1. Theme setup (respects saved choice or OS preference)
  const THEME_KEY = "newrome_docs_theme";
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
  }
  const savedTheme = (function () {
    try {
      return localStorage.getItem(THEME_KEY);
    } catch {
      return null;
    }
  })();
  const prefersDark =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(savedTheme || (prefersDark ? "dark" : "light"));

  if (themeToggle) {
    themeToggle.addEventListener("click", function () {
      const current = document.documentElement.getAttribute("data-theme");
      const next = current === "dark" ? "light" : "dark";
      applyTheme(next);
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {
        // ignore storage restrictions on strict browsers
      }
    });
  }

  if (printBtn) {
    printBtn.addEventListener("click", function () {
      window.print();
    });
  }

  // 2. Render Sections & Sidebar ToC
  function renderSections() {
    if (!sectionsContainer || !tocList) return;
    sectionsContainer.innerHTML = "";
    tocList.innerHTML = "";

    sections.forEach(function (sec) {
      const article = document.createElement("section");
      article.id = sec.id;
      article.className = "doc-section";
      article.setAttribute("data-roles", (sec.roles || ["all"]).join(","));

      const kicker = document.createElement("span");
      kicker.className = "section-kicker";
      kicker.textContent = sec.kicker;
      article.appendChild(kicker);

      const h2 = document.createElement("h2");
      h2.textContent = sec.title;
      article.appendChild(h2);

      if (Array.isArray(sec.badges) && sec.badges.length > 0) {
        const badgeRow = document.createElement("div");
        badgeRow.className = "section-badges";
        sec.badges.forEach(function (b) {
          const span = document.createElement("span");
          span.className = "badge";
          span.textContent = b;
          badgeRow.appendChild(span);
        });
        article.appendChild(badgeRow);
      }

      if (sec.intro) {
        const intro = document.createElement("p");
        intro.className = "section-intro";
        intro.textContent = sec.intro;
        article.appendChild(intro);
      }

      const body = document.createElement("div");
      body.className = "section-body";
      body.innerHTML = sec.html;
      article.appendChild(body);

      sectionsContainer.appendChild(article);

      const li = document.createElement("li");
      li.setAttribute("data-target-id", sec.id);
      const a = document.createElement("a");
      a.href = "#" + sec.id;
      a.className = "toc-link";
      a.textContent = sec.tocTitle;
      a.addEventListener("click", closeMobileSidebar);
      li.appendChild(a);
      tocList.appendChild(li);
    });

    // Append FAQ ToC item
    const faqLi = document.createElement("li");
    faqLi.setAttribute("data-target-id", "faq");
    const faqA = document.createElement("a");
    faqA.href = "#faq";
    faqA.className = "toc-link";
    faqA.textContent = "11. Perguntas Frequentes (FAQ)";
    faqA.addEventListener("click", closeMobileSidebar);
    faqLi.appendChild(faqA);
    tocList.appendChild(faqLi);

    attachCopyButtons();
  }

  // 3. Render FAQs
  function renderFaqs() {
    if (!faqContainer) return;
    faqContainer.innerHTML = "";
    faqs.forEach(function (item) {
      const details = document.createElement("details");
      details.className = "faq-item";

      const summary = document.createElement("summary");
      summary.textContent = item.q;

      const answer = document.createElement("div");
      answer.className = "faq-answer";
      answer.textContent = item.a;

      details.appendChild(summary);
      details.appendChild(answer);
      faqContainer.appendChild(details);
    });
  }

  function attachCopyButtons() {
    const pres = document.querySelectorAll("pre");
    pres.forEach(function (pre) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "copy-code-btn";
      btn.textContent = "Copiar";
      btn.addEventListener("click", function () {
        const text = pre.innerText.replace(/Copiar$|Copiado!$/, "").trim();
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            btn.textContent = "Copiado!";
            window.setTimeout(function () {
              btn.textContent = "Copiar";
            }, 1500);
          });
        }
      });
      pre.appendChild(btn);
    });
  }

  // 4. Filtering by Role & Search Query
  function normalizeText(str) {
    return (str || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  function applyFilters() {
    const q = normalizeText(searchQuery.trim());
    let visibleSections = 0;
    let visibleFaqs = 0;

    const sectionEls = Array.from(document.querySelectorAll("#sections-container .doc-section"));
    sectionEls.forEach(function (el) {
      const roles = (el.getAttribute("data-roles") || "all").split(",");
      const roleMatch = activeRole === "all" || roles.indexOf(activeRole) !== -1;
      const textMatch = !q || normalizeText(el.textContent).indexOf(q) !== -1;
      const show = roleMatch && textMatch;
      el.hidden = !show;
      if (show) visibleSections += 1;

      const tocItem = tocList ? tocList.querySelector('[data-target-id="' + el.id + '"]') : null;
      if (tocItem) tocItem.hidden = !show;
    });

    const faqItems = Array.from(document.querySelectorAll(".faq-item"));
    faqItems.forEach(function (item) {
      const match = !q || normalizeText(item.textContent).indexOf(q) !== -1;
      item.hidden = !match;
      if (q && match) item.open = true;
      if (match) visibleFaqs += 1;
    });

    if (faqSection) {
      faqSection.hidden = visibleFaqs === 0;
      const faqToc = tocList ? tocList.querySelector('[data-target-id="faq"]') : null;
      if (faqToc) faqToc.hidden = visibleFaqs === 0;
    }

    if (searchStatus && searchStatusText) {
      if (q || activeRole !== "all") {
        searchStatus.hidden = false;
        searchStatusText.textContent =
          "Exibindo " +
          visibleSections +
          " capítulo(s) e " +
          visibleFaqs +
          " pergunta(s) do FAQ" +
          (q ? ' para "' + searchQuery.trim() + '"' : "");
      } else {
        searchStatus.hidden = true;
      }
    }
  }

  rolePills.forEach(function (pill) {
    pill.addEventListener("click", function () {
      activeRole = pill.getAttribute("data-role") || "all";
      rolePills.forEach(function (p) {
        p.classList.toggle("active", p === pill);
      });
      applyFilters();
    });
  });

  if (searchInput) {
    searchInput.addEventListener("input", function (e) {
      searchQuery = e.target.value || "";
      applyFilters();
    });
  }

  if (clearSearchBtn) {
    clearSearchBtn.addEventListener("click", function () {
      searchQuery = "";
      activeRole = "all";
      if (searchInput) searchInput.value = "";
      rolePills.forEach(function (p) {
        p.classList.toggle("active", p.getAttribute("data-role") === "all");
      });
      applyFilters();
    });
  }

  // Shortcut "/" to focus search
  document.addEventListener("keydown", function (e) {
    if (
      e.key === "/" &&
      document.activeElement !== searchInput &&
      document.activeElement &&
      document.activeElement.tagName !== "INPUT" &&
      document.activeElement.tagName !== "TEXTAREA"
    ) {
      e.preventDefault();
      if (searchInput) searchInput.focus();
    }
  });

  if (toggleAllFaqBtn) {
    toggleAllFaqBtn.addEventListener("click", function () {
      allFaqsOpen = !allFaqsOpen;
      document.querySelectorAll(".faq-item").forEach(function (d) {
        if (!d.hidden) d.open = allFaqsOpen;
      });
      toggleAllFaqBtn.textContent = allFaqsOpen ? "Recolher todas" : "Expandir todas";
    });
  }

  // 5. Mobile sidebar drawer & Scroll-spy
  function openMobileSidebar() {
    if (!sidebar || !sidebarBackdrop) return;
    sidebar.classList.add("open");
    sidebarBackdrop.hidden = false;
    if (mobileMenuBtn) mobileMenuBtn.setAttribute("aria-expanded", "true");
  }

  function closeMobileSidebar() {
    if (!sidebar || !sidebarBackdrop) return;
    sidebar.classList.remove("open");
    sidebarBackdrop.hidden = true;
    if (mobileMenuBtn) mobileMenuBtn.setAttribute("aria-expanded", "false");
  }

  if (mobileMenuBtn) mobileMenuBtn.addEventListener("click", openMobileSidebar);
  if (closeSidebarBtn) closeSidebarBtn.addEventListener("click", closeMobileSidebar);
  if (sidebarBackdrop) sidebarBackdrop.addEventListener("click", closeMobileSidebar);

  function setupScrollSpy() {
    if (typeof IntersectionObserver !== "function" || !tocList) return;
    const linksById = {};
    tocList.querySelectorAll("li[data-target-id]").forEach(function (li) {
      const id = li.getAttribute("data-target-id");
      const link = li.querySelector("a");
      if (id && link) linksById[id] = link;
    });

    const observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            Object.keys(linksById).forEach(function (k) {
              linksById[k].classList.toggle("active", k === entry.target.id);
            });
          }
        });
      },
      { rootMargin: "-15% 0px -72% 0px" },
    );

    document.querySelectorAll(".doc-section").forEach(function (sec) {
      observer.observe(sec);
    });
  }

  renderSections();
  renderFaqs();
  setupScrollSpy();
})();
