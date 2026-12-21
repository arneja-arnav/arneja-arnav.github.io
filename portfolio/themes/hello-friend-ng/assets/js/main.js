/**
 * Theme toggle, in-place definitions, and section tracking for the left rail.
 * The initial theme is set by a small inline script in <head> (no flash).
 */
(function () {
  var root = document.documentElement;

  /* Theme */
  var buttons = document.querySelectorAll("[data-theme-toggle]");
  function sync() {
    var dark = root.getAttribute("data-theme") === "dark";
    buttons.forEach(function (b) { b.setAttribute("aria-pressed", dark ? "true" : "false"); });
  }
  function saved() {
    try { return localStorage.getItem("theme"); } catch (e) { return null; }
  }
  buttons.forEach(function (b) {
    b.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      try { localStorage.setItem("theme", next); } catch (e) {}
      sync();
    });
  });
  if (window.matchMedia) {
    var mq = matchMedia("(prefers-color-scheme: dark)");
    var follow = function () {
      var s = saved();
      if (s !== "dark" && s !== "light") {
        root.setAttribute("data-theme", mq.matches ? "dark" : "light");
        sync();
      }
    };
    if (mq.addEventListener) { mq.addEventListener("change", follow); }
  }
  sync();

  /* Definitions: each .term span becomes a button that shows or hides its note.
     Without JavaScript the span stays a highlight and the note stays visible. */
  document.querySelectorAll(".term[data-note]").forEach(function (span) {
    var note = document.getElementById(span.getAttribute("data-note"));
    if (!note) { return; }
    var b = document.createElement("button");
    b.type = "button";
    b.className = span.className;
    b.setAttribute("aria-expanded", "false");
    b.setAttribute("aria-controls", note.id);
    while (span.firstChild) { b.appendChild(span.firstChild); }
    span.parentNode.replaceChild(b, span);
    note.hidden = true;
    b.addEventListener("click", function () {
      var open = b.getAttribute("aria-expanded") === "true";
      b.setAttribute("aria-expanded", open ? "false" : "true");
      note.hidden = open;
    });
  });

  /* Rail: mark the section in view */
  var links = [].slice.call(document.querySelectorAll("[data-spy]"));
  var secs = [].slice.call(document.querySelectorAll("[data-spy-section]"));
  if (links.length && secs.length) {
    var current = null;
    var set = function (id) {
      if (id === current) { return; }
      current = id;
      links.forEach(function (a) {
        a.setAttribute("aria-current", a.getAttribute("href") === "#" + id ? "true" : "false");
      });
    };
    var pick = function () {
      var doc = document.documentElement;
      if (window.innerHeight + window.scrollY >= doc.scrollHeight - 2) {
        set(secs[secs.length - 1].id);
        return;
      }
      var line = window.innerHeight * 0.35, id = secs[0].id;
      secs.forEach(function (s) { if (s.getBoundingClientRect().top <= line) { id = s.id; } });
      set(id);
    };
    var ticking = false;
    window.addEventListener("scroll", function () {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(function () { ticking = false; pick(); });
      }
    }, { passive: true });
    window.addEventListener("resize", pick);
    pick();
  }
})();
