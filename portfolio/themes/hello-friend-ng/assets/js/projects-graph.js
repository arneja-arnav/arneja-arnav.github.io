/**
 * Projects graph. Hugo writes the projects and their shared tags as JSON; this
 * draws them. Wide: nodes on an ellipse. Narrow: a list with arcs at the side.
 */
(function () {
  var fig = document.querySelector(".graph");
  var source = document.getElementById("graph-data");
  if (!fig || !source) { return; }

  var data = JSON.parse(source.textContent);
  var P = data.nodes, E = data.edges, count = P.length;
  var field = fig.querySelector(".graph__field");
  var panel = fig.querySelector(".graph__panel");
  var NS = "http://www.w3.org/2000/svg";

  var picked = null, hover = null, focus = null, shownPanel;
  var narrow = null, width = 0, order = [], pos = [];

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (text !== undefined) { e.textContent = text; }
    return e;
  }

  function shares(i) {
    return E.filter(function (e) { return e.a === i || e.b === i; })
      .map(function (e) { return { other: e.a === i ? e.b : e.a, tags: e.tags }; })
      .sort(function (x, y) { return y.tags.length - x.tags.length || x.other - y.other; });
  }

  /* Order the nodes so linked projects sit near each other: swap pairs while
     that shortens the total (shared tags x distance). Same input, same result. */
  function arrange(ring) {
    var at = P.map(function (p, i) { return i; });
    function cost() {
      var slot = [];
      at.forEach(function (n, s) { slot[n] = s; });
      return E.reduce(function (sum, e) {
        var d = Math.abs(slot[e.a] - slot[e.b]);
        return sum + e.tags.length * (ring ? Math.min(d, count - d) : d);
      }, 0);
    }
    var best = cost(), better = true;
    while (better) {
      better = false;
      for (var i = 0; i < count; i++) {
        for (var j = i + 1; j < count; j++) {
          var t = at[i]; at[i] = at[j]; at[j] = t;
          var c = cost();
          if (c < best) { best = c; better = true; }
          else { at[j] = at[i]; at[i] = t; }
        }
      }
    }
    return at;
  }

  /* Build once; layout only moves things, so selection and focus survive. */
  var svg = document.createElementNS(NS, "svg");
  svg.setAttribute("aria-hidden", "true");
  field.appendChild(svg);

  var lines = E.map(function (e) {
    var path = document.createElementNS(NS, "path");
    path.setAttribute("class", "graph__link graph__link--" + Math.min(e.tags.length, 3));
    svg.appendChild(path);
    return path;
  });

  var nodes = P.map(function (p, i) {
    var b = el("button", "graph__node");
    b.type = "button";
    b.setAttribute("aria-pressed", "false");
    b.setAttribute("aria-describedby", "graph-d" + i);
    b.appendChild(el("span", "", p.title));

    var sh = shares(i);
    var words = (p.tags.length ? "Tags: " + p.tags.join(", ") + ". " : "") +
      (sh.map(function (s) { return "Shares " + s.tags.join(", ") + " with " + P[s.other].title + "."; }).join(" ") ||
        "No shared tags with other projects.");
    var desc = el("span", "graph__sr", words);
    desc.id = "graph-d" + i;

    b.addEventListener("pointerenter", function (ev) { if (ev.pointerType === "mouse") { hover = i; render(); } });
    b.addEventListener("pointerleave", function () { if (hover === i) { hover = null; render(); } });
    b.addEventListener("focus", function () { if (b.matches(":focus-visible")) { focus = i; render(); } });
    b.addEventListener("blur", function () { if (focus === i) { focus = null; render(); } });
    b.addEventListener("click", function () {
      picked = picked === i ? null : i;
      render();
    });
    return { button: b, desc: desc };
  });

  /* Cards stay as Hugo wrote them; match them by their link. */
  var cards = P.map(function (p) {
    var found = null;
    fig.parentNode.querySelectorAll(".cardx.project").forEach(function (c) {
      var a = c.querySelector(".project__main");
      if (a && a.getAttribute("href") === p.url) { found = c; }
    });
    return found;
  });

  function renderPanel(i) {
    var key = i + ":" + picked;
    if (key === shownPanel) { return; }
    shownPanel = key;
    panel.textContent = "";
    if (i === null) {
      panel.appendChild(el("p", "graph__hint", "Select a project to see what it shares."));
      return;
    }
    panel.appendChild(el("p", "graph__name", P[i].title));
    var sh = shares(i);
    if (sh.length) {
      var list = el("ul", "graph__shared");
      sh.forEach(function (s) {
        var li = el("li");
        li.appendChild(el("span", "", P[s.other].title));
        li.appendChild(el("span", "", s.tags.join(", ")));
        list.appendChild(li);
      });
      panel.appendChild(list);
    } else {
      panel.appendChild(el("p", "graph__hint", "No shared tags with other projects."));
    }
    if (picked === i) {
      var p = el("p", "graph__open"), a = el("a", "", "Open project page");
      a.href = P[i].url;
      p.appendChild(a);
      panel.appendChild(p);
    }
  }

  function boxAt(x, y, w, h) { return { l: x - w / 2, t: y - h / 2, r: x + w / 2, b: y + h / 2 }; }
  function overlap(a, b) {
    return Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
  }

  /* Wide screens: name the shared tags on the active links, towards the far end
     (mid points pile up in the middle), moved along the line to avoid collisions. */
  function label(active) {
    field.querySelectorAll(".graph__lbl").forEach(function (l) { l.remove(); });
    if (active === null || narrow) { return; }
    var taken = nodes.map(function (n, i) { return boxAt(pos[i][0], pos[i][1], n.button.offsetWidth + 6, n.button.offsetHeight + 6); });
    E.forEach(function (e) {
      if (e.a !== active && e.b !== active) { return; }
      var from = pos[active], to = pos[e.a === active ? e.b : e.a];
      var l = el("span", "graph__lbl");
      l.setAttribute("aria-hidden", "true");
      e.tags.forEach(function (tag, k) {
        if (k) { l.appendChild(el("br")); }
        l.appendChild(document.createTextNode(tag));
      });
      field.appendChild(l);
      var w = l.offsetWidth, h = l.offsetHeight, best = null;
      /* Stay on the line if any point of it is free; only then step aside. */
      [0, -0.55, 0.55, -1.1, 1.1].some(function (side) {
        return [0.65, 0.55, 0.75, 0.5, 0.45, 0.85, 0.35, 0.25].some(function (t) {
          var x = from[0] + (to[0] - from[0]) * t + side * w;
          var y = from[1] + (to[1] - from[1]) * t;
          x = Math.max(w / 2 + 2, Math.min(width - w / 2 - 2, x));
          var box = boxAt(x, y, w, h);
          var hit = taken.reduce(function (s, o) { return s + overlap(box, o); }, 0);
          if (!best || hit < best.hit) { best = { x: x, y: y, hit: hit, box: box }; }
          return hit === 0;
        });
      });
      l.style.left = best.x + "px";
      l.style.top = best.y + "px";
      taken.push(best.box);
    });
  }

  function render() {
    var active = hover !== null ? hover : focus !== null ? focus : picked;
    var near = {};
    if (active !== null) {
      near[active] = true;
      shares(active).forEach(function (s) { near[s.other] = true; });
    }
    field.classList.toggle("is-active", active !== null);
    nodes.forEach(function (n, i) {
      n.button.classList.toggle("is-near", !!near[i]);
      n.button.classList.toggle("is-current", i === active);
      n.button.setAttribute("aria-pressed", i === picked ? "true" : "false");
    });
    E.forEach(function (e, k) {
      var on = e.a === active || e.b === active;
      lines[k].classList.toggle("is-on", on);
      if (on) { svg.appendChild(lines[k]); }
    });
    cards.forEach(function (c, i) { if (c) { c.classList.toggle("is-picked", i === picked); } });
    label(active);
    /* Hover never changes the panel, so the cards below do not jump. */
    renderPanel(picked !== null ? picked : focus);
  }

  function place(i, x, y) {
    pos[i] = [x, y];
    nodes[i].button.style.left = x + "px";
    nodes[i].button.style.top = y + "px";
  }

  /* DOM order is tab order: newest first when wide, row order when narrow. */
  function reorder() {
    var had = document.activeElement;
    var seq = narrow ? order : P.map(function (p, i) { return i; });
    seq.forEach(function (i) {
      field.appendChild(nodes[i].button);
      field.appendChild(nodes[i].desc);
    });
    if (had && field.contains(had)) { had.focus(); }
  }

  function layoutWide() {
    var maxW = 0, maxH = 0;
    nodes.forEach(function (n) {
      n.button.style.width = "";
      maxW = Math.max(maxW, n.button.offsetWidth);
      maxH = Math.max(maxH, n.button.offsetHeight);
    });
    var gap = 18, height = Math.max(320, count * 52), tries = 0, clash = true;
    var size = nodes.map(function (n) { return [n.button.offsetWidth, n.button.offsetHeight]; });
    var xy;
    while (clash && tries++ < 12) {
      var rx = width / 2 - maxW / 2 - 12, ry = height / 2 - maxH / 2 - 16;
      var start = -Math.PI / 2 + (count % 2 ? 0 : Math.PI / count);
      xy = [];
      order.forEach(function (i, s) {
        var a = start + s * 2 * Math.PI / count;
        xy[i] = [width / 2 + rx * Math.cos(a), height / 2 + ry * Math.sin(a)];
      });
      /* Push apart any boxes that still touch, keeping them inside the field. */
      for (var pass = 0; pass < 60 && clash; pass++) {
        clash = false;
        for (var i = 0; i < count; i++) {
          for (var j = i + 1; j < count; j++) {
            var dx = xy[j][0] - xy[i][0], dy = xy[j][1] - xy[i][1];
            var ox = (size[i][0] + size[j][0]) / 2 + gap - Math.abs(dx);
            var oy = (size[i][1] + size[j][1]) / 2 + gap - Math.abs(dy);
            if (ox <= 0.5 || oy <= 0.5) { continue; }
            clash = true;
            var axis = ox < oy ? 0 : 1;
            var push = (axis ? oy : ox) / 2 * ((axis ? dy : dx) < 0 ? -1 : 1);
            xy[i][axis] -= push;
            xy[j][axis] += push;
          }
        }
        xy.forEach(function (c, i) {
          c[0] = Math.max(size[i][0] / 2 + 8, Math.min(width - size[i][0] / 2 - 8, c[0]));
          c[1] = Math.max(size[i][1] / 2 + 12, Math.min(height - size[i][1] / 2 - 16, c[1]));
        });
      }
      if (clash) { height += 48; }
    }
    xy.forEach(function (c, i) { place(i, c[0], c[1]); });
    E.forEach(function (e, k) {
      lines[k].setAttribute("d", "M" + pos[e.a] + "L" + pos[e.b]);
    });
    return height;
  }

  function layoutNarrow() {
    var nodeW = Math.min(214, width - 96), left = 12, y = 12;
    var row = [];
    order.forEach(function (i, s) {
      row[i] = s;
      var b = nodes[i].button;
      b.style.width = nodeW + "px";
      var h = b.offsetHeight;
      place(i, left + nodeW / 2, y + h / 2);
      y += h + 14;
    });
    /* Each row distance gets its own arc depth, so long links do not overlap. */
    var x = left + nodeW, room = width - x - 8;
    var span = function (e) { return Math.abs(row[e.a] - row[e.b]); };
    var max = E.reduce(function (m, e) { return Math.max(m, span(e)); }, 1);
    var deepest = Math.min(room, 18 + (max - 1) * 24);
    E.forEach(function (e, k) {
      var depth = max > 1 ? 18 + (span(e) - 1) * (deepest - 18) / (max - 1) : 18;
      var top = Math.min(pos[e.a][1], pos[e.b][1]) + 6, bottom = Math.max(pos[e.a][1], pos[e.b][1]) - 6;
      var cx = x + depth * 4 / 3; /* a cubic reaches three quarters of its control points */
      lines[k].setAttribute("d", "M" + x + " " + top + "C" + cx + " " + top + " " + cx + " " + bottom + " " + x + " " + bottom);
    });
    return y;
  }

  function layout(force) {
    var w = field.clientWidth;
    if (!w || (w === width && !force)) { return; }
    width = w;
    var mode = w < 550; /* list under a 600px viewport */
    if (mode !== narrow) {
      narrow = mode;
      fig.classList.toggle("graph--narrow", narrow);
      order = arrange(!narrow);
      reorder();
    }
    var height = narrow ? layoutNarrow() : layoutWide();
    field.style.height = height + "px";
    svg.setAttribute("width", width);
    svg.setAttribute("height", height);
    render();
  }

  document.addEventListener("keydown", function (ev) {
    if (ev.key !== "Escape" || (picked === null && hover === null && focus === null)) { return; }
    var back = picked !== null && panel.contains(document.activeElement) ? nodes[picked].button : null;
    picked = hover = focus = null;
    if (back) { back.focus(); focus = null; }
    render();
  });

  fig.hidden = false;
  layout();
  if (window.ResizeObserver) {
    new ResizeObserver(function () { requestAnimationFrame(function () { layout(); }); }).observe(field);
  } else {
    window.addEventListener("resize", function () { layout(); });
  }
  if (document.fonts) { document.fonts.ready.then(function () { layout(true); }); }
})();
