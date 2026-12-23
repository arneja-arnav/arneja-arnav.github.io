/**
 * Projects graph. Hugo writes the projects and their shared tags as JSON; this
 * draws them. Wide: a floating force layout that can be dragged (static if the
 * reader prefers reduced motion). Narrow: a list with arcs at the side.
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
  var narrow = null, width = 0, height = 0, order = [], pos = [];
  /* Floating layout: size of each box, resting positions, speeds, and the room
     each linked pair needs for its tag label. */
  var size = [], at = [], vel = [], home = [], room = {};
  var drag = null, dragged = false, quiet = false, moving = false, released = null, owed = 0;
  var tags = [], tagged = null;
  var clock = 0, pace = 1, sway = 0, frame = 0, last = 0, stuck = 0, onScreen = true;
  var still = window.matchMedia("(prefers-reduced-motion: reduce)");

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

    b.addEventListener("pointerenter", function (ev) {
      if (ev.pointerType === "mouse" && !drag && !quiet) { hover = i; render(); }
    });
    b.addEventListener("pointermove", function (ev) {
      if (drag) { return; }
      quiet = false;
      if (ev.pointerType === "mouse" && hover !== i) { hover = i; render(); }
    });
    b.addEventListener("pointerleave", function () { if (hover === i && !drag) { hover = null; moving = true; render(); } });
    b.addEventListener("pointerdown", function (ev) { grab(i, ev); });
    b.addEventListener("pointerup", drop);
    b.addEventListener("pointercancel", drop);
    b.addEventListener("lostpointercapture", drop);
    b.addEventListener("focus", function () { if (b.matches(":focus-visible")) { focus = i; render(); } });
    b.addEventListener("blur", function () { if (focus === i) { focus = null; moving = true; render(); } });
    b.addEventListener("click", function (ev) {
      /* The click that ends a drag is not a selection. Keys have no detail. */
      if (dragged && ev.detail) { dragged = false; return; }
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

  function makeLabel(e) {
    var l = el("span", "graph__lbl");
    l.setAttribute("aria-hidden", "true");
    e.tags.forEach(function (tag, k) {
      if (k) { l.appendChild(el("br")); }
      l.appendChild(document.createTextNode(tag));
    });
    field.appendChild(l);
    return l;
  }

  /* Whether the straight line from p to q passes through the box. */
  function crosses(box, p, q) {
    var t0 = 0, t1 = 1;
    return [[p[0] - q[0], p[0] - box.l], [q[0] - p[0], box.r - p[0]],
      [p[1] - q[1], p[1] - box.t], [q[1] - p[1], box.b - p[1]]].every(function (c) {
      if (!c[0]) { return c[1] >= 0; }
      var t = c[1] / c[0];
      if (c[0] < 0) { t0 = Math.max(t0, t); } else { t1 = Math.min(t1, t); }
      return t0 <= t1;
    });
  }

  /* A label sits a fraction t along its link, shifted sideways by f times its
     half size, so with f under 1 it always stays on the link. */
  function spot(from, to, w, h, t, f) {
    var dx = to[0] - from[0], dy = to[1] - from[1], len = Math.sqrt(dx * dx + dy * dy) || 1;
    var nx = -dy / len, ny = dx / len, off = f * (Math.abs(nx) * w + Math.abs(ny) * h) / 2;
    return [from[0] + dx * t + nx * off, from[1] + dy * t + ny * off];
  }

  function nodeBoxes(pad) {
    return pos.map(function (p, i) { return boxAt(p[0], p[1], size[i][0] + pad, size[i][1] + pad); });
  }
  function free(box, taken) { return taken.every(function (o) { return !overlap(box, o); }); }
  function inside(box, m) { return box.l >= m && box.t >= m && box.r <= width - m && box.b <= height - m; }

  /* The place for link k's label at (t, f), or null if it would cover a project
     or leave the frame. */
  function slot(k, t, f, boxes, margin) {
    var c = spot(pos[k.a], pos[k.b], k.w, k.h, t, f), box = boxAt(c[0], c[1], k.w, k.h);
    return inside(box, margin === undefined ? 5 : margin) && free(box, boxes) ? { t: t, f: f, at: c, box: boxAt(c[0], c[1], k.w + 4, k.h + 4) } : null;
  }

  function slots(k, boxes, cost) {
    var found = [];
    for (var step = 15; step <= 85; step++) {
      [0, -0.45, 0.45, -0.9, 0.9].forEach(function (f) {
        var s = slot(k, step / 100, f, boxes);
        if (s) { s.cost = cost(s); found.push(s); }
      });
    }
    return found.sort(function (x, y) { return x.cost - y.cost; });
  }

  function showTag(k, s) {
    if (!k.shown) { field.appendChild(k.el); k.shown = true; }
    k.t = s.t;
    k.f = s.f;
    k.el.style.left = s.at[0] + "px";
    k.el.style.top = s.at[1] + "px";
  }

  function hideTag(k) {
    if (k.shown) { k.el.remove(); k.shown = false; }
  }

  /* Wide screens: name the shared tags on the active links, towards the far end
     (mid points pile up in the middle). A label never covers a project or another
     label, or leaves the frame; with no free place it is left out (the panel
     lists every shared tag). */
  function label(active) {
    field.querySelectorAll(".graph__lbl").forEach(function (l) { l.remove(); });
    tags = [];
    tagged = active;
    if (active === null || narrow) { return; }
    var boxes = nodeBoxes(6), loose = nodeBoxes(16);
    tags = E.filter(function (e) { return e.a === active || e.b === active; }).map(function (e) {
      var l = makeLabel(e);
      var k = { el: l, a: active, b: e.a === active ? e.b : e.a, w: l.offsetWidth, h: l.offsetHeight, t: 0.65, f: 0, shown: false, moved: 0 };
      l.remove();
      return k;
    });
    tags.forEach(function (k) {
      k.slots = slots(k, boxes, function (s) {
        /* Prefer spots clear of the other links being labelled, and with some
           space to spare so the drift does not force a move. */
        var others = tags.filter(function (o) { return o !== k && crosses(s.box, pos[o.a], pos[o.b]); }).length;
        return others + (free(s.box, loose) ? 0 : 0.5) + Math.abs(s.t - 0.65) + Math.abs(s.f) / 4;
      });
    });
    /* Fewest choices first. A link left without room goes first on the next try. */
    var queue = tags.slice().sort(function (x, y) { return x.slots.length - y.slots.length; });
    var best = null;
    for (var round = 0; round <= tags.length; round++) {
      var taken = [], got = [], missed = null;
      queue.forEach(function (k) {
        var found = null;
        k.slots.some(function (s) { if (free(s.box, taken)) { found = s; } return !!found; });
        if (found) { taken.push(found.box); got.push({ k: k, s: found }); }
        else if (!missed && k.slots.length) { missed = k; }
      });
      if (!best || got.length > best.length) { best = got; }
      if (!missed) { break; }
      queue.splice(queue.indexOf(missed), 1);
      queue.unshift(missed);
    }
    best.forEach(function (g) { showTag(g.k, g.s); });
  }

  /* While nodes move, each label rides its link and changes place only when it
     would cover something. It moves at most once in 300ms (it hides instead),
     so it cannot flicker between two places. */
  function follow(now) {
    if (!tags.length) { return; }
    var boxes = nodeBoxes(4), taken = [];
    tags.forEach(function (k) {
      var s = k.shown ? slot(k, k.t, k.f, boxes, 1) : null;
      if (s && free(s.box, taken)) {
        showTag(k, s);
      } else if (now - k.moved >= 300) {
        s = slots(k, nodeBoxes(10), function (c) { return Math.abs(c.t - k.t) + Math.abs(c.f - k.f) / 4; })
          .filter(function (c) { return free(c.box, taken); })[0];
        k.moved = now;
        if (s) { showTag(k, s); } else { hideTag(k); }
      } else if (k.shown) {
        k.moved = now;
        hideTag(k);
        s = null;
      }
      if (k.shown && s) { taken.push(s.box); }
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
    if (active !== tagged) { label(active); }
    /* Hover never changes the panel, so the cards below do not jump. */
    renderPanel(picked !== null ? picked : focus);
  }

  /* A transform, not left and top, so slow drifting moves by part pixels. */
  function place(i, x, y) {
    pos[i] = [x, y];
    nodes[i].button.style.transform = "translate(" + x + "px," + y + "px) translate(-50%,-50%)";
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
    var gap = 18, tries = 0, clash = true;
    height = Math.max(320, count * 52);
    size = nodes.map(function (n) { return [n.button.offsetWidth, n.button.offsetHeight]; });
    /* Linked projects also need room between them for the tag label. */
    room = {};
    E.forEach(function (e) {
      var l = makeLabel(e);
      room[e.a + "," + e.b] = room[e.b + "," + e.a] = [l.offsetWidth + 10, l.offsetHeight + 10];
      l.remove();
    });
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
            /* Label room is dropped if a few taller tries cannot provide it. */
            var need = (tries < 5 && room[i + "," + j]) || [gap, gap];
            var ox = (size[i][0] + size[j][0]) / 2 + Math.max(gap, need[0]) - Math.abs(dx);
            var oy = (size[i][1] + size[j][1]) / 2 + Math.max(gap, need[1]) - Math.abs(dy);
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
    /* Let the forces settle from there, giving the frame more height if two
       boxes are still touching. */
    for (var grow = 0; grow < 6; grow++) {
      at = xy.map(function (c) { return c.slice(); });
      vel = xy.map(function () { return [0, 0]; });
      for (var n = 0; n < 900; n++) { if (step() < 0.01 && n > 30) { break; } }
      if (!touching()) { break; }
      height += 48;
    }
    home = at.map(function (c) { return c.slice(); });
    moving = false;
    draw();
    return height;
  }

  function clampX(i, x) { return Math.max(size[i][0] / 2 + 8, Math.min(width - size[i][0] / 2 - 8, x)); }
  function clampY(i, y) { return Math.max(size[i][1] / 2 + 12, Math.min(height - size[i][1] / 2 - 16, y)); }

  function touching(gap) {
    var boxes = at.map(function (c, i) { return boxAt(c[0], c[1], size[i][0] + (gap || 12), size[i][1] + (gap || 12)); });
    return boxes.some(function (box, i) { return !free(box, boxes.slice(i + 1)); });
  }

  /* One tick of the forces: links pull, projects push each other away, and all
     are drawn gently to the middle. A dragged node stays with the pointer.
     Returns the furthest any node moved. */
  function step() {
    var rest = Math.max(150, Math.min(230, width * 0.34));
    var push = at.map(function (c) { return [(width / 2 - c[0]) * 0.0035, (height / 2 - c[1]) * 0.01]; });
    function apart(i, j, fx, fy) {
      push[i][0] -= fx; push[i][1] -= fy;
      push[j][0] += fx; push[j][1] += fy;
    }
    var i, j;
    for (i = 0; i < count; i++) {
      for (j = i + 1; j < count; j++) {
        /* Boxes are wide, so sideways distance counts for less. */
        var dx = at[j][0] - at[i][0], dy = at[j][1] - at[i][1];
        var sx = dx * 0.65, d = Math.max(40, Math.sqrt(sx * sx + dy * dy)), f = 24000 / (d * d * d);
        apart(i, j, sx * f, dy * f);
        /* Make room for the tag label between linked projects. */
        var need = room[i + "," + j];
        if (need) {
          var ox = (size[i][0] + size[j][0]) / 2 + need[0] + 6 - Math.abs(dx);
          var oy = (size[i][1] + size[j][1]) / 2 + need[1] + 6 - Math.abs(dy);
          if (ox > 0 && oy > 0) {
            if (ox < oy) { apart(i, j, ox * (dx < 0 ? -0.6 : 0.6), 0); }
            else { apart(i, j, 0, oy * (dy < 0 ? -0.6 : 0.6)); }
          }
        }
      }
    }
    E.forEach(function (e) {
      var dx = at[e.b][0] - at[e.a][0], dy = at[e.b][1] - at[e.a][1], d = Math.sqrt(dx * dx + dy * dy) || 1;
      var f = 0.022 * (1 + 0.25 * Math.min(e.tags.length - 1, 2)) * (d - rest) / d;
      apart(e.a, e.b, -dx * f, -dy * f);
    });

    var before = at.map(function (c) { return c.slice(); });
    var held = drag && drag.on ? drag.i : null;
    at.forEach(function (c, i) {
      if (i === held) { c[0] = drag.x; c[1] = drag.y; }
      if (fixed(i)) { vel[i] = [0, 0]; return; }
      [0, 1].forEach(function (a) { vel[i][a] = Math.max(-12, Math.min(12, (vel[i][a] + push[i][a]) * 0.8)); });
      c[0] = clampX(i, c[0] + vel[i][0]);
      c[1] = clampY(i, c[1] + vel[i][1]);
    });
    /* Boxes never overlap: push touching pairs apart, along the other axis
       when the frame leaves no room on the shorter one. */
    for (var pass = 0; pass < 4; pass++) {
      for (i = 0; i < count; i++) {
        for (j = i + 1; j < count; j++) { separate(i, j); }
      }
    }
    return at.reduce(function (m, c, i) {
      return Math.max(m, Math.abs(c[0] - before[i][0]), Math.abs(c[1] - before[i][1]));
    }, 0);
  }

  /* The dragged project follows the pointer; a hovered or focused one stays put
     to be clicked. One just let go is free to spring back. */
  function fixed(i) {
    if (drag && drag.on) { return drag.i === i; }
    return i !== released && (i === focus || i === hover);
  }

  function separate(i, j) {
    var over = [0, 1].map(function (a) {
      return (size[i][a] + size[j][a]) / 2 + 16 - Math.abs(at[j][a] - at[i][a]);
    });
    if (over[0] <= 0 || over[1] <= 0) { return; }
    var clamps = [clampX, clampY];
    function slack(n, a, dir) { return fixed(n) ? 0 : Math.abs(clamps[a](n, at[n][a] + dir * 1e4) - at[n][a]); }
    var first = over[0] < over[1] ? 0 : 1;
    [first, 1 - first].some(function (a) {
      var dir = at[j][a] < at[i][a] ? -1 : 1;
      var si = slack(i, a, -dir), sj = slack(j, a, dir);
      if (si + sj < over[a] && a === first) { return false; }
      /* A few pixels at a time, so a box dragged across another does not make it jump. */
      var by = Math.min(over[a], 2);
      var mi = Math.min(si, Math.max(by / 2, by - sj)), mj = Math.min(sj, by - mi);
      at[i][a] -= dir * mi;
      at[j][a] += dir * mj;
      vel[i][a] *= 0.5;
      vel[j][a] *= 0.5;
      return true;
    });
  }

  /* Resting positions plus a slow drift of a few pixels, and the links. */
  function draw() {
    var drift = still.matches ? 0 : 3;
    var shared = [Math.sin(clock * 0.7), Math.sin(clock * 0.55 + 1.7)];
    at.forEach(function (c, i) {
      var held = drag && drag.on && drag.i === i;
      var own = [Math.sin(clock * (0.7 + i % 3 * 0.13) + i * 2.4), Math.sin(clock * (0.55 + i % 4 * 0.11) + i * 1.7)];
      var off = [0, 1].map(function (a) { return held ? 0 : drift * (own[a] + (shared[a] - own[a]) * sway); });
      place(i, (held ? drag.x : c[0]) + off[0], (held ? drag.y : c[1]) + off[1]);
    });
    E.forEach(function (e, k) {
      lines[k].setAttribute("d", "M" + pos[e.a] + "L" + pos[e.b]);
    });
  }

  function floats() { return narrow === false && !still.matches; }

  function tick(now) {
    frame = requestAnimationFrame(tick);
    var secs = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    /* The forces run at 60 ticks a second on any screen; drawing every frame. */
    owed += secs * 60;
    var ticks = Math.floor(owed);
    owed -= ticks;
    /* The drift eases to a stop while a project is hovered or focused. */
    var want = hover !== null || focus !== null || drag ? 0 : 1;
    pace += (want - pace) * Math.min(1, secs * 15);
    if (pace < 0.02 && !want) { pace = 0; }
    if (!moving && !pace) { return; }
    clock += secs * pace;
    /* While labels show, all drift together, so no label has to move. */
    sway += ((tagged === null || tagged === undefined ? 0 : 1) - sway) * Math.min(1, secs * 5) * pace;
    if (moving && ticks) {
      var far = 0;
      while (ticks--) { far = step(); }
      if (!drag) {
        /* Should boxes ever jam against the frame, return to the first layout. */
        stuck = touching() ? stuck + 1 : 0;
        if (stuck > 90) {
          at.forEach(function (c, i) {
            c[0] += (home[i][0] - c[0]) * 0.08;
            c[1] += (home[i][1] - c[1]) * 0.08;
          });
        }
        if (far < 0.05 && !stuck) { moving = false; released = null; }
      }
    }
    draw();
    follow(now);
  }

  /* Animate only when floating and visible. */
  function run() {
    var go = floats() && onScreen && !document.hidden;
    if (go && !frame) { last = performance.now(); frame = requestAnimationFrame(tick); }
    if (!go && frame) { cancelAnimationFrame(frame); frame = 0; }
  }

  function grab(i, ev) {
    dragged = false;
    quiet = false;
    released = null;
    if (!floats() || drag || ev.button !== 0 || !ev.isPrimary) { return; }
    var box = field.getBoundingClientRect();
    drag = {
      i: i, id: ev.pointerId, on: false, sx: ev.clientX, sy: ev.clientY,
      dx: pos[i][0] - (ev.clientX - box.left), dy: pos[i][1] - (ev.clientY - box.top),
      slack: ev.pointerType === "mouse" ? 4 : 8
    };
    nodes[i].button.setPointerCapture(ev.pointerId);
  }

  function pull(ev) {
    if (!drag || ev.pointerId !== drag.id) { return; }
    if (!drag.on) {
      if (Math.abs(ev.clientX - drag.sx) < drag.slack && Math.abs(ev.clientY - drag.sy) < drag.slack) { return; }
      drag.on = moving = true;
      nodes[drag.i].button.classList.add("is-dragged");
    }
    var box = field.getBoundingClientRect();
    drag.x = clampX(drag.i, ev.clientX - box.left + drag.dx);
    drag.y = clampY(drag.i, ev.clientY - box.top + drag.dy);
  }

  function drop(ev) {
    if (!drag || (ev && ev.pointerId !== drag.id)) { return; }
    var was = drag;
    drag = null;
    nodes[was.i].button.classList.remove("is-dragged");
    if (was.on) {
      dragged = quiet = moving = true;
      released = was.i;
      stuck = 0;
      /* A finger leaves no pointer behind to hover with. */
      if (ev && ev.pointerType !== "mouse" && hover === was.i) { hover = null; render(); }
    }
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
    drop();
    fig.classList.toggle("graph--float", floats());
    height = narrow ? layoutNarrow() : layoutWide();
    field.style.height = height + "px";
    svg.setAttribute("width", width);
    svg.setAttribute("height", height);
    tagged = undefined;
    render();
    run();
  }

  document.addEventListener("keydown", function (ev) {
    if (ev.key !== "Escape" || (picked === null && hover === null && focus === null)) { return; }
    var back = picked !== null && panel.contains(document.activeElement) ? nodes[picked].button : null;
    picked = hover = focus = null;
    moving = true;
    if (back) { back.focus(); focus = null; }
    render();
  });

  field.addEventListener("pointermove", pull);
  document.addEventListener("visibilitychange", run);
  if (window.IntersectionObserver) {
    new IntersectionObserver(function (seen) { onScreen = seen[seen.length - 1].isIntersecting; run(); }).observe(field);
  }
  if (still.addEventListener) { still.addEventListener("change", function () { layout(true); }); }

  fig.hidden = false;
  layout();
  if (window.ResizeObserver) {
    new ResizeObserver(function () { requestAnimationFrame(function () { layout(); }); }).observe(field);
  } else {
    window.addEventListener("resize", function () { layout(); });
  }
  if (document.fonts) { document.fonts.ready.then(function () { layout(true); }); }
})();
