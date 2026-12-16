/*
 * Interactive charts for the Publications and Research pages. No dependencies.
 * Colours come from the site's --ees-* custom properties, so both charts follow
 * the light/dark toggle without redrawing.
 *
 * Works per year (publications.qmd). The data is written into the page from
 * publications.yml, so the chart always matches the list below it:
 *   <div class="bib" data-bib="pub-years" data-bib-data="pub-years-data"
 *        data-bib-filter="pub-filter"></div>
 *   <script type="application/json" id="pub-years-data">
 *     [{"year": 2024, "title": "...", "venue": "..."}, ...]
 *   </script>
 * Clicking a year types it into the filter box (data-bib-filter), so the list
 * shows only that year.
 *
 * Collaboration map (research.qmd). The JSON is written by the bibliometrics
 * project (R/web.R) and copied here on each yearly render:
 *   <div class="bib" data-bib="collab-map"
 *        data-bib-src="assets/bibliometrics/collaborations.json"></div>
 *
 * Both pages also need:
 *   <link rel="stylesheet" href="assets/bibliometrics/biblio.css">
 *   <script src="assets/bibliometrics/biblio.js" defer></script>
 */
(function () {
  "use strict";

  var SVG_NS = "http://www.w3.org/2000/svg";
  var LEVELS = [0.4, 0.6, 0.8, 1];     // map fill opacity for the four colour steps
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July",
                "August", "September", "October", "November", "December"];

  function el(tag, attrs, parent, svg) {
    var node = svg ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
    for (var k in attrs) node.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(node);
    return node;
  }

  function truncate(s, n) {
    return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s;
  }

  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }

  // ---- Tooltip (one shared element on <body>, so it is never clipped) -------
  var tip;
  function getTip() {
    if (!tip) {
      tip = el("div", { "class": "bib-tooltip", role: "tooltip" }, document.body);
      window.addEventListener("scroll", hideTip, true);
      window.addEventListener("resize", hideTip);
    }
    return tip;
  }

  function showTip(target, fill) {
    var t = getTip();
    t.textContent = "";
    fill(t);
    t.classList.add("bib-show");
    // Centre above the target; flip below if there is no room; stay in the window
    var r = target.getBoundingClientRect(), b = t.getBoundingClientRect(), m = 8;
    var left = Math.min(Math.max(m, r.left + r.width / 2 - b.width / 2), window.innerWidth - b.width - m);
    var top = r.top - b.height - m;
    if (top < m) top = r.bottom + m;
    t.style.left = left + "px";
    t.style.top = top + "px";
  }

  function hideTip() { if (tip) tip.classList.remove("bib-show"); }

  function tipList(t, papers, max, withVenue) {
    var ul = el("ul", {}, t);
    papers.slice(0, max).forEach(function (p) {
      var li = el("li", {}, ul);
      li.appendChild(document.createTextNode(truncate(p.title, 95)));
      var extra = withVenue ? p.venue : p.year;
      if (extra) el("span", { "class": "bib-tip-muted" }, li).textContent = " · " + extra;
    });
    if (papers.length > max) {
      el("div", { "class": "bib-tip-muted" }, t).textContent = "and " + (papers.length - max) + " more";
    }
  }

  // ---- Works per year ---------------------------------------------------------
  function renderPubYears(container, works, box) {
    var years = works.map(function (w) { return +w.year; }).filter(isFinite);
    if (!years.length) return;
    var y0 = Math.min.apply(null, years), y1 = Math.max.apply(null, years);
    var cols = [];
    for (var y = y0; y <= y1; y++) {
      cols.push({ year: y, works: works.filter(function (w) { return +w.year === y; }) });
    }
    var maxN = Math.max.apply(null, cols.map(function (c) { return c.works.length; }));
    var step = maxN <= 6 ? 1 : maxN <= 12 ? 2 : 5;
    var top = Math.ceil(maxN / step) * step;
    var selected = null, lastWidth = 0;

    container.textContent = "";
    var plot = el("div", { "class": "bib-plot" }, container);
    var note = el("div", { "class": "bib-note" }, container);
    note.textContent = "Point at a year to see its titles; click or tap it to list only that year below.";

    function draw() {
      var W = plot.clientWidth || 600;
      lastWidth = W;
      var H = W < 480 ? 170 : 210;
      var m = { top: 8, right: 2, bottom: 24, left: 24 };
      var pw = W - m.left - m.right, ph = H - m.top - m.bottom;
      var band = pw / cols.length;
      var bw = Math.max(4, Math.min(28, band * 0.62));
      var every = band >= 34 ? 1 : band >= 17 ? 2 : 4;
      var yPos = function (v) { return m.top + ph - (v / top) * ph; };

      plot.textContent = "";
      var svg = el("svg", {
        "class": "bib-svg", width: W, height: H, viewBox: "0 0 " + W + " " + H,
        role: "img",
        "aria-label": "Published works per year, " + y0 + " to " + y1 + ". The full list follows."
      }, plot, true);

      for (var v = 0; v <= top; v += step) {
        el("line", { "class": v === 0 ? "bib-axis" : "bib-grid",
                     x1: m.left, x2: W - m.right, y1: yPos(v), y2: yPos(v) }, svg, true);
        el("text", { "class": "bib-tick", x: m.left - 7, y: yPos(v) + 4, "text-anchor": "end" }, svg, true)
          .textContent = v;
      }

      cols.forEach(function (c, i) {
        var x0 = m.left + i * band, n = c.works.length;
        var hit = el("rect", {
          "class": "bib-hit" + (selected === c.year ? " bib-on" : ""),
          x: x0, y: m.top, width: band, height: ph, "data-i": i,
          tabindex: n ? 0 : -1, role: n ? "button" : "presentation",
          "aria-label": c.year + ": " + plural(n, "work", "works")
        }, svg, true);
        if (n) {
          // Bar with rounded top corners, anchored to the baseline
          var x = x0 + (band - bw) / 2, yt = yPos(n), yb = yPos(0), r = Math.min(4, bw / 2, yb - yt);
          el("path", {
            "class": "bib-bar" + (selected !== null && selected !== c.year ? " bib-dim" : ""),
            d: "M" + x + "," + yb + "V" + (yt + r) + "Q" + x + "," + yt + " " + (x + r) + "," + yt +
               "H" + (x + bw - r) + "Q" + (x + bw) + "," + yt + " " + (x + bw) + "," + (yt + r) +
               "V" + yb + "Z"
          }, svg, true);
        }
        if ((c.year - y0) % every === 0 || i === cols.length - 1 && every === 1) {
          el("text", { "class": "bib-tick", x: x0 + band / 2, y: H - 6, "text-anchor": "middle" }, svg, true)
            .textContent = c.year;
        }
        hit.addEventListener("pointerenter", function () { showYear(hit, c); });
        hit.addEventListener("focus", function () { showYear(hit, c); });
        hit.addEventListener("blur", hideTip);
        hit.addEventListener("click", function () { pick(c); });
        hit.addEventListener("keydown", function (e) {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(c); }
        });
      });
      svg.addEventListener("pointerleave", hideTip);
    }

    function showYear(target, c) {
      showTip(target, function (t) {
        el("strong", {}, t).textContent = c.year;
        t.appendChild(document.createTextNode(" · " + (c.works.length ? plural(c.works.length, "work", "works") : "nothing published")));
        if (c.works.length) tipList(t, c.works, 6, true);
      });
    }

    function pick(c) {
      if (!c.works.length) return;
      selected = selected === c.year ? null : c.year;
      if (box) {
        box.value = selected === null ? "" : String(selected);
        box.dispatchEvent(new Event("input", { bubbles: true }));
      } else {
        draw();
      }
    }

    // Typing a year in the filter box highlights it here too
    if (box) {
      box.addEventListener("input", function () {
        var q = box.value.trim();
        selected = /^\d{4}$/.test(q) && +q >= y0 && +q <= y1 ? +q : null;
        draw();
      });
    }

    draw();
    if (window.ResizeObserver) {
      new ResizeObserver(function () {
        if (Math.abs((plot.clientWidth || 0) - lastWidth) > 2) draw();
      }).observe(plot);
    }
  }

  // ---- Collaboration map ------------------------------------------------------
  function renderCollabMap(container, data) {
    var byId = {};
    data.countries.forEach(function (c) { byId[c.id] = c; });
    var br = data.breaks || [1, 2, 5, 15];
    var level = function (n) { return n >= br[3] ? 3 : n >= br[2] ? 2 : n >= br[1] ? 1 : 0; };
    var map = data.map;

    container.textContent = "";
    var svg = el("svg", {
      "class": "bib-svg bib-map", viewBox: "0 0 " + map.width + " " + map.height,
      role: "img",
      "aria-label": "World map of the countries where authors of my papers are based. The list below the map gives the same numbers."
    }, container, true);

    var hovered = null;
    function mark(node) {
      if (node === hovered) return;
      if (hovered) hovered.classList.remove("bib-hover");
      hovered = node;
      if (node) { node.classList.add("bib-hover"); node.parentNode.appendChild(node); }  // bring to front
    }

    map.land.forEach(function (c) {
      var info = byId[c.id];
      var p = el("path", { "class": info ? "bib-land bib-collab" : "bib-land", d: c.d }, svg, true);
      if (info) {
        p.setAttribute("fill-opacity", LEVELS[level(info.n)]);
        p.setAttribute("data-id", c.id);
      }
    });

    var dotNodes = [];
    (map.dots || []).forEach(function (d) {
      var info = byId[d.id];
      if (!info) return;
      var dot = el("circle", { "class": "bib-dot", cx: d.x, cy: d.y, "data-id": d.id,
                               "fill-opacity": LEVELS[level(info.n)] }, svg, true);
      var hit = el("circle", { "class": "bib-dot-hit", cx: d.x, cy: d.y, "data-id": d.id }, svg, true);
      dotNodes.push([dot, hit]);
    });

    // Keep dots about 8px across whatever the map's on-screen size
    function sizeDots() {
      var k = map.width / (svg.clientWidth || map.width);
      dotNodes.forEach(function (n) { n[0].setAttribute("r", 4.5 * k); n[1].setAttribute("r", 12 * k); });
    }
    sizeDots();
    if (window.ResizeObserver) new ResizeObserver(sizeDots).observe(svg);

    svg.addEventListener("pointerover", function (e) {
      var id = e.target.getAttribute && e.target.getAttribute("data-id");
      if (!id || !byId[id]) { mark(null); hideTip(); return; }
      var c = byId[id];
      var shape = e.target.classList.contains("bib-dot-hit") ? e.target.previousSibling : e.target;
      mark(shape);
      showTip(e.target, function (t) {
        el("strong", {}, t).textContent = c.name;
        t.appendChild(document.createTextNode(" · " + plural(c.n, "paper", "papers") + " with an author based here"));
        tipList(t, c.papers, 5, false);
      });
    });
    svg.addEventListener("pointerleave", function () { mark(null); hideTip(); });

    // Legend
    var legend = el("div", { "class": "bib-legend" }, container);
    el("span", {}, legend).textContent = "Papers:";
    var labels = [
      br[1] - br[0] === 1 ? String(br[0]) : br[0] + "–" + (br[1] - 1),
      br[1] + "–" + (br[2] - 1),
      br[2] + "–" + (br[3] - 1),
      br[3] + "+"
    ];
    labels.forEach(function (lab, i) {
      var item = el("span", { "class": "bib-legend-item" }, legend);
      el("i", { "class": "bib-swatch", style: "opacity:" + LEVELS[i] }, item);
      item.appendChild(document.createTextNode(lab));
    });

    // The same numbers as text: readable on phones and by screen readers
    var many = data.countries.filter(function (c) { return c.n > 1; });
    var once = data.countries.filter(function (c) { return c.n === 1; });
    var parts = many.map(function (c) { return c.name + " " + c.n; });
    var text = parts.join(" · ");
    if (once.length) {
      text += (text ? ". " : "") + "One paper each: " + once.map(function (c) { return c.name; }).join(", ");
    }
    el("p", { "class": "bib-list" }, container).textContent = text + ".";

    var d = new Date(data.updated + "T00:00:00");
    el("div", { "class": "bib-note" }, container).textContent =
      "Countries of the institutions on my " + data.n_papers + " papers indexed in " + data.source +
      ", updated " + MONTHS[d.getMonth()] + " " + d.getFullYear() +
      ". Hover over or tap a country to see the papers.";
  }

  // ---- Start ------------------------------------------------------------------
  function init() {
    document.querySelectorAll('[data-bib="pub-years"]').forEach(function (node) {
      var src = document.getElementById(node.getAttribute("data-bib-data"));
      var box = document.getElementById(node.getAttribute("data-bib-filter") || "");
      try {
        renderPubYears(node, JSON.parse(src.textContent), box);
      } catch (err) {
        node.textContent = "Could not draw the chart (" + err.message + ").";
      }
    });
    document.querySelectorAll('[data-bib="collab-map"]').forEach(function (node) {
      fetch(node.getAttribute("data-bib-src"))
        .then(function (r) {
          if (!r.ok) throw new Error(r.status + " " + r.statusText);
          return r.json();
        })
        .then(function (data) { renderCollabMap(node, data); })
        .catch(function (err) {
          node.textContent = "Could not load the map data (" + err.message + ").";
        });
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
