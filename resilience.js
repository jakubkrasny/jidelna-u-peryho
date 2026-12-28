/* Drží jídelníček na očích i při výpadku sítě a nikdy neukáže anglickou chybovou stránku. */
(function () {
  var BASE = "/jidelna-u-peryho/";
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register(BASE + "sw.js", { updateViaCache: "none" }).catch(function () {});
  }
  var NOTE_ID = "pery-freshness";
  var savedHtml = "";
  var savedMenu = null;

  function czechDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
    if (!m) return "";
    return Number(m[3]) + ". " + Number(m[2]) + ".";
  }

  function stamp(menuFile) {
    if (!menuFile) return { range: "", verified: "", days: [] };
    var kdy = menuFile.kdy || "";
    var days = (menuFile.menu && menuFile.menu.days) || [];
    var first = days[0] && days[0].date;
    var last = days.length ? days[days.length - 1].date : "";
    var range = first && last ? czechDate(first) + "–" + czechDate(last) : "";
    var when = kdy ? new Date(kdy) : null;
    var verified =
      when && !isNaN(when)
        ? when.toLocaleString("cs-CZ", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })
        : "";
    return { range: range, verified: verified, days: days };
  }

  function showNote(text) {
    var el = document.getElementById(NOTE_ID);
    if (!el) {
      el = document.createElement("p");
      el.id = NOTE_ID;
      el.setAttribute("role", "status");
      (document.body || document.documentElement).appendChild(el);
    }
    el.textContent = text;
  }

  function menuLooksCurrent(info) {
    if (!info || !info.days || !info.days.length) return false;
    var today = new Date();
    var iso = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    return info.days[info.days.length - 1].date >= iso;
  }

  function dishName(text) {
    return String(text || "").split(",")[0].trim();
  }

  function renderFallback(file) {
    var menu = (file && file.menu) || {};
    var days = menu.days || [];
    var day = days[0] || {};
    var prices = menu.prices || { menuCash: 160, grillCash: 180 };
    var dishes = [
      [day.first, day.firstGrill],
      [day.second, day.secondGrill],
      [day.third, day.thirdGrill],
    ].filter(function (row) {
      return row[0];
    });
    var html =
      '<main class="site" style="max-width:40rem;margin:24px auto;padding:0 16px 40px;font-family:Rubik,sans-serif;color:#2a2723">' +
      '<p style="font-weight:700">Jídelna U Peryho</p>' +
      "<h1>Oběd s polévkou za " +
      (prices.menuCash || 160) +
      " Kč</h1>" +
      '<section class="note" style="background:#fff;border-radius:22px;padding:18px;margin-top:16px">' +
      "<h2>" +
      (day.closed ? "Tento den máme zavřeno" : "Menu") +
      "</h2>" +
      (day.soup ? "<p>Polévka: " + day.soup + " · v ceně</p>" : "") +
      "<ul style='padding:0;list-style:none'>" +
      dishes
        .map(function (row) {
          var price = row[1] ? prices.grillCash || 180 : prices.menuCash || 160;
          return (
            "<li style='display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid #eee'><span><b>" +
            dishName(row[0]) +
            "</b><br><small>" +
            String(row[0]).split(",").slice(1).join(",").trim() +
            "</small></span><span>" +
            price +
            ' Kč <button type="button" class="count__add" style="width:42px;height:42px;border:0;border-radius:50%;background:#f7d417;font-weight:800">+</button></span></li>'
          );
        })
        .join("") +
      "</ul>" +
      '<p><a href="tel:+420736681661">Zavolat +420 736 681 661</a></p>' +
      "</section></main>";
    document.body.innerHTML = html;
    var info = stamp(file);
    showNote(
      "Bez signálu. Poslední ověřené menu" +
        (info.verified ? " " + info.verified : "") +
        (info.range ? " (" + info.range + ")" : "") +
        ".",
    );
  }

  function restoreIfCrashed() {
    var text = (document.body && document.body.innerText) || "";
    if (!/This page couldn.t load|Reload to try again/i.test(text)) return false;
    if (savedHtml && savedHtml.indexOf("Pikantní") !== -1) {
      document.open();
      document.write(savedHtml);
      document.close();
    } else {
      renderFallback(savedMenu);
    }
    return true;
  }

  function snapshot() {
    try {
      savedHtml = "<!DOCTYPE html>" + document.documentElement.outerHTML;
    } catch (e) {}
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", snapshot);
  else snapshot();
  window.addEventListener("load", snapshot);

  fetch(BASE + "menu.json", { cache: "no-cache" })
    .then(function (r) {
      return r.ok ? r.json() : Promise.reject();
    })
    .then(function (file) {
      savedMenu = file;
      try {
        localStorage.setItem("jidelna-u-peryho-menu-overene", JSON.stringify({ at: Date.now(), file: file }));
      } catch (e) {}
      var info = stamp(file);
      if (!navigator.onLine) {
        showNote(
          "Bez signálu. Poslední ověřené menu" +
            (info.verified ? " " + info.verified : "") +
            (info.range ? " (" + info.range + ")" : "") +
            ".",
        );
      } else if (!menuLooksCurrent(info)) {
        showNote("Poslední ověřené menu" + (info.range ? " " + info.range : "") + ". Nový lístek ještě není ověřený.");
      }
    })
    .catch(function () {
      var cached = null;
      try {
        cached = JSON.parse(localStorage.getItem("jidelna-u-peryho-menu-overene") || "null");
      } catch (e) {}
      savedMenu = cached && cached.file;
      var info = stamp(savedMenu);
      showNote(
        "Bez signálu. Poslední ověřené menu" +
          (info.verified ? " " + info.verified : "") +
          (info.range ? " (" + info.range + ")" : "") +
          ". Starší lístek neukazujeme jako dnešní.",
      );
    });

  window.addEventListener("offline", function () {
    var info = stamp(savedMenu);
    showNote(
      "Bez signálu. Poslední ověřené menu" +
        (info.verified ? " " + info.verified : "") +
        (info.range ? " (" + info.range + ")" : "") +
        ".",
    );
  });

  var obs = new MutationObserver(function () {
    restoreIfCrashed();
  });
  obs.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("error", function () {
    setTimeout(restoreIfCrashed, 0);
  });
  window.addEventListener("unhandledrejection", function () {
    setTimeout(restoreIfCrashed, 0);
  });

  function syncWalk() {
    var fly = document.querySelector(".fly");
    if (!fly) {
      document.documentElement.classList.remove("in-walk");
      return;
    }
    var box = fly.getBoundingClientRect();
    var walking = box.top < window.innerHeight * 0.72 && box.bottom > window.innerHeight * 0.28;
    document.documentElement.classList.toggle("in-walk", walking);
  }
  window.addEventListener("scroll", syncWalk, { passive: true });
  window.addEventListener("resize", syncWalk);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", syncWalk);
  else syncWalk();
})();
