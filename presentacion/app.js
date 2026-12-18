/* ============================================================
   JS Sandbox Escape — motor de la presentación
   Navegación por diapositivas + resaltado de sintaxis + índice
   ============================================================ */

(function () {
  "use strict";

  const deck = document.getElementById("deck");
  const slides = Array.from(deck.querySelectorAll(".slide"));
  const progress = document.getElementById("progress");
  const counterNow = document.getElementById("counterNow");
  const counterTotal = document.getElementById("counterTotal");
  const sectionLabel = document.getElementById("sectionLabel");
  const sectionChip = document.getElementById("sectionChip");
  const drawer = document.getElementById("drawer");
  const scrim = document.getElementById("scrim");
  const tocBody = document.getElementById("tocBody");

  let idx = 0;
  let drawerOpen = false;

  counterTotal.textContent = String(slides.length);

  /* ---------- Entrada escalonada ---------- */

  slides.forEach((slide) => {
    slide.querySelectorAll(".reveal").forEach((el, i) => {
      el.style.setProperty("--i", String(Math.min(i, 14)));
    });
  });

  /* ---------- Navegación ---------- */

  function update() {
    const cur = slides[idx];
    progress.style.width = ((idx + 1) / slides.length) * 100 + "%";
    counterNow.textContent = String(idx + 1);
    sectionLabel.textContent = cur.dataset.sectitle || "";
    sectionChip.textContent = cur.dataset.sectitle || "";
    document.getElementById("btnPrev").disabled = idx === 0;
    document.getElementById("btnNext").disabled = idx === slides.length - 1;
    document.querySelectorAll(".toc-item").forEach((el) => {
      el.classList.toggle("active", Number(el.dataset.i) === idx);
    });
  }

  function go(n) {
    n = Math.max(0, Math.min(slides.length - 1, n));
    if (n === idx && slides[idx].classList.contains("is-active")) return;

    const prev = slides[idx];
    deck.dataset.dir = n > idx ? "next" : "prev";

    if (prev && prev !== slides[n]) {
      clearTimeout(prev._outTimer);
      prev.classList.remove("is-active");
      prev.classList.add("is-out");
      prev._outTimer = setTimeout(() => prev.classList.remove("is-out"), 460);
    }

    idx = n;
    const cur = slides[idx];
    clearTimeout(cur._outTimer);
    cur.classList.remove("is-out");
    cur.classList.add("is-active");

    const inner = cur.querySelector(".slide-inner");
    if (inner) inner.scrollTop = 0;

    update();
  }

  function activeInner() {
    return slides[idx].querySelector(".slide-inner");
  }

  function canScroll(dir) {
    const inner = activeInner();
    if (!inner) return false;
    if (dir > 0) {
      return inner.scrollTop + inner.clientHeight < inner.scrollHeight - 4;
    }
    return inner.scrollTop > 4;
  }

  /* ---------- Teclado ---------- */

  document.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;

    if (drawerOpen) {
      if (e.key === "Escape" || e.key === "t" || e.key === "T") {
        e.preventDefault();
        closeDrawer();
      }
      return;
    }

    switch (e.key) {
      case "ArrowRight":
      case "PageDown":
        e.preventDefault();
        go(idx + 1);
        break;
      case "ArrowLeft":
      case "PageUp":
        e.preventDefault();
        go(idx - 1);
        break;
      case "ArrowDown":
        e.preventDefault();
        if (canScroll(1)) activeInner().scrollBy({ top: 260, behavior: "smooth" });
        else go(idx + 1);
        break;
      case "ArrowUp":
        e.preventDefault();
        if (canScroll(-1)) activeInner().scrollBy({ top: -260, behavior: "smooth" });
        else go(idx - 1);
        break;
      case " ":
        e.preventDefault();
        go(e.shiftKey ? idx - 1 : idx + 1);
        break;
      case "Home":
        e.preventDefault();
        go(0);
        break;
      case "End":
        e.preventDefault();
        go(slides.length - 1);
        break;
      case "t":
      case "T":
        e.preventDefault();
        openDrawer();
        break;
      case "f":
      case "F":
        e.preventDefault();
        toggleFullscreen();
        break;
    }
  });

  /* ---------- Botones ---------- */

  document.getElementById("btnPrev").addEventListener("click", () => go(idx - 1));
  document.getElementById("btnNext").addEventListener("click", () => go(idx + 1));
  document.getElementById("btnToc").addEventListener("click", () =>
    drawerOpen ? closeDrawer() : openDrawer()
  );
  document.getElementById("btnCloseToc").addEventListener("click", closeDrawer);
  scrim.addEventListener("click", closeDrawer);
  document.getElementById("btnFull").addEventListener("click", toggleFullscreen);

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  }

  /* ---------- Índice lateral ---------- */

  function openDrawer() {
    drawerOpen = true;
    drawer.classList.add("open");
    scrim.classList.add("open");
    update();
  }

  function closeDrawer() {
    drawerOpen = false;
    drawer.classList.remove("open");
    scrim.classList.remove("open");
  }

  // Construye el índice agrupando por sección
  const sections = [];
  slides.forEach((slide, i) => {
    const sec = slide.dataset.section;
    const last = sections[sections.length - 1];
    if (!last || last.sec !== sec) {
      sections.push({ sec, title: slide.dataset.sectitle || sec, items: [] });
    }
    sections[sections.length - 1].items.push({ i, title: slide.dataset.title || "" });
  });

  sections.forEach((s) => {
    const h = document.createElement("div");
    h.className = "sec-title";
    h.textContent = s.title;
    tocBody.appendChild(h);

    s.items.forEach((it) => {
      const b = document.createElement("button");
      b.className = "toc-item";
      b.dataset.i = String(it.i);
      b.innerHTML =
        '<span class="idx">' +
        String(it.i + 1).padStart(2, "0") +
        "</span><span>" +
        escapeHtml(it.title) +
        "</span>";
      b.addEventListener("click", () => {
        go(it.i);
        closeDrawer();
      });
      tocBody.appendChild(b);
    });
  });

  /* ---------- Agenda: conteos por sección + salto ---------- */

  document.querySelectorAll("#agenda .agenda-card").forEach((card) => {
    const sec = card.dataset.gotoSection;
    const count = slides.filter((s) => s.dataset.section === sec).length;
    const span = card.querySelector(".count");
    if (span) span.textContent = count + (count === 1 ? " diapositiva" : " diapositivas");
  });

  document.querySelectorAll("[data-goto-section]").forEach((el) => {
    el.addEventListener("click", () => {
      const sec = el.dataset.gotoSection;
      const i = slides.findIndex((s) => s.dataset.section === sec);
      if (i >= 0) go(i);
    });
  });

  document.querySelectorAll("[data-open-toc]").forEach((el) => {
    el.addEventListener("click", openDrawer);
  });

  /* ---------- Táctil ---------- */

  let touchX = 0;
  let touchY = 0;

  deck.addEventListener(
    "touchstart",
    (e) => {
      const t = e.changedTouches[0];
      touchX = t.clientX;
      touchY = t.clientY;
    },
    { passive: true }
  );

  deck.addEventListener(
    "touchend",
    (e) => {
      if (drawerOpen) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - touchX;
      const dy = t.clientY - touchY;
      if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        go(dx < 0 ? idx + 1 : idx - 1);
      }
    },
    { passive: true }
  );

  /* ============================================================
     Resaltado de sintaxis (ligero, sin dependencias)
     ============================================================ */

  const KW =
    "const|let|var|function|return|if|else|for|while|do|new|typeof|instanceof|" +
    "class|extends|super|this|try|catch|finally|throw|switch|case|break|" +
    "continue|default|in|of|delete|void|yield|async|await|static|import|" +
    "export|from|as|null|undefined|true|false|require|console|process";

  const RE = {
    js: new RegExp(
      "(?<c>//[^\\n]*|/\\*[\\s\\S]*?\\*/)" +
        "|(?<s>'(?:\\\\.|[^'\\\\])*'|\"(?:\\\\.|[^\"\\\\])*\"|`(?:\\\\.|[^`\\\\])*`)" +
        "|(?<k>\\b(?:" + KW + ")\\b)" +
        "|(?<n>\\b\\d+(?:\\.\\d+)?\\b)",
      "g"
    ),
    bash: new RegExp(
      "(?<c>#[^\\n]*)" +
        "|(?<s>'(?:\\\\.|[^'\\\\])*'|\"(?:\\\\.|[^\"\\\\])*\")" +
        "|(?<k>\\b(?:const|var|let|require|function|return|new|typeof|try|catch|throw|echo|sudo|docker|git|cd|npm)\\b)" +
        "|(?<n>\\b\\d+\\b)",
      "g"
    ),
    json: new RegExp(
      "(?<s>'(?:\\\\.|[^'\\\\])*'|\"(?:\\\\.|[^\"\\\\])*\")" +
        "|(?<k>\\b(?:true|false|null)\\b)" +
        "|(?<n>\\b\\d+(?:\\.\\d+)?\\b)",
      "g"
    ),
    text: null
  };

  function escapeHtml(s) {
    return s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function highlight(src, lang) {
    const re = RE[lang];
    if (!re) return escapeHtml(src);
    re.lastIndex = 0;
    let out = "";
    let last = 0;
    let m;
    while ((m = re.exec(src)) !== null) {
      if (m[0] === "") {
        re.lastIndex++;
        continue;
      }
      out += escapeHtml(src.slice(last, m.index));
      const g = m.groups || {};
      const cls = g.c ? "c" : g.s ? "s" : g.k ? "k" : "n";
      out += '<span class="tok-' + cls + '">' + escapeHtml(m[0]) + "</span>";
      last = re.lastIndex;
    }
    out += escapeHtml(src.slice(last));
    return out;
  }

  document.querySelectorAll("pre code").forEach((code) => {
    const pre = code.closest("pre");
    const lang = (pre && pre.dataset.hl) || "js";
    code.innerHTML = highlight(code.textContent, lang);
  });

  /* ---------- Arranque ---------- */

  slides[0].classList.add("is-active");
  update();
})();
