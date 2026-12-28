/* Host a Správa nesdílejí stejné úložiště. Smazání údajů hosta nesmí sáhnout na objednávky. */
(function () {
  var GUEST = [
    "jidelna-host",
    "jidelna-moje",
    "jidelna-kosik",
    "jidelna-firma-udaje",
    "jidelna-firma-lide",
    "jidelna-firma-minule",
    "jidelna-firma-volby",
    "jidelna-firma-pocty",
    "jidelna-firma-vzkaz",
    "jidelna-zamestnanec-jmeno",
    "jidelna-corporate-orders",
    "jidelna-souhlas",
    "jidelna-souhlas-mereni",
    "jidelna-staly-odber",
    "jidelna-karticka",
    "jidelna-anketa",
    "jidelna-hlas",
    "jidelna-hlas-kod",
    "jidelna-listek",
    "jidelna-podoby",
  ];
  var OWNER = [
    "jidelna-u-peryho-demo-orders",
    "jidelna-u-peryho-demo-inquiries",
    "jidelna-u-peryho-demo-subscribers",
    "jidelna-u-peryho-sheets-webhook",
    "jidelna-u-peryho-menu-kod",
    "jidelna-pantry-norms",
    "jidelna-pantry-plans",
    "pery-os-theme",
    "pery-stale-odbery",
    "pery-historie",
    "pery-alergeny",
    "pery-anketa",
    "pery-hlidac-klid",
  ];

  function forgetGuest() {
    GUEST.forEach(function (key) {
      try {
        localStorage.removeItem(key);
        sessionStorage.removeItem(key);
      } catch (e) {}
    });
  }

  document.addEventListener(
    "click",
    function (event) {
      var btn = event.target && event.target.closest && event.target.closest("button");
      if (!btn) return;
      if (!/Smazat moje údaje/.test(btn.textContent || "")) return;
      event.preventDefault();
      event.stopPropagation();
      forgetGuest();
      btn.textContent = "Hotovo, údaje hosta jsou smazané";
    },
    true,
  );

  try {
    if (localStorage.getItem("pery-os-theme") === "dark") localStorage.setItem("pery-os-theme", "brand");
  } catch (e) {}

  window.PERY_PRIVACY = { GUEST: GUEST, OWNER: OWNER, forgetGuest: forgetGuest };
})();
