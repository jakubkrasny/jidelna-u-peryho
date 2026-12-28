/**
 * JÍDELNA U PERYHO – AUTOPILOT v19 (Google Apps Script)
 *
 * PRVNÍ SPUŠTĚNÍ: stačí nová prázdná tabulka. Nahoře vyber funkci "nastavit" a klikni na Spustit.
 * Sama založí listy, sloupce, roletky, vzorce i čtyři časovače.
 * Potom Nasadit → Nové nasazení → Webová aplikace (Spustit jako: Já, Přístup: Kdokoli).
 * Nakonec v tabulce U Peryho → Vyzkoušet tabulku. Řekne, co ještě nesedí, a nikomu nic nepošle.
 *
 * Po nastavení je ZAPNUTÝ TESTOVACÍ REŽIM: všechny e-maily chodí jen tobě, ne Hanušovi ani hostům.
 * Přepíná se v tabulce v menu "U Peryho".
 *
 * Při prvním spuštění se Google zeptá na oprávnění. Zaškrtni VŠECHNA, jinak by časovače a e-maily nefungovaly.
 * Kalendář je kvůli akcím, připojení k jiným službám kvůli rejstříku ARES, Brevu a ochraně formulářů. Nic nestojí.
 *
 * SPRÁVA: ukazuje objednávky a ukládá jídelníček, jen po přihlášení. Heslo si tabulka vymyslí sama
 * a ukáže ho v menu "U Peryho" → "Heslo do Správy". Na webu ani v jeho kódu heslo není.
 * Stejné menu umí heslo vyměnit a odhlásit všechna zařízení, třeba když se ztratí telefon.
 */
var VERSION = 19;
var HANUS_EMAIL = 'hanus.peroutka@seznam.cz';
var PHONE = '+420 736 681 661';
var ADDRESS = 'Pávovská 3138/75, Bedřichov, 586 01 Jihlava';
/** Adresa webu pro hosty. Jiná se zadává v tabulce, U Peryho → Adresa webu a Správy, tady se nic nepřepisuje. */
var WEB_URL = 'https://jakubkrasny.cz/jidelna-u-peryho/';
var SENDER = 'Jídelna U Peryho';
var TZ = 'Europe/Prague';
var CLOSING = '13:30';
var MAX_WELCOME_PER_DAY = 60;
/** Při zkoušce tabulky se neposílá nic, ani majiteli. */
var QUIET = false;

var S_ORDERS = 'Objednávky';
var S_SUBS = 'Odběratelé menu';
var S_CATERING = 'Catering & Akce';
var S_FIRMS = 'Firemní týdenní objednávky';
var S_MENU = 'Týdenní menu';
var MENU_COLS = 11;
var MAX_DAYS = 10;
var S_KITCHEN = 'Přehled pro kuchyň';
var S_CALC = 'Kalkulačka surovin';
var S_STANDING = 'Stálé odběry';
var S_ALLERGENS = 'Alergeny';
var S_VOTES = 'Hlasy ankety';
var S_CRM = 'Oslovené firmy';
var S_WASTE = 'Zbytky';
var S_CREDIT = 'Předplacené obědy';
var S_CLOSE = 'Denní uzávěrky';
var S_NOTES = 'Nastavení Správy';
var S_RECIPES = 'Receptury';
var S_STOCK = 'Sklad';
var S_TEST = 'Zkouška tabulky';
var S_CAL = 'Zápisy v kalendáři';
var DAYS = ['', 'Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota', 'Neděle'];

/* ---------- Pomocné ---------- */

function clean(v, max) {
  var s = String(v == null ? '' : v).trim().slice(0, max || 500);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}
function show_(v) { return String(v == null ? '' : v).replace(/^'/, ''); }
function esc(v) {
  return show_(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function num_(v, max) {
  var n = Math.round(Number(v));
  return isFinite(n) && n > 0 ? Math.min(n, max || 1000000) : 0;
}
function isEmail_(v) { return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(String(v || '')) && String(v).length <= 160; }
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function fail_(message) { return json_({ ok: false, error: message }); }
function fmt_(date, pattern) { return Utilities.formatDate(date, TZ, pattern); }
function todayIso_() { return fmt_(new Date(), 'yyyy-MM-dd'); }
function isoDate_(iso) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(iso || '')) ? Utilities.parseDate(iso, TZ, 'yyyy-MM-dd') : null;
}
function isDate_(v) { return Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime()); }
function dayName_(date) { return DAYS[Number(fmt_(date, 'u'))]; }
function dayLabel_(date) { return dayName_(date) + ' ' + fmt_(date, 'd. M.'); }
/** Datum z buňky: skutečné datum, nebo text jako "Út 22. 12." */
function cellIso_(dateCell, textCell) {
  if (isDate_(dateCell)) return fmt_(dateCell, 'yyyy-MM-dd');
  if (isDate_(textCell)) return fmt_(textCell, 'yyyy-MM-dd');
  var m = String(textCell || '').match(/(\d{1,2})\.\s*(\d{1,2})\.(?:\s*(\d{4}))?/);
  if (!m) return '';
  var today = todayIso_();
  var year = Number(m[3] || today.slice(0, 4));
  if (!m[3] && Number(m[2]) === 1 && today.slice(5, 7) === '12') year++;
  return year + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
}
/** Vrátí důvod, proč na tenhle den už objednat nejde, nebo prázdný text. */
function dayClosed_(iso) {
  var date = isoDate_(iso);
  if (!date) return 'Vyberte den z jídelníčku.';
  if (Number(fmt_(date, 'u')) > 5) return 'O víkendu nevaříme.';
  var today = todayIso_();
  if (iso < today) return dayLabel_(date) + ' už proběhlo. Vyberte prosím jiný den.';
  if (iso === today && fmt_(new Date(), 'HH:mm') >= CLOSING) return 'Dnešní výdej už skončil. Vyberte prosím jiný den.';
  return '';
}
function props_() { return PropertiesService.getScriptProperties(); }
function isTest_() { return props_().getProperty('OSTRY_PROVOZ') !== 'ano'; }
function ownerEmail_() { return Session.getEffectiveUser().getEmail(); }
/** Adresa stránky na webu pro hosty. */
function web_(path) { return (props_().getProperty('WEB') || WEB_URL) + path; }
/** Kde se otevírá Správa. Dokud nemá vlastní adresu, je na webu pod #sprava. */
function desk_() { var own = props_().getProperty('SPRAVA'); return own ? own : web_('#sprava'); }
function sheet_(name) {
  var s = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!s) throw new Error('Chybí list "' + name + '".');
  return s;
}
/** @param {GoogleAppsScript.Spreadsheet.Sheet} sheet */
function addRows_(sheet, rows) {
  var start = sheet.getLastRow() + 1;
  var missing = start + rows.length - 1 - sheet.getMaxRows();
  if (missing > 0) sheet.insertRowsAfter(sheet.getMaxRows(), missing);
  sheet.getRange(start, 1, rows.length, rows[0].length).setValues(rows);
}
/** @param {GoogleAppsScript.Spreadsheet.Sheet} sheet */
function hasId_(sheet, column, id) {
  var last = sheet.getLastRow();
  if (!id || last < 2) return false;
  return sheet.getRange(2, column, last - 1, 1).getValues().some(function (r) { return String(r[0]) === id; });
}

/** Adresa aplikace bez firemní domény, aby šla otevřít i bez přihlášení k firemnímu účtu. */
function publicUrl_(url) {
  return String(url || '').replace(/\/a\/(?:macros\/)?[^\/]+\/(?:macros\/)?s\//, '/macros/s/');
}
function rememberUrl_() {
  var url = publicUrl_(ScriptApp.getService().getUrl());
  if (/\/exec$/.test(url) && props_().getProperty('EXEC_URL') !== url) props_().setProperty('EXEC_URL', url);
}

/** V testovacím režimu jde každý e-mail jen majiteli skriptu. */
function send_(to, subject, text, html, replyTo, bulk) {
  if (QUIET) return;
  var test = isTest_();
  if (bulk && !test && brevoMail_(to, subject, text, html)) return;
  MailApp.sendEmail({
    to: test ? ownerEmail_() : to,
    subject: (test ? '[TEST, jinak pro ' + to + '] ' : '') + subject,
    body: text,
    htmlBody: html,
    name: SENDER,
    replyTo: replyTo || HANUS_EMAIL
  });
}
function notify_(subject, text, html, replyTo) {
  try { send_(HANUS_EMAIL, subject, text, html, replyTo); } catch (err) { console.error('E-mail Hanušovi neodešel: ' + err); }
}
function frame_(title, inner) {
  return '<div style="font-family:Rubik,Arial,sans-serif;max-width:620px;margin:0 auto;color:#2A2723;">' +
    '<div style="background:#2A2723;color:#F7D417;padding:16px 20px;font-weight:bold;font-size:18px;">' + esc(title) + '</div>' +
    '<div style="background:#F8F6F1;border:1px solid #E2DDD4;padding:18px 20px;line-height:1.5;">' + inner + '</div></div>';
}
function line_(label, value) { return value === '' || value == null ? '' : '<p style="margin:0 0 8px;"><strong>' + esc(label) + ':</strong> ' + esc(value) + '</p>'; }
function button_(url, label) {
  return '<p style="margin:16px 0 0;"><a href="' + esc(url) + '" style="display:inline-block;background:#2A2723;color:#F7D417;padding:11px 18px;text-decoration:none;font-weight:bold;">' + esc(label) + '</a></p>';
}
function sheetUrl_() { return SpreadsheetApp.getActiveSpreadsheet().getUrl(); }

/* ---------- Příjem z webu ---------- */

/** Co smí poslat kdokoli z webu. Všechno ostatní chce přihlášení, i typ, na který by se tu zapomnělo. */
var PUBLIC_TYPES = ['login', 'logout', 'ares', 'order', 'catering', 'subscribe', 'corporate_weekly', 'standing_new', 'standing_get', 'standing_day', 'standing_end', 'togo', 'vote'];

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    rememberUrl_();
    var data = JSON.parse((e && e.postData && e.postData.contents) || '{}') || {};
    if (PUBLIC_TYPES.indexOf(String(data.type)) < 0) {
      var shut = locked_(data);
      if (shut) return shut;
    }
    if (data.type === 'login') return login_(data);
    if (data.type === 'logout') return logout_(data);
    if (data.type === 'owner_all') return ownerAll_();
    if (data.type === 'owner_sessions') return ownerSessions_(data);
    if (data.type === 'owner_logout_all') return logoutAll_(data);
    if (data.type === 'owner_import') return ownerImport_(data);
    if (data.type === 'owner_closeouts') return json_({ ok: true, rows: closeouts_() });
    if (data.type === 'closeout_save') return closeoutSave_(data);
    if (data.type === 'note_save') return noteSave_(data);
    if (data.type === 'recipe_save') return recipeSave_(data);
    if (data.type === 'recipe_delete') return recipeDelete_(data);
    if (data.type === 'stock_save') return stockSave_(data);
    if (data.type === 'ares') return ares_(data);
    if (/^(order|catering|subscribe|corporate_weekly|standing_new|togo)$/.test(String(data.type))) {
      var robot = robot_(data);
      if (robot) return robot;
    }
    if (data.type === 'order') return order_(data);
    if (data.type === 'catering') return catering_(data);
    if (data.type === 'subscribe') return subscribe_(data);
    if (data.type === 'corporate_weekly') return corporate_(data);
    if (data.type === 'menu') return saveMenu_(data);
    if (data.type === 'last') return saveLast_(data);
    if (data.type === 'standing_new') return standingNew_(data);
    if (data.type === 'standing_get') return standingGet_(data);
    if (data.type === 'standing_day') return standingDay_(data);
    if (data.type === 'standing_end') return standingEnd_(data);
    if (data.type === 'owner_standing') return json_({ ok: true, list: standings_().map(publicStanding_) });
    if (data.type === 'owner_standing_state') return standingState_(data);
    if (data.type === 'vote') return vote_(data);
    if (/^poll_(set|add|end|off)$/.test(String(data.type))) return pollOwner_(data);
    if (data.type === 'reopen') return saveReopen_(data);
    if (data.type === 'owner_crm') return json_({ ok: true, firms: crm_().map(publicFirm_), last: lastOrders_(), days: firmDays_(), open: openDays_() });
    if (data.type === 'crm_save') return crmSave_(data);
    if (data.type === 'crm_delete') return crmDelete_(data);
    if (data.type === 'owner_leads') return json_({ ok: true, leads: leads_().map(publicLead_) });
    if (data.type === 'lead_save') return leadSave_(data);
    if (data.type === 'lead_delete') return leadDelete_(data);
    if (data.type === 'togo') return togoOrder_(data);
    if (data.type === 'owner_togo') return json_({ ok: true, orders: togoOrders_().map(publicTogo_) });
    if (data.type === 'togo_save') return togoSave_(data);
    if (data.type === 'owner_services') return json_(services_());
    if (data.type === 'services_save') return servicesSave_(data);
    if (data.type === 'brevo_sync') return brevoSync_(data);
    if (data.type === 'owner_credits') return json_({ ok: true, moves: moves_().map(publicMove_) });
    if (data.type === 'credit_save') return creditSave_(data);
    if (data.type === 'credit_delete') return creditDelete_(data);
    if (data.type === 'owner_dishes') return json_({ ok: true, sales: sales_() });
    if (data.type === 'owner_waste') return json_({ ok: true, rows: waste_() });
    if (data.type === 'waste_save') return wasteSave_(data);
    if (data.type === 'owner_history') return history_(data);
    if (data.type === 'owner_orders') return ownerOrders_();
    if (data.type === 'owner_status') return ownerStatus_(data);
    return fail_('Neznámý typ zprávy.');
  } catch (err) {
    console.error(err);
    return fail_('Zápis se nepovedl. Zavolejte prosím do jídelny.');
  } finally {
    lock.releaseLock();
  }
}

function order_(d) {
  var sheet = sheet_(S_ORDERS);
  var closed = dayClosed_(d.dayDate);
  if (closed) return fail_(closed);
  var name = clean(d.name, 120), phone = clean(d.phone, 40), id = clean(d.id, 40);
  if (!name || !phone) return fail_('Doplňte jméno a telefon.');
  if (hasId_(sheet, 13, id)) return json_({ ok: true, id: id, duplicate: true });

  var late = weekendClosed_(d);
  if (late) return fail_(late);
  var card = d.method === 'card';
  var prices = readMenu_().prices;
  var dishes = [];
  if (num_(d.firstCount, 200)) {
    dishes.push({ name: (d.firstGrill ? 'GRIL ' : '') + show_(clean(d.firstName)), count: num_(d.firstCount, 200),
      unit: d.firstGrill ? (card ? prices.grillCard : prices.grillCash) : (card ? prices.menuCard : prices.menuCash) });
  }
  if (num_(d.secondCount, 200)) {
    dishes.push({ name: (d.secondGrill ? 'GRIL ' : '') + show_(clean(d.secondName)), count: num_(d.secondCount, 200),
      unit: d.secondGrill ? (card ? prices.grillCard : prices.grillCash) : (card ? prices.menuCard : prices.menuCash) });
  }
  if (num_(d.thirdCount, 200)) {
    dishes.push({ name: (d.thirdGrill ? 'GRIL ' : '') + show_(clean(d.thirdName)), count: num_(d.thirdCount, 200),
      unit: d.thirdGrill ? (card ? prices.grillCard : prices.grillCash) : (card ? prices.menuCard : prices.menuCash) });
  }
  if (!dishes.length) return fail_('Vyberte aspoň jednu porci.');
  var iso = String(d.dayDate), wanted = [[d.firstName, d.firstCount], [d.secondName, d.secondCount], [d.thirdName, d.thirdCount]].filter(function (x) { return num_(x[1], 200); }).map(function (x) { return { name: String(x[0] || '').trim(), count: num_(x[1], 200) }; });
  var stop = soldOut_(iso, wanted) || shortLast_(iso, wanted) || late_(iso, wanted);
  if (stop) return fail_(stop);
  var last = last_();
  if (last && last.price && last.date === iso && minutesNow_() >= last.from) dishes.forEach(function (x) { if (x.name.replace(/^GRIL /, '') === last.name) x.unit = last.price; });

  var delivery = d.fulfillment === 'delivery', how = how_(d);
  var pay = card ? 'Kartou / stravenkou' : 'Hotově';
  var date = isoDate_(d.dayDate), now = new Date();
  var portions = 0, total = 0;
  // Každé jídlo má vlastní řádek, jinak by kalkulačka surovin počítala porce dvakrát.
  // Polévka navíc a pití nejsou porce. Kuchyň je má v poznámce, cena se přičte k prvnímu jídlu.
  var more = extras_(), plus = (Array.isArray(d.extras) ? d.extras : []).slice(0, 8).reduce(function (sum, x) {
    var e = more.filter(function (m) { return m.name === String(x && x.name); })[0];
    return sum + (e ? e.price * num_(x.count, 50) : 0);
  }, 0);
  addRows_(sheet, dishes.map(function (x, i) {
    var price = x.count * x.unit + (i ? 0 : plus);
    portions += x.count;
    total += price;
    return [now, dayLabel_(date), name, phone, how, delivery ? clean(d.address, 200) : '', pay, clean(x.name), x.count, price, clean(d.note, 600), 'Nová', id, date, clean(d.soup, 160)];
  }));

  takeLast_(iso, wanted);

  var list = dishes.map(function (x) { return x.count + '× ' + x.name; }).join('\n');
  notify_('Nová objednávka ' + dayLabel_(date) + ': ' + portions + ' porcí, ' + show_(name),
    [dayLabel_(date), show_(name) + ', ' + show_(phone), how + (delivery ? ': ' + (d.address || '') : ''), list, 'Celkem ' + total + ' Kč, ' + pay, d.note ? 'Poznámka: ' + d.note : '', sheetUrl_()].join('\n'),
    frame_('Nová objednávka · ' + dayLabel_(date),
      line_('Zákazník', show_(name) + ', ' + show_(phone)) + line_('Předání', how) + line_('Adresa', delivery ? d.address : '') +
      '<p style="margin:0 0 8px;font-size:17px;"><strong>' + esc(list).replace(/\n/g, '<br>') + '</strong></p>' +
      line_('Celkem', total + ' Kč, ' + pay) + line_('Poznámka', d.note) + button_(sheetUrl_(), 'Otevřít tabulku')));
  return json_({ ok: true, id: id });
}

function how_(d) {
  return d.fulfillment === 'delivery' ? 'Rozvoz do firmy' : d.pickupMode === 'own' ? 'Vlastní kastrůlek' : d.pickupMode === 'box' ? 'Vyzvednutí v jídelně (menu box)' : 'Vyzvednutí v jídelně';
}

function catering_(d) {
  var sheet = leadSheet_(), id = leadId_(d.id);
  if (hasId_(sheet, 10, id)) return json_({ ok: true, duplicate: true });
  var contact = String(d.contact || '').trim().slice(0, 160);
  if (contact.length < 3) return fail_('Doplňte jméno a telefon.');
  var mail = (contact.match(/[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+/) || [''])[0];
  var phone = (contact.replace(mail, '').match(/\+?\d[\d\s]{7,}\d/) || [''])[0].trim();
  var name = contact.replace(mail, '').replace(phone, '').replace(/^[\s,;\-–]+|[\s,;\-–]+$/g, '');
  var original = String(d.eventType || '');
  // List povoluje jen hodnoty z roletky.
  var kind = /svatb/i.test(original) ? 'Svatba' : /narozenin/i.test(original) ? 'Narozeniny' : /catering/i.test(original) ? 'Catering' : 'Jiné';
  var date = isoDate_(d.date);
  var guests = num_((String(d.guests || '').match(/\d+/) || [0])[0], 5000);
  var note = [kind === 'Jiné' ? original : '', String(d.note || '')].filter(String).join(': ');
  addRows_(sheet, [[new Date(), date || '', kind, clean(name), clean(phone), clean(mail), guests || '', clean(note, 1600), 'Nová poptávka', id, '', '', '', clean(original, 60), '', '', '', '', '', '', '', '', '', d.wait === true ? 'Ano' : '', '']]);
  var when = date ? fmt_(date, 'd. M. yyyy') : 'neuveden';
  notify_('Nová poptávka: ' + original + ', termín ' + when,
    [original, 'Termín: ' + when, 'Hostů: ' + (d.guests || 'neuvedeno'), 'Kontakt: ' + contact, 'Poznámka: ' + (d.note || '–'), sheetUrl_()].join('\n'),
    frame_('Nová poptávka · ' + original, line_('Termín', when) + line_('Hostů', d.guests || 'neuvedeno') + line_('Kontakt', contact) + line_('Poznámka', d.note) + button_(sheetUrl_(), 'Otevřít tabulku')),
    mail);
  return json_({ ok: true });
}

function week_(date) {
  var monday = new Date(date.getTime() - (Number(fmt_(date, 'u')) - 1) * 86400000 + 43200000);
  return fmt_(monday, 'd. M.') + ' – ' + fmt_(new Date(monday.getTime() + 4 * 86400000), 'd. M. yyyy');
}
function corporate_(d) {
  var sheet = sheet_(S_FIRMS);
  var id = clean(d.id, 40), company = clean(d.company, 120);
  var input = Array.isArray(d.rows) ? d.rows.slice(0, 1000) : [];
  if (!company) return fail_('Doplňte název firmy.');
  firmNote_(sheet);
  var note = clean(d.note, 600);
  if (hasId_(sheet, 14, id)) return json_({ ok: true, id: id, duplicate: true });
  var pack = d.packaging === 'box' ? 'Menu boxy' : 'Vlastní kastrůlky';
  var pay = d.payment === 'cash' ? 'Hotově' : 'Kartou / stravenkou';
  var by = d.mode === 'employee' ? 'Zaměstnanec sám' : 'Šéf / firma';
  var contact = clean([d.contact, d.address].filter(String).join(' / '), 360);
  var rows = [], byDay = {}, portions = 0, total = 0, now = new Date();
  for (var i = 0; i < input.length; i++) {
    var r = input[i] || {}, count = num_(r.pocet, 1000);
    if (!count || !r.jidlo) continue;
    var closed = dayClosed_(r.den);
    if (closed) return fail_(closed);
    var date = isoDate_(r.den);
    rows.push([now, week_(date), dayName_(date), company, clean(r.zamestnanec, 120), clean(r.jidlo, 240), count, pack, pay, num_(r.cena), by, contact, 'Nová', id, date, clean(r.polevka, 160), note]);
    portions += count;
    total += num_(r.cena);
    (byDay[r.den] = byDay[r.den] || []).push(count + '× ' + r.jidlo + (r.zamestnanec ? ' (' + r.zamestnanec + ')' : ''));
  }
  if (!rows.length) return fail_('Vyberte aspoň jedno jídlo.');
  var iso = todayIso_(), sums = {}, wanted = [];
  input.forEach(function (r) {
    if (!r || r.den !== iso || !num_(r.pocet, 1000)) return;
    var name = String(r.jidlo || '').replace(/^GRIL /, '').trim();
    sums[name] = (sums[name] || 0) + num_(r.pocet, 1000);
  });
  for (var name in sums) wanted.push({ name: name, count: sums[name] });
  var stop = soldOut_(iso, wanted) || shortLast_(iso, wanted) || late_(iso, wanted);
  if (stop) return fail_(stop);
  addRows_(sheet, rows);
  takeLast_(iso, wanted);
  var keys = Object.keys(byDay).sort();
  notify_('Firemní objednávka: ' + show_(company) + ', ' + portions + ' porcí',
    [show_(company), show_(contact), pack + ', ' + pay + ', zadal: ' + by].concat(note ? ['Poznámka: ' + show_(note)] : [], ['']).concat(keys.map(function (k) { return dayLabel_(isoDate_(k)) + '\n  ' + byDay[k].join('\n  '); }), ['', 'Celkem ' + total + ' Kč', sheetUrl_()]).join('\n'),
    frame_('Firemní objednávka · ' + show_(company),
      line_('Kontakt', show_(contact)) + line_('Balení a platba', pack + ', ' + pay) + line_('Zadal', by) + line_('Poznámka', show_(note)) + line_('Celkem', portions + ' porcí, ' + total + ' Kč') +
      keys.map(function (k) { return '<p style="margin:12px 0 0;"><strong>' + esc(dayLabel_(isoDate_(k))) + '</strong><br>' + byDay[k].map(esc).join('<br>') + '</p>'; }).join('') + button_(sheetUrl_(), 'Otevřít tabulku')));
  return json_({ ok: true, id: id });
}

/* ---------- Poslední porce ---------- */

function minutesNow_() { var t = fmt_(new Date(), 'HH:mm').split(':'); return Number(t[0]) * 60 + Number(t[1]); }

/** Dnešní nabídka posledních porcí, nebo null. Druhý den zmizí sama. */
function last_() {
  var raw = props_().getProperty('POSLEDNI_PORCE'), last = null;
  try { last = raw ? JSON.parse(raw) : null; } catch (err) { last = null; }
  return last && last.date === todayIso_() && last.left > 0 && fmt_(new Date(), 'HH:mm') < CLOSING ? last : null;
}
function saveLast_(d) {
  var current = last_();
  if (d.step !== undefined) {
    if (!current) return fail_('Poslední porce už jsou vypnuté.');
    current.left = Math.min(200, current.left + (Math.round(Number(d.step)) || 0));
    storeLast_(current);
  } else if (!d.last) {
    props_().deleteProperty('POSLEDNI_PORCE');
  } else {
    var slot = ['first', 'second', 'third'].indexOf(d.last.slot) >= 0 ? d.last.slot : '';
    var day = readMenu_().days.filter(function (x) { return x.date === d.last.date && x.date === todayIso_(); })[0];
    var left = num_(d.last.left, 200);
    if (!slot || !day || !day[slot] || !left) return fail_('Tohle jídlo dnes v tabulce není. Nejdřív uložte menu.');
    storeLast_({ date: day.date, slot: slot, name: day[slot], left: left, price: 0, from: num_(d.last.from, 809) });
  }
  return json_({ ok: true, menu: readMenu_() });
}
/** Na nule se jídlo v listu samo označí jako vyprodané. */
function storeLast_(last) {
  if (last.left > 0) { props_().setProperty('POSLEDNI_PORCE', JSON.stringify(last)); return; }
  props_().deleteProperty('POSLEDNI_PORCE');
  var sheet = sheet_(S_MENU), rows = sheet.getLastRow() - 1;
  if (rows < 1) return;
  sheet.getRange(2, 1, rows, 1).getValues().forEach(function (r, i) {
    if (isDate_(r[0]) && fmt_(r[0], 'yyyy-MM-dd') === last.date) sheet.getRange(i + 2, { first: 5, second: 8, third: 11 }[last.slot]).setValue(true);
  });
}
function shortLast_(iso, wanted) {
  var last = last_();
  if (!last || last.date !== iso) return '';
  var over = wanted.some(function (x) { return x.name === last.name && x.count > last.left; });
  return over ? 'Jídla ' + last.name.split(',')[0] + ' zbývá už jen ' + last.left + '×. Upravte prosím počet.' : '';
}
function soldOut_(iso, wanted) {
  var day = readMenu_().days.filter(function (x) { return x.date === iso; })[0];
  if (!day) return '';
  var gone = wanted.filter(function (x) { return ['first', 'second', 'third'].some(function (s) { return day[s] === x.name && day[s + 'SoldOut']; }); })[0];
  return gone ? gone.name.split(',')[0] + ' je právě vyprodané. Vyberte prosím jiné jídlo.' : '';
}
function takeLast_(iso, wanted) {
  var last = last_();
  if (!last || last.date !== iso) return;
  wanted.forEach(function (x) { if (x.name === last.name) last.left -= x.count; });
  storeLast_(last);
}

/* ---------- Pomocné listy ---------- */

function table_(name, head, widths) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), s = ss.getSheetByName(name);
  if (s) return s;
  s = ss.insertSheet(name);
  s.getRange(1, 1, 1, head.length).setValues([head]);
  s.getRange(1, 1, 1, head.length).setBackground('#2A2723').setFontColor('#F7D417').setFontWeight('bold');
  s.setFrozenRows(1);
  widths.forEach(function (w, i) { s.setColumnWidth(i + 1, w); });
  return s;
}
/** @param {GoogleAppsScript.Spreadsheet.Sheet} s */
function rows_(s, width) { var last = s.getLastRow(); return last < 2 ? [] : s.getRange(2, 1, last - 1, width).getValues(); }

/* ---------- Stálé firemní odběry ---------- */

function standingSheet_() {
  return table_(S_STANDING, ['Založeno', 'Firma', 'Kontakt', 'Adresa', 'Dny (1 = Po)', 'Jídlo I', 'Jídlo II', 'Jídlo III', 'Balení', 'Platba', 'Stav', 'Číslo', 'Klíč', 'Změny'], [130, 180, 200, 220, 100, 70, 70, 70, 130, 140, 150, 110, 60, 300]);
}
var STAND_STATE = { wait: 'Čeká na potvrzení', on: 'Aktivní', off: 'Pozastaveno', end: 'Ukončeno' };
function counts_(v) {
  var a = Array.isArray(v) ? v : [v && v.first, v && v.second, v && v.third];
  return { first: num_(a[0], 200), second: num_(a[1], 200), third: num_(a[2], 200) };
}
function total_(c) { return c.first + c.second + c.third; }
function standings_() {
  return rows_(standingSheet_(), 14).map(function (r, i) {
    var state = 'end', changes = {};
    for (var k in STAND_STATE) if (STAND_STATE[k] === r[10]) state = k;
    try { changes = JSON.parse(r[13] || '{}'); } catch (err) { changes = {}; }
    return { row: i + 2, id: String(r[11]), token: String(r[12]), company: String(r[1]), contact: String(r[2]), address: String(r[3]), days: String(r[4]).split(/\D+/).filter(String).map(Number), base: { first: num_(r[5], 200), second: num_(r[6], 200), third: num_(r[7], 200) }, pack: r[8] === 'Menu boxy' ? 'box' : 'pot', pay: r[9] === 'Hotově' ? 'cash' : 'card', state: state, changes: changes };
  }).filter(function (x) { return x.id && x.state !== 'end'; });
}
function publicStanding_(x) { return { id: x.id, token: '', company: x.company, contact: x.contact, address: x.address, days: x.days, base: x.base, pack: x.pack, pay: x.pay, state: x.state, changes: x.changes }; }

function standingNew_(d) {
  var x = d.standing || {}, base = counts_(x.base), id = String(x.id || ''), token = String(x.token || '');
  var days = (Array.isArray(x.days) ? x.days : []).map(Number).filter(function (n, i, all) { return n >= 1 && n <= 5 && all.indexOf(n) === i; }).sort();
  var company = clean(x.company, 120), contact = clean(x.contact, 160), address = clean(x.address, 200);
  if (!/^ST-[A-Z0-9]{4,20}$/.test(id) || token.length < 16 || !/^[A-Z0-9]+$/.test(token) || !company || !contact || !address || !days.length || !total_(base)) return fail_('Doplňte prosím firmu, kontakt, adresu, dny a počet porcí.');
  if (standings_().some(function (s) { return s.id === id; })) return json_({ ok: true });
  var cache = CacheService.getScriptCache(), key = 'NOVE_ODBERY_' + todayIso_(), made = Number(cache.get(key) || 0);
  if (made >= 30) return fail_('Dnes už nový odběr založit nejde. Zavolejte prosím do jídelny.');
  cache.put(key, String(made + 1), 21600);
  addRows_(standingSheet_(), [[new Date(), company, contact, address, days.join(', '), base.first, base.second, base.third, x.pack === 'box' ? 'Menu boxy' : 'Vlastní kastrůlky', x.pay === 'card' ? 'Kartou / stravenkou' : 'Hotově', STAND_STATE.wait, id, token, '{}']]);
  notify_('Nový stálý odběr: ' + show_(company) + ', ' + total_(base) + ' porcí denně',
    [show_(company), show_(contact), show_(address), 'Dny: ' + days.map(function (n) { return DAYS[n]; }).join(', '), 'Potvrďte ho ve Správě na webu v části Objednávky.', desk_()].join('\n'),
    frame_('Nový stálý odběr', line_('Firma', show_(company)) + line_('Kontakt', show_(contact)) + line_('Adresa', show_(address)) + line_('Dny', days.map(function (n) { return DAYS[n]; }).join(', ')) + line_('Porcí denně', total_(base)) + button_(desk_(), 'Potvrdit ve Správě')));
  return json_({ ok: true });
}
function ownStanding_(d) {
  return standings_().filter(function (x) { return x.id === String(d.id || '') && x.token && x.token === String(d.token || ''); })[0] || null;
}
function standingGet_(d) {
  var x = ownStanding_(d);
  return x ? json_({ ok: true, standing: publicStanding_(x) }) : fail_('Odběr už v jídelně není.');
}
function standingDay_(d) {
  var x = ownStanding_(d);
  if (!x) return fail_('Odběr už v jídelně není. Zavolejte prosím.');
  var today = todayIso_(), limit = fmt_(new Date(Date.now() + 40 * 86400000), 'yyyy-MM-dd'), keys = Object.keys(d.changes || {}).sort().slice(0, 14), lines = [];
  for (var i = 0; i < keys.length; i++) {
    var iso = keys[i], date = isoDate_(iso);
    if (!date || iso < today || iso > limit || Number(fmt_(date, 'u')) > 5) return fail_('Tenhle den změnit nejde.');
    if (pastCutoff_(iso)) return fail_('Dnešek jde měnit jen do ' + cutoffText_() + '. Zavolejte prosím do jídelny.');
    x.changes[iso] = counts_(d.changes[iso]);
    lines.push(dayLabel_(date) + ': ' + (total_(x.changes[iso]) ? total_(x.changes[iso]) + ' porcí (' + x.changes[iso].first + ' / ' + x.changes[iso].second + ' / ' + x.changes[iso].third + ')' : 'nic'));
  }
  if (!lines.length) return fail_('Není co změnit.');
  for (var old in x.changes) if (old < today) delete x.changes[old];
  standingSheet_().getRange(x.row, 14).setValue(JSON.stringify(x.changes));
  notify_('Změna odběru: ' + x.company, [x.company].concat(lines).join('\n'), frame_('Změna stálého odběru · ' + x.company, '<p>' + lines.map(esc).join('<br>') + '</p>'));
  return json_({ ok: true, standing: publicStanding_(x) });
}
function standingEnd_(d) {
  var x = ownStanding_(d);
  if (!x) return json_({ ok: true });
  standingSheet_().getRange(x.row, 11).setValue(STAND_STATE.end);
  notify_('Zrušený stálý odběr: ' + x.company, x.company + ' zrušila stálý odběr. ' + x.contact, frame_('Zrušený stálý odběr', line_('Firma', x.company) + line_('Kontakt', x.contact)));
  return json_({ ok: true });
}
function standingState_(d) {
  var x = standings_().filter(function (s) { return s.id === String(d.id || ''); })[0];
  if (!x || !STAND_STATE[d.state]) return fail_('Odběr v tabulce není.');
  standingSheet_().getRange(x.row, 11).setValue(STAND_STATE[d.state]);
  return json_({ ok: true });
}
/** Po uzávěrce zapíše dnešní stálé odběry mezi firemní objednávky. Každý jen jednou, i když se spustí víckrát. */
function writeStanding_() {
  var iso = todayIso_(), now = new Date(), weekday = Number(fmt_(now, 'u'));
  if (weekday > 5 || fmt_(now, 'HH:mm') < rules_().cutoff) return 0;
  var menu = readMenu_(), day = menu.days.filter(function (x) { return x.date === iso; })[0];
  if (!day) return 0;
  var open = ['first', 'second', 'third'].filter(function (s) { return day[s] && !day[s + 'SoldOut']; }), sheet = sheet_(S_FIRMS), out = [];
  if (!open.length) return 0;
  standings_().forEach(function (x) {
    var want = x.changes[iso] ? counts_(x.changes[iso]) : x.days.indexOf(weekday) >= 0 ? x.base : null, id = x.id + '-' + iso;
    if (x.state !== 'on' || !want || !total_(want) || hasId_(sheet, 14, id)) return;
    var sum = {};
    ['first', 'second', 'third'].forEach(function (s) { if (want[s]) { var to = open.indexOf(s) >= 0 ? s : open[0]; sum[to] = (sum[to] || 0) + want[s]; } });
    var date = isoDate_(iso), monday = isoDate_(mondayIso_(iso));
    for (var s in sum) {
      var grill = day[s + 'Grill'], card = x.pay === 'card', unit = grill ? (card ? menu.prices.grillCard : menu.prices.grillCash) : (card ? menu.prices.menuCard : menu.prices.menuCash);
      out.push([now, fmt_(monday, 'd. M.') + ' – ' + fmt_(new Date(monday.getTime() + 4 * 86400000 + 43200000), 'd. M. yyyy'), dayName_(date), clean(x.company, 120), '', clean((grill ? 'GRIL ' : '') + day[s], 240), sum[s], x.pack === 'box' ? 'Menu boxy' : 'Vlastní kastrůlky', x.pay === 'card' ? 'Kartou / stravenkou' : 'Hotově', sum[s] * unit, 'Šéf / firma', clean(x.contact + ' / ' + x.address, 360), 'Nová', id, date, clean(day.soup, 160)]);
    }
  });
  if (out.length) addRows_(sheet, out);
  return out.length;
}

/* ---------- Páteční anketa ---------- */

function voteSheet_() { return table_(S_VOTES, ['Kdy', 'Pátek', 'Jídlo', 'Volba', 'Kód telefonu'], [130, 110, 260, 70, 220]); }
/** Anketa, dokud pátek neproběhl. Hlasuje se do středy 18:00. */
function poll_() {
  var p = null;
  try { p = JSON.parse(props_().getProperty('ANKETA') || 'null'); } catch (err) { p = null; }
  return p && p.friday >= todayIso_() ? p : null;
}
function pollRuns_(p) {
  var last = fmt_(new Date(isoDate_(p.friday).getTime() - 2 * 86400000 + 43200000), 'yyyy-MM-dd'), today = todayIso_();
  return p.state === 'open' && (today < last || (today === last && fmt_(new Date(), 'HH:mm') < '18:00'));
}
function savePoll_(p) { props_().setProperty('ANKETA', JSON.stringify(p)); }
function vote_(d) {
  var p = poll_(), choice = Math.round(Number(d.choice)), voter = String(d.voter || '');
  if (!p || p.friday !== d.friday || !pollRuns_(p)) return fail_('Hlasování už skončilo.');
  if (!(choice >= 0 && choice <= 2) || !/^[a-z0-9]{16,40}$/.test(voter)) return fail_('Hlas se nepodařilo zapsat.');
  var sheet = voteSheet_(), list = rows_(sheet, 5).filter(function (r) { return cellIso_(r[1], '') === p.friday; });
  if (list.some(function (r) { return String(r[4]) === voter; })) return json_({ ok: true, poll: p, duplicate: true });
  // Strop proti robotům. Hanuš může hlasy od pultu přidat ručně dál.
  if (list.length >= 1000) return fail_('Hlasů je už moc, anketa je plná.');
  addRows_(sheet, [[new Date(), isoDate_(p.friday), clean(p.options[choice], 90), choice + 1, "'" + voter]]);
  p.votes[choice]++;
  savePoll_(p);
  return json_({ ok: true, poll: p });
}
function pollOwner_(d) {
  var p = poll_(), choice = Math.round(Number(d.type === 'poll_end' ? d.winner : d.choice));
  if (d.type === 'poll_off') {
    props_().deleteProperty('ANKETA');
  } else if (d.type === 'poll_set') {
    var x = d.poll || {}, date = isoDate_(x.friday), options = (Array.isArray(x.options) ? x.options : []).slice(0, 3).map(function (n) { return String(n || '').replace(/\s+/g, ' ').trim().slice(0, 90); });
    if (!date || Number(fmt_(date, 'u')) !== 5 || x.friday < todayIso_() || options.length !== 3 || options.some(function (n) { return n.length < 2; })) return fail_('Napište tři jídla a vyberte pátek.');
    // Nová anketa na stejný pátek začíná od nuly, staré hlasy se proto smažou.
    var s = voteSheet_(), keep = rows_(s, 5).filter(function (r) { return cellIso_(r[1], '') !== x.friday; }), had = s.getLastRow() - 1;
    if (had > 0) s.getRange(2, 1, had, 5).clearContent();
    if (keep.length) s.getRange(2, 1, keep.length, 5).setValues(keep);
    savePoll_({ friday: x.friday, options: options, votes: [0, 0, 0], state: 'open', winner: -1 });
  } else {
    if (!p || !(choice >= 0 && choice <= 2)) return fail_('Anketa teď neběží.');
    if (d.type === 'poll_add') p.votes[choice]++; else { p.state = 'done'; p.winner = choice; }
    savePoll_(p);
  }
  return json_({ ok: true, menu: readMenu_() });
}

/* ---------- K obědu navíc: polévka, pití ---------- */

/** Jen položky s cenou, kterou zadal Hanuš ve Správě. */
function cleanExtras_(list) {
  var seen = {};
  return (Array.isArray(list) ? list : []).map(function (x) {
    return { name: String(x && x.name || '').replace(/[,;:×]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40), price: Math.round(Number(x && x.price)) || 0 };
  }).filter(function (x) {
    var k = x.name.toLowerCase(), ok = x.name.length > 1 && x.price >= 1 && x.price <= 999 && !seen[k];
    seen[k] = true;
    return ok;
  }).slice(0, 8);
}
function meet_() { try { return cleanExtras_(JSON.parse(props_().getProperty('K_PORADE') || '[]')); } catch (err) { return []; } }
function extras_() { try { return cleanExtras_(JSON.parse(props_().getProperty('K_OBEDU') || '[]')); } catch (err) { return []; } }

/* ---------- Víkendový box ---------- */

/** Nastavení ze Správy: jestli se nabízí a která jídla se na víkend nehodí. */
function weekend_() {
  try {
    var x = JSON.parse(props_().getProperty('VIKEND') || 'null');
    return x ? { on: x.on === true, skip: (Array.isArray(x.skip) ? x.skip : []).map(String).slice(0, 30) } : null;
  } catch (err) { return null; }
}
/** Objednává se do čtvrtka 15:00, ať se nakoupí přesně. */
function weekendClosed_(d) {
  if (!/(^|; )Víkendový box(;|$)/.test(String(d.note || ''))) return '';
  var date = isoDate_(d.dayDate), rules = weekend_();
  if (!date || Number(fmt_(date, 'u')) !== 5) return 'Víkendový box se vydává v pátek.';
  if (!rules || !rules.on) return 'Víkendový box se tenhle týden nenabízí.';
  var thursday = fmt_(new Date(date.getTime() - 43200000), 'yyyy-MM-dd'), now = fmt_(new Date(), 'yyyy-MM-dd HH:mm');
  return now >= thursday + ' 15:00' ? 'Víkendové boxy se objednávají do čtvrtka 15:00.' : '';
}

/* ---------- Hlídač poptávek ---------- */

var LEAD_STATE = { new: 'Nová poptávka', offered: 'Odeslána nabídka', confirmed: 'Potvrzeno', done: 'Hotovo', lost: 'Zrušeno' };
/** @param {GoogleAppsScript.Spreadsheet.Sheet} s */
function extend_(s, col, names) {
  if (s.getRange(1, col).getValue() !== names[0] || s.getRange(1, col + names.length - 1).getValue() !== names[names.length - 1]) head_(s, col, names);
  return s;
}
function leadSheet_() { return extend_(sheet_(S_CATERING), 10, ['Č. poptávky', 'Odpovězeno', 'Upozornění', 'Cena akce (Kč)', 'Co poptávají', 'Kalkulace (vyplňuje Správa)', 'Po roce vyřešeno', 'Záloha (Kč)', 'Záloha do', 'Záloha vyžádána', 'Záloha zaplacena', 'Záloha upozornění', 'Nabídka před akcí', 'Nabídka upozornění', 'Chce vědět o volném termínu', 'Volná sobota nabídnuta']); }
/** @param {GoogleAppsScript.Spreadsheet.Sheet} s */
function firmNote_(s) { return extend_(s, 17, ['Poznámka']); }
function leadId_(v) { return /^AK-[A-Z0-9]{3,16}$/.test(String(v || '')) ? String(v) : 'AK-' + Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase(); }
/** Poptávky z webu i ty, které Hanuš do listu napíše rukou. Ruční dostanou číslo při prvním čtení. */
function leads_() {
  var sheet = leadSheet_();
  return rows_(sheet, 25).map(function (r, i) {
    if (!String(r[3]) && !String(r[4]) && !String(r[5])) return null;
    var id = String(r[9] || ''), state = 'new';
    if (!id) { id = leadId_(''); sheet.getRange(i + 2, 10).setValue(id); }
    for (var k in LEAD_STATE) if (LEAD_STATE[k] === r[8]) state = k;
    // Druh má vlastní sloupec, v poznámce by se opakoval.
    var asked = show_(r[13]), note = show_(r[7]);
    if (asked && note.indexOf(asked + ': ') === 0) note = note.slice(asked.length + 2);
    var touched = isDate_(r[10]) ? r[10] : null;
    // Stav změněný přímo v tabulce nemá čas odpovědi. Počítá se od chvíle, kdy se na něj přišlo.
    if (state === 'offered' && !touched) { touched = new Date(); sheet.getRange(i + 2, 11).setValue(touched); }
    return { row: i + 2, id: id, created: isDate_(r[0]) ? r[0] : null, kind: show_(r[13]) || String(r[2]) || 'Akce', date: cellDay_(r[1]), guests: num_(r[6], 5000), contact: [r[3], r[4], r[5]].map(show_).filter(String).join(', '), mail: show_(r[5]), note: note, state: state, touched: touched, told: num_(r[11], 9), price: num_(r[12], 9999999), calc: calc_(r[14]), again: cellDay_(r[15]),
      deposit: r[16] === '' && !r[18] ? null : { amount: num_(r[16], 9999999), due: cellDay_(r[17]), asked: isDate_(r[18]) ? r[18].toISOString() : '', paid: isDate_(r[19]) ? r[19].toISOString() : '' }, depositTold: num_(r[20], 9),
      upsell: cellDay_(r[21]), upsellTold: r[22] ? 1 : 0, wait: r[23] === 'Ano', offered: cellDay_(r[24]) };
  }).filter(function (x) { return x; });
}
function publicLead_(x) { return { id: x.id, created: x.created ? x.created.toISOString() : '', kind: x.kind, date: x.date, guests: x.guests, contact: x.contact, note: x.note, state: x.state, touched: x.touched ? x.touched.toISOString() : '', price: x.price, calc: x.calc, again: x.again, deposit: x.deposit, upsell: x.upsell, wait: x.wait, offered: x.offered }; }
function calc_(v) { try { var x = JSON.parse(String(v || 'null')); return x && typeof x === 'object' ? x : null; } catch (err) { return null; } }
function leadLine_(x) { return [x.kind, x.date ? fmt_(isoDate_(x.date), 'd. M. yyyy') : 'termín neuveden', x.guests ? 'hostů ' + x.guests : '', x.contact].filter(String).join(', '); }
function leadKind_(name) { return /svatb/i.test(name) ? 'Svatba' : /narozenin/i.test(name) ? 'Narozeniny' : /catering/i.test(name) ? 'Catering' : 'Jiné'; }
function leadSave_(d) {
  var sheet = leadSheet_(), known = {};
  leads_().forEach(function (x) { known[x.id] = x; });
  (Array.isArray(d.leads) ? d.leads : []).slice(0, 200).forEach(function (x) {
    var id = String(x && x.id || ''), contact = String(x && x.contact || '').trim().slice(0, 160);
    if (!/^AK-[A-Z0-9]{3,16}$/.test(id) || contact.length < 3) return;
    var mail = (contact.match(/[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+/) || [''])[0], phone = (contact.replace(mail, '').match(/\+?\d[\d\s]{7,}\d/) || [''])[0].trim();
    var name = contact.replace(mail, '').replace(phone, '').replace(/^[\s,;\-–]+|[\s,;\-–]+$/g, '');
    var old = known[id], state = LEAD_STATE[x.state] ? x.state : 'new', at = new Date(x.created), touched = new Date(x.touched || '');
    var row = [old && old.created || (isNaN(at.getTime()) ? new Date() : at), isoDate_(x.date) || '', leadKind_(String(x.kind || '')), clean(name), clean(phone), clean(mail), num_(x.guests, 5000) || '', clean(x.note, 1600), LEAD_STATE[state], id, isNaN(touched.getTime()) ? '' : touched, old && old.state === state ? old.told || '' : '', num_(x.price, 9999999) || '', clean(x.kind, 60), x.calc && typeof x.calc === 'object' ? JSON.stringify(x.calc).slice(0, 2000) : '', isoDate_(x.again) || ''].concat(depositCells_(x.deposit, old), [isoDate_(x.upsell) || '', old && old.upsellTold && old.date === String(x.date || '') ? 1 : '', x.wait === true ? 'Ano' : '', isoDate_(x.offered) || '']);
    if (old) sheet.getRange(old.row, 1, 1, 25).setValues([row]); else addRows_(sheet, [row]);
  });
  calendar_();
  return json_({ ok: true, leads: leads_().map(publicLead_) });
}
function depositCells_(d, old) {
  if (!d || typeof d !== 'object') return ['', '', '', '', ''];
  var at = function (v) { var x = new Date(v || ''); return isNaN(x.getTime()) ? '' : x; };
  var same = old && old.deposit && old.deposit.due === String(d.due || '') && old.deposit.amount === num_(d.amount, 9999999) && Boolean(old.deposit.asked) === Boolean(d.asked);
  return [num_(d.amount, 9999999), isoDate_(d.due) || '', at(d.asked), at(d.paid), same ? old.depositTold || '' : ''];
}
/** Záloha: 1 = potvrzená akce bez výzvy, 2 = po termínu, 3 = akce do týdne a záloha pořád chybí. */
function depositDue_(x, today) {
  if (x.state !== 'confirmed' || !x.price || /porad|ochutn|předplacen/i.test(x.kind)) return null;
  var d = x.deposit, week = fmt_(new Date(isoDate_(today).getTime() + 7 * 86400000 + 43200000), 'yyyy-MM-dd');
  if (d && (d.paid || !d.amount && d.asked === '')) return null;
  if (!d || !d.asked) return x.touched && Date.now() - x.touched.getTime() >= 86400000 ? { level: 1, text: 'Potvrzená akce bez zálohy, vyžádejte ji' } : null;
  if (x.date && x.date <= week) return { level: 3, text: 'Akce je do týdne a záloha ' + d.amount + ' Kč chybí' };
  return d.due && today > d.due ? { level: 2, text: 'Záloha ' + d.amount + ' Kč nepřišla do ' + fmt_(isoDate_(d.due), 'd. M.') } : null;
}
/* ---------- Volné termíny a veřejná ID služeb ---------- */
function cleanTerms_(x) {
  var days = (Array.isArray(x.days) ? x.days : []).map(Number).filter(function (d, i, all) { return d >= 0 && d <= 6 && d % 1 === 0 && all.indexOf(d) === i; });
  return { on: x.on === true, perDay: Math.max(1, num_(x.perDay, 9)), days: days.length ? days : [0, 1, 2, 3, 4, 5, 6], ahead: num_(x.ahead, 120), closed: (Array.isArray(x.closed) ? x.closed : []).map(String).filter(function (d) { return isoDate_(d); }).slice(0, 400) };
}
/** Na web jde jen seznam obsazených dnů, žádná jména ani počty. */
function terms_() {
  try {
    var x = JSON.parse(props_().getProperty('TERMINY') || 'null');
    if (!x) return null;
    var today = todayIso_(), count = {};
    x.closed = x.closed.filter(function (d) { return d >= today; });
    if (x.on) rows_(leadSheet_(), 14).forEach(function (r) {
      var iso = cellDay_(r[1]);
      if (iso >= today && r[8] === LEAD_STATE.confirmed && !/porad|ochutn|předplacen/i.test(show_(r[13]))) count[iso] = (count[iso] || 0) + 1;
    });
    x.full = Object.keys(count).filter(function (d) { return count[d] >= x.perDay; }).sort();
    return x;
  } catch (err) { console.error(err); return null; }
}
function cleanTools_(x) {
  var out = {}, rule = { ga: /^G-[A-Z0-9]{6,14}$/, clarity: /^[a-z0-9]{8,14}$/, turnstile: /^[0-3]x[A-Za-z0-9_-]{18,40}$/, gsc: /^[A-Za-z0-9_-]{30,80}$/ };
  for (var k in rule) if (x && rule[k].test(String(x[k] || ''))) out[k] = String(x[k]);
  return out;
}
function tools_() { try { var x = JSON.parse(props_().getProperty('NASTROJE') || '{}'); return Object.keys(x).length ? x : null; } catch (err) { return null; } }

/** Na web nesmí adresa souboru, patička z tisku ani zkušební poznámka, i když ji někdo napíše přímo do tabulky. */
function dishText_(v) {
  var s = String(v == null ? '' : v), dirty = /(file|https?|blob|localhost):|(^|\s)[~.]{0,2}\/[\w.-]+\//i.test(s);
  s = s.replace(/(?:\b(?:file|https?|ftp|blob|data|about|chrome|localhost)(?::\/{1,3}|:)|\bwww\.|\blocalhost\b)\S*/gi, ' ')
    .replace(/(?:\b[a-z]:\\|(?:^|\s)[~.]{0,2}\/(?=[\w.-]+\/))\S+/gi, ' ')
    .replace(/\S+\.(?:html?|pdf|docx?|xlsx?|txt|php|tsx?|jsx?|json|png|jpe?g)\b/gi, ' ')
    .replace(/[(\[{]\s*(?:test\p{L}*|demo|ukázk\p{L}*|vzor|todo|xxx+|tbd|sample|placeholder)\s*[)\]}]/giu, ' ');
  if (dirty) s = s.replace(/(?:^|\s)(?:strana\s+)?\d{1,3}\s?(?:\/|z)\s?\d{1,3}\s*$/i, ' ');
  s = s.replace(/\s+/g, ' ').replace(/\s+([,;.)])/g, '$1').replace(/^[\s,;.:|\/-]+|[\s,;:|\/-]+$/g, '').trim();
  return /^(?:test\p{L}*|demo|todo|xxx+|tbd|asdf\p{L}*|lorem ipsum.*|sample|placeholder|undefined|null|nan)[\s\d.!]*$/iu.test(s) ? '' : s;
}

/* ---------- ARES, ochrana formulářů a Brevo ---------- */
/** Záloha pro prohlížeče, které se k rejstříku nedostanou samy. */
function ares_(d) {
  var ico = String(d.ico || '');
  if (!/^\d{8}$/.test(ico)) return fail_('IČO má osm číslic.');
  var cache = CacheService.getScriptCache(), known = cache.get('ARES_' + ico);
  if (known) return json_(JSON.parse(known));
  var res = UrlFetchApp.fetch('https://ares.gov.cz/ekonomicke-subjekty-v-be/rest/ekonomicke-subjekty/' + ico, { muteHttpExceptions: true, headers: { accept: 'application/json' } }), code = res.getResponseCode();
  if (code !== 200 && code !== 404) return fail_('Rejstřík teď neodpovídá.');
  var x = code === 200 ? JSON.parse(res.getContentText()) : null;
  var out = x ? { ok: true, company: { ico: ico, obchodniJmeno: String(x.obchodniJmeno || ''), sidlo: { textovaAdresa: String(x.sidlo && x.sidlo.textovaAdresa || '') } } } : { ok: true, none: true };
  cache.put('ARES_' + ico, JSON.stringify(out), 21600);
  return json_(out);
}
/** Cloudflare Turnstile. Když Cloudflare neodpoví, objednávka projde: ztracený oběd je horší než robot. */
function robot_(d) {
  var secret = props_().getProperty('TURNSTILE_TAJNY'), tools = tools_();
  if (!secret || !tools || !tools.turnstile) return null;
  if (!d.guard) return fail_('Nepovedlo se ověřit, že nejste robot. Odešlete to prosím znovu, nebo zavolejte do jídelny.');
  try {
    var res = UrlFetchApp.fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'post', payload: { secret: secret, response: String(d.guard).slice(0, 2048) }, muteHttpExceptions: true });
    if (res.getResponseCode() >= 500) return null;
    var answer = JSON.parse(res.getContentText()), codes = (answer['error-codes'] || []).join(' ');
    if (answer.success === true) return null;
    // Špatně opsaný klíč je chyba jídelny, ne hosta.
    if (/secret|internal/.test(codes)) { console.error('Turnstile: ' + codes); return null; }
    return fail_('Ověření vypršelo. Odešlete to prosím ještě jednou.');
  } catch (err) { console.error('Turnstile: ' + err); return null; }
}
function brevo_(method, path, body) {
  var key = props_().getProperty('BREVO_KLIC');
  if (!key) return { code: 0, data: {} };
  var opt = { method: method, headers: { 'api-key': key, accept: 'application/json' }, muteHttpExceptions: true };
  if (body) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(body); }
  var res = UrlFetchApp.fetch('https://api.brevo.com/v3' + path, opt), data = {};
  try { data = JSON.parse(res.getContentText() || '{}'); } catch (err) { data = {}; }
  return { code: res.getResponseCode(), data: data };
}
function brevoProblem_(r) {
  var text = String(r.data && r.data.message || '');
  if (/ip address/i.test(text)) return 'Brevo pustí jen schválené IP adresy. Vypněte to v Brevu v nastavení zabezpečení (Authorized IPs).';
  return r.code === 401 ? 'Brevo klíč nepoznalo. Zkopírujte ho prosím znovu.' : 'Brevo odpovědělo chybou' + (text ? ': ' + text.slice(0, 160) : ' ' + r.code + '.');
}
function brevoList_() { return num_(props_().getProperty('BREVO_SEZNAM'), 999999999); }
function brevoOn_() { return props_().getProperty('BREVO_POSILAT') === 'ano' && Boolean(props_().getProperty('BREVO_KLIC') && props_().getProperty('BREVO_ODESILATEL')); }
/** V testovacím režimu se do Breva nikdo nepřidává. */
function brevoPut_(email) {
  if (isTest_() || !brevoList_()) return;
  try { var r = brevo_('post', '/contacts', { email: email, listIds: [brevoList_()], updateEnabled: true }); if (r.code >= 400) console.error(brevoProblem_(r)); } catch (err) { console.error('Brevo: ' + err); }
}
function brevoDrop_(email) {
  try { brevo_('delete', '/contacts/' + encodeURIComponent(email)); } catch (err) { console.error('Brevo: ' + err); }
}
function brevoMail_(to, subject, text, html) {
  if (!brevoOn_()) return false;
  try {
    var r = brevo_('post', '/smtp/email', { sender: { name: SENDER, email: props_().getProperty('BREVO_ODESILATEL') }, to: [{ email: to }], replyTo: { email: HANUS_EMAIL }, subject: subject, htmlContent: html, textContent: text });
    if (r.code >= 200 && r.code < 300) return true;
    console.error(brevoProblem_(r));
  } catch (err) { console.error('Brevo: ' + err); }
  // Když Brevo nepošle, zkusí to Gmail.
  return false;
}
function brevoSync_(d) {
  if (isTest_()) return fail_('Tabulka běží v testovacím režimu. Nejdřív v ní zapněte ostrý provoz.');
  var id = brevoList_();
  if (!id || !props_().getProperty('BREVO_KLIC')) return fail_('Nejdřív uložte klíč a číslo seznamu.');
  var off = {}, sheet = sheet_(S_SUBS), gone = 0, emails = [];
  for (var from = 0; from < 5000; from += 500) {
    var page = brevo_('get', '/contacts/lists/' + id + '/contacts?limit=500&offset=' + from);
    if (page.code !== 200) return fail_(page.code === 404 ? 'Seznam číslo ' + id + ' v Brevu není.' : brevoProblem_(page));
    var got = page.data.contacts || [];
    got.forEach(function (c) { if (c.emailBlacklisted) off[String(c.email).toLowerCase()] = true; });
    if (got.length < 500) break;
  }
  rows_(sheet, 5).forEach(function (r, i) {
    var email = String(r[1]).trim().toLowerCase();
    if (r[4] !== 'Aktivní' || !isEmail_(email)) return;
    if (off[email]) { sheet.getRange(i + 2, 5).setValue('Odhlášen'); gone++; return; }
    emails.push({ email: email });
  });
  if (emails.length) {
    var sent = brevo_('post', '/contacts/import', { jsonBody: emails, listIds: [id], updateExistingContacts: true, emptyContactsAttributes: false });
    if (sent.code >= 300) return fail_(brevoProblem_(sent));
  }
  return json_({ ok: true, sent: emails.length, off: gone });
}
function services_() {
  var p = props_();
  return { ok: true, brevoKey: Boolean(p.getProperty('BREVO_KLIC')), brevoList: brevoList_(), brevoSender: p.getProperty('BREVO_ODESILATEL') || '', brevoSend: brevoOn_(), brevoNote: isTest_() ? 'Tabulka je v testovacím režimu, do Breva se zatím nic neposílá.' : '', turnstile: Boolean(p.getProperty('TURNSTILE_TAJNY')), calendar: p.getProperty('KALENDAR') !== 'ne', calendarNote: p.getProperty('KALENDAR_CHYBA') || '' };
}
/** Klíče zůstávají jen ve vlastnostech skriptu. Web se dozví, jestli tu jsou, nikdy jejich obsah. */
function servicesSave_(d) {
  var p = props_(), r;
  if (d.brevoKey === '') { p.deleteProperty('BREVO_KLIC'); p.deleteProperty('BREVO_POSILAT'); }
  else if (d.brevoKey) {
    if (!/^xkeysib-[\w-]{20,200}$/.test(String(d.brevoKey))) return fail_('Klíč z Breva začíná xkeysib-. Zkopírujte ho celý.');
    var before = p.getProperty('BREVO_KLIC');
    p.setProperty('BREVO_KLIC', String(d.brevoKey));
    r = brevo_('get', '/account');
    if (r.code !== 200) { if (before) p.setProperty('BREVO_KLIC', before); else p.deleteProperty('BREVO_KLIC'); return fail_(brevoProblem_(r)); }
  }
  if (d.brevoSender !== undefined) {
    var sender = String(d.brevoSender || '').trim().toLowerCase();
    if (sender && !isEmail_(sender)) return fail_('Odesílatel musí být e-mail ověřený v Brevu.');
    if (sender && p.getProperty('BREVO_KLIC')) {
      r = brevo_('get', '/senders');
      if (r.code === 200 && !(r.data.senders || []).some(function (x) { return x.active && String(x.email).toLowerCase() === sender; })) return fail_('Tenhle e-mail v Brevu ještě není ověřený. Přidejte ho tam mezi odesílatele (Senders).');
    }
    if (sender) p.setProperty('BREVO_ODESILATEL', sender); else p.deleteProperty('BREVO_ODESILATEL');
  }
  if (d.brevoList !== undefined) p.setProperty('BREVO_SEZNAM', String(num_(d.brevoList, 999999999)));
  if (d.brevoSend !== undefined) p.setProperty('BREVO_POSILAT', d.brevoSend === true ? 'ano' : 'ne');
  if (d.turnstileSecret === '') p.deleteProperty('TURNSTILE_TAJNY');
  else if (d.turnstileSecret) {
    if (!/^[0-3]x[\w-]{20,60}$/.test(String(d.turnstileSecret))) return fail_('Tajný klíč Turnstile začíná 0x. Zkopírujte ho celý.');
    p.setProperty('TURNSTILE_TAJNY', String(d.turnstileSecret));
  }
  if (d.calendar !== undefined) { p.setProperty('KALENDAR', d.calendar === true ? 'ano' : 'ne'); calendar_(); }
  return json_(services_());
}

/* ---------- Předobjednávky s sebou ---------- */
var S_TOGO = 'Předobjednávky';
var TOGO_STATE = { new: 'Nová', done: 'Vydáno a zaplaceno', off: 'Zrušeno' };
function togoSheet_() { return table_(S_TOGO, ['Přijato', 'Nabídka', 'Vyzvednutí', 'Jméno', 'Telefon', 'Co', 'Celkem (Kč)', 'Platba', 'Poznámka', 'Stav', 'Číslo', 'Číslo nabídky', 'Položky (vyplňuje web)'], [140, 180, 110, 180, 140, 380, 110, 100, 240, 170, 110, 110, 200]); }
function cleanTogo_(list) {
  return (Array.isArray(list) ? list : []).slice(0, 6).map(function (x) {
    if (!x || !/^PS-[A-Z0-9]{3,16}$/.test(String(x.id || ''))) return null;
    var time = function (v, other) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || '')) ? String(v) : other; }, seen = {};
    return { id: String(x.id), on: x.on === true, title: String(x.title || 'S sebou').trim().slice(0, 60), pickup: isoDate_(x.pickup) ? String(x.pickup) : '', from: time(x.from, '10:30'), to: time(x.to, '13:30'), until: isoDate_(x.until) ? String(x.until) : '', untilTime: time(x.untilTime, '12:00'),
      items: (Array.isArray(x.items) ? x.items : []).slice(0, 12).map(function (i) {
        var name = String(i && i.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
        if (name.length < 2 || seen[name]) return null;
        seen[name] = true;
        return { name: name, price: num_(i.price, 9999), unit: String(i.unit || 'porce').trim().slice(0, 12), max: num_(i.max, 9999) };
      }).filter(Boolean) };
  }).filter(Boolean);
}
function togoOffers_() { try { return cleanTogo_(JSON.parse(props_().getProperty('S_SEBOU') || '[]')); } catch (err) { return []; } }
function togoOrders_() {
  return rows_(togoSheet_(), 13).map(function (r, i) {
    if (!String(r[10])) return null;
    var items = [], state = 'new';
    try { items = JSON.parse(String(r[12] || '[]')); } catch (err) { items = []; }
    for (var k in TOGO_STATE) if (TOGO_STATE[k] === r[9]) state = k;
    return { row: i + 2, id: String(r[10]), sale: String(r[11]), title: show_(r[1]), pickup: cellDay_(r[2]), created: isDate_(r[0]) ? r[0].toISOString() : '', name: show_(r[3]), phone: show_(r[4]), pay: r[7] === 'Kartou' ? 'card' : 'cash', note: show_(r[8]), state: state, items: items };
  }).filter(Boolean);
}
function publicTogo_(x) { var out = {}; for (var k in x) if (k !== 'row') out[k] = x[k]; return out; }
function togoTaken_(orders, sale) {
  var sum = {};
  orders.forEach(function (o) { if (o.sale === sale && o.state !== 'off') o.items.forEach(function (i) { sum[i.name] = (sum[i.name] || 0) + num_(i.count, 9999); }); });
  return sum;
}
/** Na web jde jen nabídka a kolik zbývá. Kdo si co objednal, ví jen Správa. */
function togoPublic_() {
  var offers = togoOffers_(), orders = offers.some(function (s) { return s.items.some(function (i) { return i.max; }); }) ? togoOrders_() : [];
  return offers.map(function (s) {
    var taken = togoTaken_(orders, s.id);
    s.items.forEach(function (i) { if (i.max) i.left = Math.max(0, i.max - (taken[i.name] || 0)); });
    return s;
  });
}
function togoClosed_(s) { return !s.until || fmt_(new Date(), 'yyyy-MM-dd HH:mm') >= s.until + ' ' + s.untilTime; }
function togoRow_(x) {
  var text = x.items.map(function (i) { return i.count + ' ' + i.unit + ' ' + i.name; }).join(', '), total = x.items.reduce(function (sum, i) { return sum + i.count * i.price; }, 0), at = new Date(x.created);
  return [isNaN(at.getTime()) ? new Date() : at, clean(x.title, 60), isoDate_(x.pickup) || '', clean(x.name, 80), clean(x.phone, 30), clean(text, 500), total, x.pay === 'card' ? 'Kartou' : 'Hotově', clean(x.note, 300), TOGO_STATE[x.state] || TOGO_STATE.new, x.id, x.sale, JSON.stringify(x.items)];
}
function togoOrder_(d) {
  var id = String(d.id || ''), sheet = togoSheet_();
  if (!/^PO-[A-Z0-9]{3,16}$/.test(id)) return fail_('Objednávka není celá. Zkuste to prosím znovu.');
  if (hasId_(sheet, 11, id)) return json_({ ok: true, id: id, duplicate: true });
  var sale = togoOffers_().filter(function (s) { return s.id === String(d.sale); })[0];
  if (!sale || !sale.on || !sale.pickup) return fail_('Tahle nabídka už na webu není.');
  if (togoClosed_(sale)) return fail_('Objednávky už jsou uzavřené, kuchyň nakoupila.');
  var name = String(d.name || '').trim(), phone = String(d.phone || '').trim();
  if (name.length < 2 || phone.replace(/\D/g, '').length < 9) return fail_('Doplňte jméno a telefon.');
  var taken = togoTaken_(togoOrders_(), sale.id), problem = '';
  // Ceny platí z nabídky, ne z toho, co přišlo z prohlížeče.
  var items = sale.items.map(function (i) {
    var wish = (Array.isArray(d.items) ? d.items : []).filter(function (x) { return x && x.name === i.name; })[0], count = num_(wish && wish.count, 200);
    if (!count || !i.price) return null;
    if (i.max && count > i.max - (taken[i.name] || 0)) problem = i.name + ': zbývá už jen ' + Math.max(0, i.max - (taken[i.name] || 0)) + '.';
    return { name: i.name, count: count, price: i.price, unit: i.unit };
  }).filter(Boolean);
  if (problem) return fail_(problem);
  if (!items.length) return fail_('Vyberte aspoň jedno jídlo.');
  var row = togoRow_({ created: new Date().toISOString(), title: sale.title, pickup: sale.pickup, name: name, phone: phone, pay: d.pay, note: d.note, state: 'new', id: id, sale: sale.id, items: items });
  addRows_(sheet, [row]);
  notify_('S sebou, ' + sale.title + ': ' + show_(row[3]) + ', ' + row[6] + ' Kč',
    [show_(row[3]) + ', ' + show_(row[4]), show_(row[5]), row[6] + ' Kč, ' + row[7] + ' při vyzvednutí', show_(row[8]), sheetUrl_()].filter(String).join('\n'),
    frame_('S sebou · ' + sale.title, line_('Zákazník', show_(row[3]) + ', ' + show_(row[4])) + line_('Objednal', show_(row[5])) + line_('Celkem', row[6] + ' Kč, ' + row[7]) + line_('Vyzvednutí', dayLabel_(isoDate_(sale.pickup))) + line_('Poznámka', show_(row[8])) + button_(desk_(), 'Otevřít Správu')));
  return json_({ ok: true, id: id });
}
function togoSave_(d) {
  var sheet = togoSheet_(), known = {};
  togoOrders_().forEach(function (x) { known[x.id] = x; });
  (Array.isArray(d.orders) ? d.orders : []).slice(0, 200).forEach(function (x) {
    if (!x || !/^PO-[A-Z0-9]{3,16}$/.test(String(x.id || '')) || !Array.isArray(x.items)) return;
    var old = known[x.id];
    if (old) { sheet.getRange(old.row, 10).setValue(TOGO_STATE[x.state] || TOGO_STATE.new); return; }
    var items = x.items.slice(0, 12).map(function (i) { return { name: String(i.name || '').slice(0, 60), count: num_(i.count, 200), price: num_(i.price, 9999), unit: String(i.unit || 'porce').slice(0, 12) }; }).filter(function (i) { return i.name && i.count; });
    if (items.length) addRows_(sheet, [togoRow_({ created: x.created, title: x.title, pickup: x.pickup, name: x.name, phone: x.phone, pay: x.pay, note: x.note, state: x.state, id: String(x.id), sale: String(x.sale || ''), items: items })]);
  });
  calendar_();
  return json_({ ok: true, orders: togoOrders_().map(publicTogo_) });
}
/** Po uzávěrce přijde jednou přesný nákup. */
function togoDeadline_() {
  var orders = null, sent = 0;
  togoOffers_().forEach(function (s) {
    var key = 'S_SEBOU_NAKUP_' + s.id;
    if (!s.on || !s.pickup || s.pickup < todayIso_() || !togoClosed_(s) || props_().getProperty(key) === s.until + s.untilTime) return;
    props_().setProperty(key, s.until + s.untilTime);
    orders = orders || togoOrders_();
    var mine = orders.filter(function (o) { return o.sale === s.id && o.state !== 'off'; }), taken = togoTaken_(orders, s.id), total = 0;
    mine.forEach(function (o) { o.items.forEach(function (i) { total += i.count * i.price; }); });
    var list = s.items.filter(function (i) { return taken[i.name]; }).map(function (i) { return taken[i.name] + ' ' + i.unit + ' ' + i.name; });
    // Co se v nabídce přejmenovalo až po objednávce, se nesmí z nákupu ztratit.
    Object.keys(taken).forEach(function (name) { if (!s.items.some(function (i) { return i.name === name; })) list.push(taken[name] + '× ' + name); });
    notify_('Uzávěrka: ' + s.title + ', ' + (mine.length ? 'objednávek ' + mine.length + ', ' + total + ' Kč' : 'nikdo si neobjednal'),
      ['Uvařit na ' + dayLabel_(isoDate_(s.pickup)) + ':'].concat(list.length ? list : ['Nic, nenakupujte.'], ['', desk_()]).join('\n'),
      frame_('Uzávěrka · ' + s.title, '<p style="margin:0 0 8px;font-size:17px;"><strong>' + (list.length ? list.map(esc).join('<br>') : 'Nikdo si neobjednal, nenakupujte.') + '</strong></p>' + line_('Uvařit na', dayLabel_(isoDate_(s.pickup))) + line_('Tržba', total + ' Kč') + button_(desk_(), 'Seznam k výdeji')));
    sent++;
  });
  return sent;
}
/** Týden před akcí: potvrdit počet a nabídnout porce, polévku a pití. */
function upsellDue_(x, today) {
  var week = fmt_(new Date(isoDate_(today).getTime() + 7 * 86400000 + 43200000), 'yyyy-MM-dd');
  return x.state === 'confirmed' && x.date > today && x.date <= week && !x.upsell && !/porad|ochutn|předplacen/i.test(x.kind);
}

/* ---------- Google Kalendář ---------- */
function calendarSheet_() { return table_(S_CAL, ['Klíč', 'Den', 'Událost', 'Otisk', 'ID události'], [200, 110, 360, 280, 320]); }
function clock_(note, meeting) { var m = String(note || '').match(meeting ? /^Na (\d{1,2}):(\d{2})/ : /(?:^|[\s;.,])(?:v|Na) (\d{1,2}):(\d{2})/); return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : -1; }
/** Co má v kalendáři být: potvrzené akce, objednané porady a víkendové boxy. */
function calendarWants_() {
  var today = todayIso_(), out = {};
  leads_().forEach(function (x) {
    if (x.state !== 'confirmed' || !x.date || x.date < today) return;
    var d = x.deposit;
    var money = !x.price ? '' : 'Cena ' + x.price + ' Kč' + (d && d.paid && d.amount ? ', záloha ' + d.amount + ' Kč zaplacena, zbývá ' + (x.price - d.amount) + ' Kč' : d && d.asked && d.amount ? ', záloha ' + d.amount + ' Kč zatím chybí' : '');
    out['akce:' + x.id] = { day: x.date, at: clock_(x.note), hours: /porad/i.test(x.kind) ? 1 : 3, title: x.kind + (x.guests ? ', ' + x.guests + ' lidí' : ''), text: [x.contact, money, x.note, desk_()].filter(String).join('\n') };
  });
  rows_(sheet_(S_FIRMS), 17).forEach(function (r) {
    var iso = cellIso_(r[14], ''), note = show_(r[16]);
    if (!iso || iso < today || r[12] === 'Zrušeno' || clock_(note, true) < 0) return;
    var key = 'porada:' + r[13] + ':' + iso, x = out[key] = out[key] || { day: iso, at: clock_(note, true), hours: 1, count: 0, lines: [] };
    x.count += num_(r[6], 1000);
    x.lines.push(num_(r[6], 1000) + '× ' + show_(r[5]));
    x.title = 'Porada ' + show_(r[3]) + ', ' + x.count + ' obědů';
    x.text = x.lines.concat([show_(r[11]), note, desk_()]).join('\n');
  });
  rows_(sheet_(S_ORDERS), 14).forEach(function (r) {
    var iso = cellIso_(r[13], '');
    if (!iso || iso < today || r[11] === 'Zrušeno' || !/(^|; )Víkendový box(;|$)/.test(show_(r[10]))) return;
    var x = out['boxy:' + iso] = out['boxy:' + iso] || { day: iso, at: -1, hours: 0, count: 0, lines: [] };
    x.count += num_(r[8], 200);
    x.lines.push(num_(r[8], 200) + '× ' + show_(r[7]) + ', ' + show_(r[2]) + ', ' + show_(r[3]));
    x.title = 'Víkendové boxy, porcí: ' + x.count;
    x.text = x.lines.concat([desk_()]).join('\n');
  });
  var offers = togoOffers_(), orders = togoOrders_();
  offers.forEach(function (o) {
    if (!o.on || !o.pickup || o.pickup < today) return;
    var mine = orders.filter(function (x) { return x.sale === o.id && x.state !== 'off'; });
    if (!mine.length) return;
    var taken = togoTaken_(orders, o.id), p = o.from.split(':').map(Number);
    out['sebou:' + o.id] = { day: o.pickup, at: p[0] * 60 + p[1], hours: 1, title: o.title + ' s sebou, objednávek: ' + mine.length, text: Object.keys(taken).map(function (n) { return taken[n] + '× ' + n; }).concat(['Výdej ' + o.from + ' až ' + o.to, desk_()]).join('\n') };
  });
  return out;
}
/** Srovná kalendář s tabulkou. Zapisuje jen to, co se změnilo, proto může běžet každou hodinu. */
function calendar_() {
  if (props_().getProperty('KALENDAR') === 'ne') return 0;
  try {
    var sheet = calendarSheet_(), wants = calendarWants_(), today = todayIso_(), seen = {}, done = 0, cal = null;
    var book = function () { return cal = cal || CalendarApp.getDefaultCalendar(); };
    rows_(sheet, 5).forEach(function (r, i) {
      var key = String(r[0]), want = wants[key];
      if (!key) return;
      if (want && String(r[3]) === mark_(want)) { seen[key] = true; return; }
      if (!want && cellDay_(r[1]) < today) return;
      var ev = r[4] ? book().getEventById(String(r[4])) : null;
      if (ev) try { ev.deleteEvent(); } catch (err) { console.warn('Událost už v kalendáři není: ' + err); }
      sheet.getRange(i + 2, 1, 1, 5).setValues([['', '', '', '', '']]);
    });
    Object.keys(wants).forEach(function (key) {
      if (seen[key]) return;
      var x = wants[key], day = isoDate_(x.day), p = x.day.split('-').map(Number), start = x.at < 0 ? null : zoned_(p[0], p[1], p[2], x.at);
      var ev = start ? book().createEvent(x.title, start, new Date(start.getTime() + x.hours * 3600000), { description: x.text }) : book().createAllDayEvent(x.title, day, { description: x.text });
      // Zapíše se hned, aby po chybě nevznikla stejná událost podruhé.
      addRows_(sheet, [[key, day, clean(x.title, 200), mark_(x), ev.getId()]]);
      ev.removeAllReminders();
      // Den předem. U celodenní události se počítá od půlnoci, takže v deset dopoledne.
      ev.addPopupReminder(start ? 1440 : 840);
      done++;
    });
    props_().deleteProperty('KALENDAR_CHYBA');
    return done;
  } catch (err) {
    console.error('Kalendář: ' + err);
    props_().setProperty('KALENDAR_CHYBA', 'Kalendář se nepodařilo zapsat. V tabulce spusťte „Znovu nastavit tabulku“ a povolte přístup ke kalendáři.');
    return 0;
  }
}
function mark_(x) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature([x.day, x.at, x.title, x.text].join('|'), 'kalendar', Utilities.Charset.UTF_8)); }
/** Pražský čas bez ohledu na to, v jakém pásmu skript běží. */
function zoned_(y, m, d, minutes) {
  var guess = new Date(Date.UTC(y, m - 1, d, 0, minutes)), seen = fmt_(guess, 'yyyy-MM-dd-HH-mm').split('-').map(Number);
  return new Date(2 * guess.getTime() - Date.UTC(seen[0], seen[1] - 1, seen[2], seen[3], seen[4]));
}

function leadDelete_(d) {
  var x = leads_().filter(function (l) { return l.id === String(d.id || ''); })[0];
  if (x) leadSheet_().getRange(x.row, 1, 1, 25).clearContent();
  if (x) calendar_();
  return json_({ ok: true });
}
/**
 * Běží každou hodinu, píše jen mezi 7. a 20. hodinou. Na každou poptávku bez odpovědi
 * upozorní po 24 hodinách a podruhé po 3 dnech. Kdo má nabídku a 3 dny mlčí, na toho upozorní jednou.
 */
function hlidatPoptavky() {
  menuZWebu_();
  var hour = Number(fmt_(new Date(), 'H'));
  if (hour < 7 || hour >= 20) return 0;
  var lock = LockService.getScriptLock(), list = [];
  try {
    lock.waitLock(20000);
    var now = Date.now(), today = todayIso_(), sheet = leadSheet_();
    chargeCredits_();
    calendar_();
    togoDeadline_();
    leads_().forEach(function (x) {
      if (yearDue_(x, today) && x.told < 3) { sheet.getRange(x.row, 12).setValue(3); list.push({ lead: x, level: 3 }); return; }
      if (x.date && x.date < today) return;
      var owed = depositDue_(x, today);
      if (owed && owed.level > x.depositTold) { sheet.getRange(x.row, 21).setValue(owed.level); list.push({ lead: x, level: 4, text: owed.text }); return; }
      if (upsellDue_(x, today) && !x.upsellTold) { sheet.getRange(x.row, 23).setValue(1); list.push({ lead: x, level: 4, text: 'Do týdne vaříte, potvrďte počet lidí a nabídněte porce navíc, polévku nebo pití' }); return; }
      var hours = x.state === 'new' && x.created ? (now - x.created.getTime()) / 3600000 : 0, silent = x.state === 'offered' && x.touched ? (now - x.touched.getTime()) / 3600000 : 0;
      var level = hours >= 72 ? 2 : hours >= 24 || silent >= 72 ? 1 : 0;
      if (level <= x.told) return;
      sheet.getRange(x.row, 12).setValue(level);
      list.push({ lead: x, level: level });
    });
  } finally { lock.releaseLock(); }
  list.forEach(function (item) {
    var x = item.lead, waits = item.level === 4 ? item.text : item.level === 3 ? 'Za měsíc to bude rok, ozvěte se' : x.state === 'offered' ? 'Zákazník má nabídku a tři dny mlčí' : item.level === 2 ? 'Tři dny bez odpovědi' : 'Den bez odpovědi';
    notify_(waits + ': ' + leadLine_(x),
      [waits + '.', leadLine_(x), x.note, '', 'Odpovědět jedním klepnutím: ' + desk_(), sheetUrl_()].join('\n'),
      frame_(waits, line_('Akce', leadLine_(x)) + line_('Poznámka', x.note) + button_(desk_(), 'Odpovědět ve Správě')), x.mail);
  });
  return list.length;
}

/** Stejný den o tolik měsíců dál, u krátkého měsíce jeho poslední den. */
function addMonths_(iso, months) {
  var p = iso.split('-').map(Number), last = new Date(Date.UTC(p[0], p[1] + months, 0)), first = new Date(Date.UTC(p[0], p[1] - 1 + months, 1));
  first.setUTCDate(Math.min(p[2], last.getUTCDate()));
  return first.toISOString().slice(0, 10);
}
/** Povedená akce, od které uplynulo 11 měsíců a ještě se neřešila. Porady, ochutnávky a předplatné se nepočítají. */
function yearDue_(x, today) {
  return (x.state === 'confirmed' || x.state === 'done') && !!x.date && !x.again && !/porad|ochutn|předplacen/i.test(x.kind) && today >= addMonths_(x.date, 11) && today < addMonths_(x.date, 12);
}

/* ---------- Předplacené obědy ---------- */

var MOVE_KIND = { buy: 'Zaplaceno předem', use: 'Odebráno', fix: 'Oprava' };
function creditSheet_() { return table_(S_CREDIT, ['Datum', 'Firma', 'Kontakt', 'Pohyb', 'Obědů', 'Cena za oběd (Kč)', 'Zaplaceno (Kč)', 'Platba', 'Číslo', 'Z objednávky'], [140, 200, 220, 150, 80, 130, 130, 100, 120, 200]); }
function moves_() {
  return rows_(creditSheet_(), 10).map(function (r, i) {
    var kind = 'fix';
    for (var k in MOVE_KIND) if (MOVE_KIND[k] === r[3]) kind = k;
    return { row: i + 2, id: String(r[8]), at: isDate_(r[0]) ? r[0] : null, firm: show_(r[1]), contact: show_(r[2]), count: Math.round(Number(r[4])) || 0, kind: kind, unit: num_(r[5], 9999), pay: r[7] === 'Kartou' ? 'card' : 'cash', ref: show_(r[9]) };
  }).filter(function (x) { return x.id && x.at && x.firm && x.count; });
}
function publicMove_(x) { return { id: x.id, at: x.at.toISOString(), firm: x.firm, contact: x.contact, count: x.count, kind: x.kind, unit: x.unit, pay: x.pay, ref: x.ref }; }
function moveRow_(at, firm, contact, kind, count, unit, pay, id, ref) {
  return [at, clean(firm, 120), clean(contact, 160), MOVE_KIND[kind], count, kind === 'buy' ? unit : '', kind === 'buy' ? count * unit : '', kind === 'buy' ? (pay === 'card' ? 'Kartou' : 'Hotově') : '', id, clean(ref, 60)];
}
/** Pohyby se jen přidávají. Stejná objednávka se dvakrát neodečte a do minusu se nejde dostat. */
function creditSave_(d) {
  var known = {}, refs = {}, left = {}, rows = [], short = '';
  moves_().forEach(function (x) { known[x.id] = true; if (x.kind === 'use' && x.ref) refs[x.ref] = true; left[firmKey_(x.firm)] = (left[firmKey_(x.firm)] || 0) + x.count; });
  (Array.isArray(d.moves) ? d.moves : []).slice(0, 500).sort(function (a, b) { return String(a && a.at) < String(b && b.at) ? -1 : 1; }).forEach(function (x) {
    var id = String(x && x.id || ''), firm = String(x && x.firm || '').trim(), kind = MOVE_KIND[x && x.kind] ? x.kind : 'fix', count = Math.max(-2000, Math.min(2000, Math.round(Number(x && x.count)) || 0)), at = new Date(x && x.at), key = firmKey_(firm);
    if (!/^KR-[A-Z0-9]{4,16}$/.test(id) || known[id] || firm.length < 2 || !count || isNaN(at.getTime()) || (kind === 'buy' && count < 0) || (kind === 'use' && count > 0)) return;
    if (kind === 'use' && x.ref && refs[x.ref]) return;
    if ((left[key] || 0) + count < 0) { short = firm + ' má už jen ' + (left[key] || 0) + ' předplacených obědů.'; return; }
    known[id] = true;
    if (x.ref) refs[x.ref] = true;
    left[key] = (left[key] || 0) + count;
    rows.push(moveRow_(at, firm, x.contact, kind, count, num_(x.unit, 9999), x.pay, id, x.ref));
  });
  if (rows.length) addRows_(creditSheet_(), rows);
  if (short && !rows.length) return fail_(short);
  return json_({ ok: true, moves: moves_().map(publicMove_) });
}
function creditDelete_(d) {
  var x = moves_().filter(function (m) { return m.id === String(d.id || ''); })[0];
  if (x) creditSheet_().getRange(x.row, 1, 1, 10).clearContent();
  return json_({ ok: true });
}
function credits_() {
  var by = {};
  moves_().forEach(function (x) { var k = firmKey_(x.firm); by[k] = by[k] || { name: x.firm, contact: '', left: 0, refs: {} }; by[k].left += x.count; by[k].contact = x.contact || by[k].contact; if (x.kind === 'use' && x.ref) by[k].refs[x.ref] = true; });
  return by;
}
/** Po výdeji odečte dnešní porce firmám, které mají předplaceno a Hanuš je neodečetl sám. */
function chargeCredits_() {
  if (fmt_(new Date(), 'HH:mm') < '13:30') return 0;
  var by = credits_(), today = todayIso_(), sums = {}, rows = [];
  if (!Object.keys(by).length) return 0;
  rows_(sheet_(S_FIRMS), 15).forEach(function (r) {
    if (cellIso_(r[14], '') !== today || r[12] === 'Zrušeno') return;
    var ref = String(r[13]) + '|' + today, key = firmKey_(r[3]);
    if (!by[key] || by[key].refs[ref]) return;
    sums[ref] = sums[ref] || { key: key, count: 0 };
    sums[ref].count += num_(r[6], 1000);
  });
  for (var ref in sums) {
    var firm = by[sums[ref].key], count = Math.min(firm.left, sums[ref].count);
    if (count < 1) continue;
    firm.left -= count;
    rows.push(moveRow_(new Date(), firm.name, firm.contact, 'use', -count, 0, 'cash', 'KR-' + Utilities.getUuid().replace(/-/g, '').slice(0, 10).toUpperCase(), ref));
  }
  if (rows.length) addRows_(creditSheet_(), rows);
  return rows.length;
}
function lowCredits_() {
  var by = credits_(), out = [];
  for (var k in by) if (by[k].left < 5) out.push(by[k].name + ', ' + by[k].contact + ': zbývá ' + by[k].left);
  return out;
}

/* ---------- Co vydělává ---------- */

/** Prodeje jídel po dnech za 120 dní, z objednávek hostů i firem. */
function sales_() {
  var from = fmt_(new Date(Date.now() - 120 * 86400000), 'yyyy-MM-dd'), today = todayIso_(), by = {};
  function add(day, dish, count, money) {
    dish = show_(dish);
    if (!day || day < from || day > today || !dish || !count) return;
    var id = day + '|' + dish;
    by[id] = by[id] || { date: day, dish: dish, grill: /^GRIL /.test(dish), count: 0, money: 0 };
    by[id].count += count;
    by[id].money += money;
  }
  rows_(sheet_(S_ORDERS), 14).forEach(function (r) { if (r[11] !== 'Zrušeno') add(cellIso_(r[13], r[1]), r[7], num_(r[8], 1000), num_(r[9])); });
  rows_(sheet_(S_FIRMS), 15).forEach(function (r) { if (r[12] !== 'Zrušeno') add(cellIso_(r[14], ''), r[5], num_(r[6], 1000), num_(r[9])); });
  return Object.keys(by).map(function (k) { return by[k]; });
}

/* ---------- Pravidla provozu a oznámení ---------- */

var RULES = { cutoff: '08:30', from: '10:00', to: '12:00' };
function cleanRules_(x) {
  var hm = /^(0[6-9]|1[0-3]):[0-5]\d$/, out = { cutoff: RULES.cutoff, from: RULES.from, to: RULES.to };
  if (!x) return out;
  // Nejpozději v 9:00, ranní souhrn odchází kolem 9:20.
  if (hm.test(x.cutoff) && x.cutoff <= '09:00') out.cutoff = x.cutoff;
  if (hm.test(x.from) && hm.test(x.to) && x.from < x.to) { out.from = x.from; out.to = x.to; }
  return out;
}
function rules_() { try { return cleanRules_(JSON.parse(props_().getProperty('PROVOZ') || 'null')); } catch (err) { return cleanRules_(null); } }
function cutoffText_() { return rules_().cutoff.replace(/^0/, ''); }
function pastCutoff_(iso) { return iso === todayIso_() && fmt_(new Date(), 'HH:mm') >= rules_().cutoff; }
/** Po uzávěrce jdou na dnešek objednat jen vypsané poslední porce. */
function late_(iso, wanted) {
  if (!wanted.length || !pastCutoff_(iso)) return '';
  var last = last_();
  if (last && last.date === iso && minutesNow_() >= last.from && wanted.every(function (x) { return x.name === last.name; })) return '';
  return 'Na dnešek se objednává do ' + cutoffText_() + '. Přijďte rovnou do jídelny, nebo zavolejte ' + PHONE + '.';
}
function cleanBanner_(x) {
  var text = x ? String(x.text || '').replace(/\s+/g, ' ').trim().slice(0, 200) : '';
  return text.length < 3 ? null : { text: text, until: /^20\d\d-\d\d-\d\d$/.test(x.until) ? x.until : '' };
}
/** Oznámení u menu. Po posledním dni zmizí samo. */
function banner_() {
  try {
    var x = cleanBanner_(JSON.parse(props_().getProperty('OZNAMENI') || 'null'));
    return x && (!x.until || todayIso_() <= x.until) ? x : null;
  } catch (err) { return null; }
}

/* ---------- Příští otevření ---------- */

/** Den, kdy se po svátcích zase vaří. Po otevření zmizí sám. */
function reopen_() { var iso = props_().getProperty('OTEVRENI') || ''; return isoDate_(iso) && iso > todayIso_() ? iso : ''; }
function saveReopen_(d) {
  var date = isoDate_(d.date);
  if (!d.date) props_().deleteProperty('OTEVRENI');
  else if (!date || d.date <= todayIso_() || Number(fmt_(date, 'u')) > 5) return fail_('Vyberte pracovní den, který teprve bude.');
  else props_().setProperty('OTEVRENI', d.date);
  return json_({ ok: true, menu: readMenu_() });
}

/* ---------- Oslovené firmy ---------- */

var FIRM_STATE = { leaflet: 'Leták', taste: 'Ochutnávka', regular: 'Pravidelný odběr' };
function crmSheet_() { return table_(S_CRM, ['Číslo', 'Firma', 'Stav', 'S kým mluvit', 'Telefon', 'E-mail', 'Adresa', 'Naposledy', 'Ozvat se', 'Poznámka', 'Zítřejší menu e-mailem', 'Menu posláno na'], [110, 200, 140, 160, 130, 210, 220, 110, 110, 300, 160, 130]); }
function cellDay_(v) { return isDate_(v) ? fmt_(v, 'yyyy-MM-dd') : isoDate_(v) ? String(v) : ''; }
function crm_() {
  return rows_(crmSheet_(), 12).map(function (r, i) {
    var state = 'leaflet';
    for (var k in FIRM_STATE) if (FIRM_STATE[k] === r[2]) state = k;
    return { row: i + 2, id: String(r[0]), name: show_(r[1]), state: state, person: show_(r[3]), phone: show_(r[4]), email: String(r[5]).trim().toLowerCase(), address: show_(r[6]), last: cellDay_(r[7]), next: cellDay_(r[8]), note: show_(r[9]), remind: r[10] === 'Ano', sent: cellDay_(r[11]) };
  }).filter(function (x) { return x.id && x.name; });
}
function publicFirm_(x) { return { id: x.id, name: x.name, state: x.state, person: x.person, phone: x.phone, email: x.email, address: x.address, last: x.last, next: x.next, note: x.note, remind: x.remind }; }
function crmSave_(d) {
  var sheet = crmSheet_(), known = {}, fresh = [];
  crm_().forEach(function (x) { known[x.id] = x; });
  (Array.isArray(d.firms) ? d.firms : []).slice(0, 500).forEach(function (x) {
    var id = String(x && x.id || ''), name = clean(x && x.name, 120), email = String(x && x.email || '').trim().toLowerCase();
    if (!/^FI-[A-Z0-9]{4,16}$/.test(id) || !name) return;
    var mail = isEmail_(email) ? email : '', phone = clean(x.phone, 40);
    // Apostrof drží telefon jako text.
    if (/^\d/.test(phone)) phone = "'" + phone;
    var row = [id, name, FIRM_STATE[x.state] || FIRM_STATE.leaflet, clean(x.person, 120), phone, clean(mail), clean(x.address, 200), isoDate_(x.last) || '', isoDate_(x.next) || '', clean(x.note, 600), x.remind === true && mail ? 'Ano' : 'Ne', known[id] && known[id].sent ? isoDate_(known[id].sent) : ''];
    if (known[id]) sheet.getRange(known[id].row, 1, 1, 12).setValues([row]); else fresh.push(row);
  });
  if (fresh.length) addRows_(sheet, fresh);
  return json_({ ok: true, firms: crm_().map(publicFirm_) });
}
function crmDelete_(d) {
  var x = crm_().filter(function (f) { return f.id === String(d.id || ''); })[0];
  if (x) crmSheet_().getRange(x.row, 1, 1, 12).clearContent();
  return json_({ ok: true });
}
function firmKey_(name) { return show_(name).toLowerCase().replace(/(^|\s)(s\.?\s?r\.?\s?o\.?|a\.?\s?s\.?|spol\.?)(?=\s|,|$)/g, ' ').replace(/[\s,.]+/g, ' ').trim(); }

/** Poslední objednávka každé firmy za 60 dní, rozepsaná na jídlo I, II a III podle tehdejšího lístku. */
function lastOrders_() {
  var from = fmt_(new Date(Date.now() - 60 * 86400000), 'yyyy-MM-dd'), menus = {}, by = {}, s = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(S_MENU);
  if (s) rows_(s, MENU_COLS).forEach(function (r) { if (isDate_(r[0])) menus[fmt_(r[0], 'yyyy-MM-dd')] = [String(r[2]).trim(), String(r[5]).trim(), String(r[8]).trim()]; });
  rows_(sheet_(S_FIRMS), 15).forEach(function (r) {
    var day = cellIso_(r[14], ''), key = firmKey_(r[3]);
    // Stálé odběry mají vlastní řádek v seznamu, tady jde o jednotlivé objednávky.
    if (!key || !day || day < from || r[12] === 'Zrušeno' || String(r[13]).indexOf('ST-') === 0) return;
    if (by[key] && by[key].date > day) return;
    if (!by[key] || by[key].date < day) {
      var contact = show_(r[11]).split(' / ');
      by[key] = { name: show_(r[3]), contact: contact.shift(), address: contact.join(' / '), pack: r[7] === 'Menu boxy' ? 'box' : 'pot', pay: r[8] === 'Hotově' ? 'cash' : 'card', date: day, portions: [0, 0, 0] };
    }
    var at = (menus[day] || []).indexOf(show_(r[5]).replace(/^GRIL /, '').trim());
    by[key].portions[at < 0 ? 0 : at] += num_(r[6], 200);
  });
  return Object.keys(by).map(function (k) { return by[k]; });
}

/* ---------- Hlídač odcházejících firem ---------- */

/** Porce firem po dnech za posledních 60 dní, včetně stálých odběrů. */
function firmDays_() {
  var from = fmt_(new Date(Date.now() - 60 * 86400000), 'yyyy-MM-dd'), today = todayIso_(), by = {};
  rows_(sheet_(S_FIRMS), 15).forEach(function (r) {
    var day = cellIso_(r[14], ''), key = firmKey_(r[3]);
    if (!key || !day || day < from || day > today || r[12] === 'Zrušeno') return;
    var id = key + '|' + day;
    if (!by[id]) by[id] = { name: show_(r[3]), contact: show_(r[11]).split(' / ')[0], date: day, portions: 0 };
    by[id].portions += num_(r[6], 1000);
  });
  return Object.keys(by).map(function (k) { return by[k]; });
}
/** Dny, na které byl lístek. Svátky a dovolená se tak nepočítají jako výpadek. */
function openDays_() {
  var from = fmt_(new Date(Date.now() - 60 * 86400000), 'yyyy-MM-dd'), today = todayIso_(), s = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(S_MENU), out = {};
  if (s) rows_(s, 3).forEach(function (r) { var iso = isDate_(r[0]) ? fmt_(r[0], 'yyyy-MM-dd') : ''; if (iso >= from && iso <= today && String(r[2]).trim()) out[iso] = true; });
  return Object.keys(out).sort();
}
/** Stejné pravidlo jako ve Správě: posledních pět výdejů proti dvaceti předchozím. */
function churn_() {
  var dates = openDays_().slice(-25), recent = dates.slice(-5), before = dates.slice(0, -5), firms = {}, out = [];
  if (recent.length < 5 || before.length < 3) return out;
  firmDays_().forEach(function (x) { var k = firmKey_(x.name); firms[k] = firms[k] || { name: x.name, contact: x.contact, by: {} }; firms[k].by[x.date] = (firms[k].by[x.date] || 0) + x.portions; });
  for (var k in firms) {
    var f = firms[k], then = before.filter(function (d) { return f.by[d]; });
    if (then.length < 3 || then.length < before.length / 5) continue;
    var usual = then.reduce(function (a, d) { return a + f.by[d]; }, 0) / (before.length - before.indexOf(then[0])) * 5;
    var now = recent.reduce(function (a, d) { return a + (f.by[d] || 0); }, 0);
    if (now === 0 || (now <= usual * 0.67 && Math.round(usual - now) >= 3)) out.push({ name: f.name, contact: f.contact, now: now, usual: Math.round(usual) });
  }
  return out;
}
/** Do ranního souhrnu dá každou firmu nejvýš jednou za týden. */
function churnNews_() {
  var told = {}, today = todayIso_(), limit = fmt_(new Date(Date.now() - 6.5 * 86400000), 'yyyy-MM-dd');
  try { told = JSON.parse(props_().getProperty('HLIDAC') || '{}'); } catch (err) { told = {}; }
  for (var old in told) if (told[old] < limit) delete told[old];
  var news = churn_().filter(function (x) { return !told[firmKey_(x.name)]; });
  news.forEach(function (x) { told[firmKey_(x.name)] = today; });
  props_().setProperty('HLIDAC', JSON.stringify(told));
  return news.map(function (x) { return x.name + ', ' + x.contact + ': ' + (x.now ? 'za 5 výdejů ' + x.now + ' porcí' : 'posledních 5 výdejů nic') + ', dřív kolem ' + x.usual; });
}

/* ---------- Zbytky po výdeji ---------- */

function wasteSheet_() { return table_(S_WASTE, ['Datum', 'Jídlo', 'Navařeno', 'Zbylo', 'Vyprodáno v'], [110, 380, 90, 90, 110]); }
function dish1_(name) { return dishKey_(String(name).replace(/^GRIL /, '').replace(/\s*\([^)]*\)/g, '').split(',')[0]); }
function wasteRows_() {
  return rows_(wasteSheet_(), 5).map(function (r, i) {
    return { row: i + 2, date: cellDay_(r[0]), dish: show_(r[1]), cooked: num_(r[2], 2000), left: r[3] === '' || r[3] == null ? -1 : Math.max(0, Math.round(Number(r[3])) || 0), soldAt: isDate_(r[4]) ? fmt_(r[4], 'HH:mm') : String(r[4]) };
  }).filter(function (x) { return x.date && x.dish; });
}
function waste_() {
  var from = fmt_(new Date(Date.now() - 200 * 86400000), 'yyyy-MM-dd');
  return wasteRows_().filter(function (x) { return x.date >= from; }).map(function (x) { return { date: x.date, dish: x.dish, cooked: x.cooked, left: x.left, soldAt: x.soldAt }; });
}
function wasteSave_(d) {
  var sheet = wasteSheet_(), at = {}, fresh = [];
  wasteRows_().forEach(function (x) { at[x.date + '|' + dish1_(x.dish)] = x.row; });
  (Array.isArray(d.rows) ? d.rows : []).slice(0, 600).forEach(function (x) {
    var date = x && isoDate_(x.date), dish = clean(x && x.dish, 240);
    if (!date || !dish) return;
    var sold = /^\d{2}:\d{2}$/.test(String(x.soldAt || '')) ? "'" + x.soldAt : '', left = Math.round(Number(x.left));
    var row = [date, dish, num_(x.cooked, 2000) || '', sold ? 0 : left >= 0 ? Math.min(left, 2000) : '', sold], key = x.date + '|' + dish1_(dish);
    if (at[key]) sheet.getRange(at[key], 1, 1, 5).setValues([row]); else { fresh.push(row); at[key] = 0; }
  });
  if (fresh.length) addRows_(sheet, fresh);
  return json_({ ok: true, rows: waste_() });
}

/* ---------- Denní uzávěrky ---------- */

/** Nevyplněné políčko zůstane prázdné. Nula znamená, že ji někdo opravdu zapsal. */
function orNull_(v) {
  if (v === '' || v == null) return null;
  var n = Math.round(Number(v));
  return isFinite(n) && n >= 0 ? Math.min(n, 9999999) : null;
}
function closeSheet_() {
  return table_(S_CLOSE, ['Datum', 'Hotově', 'Kartou a stravenkami', 'Suroviny', 'Poznámka', 'Tržba', 'Hrubá marže', 'Zapsáno'], [110, 100, 160, 100, 320, 100, 110, 140]);
}
function closeRows_() {
  return rows_(closeSheet_(), 5).map(function (r, i) {
    return { row: i + 2, date: cellDay_(r[0]), cash: orNull_(r[1]), card: orNull_(r[2]), food: orNull_(r[3]), note: show_(r[4]) };
  }).filter(function (x) { return x.date; });
}
function closeouts_() {
  var from = fmt_(new Date(Date.now() - 400 * 86400000), 'yyyy-MM-dd');
  return closeRows_().filter(function (x) { return x.date >= from; }).map(function (x) { return { date: x.date, cash: x.cash, card: x.card, food: x.food, note: x.note }; });
}
/** Jeden den je jeden řádek, oprava ho přepíše. Přenos ze zálohy (fresh) hotové dny nechá být. */
function closeoutSave_(d) {
  var sheet = closeSheet_(), at = {}, now = new Date(), today = todayIso_();
  closeRows_().forEach(function (x) { at[x.date] = x.row; });
  (Array.isArray(d.rows) ? d.rows : []).slice(0, 400).forEach(function (x) {
    var date = x && isoDate_(x.date);
    if (!date || x.date > today || (d.fresh === true && at[x.date])) return;
    var row = at[x.date] || sheet.getLastRow() + 1, cell = function (v) { var n = orNull_(v); return n === null ? '' : n; };
    if (row > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 50);
    sheet.getRange(row, 1, 1, 5).setValues([[date, cell(x.cash), cell(x.card), cell(x.food), clean(x.note, 400)]]);
    sheet.getRange(row, 6).setFormula('=IF(COUNT(B' + row + ':C' + row + ')=0;"";SUM(B' + row + ':C' + row + '))');
    sheet.getRange(row, 7).setFormula('=IF(OR(F' + row + '="";D' + row + '="");"";F' + row + '-D' + row + ')');
    sheet.getRange(row, 8).setValue(now);
    at[x.date] = row;
  });
  return json_({ ok: true, rows: closeouts_() });
}

/* ---------- Receptury a sklad ---------- */

/** Receptury se dají psát i rovnou do tabulky: každá surovina na řádek, jídlo a dávku stačí na prvním z nich. */
function recipeSheet_() { return table_(S_RECIPES, ['Jídlo', 'Dávka na kolik porcí', 'Surovina', 'Množství', 'Jednotka', 'Zůstane po očištění %', 'Změněno'], [330, 140, 240, 100, 90, 170, 140]); }
function stockSheet_() { return table_(S_STOCK, ['Surovina', 'Množství', 'Jednotka', 'Spočítáno'], [260, 100, 90, 140]); }
var UNITS = ['g', 'kg', 'ml', 'l', 'ks'];
/** Shoda jmen jako ve Správě: bez háčků, velkých písmen a znamének. */
function plainKey_(v) { return show_(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9\/]+/g, ' ').trim(); }
/** Číslo na čtyři místa, jinak prázdno. Text z tabulky projde, jak je, a Správa řekne, že mu nerozumí. */
function dec_(v, max) { var n = Number(String(v == null ? '' : v).replace(',', '.')); return v !== '' && v != null && isFinite(n) && n >= 0 && n <= max ? Math.round(n * 10000) / 10000 : ''; }
/** „1/2“ si tabulka přečte jako datum. Radši se to přizná, než aby z toho bylo číslo. */
function cellNumber_(v) { return isDate_(v) ? 'datum místo čísla' : typeof v === 'number' ? v : show_(v).trim(); }
function recipeRows_() {
  var dish = '', portions = '';
  return rows_(recipeSheet_(), 7).map(function (r, i) {
    var own = show_(r[0]).replace(/^GRIL\s+/, '').trim(), name = show_(r[2]).trim(), amount = cellNumber_(r[3]), unit = show_(r[4]).trim();
    if (!own && !name && amount === '' && r[1] === '') { dish = ''; portions = ''; return null; }
    if (own && plainKey_(own) !== plainKey_(dish)) portions = '';
    if (own) dish = own;
    if (r[1] !== '' && r[1] != null) portions = cellNumber_(r[1]);
    return dish ? { row: i + 2, dish: dish, portions: portions, name: name, amount: amount, unit: unit, left: cellNumber_(r[5]), changed: isDate_(r[6]) ? r[6].toISOString() : '' } : null;
  }).filter(Boolean);
}
function recipes_() {
  var list = [], at = {};
  recipeRows_().forEach(function (x) {
    var key = plainKey_(x.dish);
    if (!key) return;
    if (!at[key]) list.push(at[key] = { dish: x.dish, portions: x.portions, parts: [], changed: x.changed });
    if (at[key].portions === '') at[key].portions = x.portions;
    if (x.changed > at[key].changed) at[key].changed = x.changed;
    if (x.name || x.amount !== '') at[key].parts.push({ name: x.name, amount: x.amount, unit: x.unit, left: x.left });
  });
  return list;
}
/** Smaže řádky odspodu, aby se čísla těch nad nimi nezměnila. @param {GoogleAppsScript.Spreadsheet.Sheet} sheet */
function dropRows_(sheet, list) { list.sort(function (a, b) { return b - a; }).forEach(function (row) { sheet.deleteRow(row); }); }
/** Uložení nahradí celou recepturu jídla. Přenos ze zálohy (fresh) hotové receptury nechá být. */
function recipeSave_(d) {
  var sheet = recipeSheet_(), now = new Date(), old = {}, gone = [], add = [];
  recipeRows_().forEach(function (x) { var key = plainKey_(x.dish); (old[key] = old[key] || []).push(x.row); });
  (Array.isArray(d.recipes) ? d.recipes : []).slice(0, 400).forEach(function (x) {
    var dish = clean(x && x.dish, 240), key = plainKey_(dish), portions = num_(x && x.portions, 2000);
    if (!key || !portions || (old[key] && d.fresh === true)) return;
    var parts = (Array.isArray(x.parts) ? x.parts : []).slice(0, 60).map(function (p) {
      var name = clean(p && p.name, 80), amount = dec_(p && p.amount, 100000), left = dec_(p && p.left, 100);
      return name && amount && UNITS.indexOf(p.unit) >= 0 ? [dish, portions, name, amount, p.unit, left && left !== 100 ? left : '', now] : null;
    }).filter(Boolean);
    if (!parts.length) return;
    if (old[key]) gone = gone.concat(old[key]);
    old[key] = [];
    add = add.concat(parts);
  });
  dropRows_(sheet, gone);
  if (add.length) addRows_(sheet, add);
  return json_({ ok: true, recipes: recipes_() });
}
function recipeDelete_(d) {
  var key = plainKey_(d.dish);
  dropRows_(recipeSheet_(), recipeRows_().filter(function (x) { return key && plainKey_(x.dish) === key; }).map(function (x) { return x.row; }));
  return json_({ ok: true, recipes: recipes_() });
}
function stockRows_() {
  return rows_(stockSheet_(), 4).map(function (r, i) {
    return { row: i + 2, name: show_(r[0]).trim(), amount: cellNumber_(r[1]), unit: show_(r[2]).trim(), at: isDate_(r[3]) ? r[3].toISOString() : '' };
  }).filter(function (x) { return x.name; });
}
function stock_() { return stockRows_().map(function (x) { return { name: x.name, amount: x.amount, unit: x.unit, at: x.at }; }); }
/** Spočítané množství jedné suroviny. Prázdné ji ze skladu vyndá, takže se od nákupu nic neodečte. */
function stockSave_(d) {
  var sheet = stockSheet_(), now = new Date(), at = {}, gone = [], add = [];
  stockRows_().forEach(function (x) { at[plainKey_(x.name)] = x.row; });
  (Array.isArray(d.rows) ? d.rows : []).slice(0, 600).forEach(function (x) {
    var name = clean(x && x.name, 80), key = plainKey_(name), amount = dec_(x && x.amount, 100000);
    if (!key || UNITS.indexOf(x.unit) < 0 || (at[key] !== undefined && d.fresh === true)) return;
    if (amount === '') { if (at[key]) gone.push(at[key]); return; }
    var row = [name, amount, x.unit, d.fresh === true ? moment_(x.at) : now];
    if (at[key]) sheet.getRange(at[key], 1, 1, 4).setValues([row]); else { add.push(row); at[key] = 0; }
  });
  if (add.length) addRows_(sheet, add);
  dropRows_(sheet, gone);
  return json_({ ok: true, stock: stock_() });
}

/* ---------- Nastavení Správy ---------- */

/** Ceny surovin, sklad a podobné zápisky, ať jsou stejné v telefonu i v počítači. */
function notesSheet_() { return table_(S_NOTES, ['Klíč', 'Hodnota, neměňte ručně', 'Změněno'], [220, 560, 140]); }
function isNote_(key) { return /^(pery|jidelna)-[a-z-]{2,40}$/.test(String(key)); }
function notes_() {
  var out = {};
  rows_(notesSheet_(), 2).forEach(function (r) { if (isNote_(r[0])) out[String(r[0])] = show_(r[1]); });
  return out;
}
function noteSave_(d) {
  var sheet = notesSheet_(), at = {}, now = new Date(), fresh = [], keys = Object.keys(d.notes && typeof d.notes === 'object' ? d.notes : {}).filter(isNote_).slice(0, 60);
  if (keys.some(function (k) { return String(d.notes[k]).length > 45000; })) return fail_('Zápis je moc dlouhý a do tabulky se nevejde.');
  rows_(sheet, 1).forEach(function (r, i) { at[String(r[0])] = i + 2; });
  keys.forEach(function (k) {
    var row = [k, "'" + String(d.notes[k]), now];
    if (!at[k]) fresh.push(row); else if (d.fresh !== true) sheet.getRange(at[k], 1, 1, 3).setValues([row]);
  });
  if (fresh.length) addRows_(sheet, fresh);
  return json_({ ok: true });
}

/* ---------- Přenos objednávek ze Správy ---------- */

/** @param {GoogleAppsScript.Spreadsheet.Sheet} sheet */
function ids_(sheet, column) {
  var out = {}, last = sheet.getLastRow();
  if (last > 1) sheet.getRange(2, column, last - 1, 1).getValues().forEach(function (r) { out[String(r[0])] = true; });
  return out;
}
function moment_(v) { var d = new Date(String(v || '')); return isNaN(d.getTime()) ? new Date() : d; }
/**
 * Objednávky ze zprávy, ze zálohy nebo z doby před tabulkou. Přidá jen to, co tu ještě není, nic nepřepíše
 * a nikomu nic nepošle. S dry: true jen spočítá, co by přibylo.
 */
function ownerImport_(d) {
  var prices = readMenu_().prices, sum = function () { return { add: 0, same: 0, bad: 0 }; }, out = { ok: true, orders: sum(), firms: sum(), standings: sum() };
  var state = { new: 'Nová', confirmed: 'Připraveno', done: 'Vydáno / Doručeno', off: 'Zrušeno' }, list = function (v) { return (Array.isArray(v) ? v : []).slice(0, 500); };
  var orders = sheet_(S_ORDERS), have = ids_(orders, 13), rows = [];
  list(d.orders).forEach(function (o) {
    var id = String(o && o.id || ''), date = o && isoDate_(o.dayDate), name = clean(o && o.name, 120), card = o && o.method === 'card', delivery = o && o.fulfillment === 'delivery';
    var dishes = ['first', 'second', 'third'].filter(function (s) { return o && num_(o[s + 'Count'], 200) && String(o[s + 'Name'] || '').trim(); }).map(function (s) {
      var grill = o[s + 'Grill'] === true, n = num_(o[s + 'Count'], 200);
      return { name: (grill ? 'GRIL ' : '') + String(o[s + 'Name']), count: n, price: n * (grill ? (card ? prices.grillCard : prices.grillCash) : card ? prices.menuCard : prices.menuCash) };
    });
    if (!/^[A-Z]{2,3}-[A-Z0-9]{3,20}$/.test(id) || !date || !name || !dishes.length) { out.orders.bad++; return; }
    if (have[id]) { out.orders.same++; return; }
    have[id] = true;
    out.orders.add++;
    // Platí cena, kterou host viděl. Rozdíl proti dnešnímu ceníku nese první jídlo.
    if (num_(o.total)) dishes[0].price = Math.max(0, num_(o.total) - dishes.slice(1).reduce(function (n, x) { return n + x.price; }, 0));
    dishes.forEach(function (x) {
      rows.push([moment_(o.createdAt), dayLabel_(date), name, clean(o.phone, 40), how_(o), delivery ? clean(o.address, 200) : '', card ? 'Kartou / stravenkou' : 'Hotově', clean(x.name, 240), x.count, x.price, clean(o.note, 600), state[o.status] || 'Nová', id, date, clean(o.soup, 160)]);
    });
  });
  var firms = sheet_(S_FIRMS), known = ids_(firms, 14), lines = [];
  firmNote_(firms);
  list(d.firms).forEach(function (o) {
    var id = String(o && o.id || ''), company = clean(o && o.company, 120), mine = list(o && o.rows).filter(function (r) { return r && isoDate_(r.den) && num_(r.pocet, 1000) && String(r.jidlo || '').trim(); });
    if (!/^FO-\w{3,30}$/.test(id) || !company || !mine.length) { out.firms.bad++; return; }
    if (known[id]) { out.firms.same++; return; }
    known[id] = true;
    out.firms.add++;
    mine.forEach(function (r) {
      var date = isoDate_(r.den);
      lines.push([moment_(o.createdAt), week_(date), dayName_(date), company, clean(r.zamestnanec, 120), clean(r.jidlo, 240), num_(r.pocet, 1000), o.packaging === 'box' ? 'Menu boxy' : 'Vlastní kastrůlky', o.payment === 'cash' ? 'Hotově' : 'Kartou / stravenkou', num_(r.cena),
        o.mode === 'employee' ? 'Zaměstnanec sám' : 'Šéf / firma', clean([o.contact, o.address].filter(String).join(' / '), 360), 'Nová', id, date, clean(r.polevka, 160), clean(o.note, 600)]);
    });
  });
  var steady = standingSheet_(), there = ids_(steady, 12), regular = [];
  list(d.standings).forEach(function (x) {
    var id = String(x && x.id || ''), token = String(x && x.token || ''), company = clean(x && x.company, 120), base = counts_(x && x.base);
    var days = list(x && x.days).map(Number).filter(function (n, i, all) { return n >= 1 && n <= 5 && all.indexOf(n) === i; }).sort();
    if (!/^ST-[A-Z0-9]{4,20}$/.test(id) || !/^[A-Z0-9]{16,80}$/.test(token) || !company || !days.length || !total_(base)) { out.standings.bad++; return; }
    if (there[id]) { out.standings.same++; return; }
    there[id] = true;
    out.standings.add++;
    var changes = {};
    for (var iso in x.changes || {}) if (isoDate_(iso)) changes[iso] = counts_(x.changes[iso]);
    regular.push([new Date(), company, clean(x.contact, 160), clean(x.address, 200), days.join(', '), base.first, base.second, base.third, x.pack === 'box' ? 'Menu boxy' : 'Vlastní kastrůlky', x.pay === 'card' ? 'Kartou / stravenkou' : 'Hotově', STAND_STATE[x.state] || STAND_STATE.wait, id, token, JSON.stringify(changes)]);
  });
  if (d.dry === true) return json_(out);
  if (rows.length) addRows_(orders, rows);
  if (lines.length) addRows_(firms, lines);
  if (regular.length) addRows_(steady, regular);
  return json_(out);
}

/* ---------- Odpolední menu firemním kapitánům ---------- */

/** Odkaz, po kterém má kapitán na webu objednávku vyplněnou jako minule. */
function repeatUrl_(firm, last, iso) {
  var data = { t: iso, f: firm.name, c: last ? last.contact : [firm.person, firm.phone, firm.email].filter(String).join(' '), a: last && last.address || firm.address, b: last ? last.pack : 'box', p: last ? last.pay : 'cash', z: last ? last.portions : [0, 0, 0] };
  return web_('firma/#znovu=' + Utilities.base64EncodeWebSafe(JSON.stringify(data), Utilities.Charset.UTF_8).replace(/=+$/, ''));
}
/**
 * Běží každý den kolem 15:00. Zítřejší menu pošle jen firmám, které ho mají v přehledu zapnuté,
 * každé jednou na den, a ne těm, kdo už mají objednáno.
 */
function pripomenoutFirmam() {
  menuZWebu_();
  var today = todayIso_(), menu = readMenu_();
  var day = menu.days.filter(function (x) { return x.date > today && ['first', 'second', 'third'].some(function (s) { return x[s] && !x[s + 'SoldOut']; }); })[0];
  // Den předem, před víkendem v pátek. Dřív by si na oběd nikdo nevzpomněl.
  if (!day || Number(fmt_(new Date(), 'u')) > 5 || (isoDate_(day.date) - isoDate_(today)) / 86400000 > 4.2) return 0;
  var date = isoDate_(day.date), label = dayLabel_(date), near = (date - isoDate_(today)) / 86400000 < 1.5, when = near ? 'Zítra' : label;
  var ordered = {}, last = {}, standing = {}, sent = 0, left = 0, p = menu.prices, base = props_().getProperty('EXEC_URL'), sheet = crmSheet_();
  rows_(sheet_(S_FIRMS), 15).forEach(function (r) { if (cellIso_(r[14], '') === day.date && r[12] !== 'Zrušeno') ordered[firmKey_(r[3])] = true; });
  lastOrders_().forEach(function (x) { last[firmKey_(x.name)] = x; });
  standings_().forEach(function (x) { if (x.state === 'on') standing[firmKey_(x.company)] = x; });
  var open = ['first', 'second', 'third'].filter(function (s) { return day[s] && !day[s + 'SoldOut']; });
  var meals = open.map(function (s) { var g = day[s + 'Grill']; return { name: (g ? 'GRIL ' : '') + day[s], cash: g ? p.grillCash : p.menuCash, card: g ? p.grillCard : p.menuCard }; });
  crm_().forEach(function (x) {
    var key = firmKey_(x.name);
    if (!x.remind || !isEmail_(x.email) || x.sent === day.date || ordered[key]) return;
    if (MailApp.getRemainingDailyQuota() <= 10) { left++; return; }
    var stand = standing[key], want = stand ? (stand.changes[day.date] ? counts_(stand.changes[day.date]) : stand.days.indexOf(Number(fmt_(date, 'u'))) >= 0 ? stand.base : counts_(null)) : null;
    var count = stand ? total_(want) : last[key] ? last[key].portions.reduce(function (a, b) { return a + b; }, 0) : 0;
    if (stand && !count) return;
    var url = stand ? web_('firma/') : repeatUrl_(x, last[key], day.date);
    var line = stand ? 'Vezeme vám ' + count + ' porcí. Počty můžete změnit do ' + cutoffText_() + '.' : count ? 'Minule jste měli ' + count + ' porcí. Jedním klepnutím je máte vyplněné znovu.' : 'Vyberte, kolik čeho chcete.';
    var go = stand ? 'Upravit počty' : count ? 'Objednat jako minule' : 'Objednat oběd';
    var off = base ? base + '?firma=' + encodeURIComponent(x.id) + '&t=' + token_('firma:' + x.id) : 'mailto:' + HANUS_EMAIL + '?subject=' + encodeURIComponent('Neposílat zítřejší menu');
    try {
      send_(x.email, when + ' u Peryho: ' + meals.map(function (m) { return m.name.replace(/^GRIL /, '').split(',')[0]; }).join(', '),
        ['Dobrý den,', '', when + ' vaříme' + (near ? ' (' + label + ')' : '') + ':', day.soup ? 'Polévka: ' + day.soup : ''].concat(meals.map(function (m) { return '• ' + m.name + ', ' + m.cash + ' Kč hotově / ' + m.card + ' Kč kartou nebo stravenkou'; }), ['', line, go + ': ' + url, '', 'Hanuš Peroutka, ' + PHONE, 'Neposílat: ' + off]).join('\n'),
        frame_('Jídelna U Peryho · ' + label, (day.soup ? '<p style="margin:0 0 8px;"><em>Polévka: ' + esc(day.soup) + '</em></p>' : '') +
          meals.map(function (m) { return '<p style="margin:0 0 8px;"><strong>' + esc(m.name) + '</strong><br>' + m.cash + ' Kč hotově, ' + m.card + ' Kč kartou nebo stravenkou</p>'; }).join('') +
          '<p style="margin:14px 0 0;">' + esc(line) + '</p>' + button_(url, go) +
          '<p style="margin:18px 0 0;font-size:12px;color:#6E665C;">Hanuš Peroutka, ' + esc(PHONE) + ', ' + esc(ADDRESS) + '<br><a href="' + esc(off) + '" style="color:#6E665C;">Tyto e-maily už neposílat</a></p>'));
      sheet.getRange(x.row, 12).setValue(date);
      sent++;
    } catch (err) { left++; console.error(x.email + ': ' + err); }
  });
  if (left) notify_('Části firem odpolední menu neodešlo', 'Odesláno: ' + sent + ', neodešlo: ' + left + '. Pošlete jim ho ze Správy: ' + desk_(), frame_('Části firem menu neodešlo', line_('Odesláno', sent) + line_('Neodešlo', left) + button_(desk_(), 'Poslat ze Správy')));
  return sent;
}

/* ---------- Alergeny a historie menu ---------- */

function allergenSheet_() { return table_(S_ALLERGENS, ['Jídlo', 'Čísla alergenů (– = bez alergenů)'], [420, 260]); }
function dishKey_(name) { return show_(name).trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 240); }
function allergens_() {
  var s = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(S_ALLERGENS), out = {};
  if (s) rows_(s, 2).forEach(function (r) {
    if (!String(r[0]).trim() || !String(r[1]).trim()) return;
    out[dishKey_(r[0])] = String(r[1]).split(/\D+/).filter(String).map(Number).filter(function (n) { return n >= 1 && n <= 14; });
  });
  return out;
}
function saveAllergens_(book) {
  if (!book || typeof book !== 'object') return;
  var s = allergenSheet_(), at = {}, add = [];
  rows_(s, 1).forEach(function (r, i) { at[dishKey_(r[0])] = i + 2; });
  Object.keys(book).slice(0, 600).forEach(function (name) {
    var k = dishKey_(name);
    if (!k || !Array.isArray(book[name])) return;
    var text = book[name].map(Number).filter(function (n) { return n >= 1 && n <= 14; }).join(', ') || '–';
    // Apostrof drží „1, 3“ jako text, ne jako desetinné číslo.
    if (at[k]) s.getRange(at[k], 2).setValue("'" + text); else { add.push([clean(k, 240), "'" + text]); at[k] = -1; }
  });
  if (add.length) addRows_(s, add);
}
function history_(d) {
  var from = fmt_(new Date(Date.now() - 60 * 86400000), 'yyyy-MM-dd'), s = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(S_MENU), out = [];
  if (s) rows_(s, MENU_COLS).forEach(function (r) {
    var iso = isDate_(r[0]) ? fmt_(r[0], 'yyyy-MM-dd') : '';
    if (iso < from || !String(r[2]).trim()) return;
    out.push({ id: iso, date: iso, soup: String(r[1]), first: String(r[2]), firstGrill: r[3] === true, second: String(r[5]), secondGrill: r[6] === true, third: String(r[8]), thirdGrill: r[9] === true });
  });
  return json_({ ok: true, days: out });
}

/* ---------- Odběr menu ---------- */

function subscribe_(d) {
  var email = String(d.email || '').trim().toLowerCase();
  if (!isEmail_(email)) return fail_('Doplňte platný e-mail.');
  var sheet = sheet_(S_SUBS), last = sheet.getLastRow(), row = 0;
  if (last >= 2) {
    var known = sheet.getRange(2, 2, last - 1, 4).getValues();
    for (var i = 0; i < known.length; i++) {
      if (String(known[i][0]).trim().toLowerCase() === email) {
        if (known[i][3] === 'Aktivní') return json_({ ok: true });
        row = i + 2;
      }
    }
  }
  // Strop brání tomu, aby někdo přes formulář rozesílal poštu cizím lidem.
  var key = 'UVITANI_' + todayIso_(), count = Number(CacheService.getScriptCache().get(key) || 0);
  if (count >= MAX_WELCOME_PER_DAY) return fail_('Dnes už přihlášení nejde přijmout. Zkuste to prosím zítra.');
  CacheService.getScriptCache().put(key, String(count + 1), 21600);

  var values = [new Date(), clean(email), clean(d.companyOrName, 120), d.subscriberType === 'company' ? 'Firma' : 'Host', 'Aktivní'];
  if (row) sheet.getRange(row, 1, 1, 5).setValues([values]); else addRows_(sheet, [values]);
  brevoPut_(email);
  try { sendMenu_(email, thisWeek_(readMenu_()), true); } catch (err) { console.error('Uvítací e-mail neodešel: ' + err); }
  return json_({ ok: true });
}

function token_(email) {
  var secret = props_().getProperty('TAJEMSTVI');
  if (!secret) { secret = Utilities.getUuid() + Utilities.getUuid(); props_().setProperty('TAJEMSTVI', secret); }
  return Utilities.computeHmacSha256Signature(email, secret).slice(0, 12).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}

function doGet(e) {
  rememberUrl_();
  var p = (e && e.parameter) || {};
  if (p.akce === 'menu') return json_({ ok: true, menu: readMenu_() });
  // Objednávky ani jiné údaje se adresou přečíst nedají, ani s přihlášením.
  if (p.akce) return deny_(401, 'Přihlaste se do Správy.');
  if (p.firma) {
    var firm = crm_().filter(function (x) { return x.id === String(p.firma); })[0], own = firm && p.t === token_('firma:' + firm.id);
    if (own) crmSheet_().getRange(firm.row, 11).setValue('Ne');
    return HtmlService.createHtmlOutput(frame_(own ? 'Hotovo' : 'Odkaz neplatí', '<p>' + (own ? 'Odpolední menu už vám posílat nebudeme.' : 'Napište nám na ' + HANUS_EMAIL + ' a vypneme ho ručně.') + '</p>' + button_(web_(''), 'Zpět na web')))
      .setTitle('Jídelna U Peryho').addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  if (!p.unsubscribe) return json_({ ok: true, sluzba: 'Jídelna U Peryho', verze: VERSION, rezim: isTest_() ? 'test' : 'ostry' });
  var email = String(p.unsubscribe).trim().toLowerCase(), valid = p.t === token_(email);
  if (valid) {
    var sheet = sheet_(S_SUBS), last = sheet.getLastRow();
    if (last >= 2) sheet.getRange(2, 2, last - 1, 1).getValues().forEach(function (r, i) {
      if (String(r[0]).trim().toLowerCase() === email) sheet.getRange(i + 2, 5).setValue('Odhlášen');
    });
    brevoDrop_(email);
  }
  return HtmlService.createHtmlOutput(frame_(valid ? 'Odhlášeno' : 'Odkaz neplatí',
    '<p>' + (valid ? 'Na adresu <strong>' + esc(email) + '</strong> už pondělní menu neposíláme.' : 'Napište nám na ' + HANUS_EMAIL + ' a odhlásíme vás ručně.') + '</p>' + button_(web_(''), 'Zpět na web')))
    .setTitle('Jídelna U Peryho').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* ---------- Týdenní menu ---------- */

/** Čte list "Týdenní menu" ve tvaru, kterému rozumí web. Vrací dny od pondělí tohoto týdne. */
function readMenu_() {
  var prices = { menuCash: 160, menuCard: 160, grillCash: 180, grillCard: 180 };
  var out = { days: [], prices: prices, holidayNote: '', reservation: 'Změna menu vyhrazena.', signature: 'Hanuš Peroutka' };
  var last = last_();
  if (last) out.last = { date: last.date, slot: last.slot, left: last.left, price: last.price, from: last.from };
  var sheet = menuLayout_(SpreadsheetApp.getActiveSpreadsheet().getSheetByName(S_MENU));
  if (!sheet) return out;
  var side = sheet.getRange(2, 14, 5, 1).getValues();
  ['menuCash', 'menuCard', 'grillCash', 'grillCard'].forEach(function (k, i) { prices[k] = num_(side[i][0], 9999) || prices[k]; });
  out.holidayNote = String(side[4][0] || '');
  var from = mondayIso_(todayIso_()), end = sheet.getLastRow();
  if (end < 2) return out;
  sheet.getRange(2, 1, end - 1, MENU_COLS).getValues().forEach(function (r) {
    if (!isDate_(r[0])) return;
    var iso = fmt_(r[0], 'yyyy-MM-dd');
    if (iso < from || !(String(r[1]).trim() || String(r[2]).trim() || String(r[5]).trim() || String(r[8]).trim())) return;
    out.days.push({ id: iso, date: iso, soup: dishText_(r[1]), first: dishText_(r[2]), firstGrill: r[3] === true, firstSoldOut: r[4] === true, second: dishText_(r[5]), secondGrill: r[6] === true, secondSoldOut: r[7] === true, third: dishText_(r[8]), thirdGrill: r[9] === true, thirdSoldOut: r[10] === true });
  });
  out.days.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  out.days = out.days.slice(0, MAX_DAYS);
  var known = allergens_(), used = {};
  out.days.forEach(function (d) { [d.soup, d.first, d.second, d.third].forEach(function (n) { var k = dishKey_(n); if (k && known[k]) used[k] = known[k]; }); });
  out.allergens = used;
  var poll = poll_();
  if (poll) out.poll = poll;
  var more = extras_();
  if (more.length) out.extras = more;
  var meet = meet_();
  if (meet.length) out.meet = meet;
  var weekend = weekend_();
  if (weekend) out.weekend = weekend;
  var togo = togoPublic_();
  if (togo.length) out.togo = togo;
  var terms = terms_();
  if (terms) out.terms = terms;
  var tools = tools_();
  if (tools) out.tools = tools;
  var reopen = reopen_();
  if (reopen) out.reopen = reopen;
  out.rules = rules_();
  var banner = banner_();
  if (banner) out.banner = banner;
  return out;
}

/* ---------- Přihlášení do Správy ---------- */

var SESSION_HOURS = 12, SESSION_DAYS = 30, MAX_SESSIONS = 8, MANY_BAD = 10;
/** Bez znaků, které se na telefonu pletou: 0 a O, 1, I a L. */
var CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function deny_(code, message) { return json_({ ok: false, kod: code, error: message }); }
/** Náhodné šestnáctkové znaky. Google je bere z bezpečného generátoru, pevná místa v čísle se vynechají. */
function randomHex_(length) {
  var out = '';
  while (out.length < length) { var u = Utilities.getUuid().replace(/-/g, ''); out += u.slice(0, 12) + u.slice(13, 16) + u.slice(17); }
  return out.slice(0, length);
}
/** Otisk. Z toho, co leží v tabulce, se platné přihlášení složit nedá. */
function print_(text) {
  var secret = props_().getProperty('TAJEMSTVI');
  if (!secret) { secret = Utilities.getUuid() + Utilities.getUuid(); props_().setProperty('TAJEMSTVI', secret); }
  return Utilities.computeHmacSha256Signature(String(text), secret).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}
function same_(a, b) {
  var x = String(a), y = String(b), diff = x.length ^ y.length;
  for (var i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ (y.charCodeAt(i % (y.length || 1)) || 0);
  return diff === 0;
}
/** Dvanáct náhodných znaků po čtyřech s pomlčkou. To je přes 7 × 10^17 možností, uhodnout se nedá. Vzniká až v tabulce, v kódu žádné heslo není. */
function newPassword_() {
  var hex = randomHex_(48), code = '';
  for (var i = 0; i < 12; i++) code += CODE_CHARS.charAt(parseInt(hex.substr(i * 4, 4), 16) % CODE_CHARS.length) + (i === 3 || i === 7 ? '-' : '');
  props_().setProperty('HESLO_SPRAVY', code);
  props_().deleteProperty('RELACE');
  props_().deleteProperty('KOD_MENU');
  return code;
}
function password_() { return props_().getProperty('HESLO_SPRAVY') || newPassword_(); }
/** Malá písmena, mezery a pomlčky při psaní nevadí. */
function plain_(v) { return String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 40); }
function sessions_() {
  var list = [];
  try { list = JSON.parse(props_().getProperty('RELACE') || '[]'); } catch (err) { list = []; }
  return (Array.isArray(list) ? list : []).filter(function (s) { return s && s.otisk && s.do > Date.now(); });
}
function saveSessions_(list) { props_().setProperty('RELACE', JSON.stringify(list.slice(-MAX_SESSIONS))); }

/**
 * Přihlášení. Špatné pokusy nikoho nezamknou: heslo se uhodnout nedá a zámkem by kdokoli z internetu
 * odstřihl jídelnu od objednávek. Po desátém špatném pokusu přijde Hanušovi e-mail, nejvýš jeden denně.
 */
function login_(d) {
  var cache = CacheService.getScriptCache(), bad = Number(cache.get('SPATNE_HESLO') || 0);
  if (!same_(plain_(d.heslo), plain_(password_()))) {
    cache.put('SPATNE_HESLO', String(bad + 1), 900);
    if (bad + 1 === MANY_BAD && !cache.get('HESLO_HLASENO')) {
      cache.put('HESLO_HLASENO', '1', 21600);
      notify_('Někdo zkouší heslo do Správy', 'Během čtvrt hodiny přišlo deset špatných hesel. Dovnitř se nikdo nedostal. Pokud jste to nebyli vy, nemusíte dělat nic.', frame_('Někdo zkouší heslo do Správy', '<p>Během čtvrt hodiny přišlo deset špatných hesel. Dovnitř se nikdo nedostal.</p><p>Pokud jste to nebyli vy, nemusíte dělat nic.</p>'));
    }
    return deny_(bad + 1 >= MANY_BAD ? 429 : 403, bad + 1 >= MANY_BAD ? 'Heslo nesedí, pokusů už bylo hodně. Najdete ho v tabulce: U Peryho → Heslo do Správy.' : 'Heslo nesedí.');
  }
  cache.remove('SPATNE_HESLO');
  var token = randomHex_(64), now = Date.now(), until = now + (d.zustat === true ? SESSION_DAYS * 24 : SESSION_HOURS) * 3600000;
  var where = show_(clean(d.kde, 60)) || 'Neznámé zařízení';
  saveSessions_(sessions_().concat([{ otisk: print_('relace:' + token), do: until, kdy: now, kde: where }]));
  notify_('Nové přihlášení do Správy: ' + where, where + ', ' + fmt_(new Date(), 'd. M. HH:mm') + '. Nebyli jste to vy? Otevřete tabulku a v menu U Peryho dejte Nové heslo a odhlásit všechna zařízení. ' + sheetUrl_(),
    frame_('Nové přihlášení do Správy', line_('Zařízení', where) + line_('Kdy', fmt_(new Date(), 'd. M. HH:mm')) + '<p>Nebyli jste to vy? V tabulce dejte v menu U Peryho „Nové heslo a odhlásit všechna zařízení“.</p>' + button_(sheetUrl_(), 'Otevřít tabulku')));
  return json_({ ok: true, token: token, do: new Date(until).toISOString(), kdy: new Date(now).toISOString() });
}
/** Bez platného přihlášení vrátí odmítnutí, jinak null. Google neumí poslat stavový kód 401, je proto v odpovědi. */
function locked_(d) {
  var token = String(d.token || '');
  if (!/^[0-9a-f]{64}$/.test(token)) return deny_(401, 'Přihlaste se do Správy.');
  var mark = print_('relace:' + token);
  return sessions_().some(function (s) { return same_(s.otisk, mark); }) ? null : deny_(401, 'Přihlášení skončilo. Přihlaste se znovu.');
}
function logout_(d) {
  var mark = print_('relace:' + String(d.token || ''));
  saveSessions_(sessions_().filter(function (s) { return !same_(s.otisk, mark); }));
  return json_({ ok: true });
}
/** Odhlásí všechna ostatní zařízení, tohle zůstane. */
function logoutAll_(d) {
  var mark = print_('relace:' + String(d.token || ''));
  saveSessions_(sessions_().filter(function (s) { return same_(s.otisk, mark); }));
  return ownerSessions_(d);
}
function ownerSessions_(d) {
  var mark = print_('relace:' + String(d.token || ''));
  return json_({ ok: true, list: sessions_().map(function (s) { return { kde: s.kde, kdy: new Date(s.kdy).toISOString(), do: new Date(s.do).toISOString(), tady: same_(s.otisk, mark) }; }) });
}

/* ---------- Čtení a ukládání ze Správy ---------- */

/** Všechno pro Správu jedním dotazem. Osm dotazů po sobě by na telefonu trvalo i čtvrt minuty. */
function ownerAll_() {
  menuZWebu_();
  return json_({
    ok: true, kdy: new Date().toISOString(), orders: orders_(), standings: standings_().map(publicStanding_),
    firms: crm_().map(publicFirm_), last: lastOrders_(), days: firmDays_(), open: openDays_(),
    leads: leads_().map(publicLead_), credits: moves_().map(publicMove_), togo: togoOrders_().map(publicTogo_),
    sales: sales_(), waste: waste_(), closeouts: closeouts_(), recipes: recipes_(), stock: stock_(), notes: notes_()
  });
}

/** Dnešní a budoucí objednávky pro Správu, s časem, kdy je tabulka vydala. Zrušené taky, aby šly vrátit. */
function ownerOrders_() {
  return json_({ ok: true, kdy: new Date().toISOString(), orders: orders_(), standings: standings_().map(publicStanding_) });
}
function orders_() {
  writeStanding_();
  var today = todayIso_(), byId = {}, list = [];
  function read(name, width) {
    var s = sheet_(name), last = s.getLastRow();
    return last < 2 ? [] : s.getRange(2, 1, last - 1, width).getValues();
  }
  function add(id, base, item) {
    if (!byId[id]) { byId[id] = base; base.items = []; base.portions = 0; base.total = 0; list.push(base); }
    byId[id].items.push(item); byId[id].portions += item.count; byId[id].total += item.price;
  }
  function when(v) { return isDate_(v) ? v.toISOString() : ''; }
  read(S_ORDERS, 15).forEach(function (r) {
    var day = cellIso_(r[13], r[1]);
    if (!day || day < today) return;
    add(String(r[12]) + day, { id: String(r[12]), firm: false, created: when(r[0]), day: day, name: String(r[2]), phone: String(r[3]), how: String(r[4]), address: String(r[5]), pay: String(r[6]), note: String(r[10]), status: String(r[11]) },
      { dish: String(r[7]), who: '', count: num_(r[8]), price: num_(r[9]) });
  });
  firmNote_(sheet_(S_FIRMS));
  read(S_FIRMS, 17).forEach(function (r) {
    var day = cellIso_(r[14], '');
    if (!day || day < today) return;
    var contact = String(r[11]).split(' / ');
    add(String(r[13]) + day, { id: String(r[13]), firm: true, created: when(r[0]), day: day, name: String(r[3]), phone: contact.shift(), how: 'Rozvoz do firmy, ' + String(r[7]).toLowerCase(), address: contact.join(' / '), pay: String(r[8]), note: show_(r[16]), status: String(r[12]) },
      { dish: String(r[5]), who: String(r[4]), count: num_(r[6]), price: num_(r[9]) });
  });
  return list.slice(-300);
}

function ownerStatus_(d) {
  var firm = d.firm === true, s = sheet_(firm ? S_FIRMS : S_ORDERS), last = s.getLastRow(), idCol = firm ? 14 : 13, statusCol = firm ? 13 : 12, dayCol = firm ? 15 : 14, found = 0;
  var value = { new: 'Nová', confirmed: 'Připraveno', done: firm ? 'Rozvezeno' : 'Vydáno / Doručeno', off: 'Zrušeno' }[d.status];
  if (!value || last < 2) return fail_('Stav se nepodařilo uložit.');
  s.getRange(2, 1, last - 1, 16).getValues().forEach(function (r, i) {
    if (String(r[idCol - 1]) !== String(d.id) || cellIso_(r[dayCol - 1], '') !== d.day) return;
    s.getRange(i + 2, statusCol).setValue(value); found++;
  });
  return found ? json_({ ok: true }) : fail_('Objednávka v tabulce není.');
}

/** Jídla, ceny a vzkaz do listu Týdenní menu. false = není v nich ani jeden platný den a list zůstal, jak byl. */
function writeDays_(menu) {
  var seen = {}, days = [];
  (Array.isArray(menu.days) ? menu.days : []).slice(0, MAX_DAYS).forEach(function (x) {
    var date = x && isoDate_(x.date);
    if (!date || seen[x.date]) return;
    seen[x.date] = true;
    days.push([date, clean(dishText_(x.soup), 160), clean(dishText_(x.first), 240), x.firstGrill === true, x.firstSoldOut === true, clean(dishText_(x.second), 240), x.secondGrill === true, x.secondSoldOut === true, clean(dishText_(x.third), 240), x.thirdGrill === true, x.thirdSoldOut === true]);
  });
  if (!days.length) return false;
  menuSheet_(SpreadsheetApp.getActiveSpreadsheet());
  var sheet = sheet_(S_MENU), last = sheet.getLastRow(), from = mondayIso_(todayIso_());
  // Starší týdny zůstávají jako historie. Běžící a další týdny se nahradí tím, co je na webu.
  var old = last < 2 ? [] : sheet.getRange(2, 1, last - 1, MENU_COLS).getValues().filter(function (r) {
    return isDate_(r[0]) && fmt_(r[0], 'yyyy-MM-dd') < from && !seen[fmt_(r[0], 'yyyy-MM-dd')];
  });
  var rows = old.concat(days).sort(function (a, b) { return a[0] - b[0]; });
  while (rows.length < last - 1) rows.push(['', '', '', false, false, '', false, false, '', false, false]);
  var missing = rows.length + 1 - sheet.getMaxRows();
  if (missing > 0) sheet.insertRowsAfter(sheet.getMaxRows(), missing);
  sheet.getRange(2, 1, rows.length, MENU_COLS).setValues(rows);
  var p = menu.prices || {}, now = readMenu_().prices;
  sheet.getRange(2, 14, 5, 1).setValues([[num_(p.menuCash, 9999) || now.menuCash], [num_(p.menuCard, 9999) || now.menuCard], [num_(p.grillCash, 9999) || now.grillCash], [num_(p.grillCard, 9999) || now.grillCard], [clean(menu.holidayNote, 600)]]);
  return true;
}
function saveMenu_(d) {
  var menu = d.menu || {};
  if (!writeDays_(menu)) return fail_('V menu není ani jeden platný den.');
  saveAllergens_(menu.allergens);
  props_().setProperty('K_PORADE', JSON.stringify(cleanExtras_(menu.meet)));
  props_().setProperty('K_OBEDU', JSON.stringify(cleanExtras_(menu.extras)));
  if (menu.weekend) props_().setProperty('VIKEND', JSON.stringify({ on: menu.weekend.on === true, skip: (Array.isArray(menu.weekend.skip) ? menu.weekend.skip : []).map(function (x) { return String(x).slice(0, 240); }).slice(0, 30) }));
  if (menu.terms) props_().setProperty('TERMINY', JSON.stringify(cleanTerms_(menu.terms)));
  if (menu.rules) props_().setProperty('PROVOZ', JSON.stringify(cleanRules_(menu.rules)));
  props_().setProperty('OZNAMENI', JSON.stringify(cleanBanner_(menu.banner)));
  props_().setProperty('S_SEBOU', JSON.stringify(cleanTogo_(menu.togo)));
  props_().setProperty('NASTROJE', JSON.stringify(cleanTools_(menu.tools)));
  return json_({ ok: true, menu: readMenu_() });
}
/**
 * Jídla píše Hanuš na Webnode a robot je přenáší na web do souboru menu.json. Tabulka si je odtud bere sama,
 * aby podle nich počítala kuchyň, stálé odběry a e-maily. Vyprodaná jídla zůstanou odškrtnutá.
 * Dokud se na Webnode nic nezmění, do listu se nesahá, takže ruční oprava v tabulce vydrží.
 */
function menuZWebu_() {
  try {
    var res = UrlFetchApp.fetch(web_('menu.json?t=' + Date.now()), { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return false;
    var web = JSON.parse(res.getContentText()), mark = String(web.otisk || '') + ' ' + String(web.kdy || ''), sold = {}, slots = ['first', 'second', 'third'];
    if (!web.menu || !Array.isArray(web.menu.days) || props_().getProperty('MENU_Z_WEBU') === mark) return false;
    readMenu_().days.forEach(function (x) { slots.forEach(function (k) { if (x[k + 'SoldOut']) sold[x.date + '|' + x[k]] = true; }); });
    web.menu.days.forEach(function (x) { slots.forEach(function (k) { x[k + 'SoldOut'] = sold[x.date + '|' + x[k]] === true; }); });
    if (!writeDays_(web.menu)) return false;
    props_().setProperty('MENU_Z_WEBU', mark);
    return true;
  } catch (err) { console.error('Menu z webu: ' + err); return false; }
}
function mondayIso_(iso) {
  var d = isoDate_(iso);
  return fmt_(new Date(d.getTime() - (Number(fmt_(d, 'u')) - 1) * 86400000 + 43200000), 'yyyy-MM-dd');
}
function thisWeek_(menu) {
  var monday = mondayIso_(todayIso_());
  menu.days = menu.days.filter(function (d) { return mondayIso_(d.date) === monday; });
  return menu;
}

function sendMenu_(email, menu, welcome) {
  var base = props_().getProperty('EXEC_URL');
  var off = base ? base + '?unsubscribe=' + encodeURIComponent(email) + '&t=' + token_(email) : 'mailto:' + HANUS_EMAIL + '?subject=Odhl%C3%A1sit%20menu';
  var p = menu.prices, text = [], html = '';
  var intro = welcome ? 'Děkujeme za přihlášení. Menu vám pošleme každé pondělí ráno, nejbližší lístek najdete níže.' : 'Posíláme jídelní lístek na tento týden.';
  menu.days.forEach(function (d) {
    var meals = [d.first && { n: (d.firstGrill ? 'GRIL ' : '') + d.first, c: d.firstGrill ? p.grillCash : p.menuCash, k: d.firstGrill ? p.grillCard : p.menuCard }, d.second && { n: (d.secondGrill ? 'GRIL ' : '') + d.second, c: d.secondGrill ? p.grillCash : p.menuCash, k: d.secondGrill ? p.grillCard : p.menuCard }, d.third && { n: (d.thirdGrill ? 'GRIL ' : '') + d.third, c: d.thirdGrill ? p.grillCash : p.menuCash, k: d.thirdGrill ? p.grillCard : p.menuCard }].filter(Boolean);
    var label = dayLabel_(isoDate_(d.date));
    text.push('', label.toUpperCase(), d.soup ? 'Polévka: ' + d.soup : '');
    html += '<div style="background:#FFFFFF;border-left:4px solid #F7D417;padding:12px 14px;margin:0 0 10px;"><strong>' + esc(label) + '</strong>' + (d.soup ? '<br><em>Polévka: ' + esc(d.soup) + '</em>' : '');
    meals.forEach(function (m) {
      text.push('• ' + m.n + ', ' + m.c + ' Kč hotově / ' + m.k + ' Kč kartou nebo stravenkou');
      html += '<br>' + esc(m.n) + ' <strong>' + m.c + ' Kč</strong> <small>(kartou nebo stravenkou ' + m.k + ' Kč)</small>';
    });
    html += '</div>';
  });
  if (!menu.days.length) { text.push('', 'Lístek na tento týden zatím není vypsaný. Podívejte se na web nebo zavolejte.'); html = '<p>Lístek na tento týden zatím není vypsaný. Podívejte se na web nebo zavolejte.</p>'; }
  send_(email, welcome ? 'Menu z Jídelny U Peryho: jste přihlášeni' : 'Týdenní menu, Jídelna U Peryho',
    ['Dobrý den,', '', intro].concat(text, ['', 'Objednat: ' + web_(''), 'Lístek k vytištění: ' + web_('tydenni-menu/'), '', ADDRESS + ', ' + PHONE, 'Odhlásit: ' + off]).join('\n'),
    frame_('Jídelna U Peryho · Týdenní menu', '<p style="margin:0 0 14px;">Dobrý den,<br>' + esc(intro) + '</p>' + html + button_(web_(''), 'Objednat oběd') +
      '<p style="margin:14px 0 0;"><a href="' + esc(web_('tydenni-menu/')) + '" style="color:#2A2723;">Lístek k vytištění na nástěnku</a></p>' +
      '<p style="margin:18px 0 0;font-size:12px;color:#6E665C;">' + esc(ADDRESS + ', ' + PHONE) + '<br><a href="' + esc(off) + '" style="color:#6E665C;">Odhlásit odběr</a> · <a href="' + esc(web_('ochrana-udaju/')) + '" style="color:#6E665C;">Ochrana údajů</a></p>'), '', true);
}

/* ---------- Časovače ---------- */

function rozeslatPondelniMenu() {
  menuZWebu_();
  var menu = thisWeek_(readMenu_()), sheet = sheet_(S_SUBS), last = sheet.getLastRow();
  if (!menu.days.length) {
    // O dovolené Hanuš ví, sám nastavil, kdy se zase vaří.
    if (reopen_()) return;
    notify_('Pondělní menu se neposlalo: chybí lístek', 'Doplň list "' + S_MENU + '" na tento týden: ' + sheetUrl_(), frame_('Menu se neposlalo', '<p>V listu „' + S_MENU + '“ chybí tento týden. Odběratelům nic neodešlo.</p>' + button_(sheetUrl_(), 'Doplnit menu')));
    return;
  }
  var missed = 0, failed = 0;
  if (last >= 2) sheet.getRange(2, 1, last - 1, 5).getValues().forEach(function (r) {
    var email = String(r[1]).trim().toLowerCase();
    if (r[4] !== 'Aktivní' || !isEmail_(email)) return;
    if (!brevoOn_() && MailApp.getRemainingDailyQuota() <= 10) { missed++; return; }
    try { sendMenu_(email, menu, false); } catch (err) { failed++; console.error(email + ': ' + err); }
  });
  if (missed || failed) notify_('Část pondělních e-mailů neodešla', 'Kvůli dennímu limitu: ' + missed + ', chyba: ' + failed, frame_('Část e-mailů neodešla', line_('Denní limit Googlu', missed) + line_('Chyba adresy', failed)));
}

function ranniSouhrnKuchyne() {
  menuZWebu_();
  if (Number(fmt_(new Date(), 'u')) > 5) return;
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); writeStanding_(); } catch (err) { console.error('Stálé odběry se nezapsaly: ' + err); } finally { lock.releaseLock(); }
  posliSouhrn_();
}

/** Spočítá dnešek z jednotlivých i firemních objednávek. */
function dnesniSouhrn_() {
  var today = todayIso_(), skip = { 'Zrušeno': 1, 'Vydáno / Doručeno': 1, 'Rozvezeno': 1 };
  var dishes = {}, stops = [], portions = 0, total = 0;
  function add(dish, n, czk, how, who, info) {
    dishes[dish] = (dishes[dish] || 0) + n; portions += n; total += czk;
    stops.push({ how: how, who: who, what: n + '× ' + dish, info: info });
  }
  var o = sheet_(S_ORDERS), f = sheet_(S_FIRMS);
  firmNote_(f);
  if (o.getLastRow() >= 2) o.getRange(2, 1, o.getLastRow() - 1, 15).getValues().forEach(function (r) {
    if (cellIso_(r[13], r[1]) !== today || skip[r[11]]) return;
    add(show_(r[7]), Number(r[8]) || 0, Number(r[9]) || 0, String(r[4]), show_(r[2]) + ', ' + show_(r[3]), [r[5], r[6], r[10]].map(show_).filter(String).join(' · '));
  });
  if (f.getLastRow() >= 2) f.getRange(2, 1, f.getLastRow() - 1, 17).getValues().forEach(function (r) {
    if (cellIso_(r[14], '') !== today || skip[r[12]]) return;
    add(show_(r[5]), Number(r[6]) || 0, Number(r[9]) || 0, 'Firma, ' + r[7], show_(r[3]) + (r[4] ? ', ' + show_(r[4]) : ''), [r[11], r[8], r[16]].map(show_).filter(String).join(' · '));
  });
  return { dishes: dishes, stops: stops, portions: portions, total: total };
}
function posliSouhrn_() {
  var s = dnesniSouhrn_(), label = dayLabel_(new Date());
  var cook = Object.keys(s.dishes).sort().map(function (k) { return s.dishes[k] + '× ' + k; });
  var due = crm_().filter(function (x) { return x.next && x.next <= todayIso_(); }).map(function (x) { return [x.name, x.phone, x.note].filter(String).join(', '); });
  var leaving = churnNews_();
  var leads = leads_().filter(function (x) { return x.state === 'new' && !(x.date && x.date < todayIso_()); }).map(leadLine_);
  var low = lowCredits_();
  s.stops.sort(function (a, b) { return a.how < b.how ? -1 : a.how > b.how ? 1 : 0; });
  send_(HANUS_EMAIL, 'Dnes z webu: ' + s.portions + ' porcí, ' + label,
    ['UVAŘIT'].concat(cook.length ? cook : ['Z webu na dnešek nic není.'], ['', 'KOMU'], s.stops.map(function (x) { return x.how + ': ' + x.who + ', ' + x.what + (x.info ? ' (' + x.info + ')' : ''); }), due.length ? ['', 'OZVAT SE'].concat(due) : [], leaving.length ? ['', 'ZAVOLAT, NEŽ ODEJDOU'].concat(leaving) : [], leads.length ? ['', 'POPTÁVKY BEZ ODPOVĚDI'].concat(leads) : [], low.length ? ['', 'DOCHÁZÍ PŘEDPLACENÉ OBĚDY'].concat(low) : [], ['', 'Tržba z webu: ' + s.total + ' Kč', sheetUrl_()]).join('\n'),
    frame_('Dnes z webu · ' + label,
      '<p style="margin:0 0 6px;"><strong>Uvařit</strong></p><p style="margin:0 0 14px;font-size:18px;">' + (cook.length ? cook.map(esc).join('<br>') : 'Z webu na dnešek nic není.') + '</p>' +
      s.stops.map(function (x) { return '<div style="background:#FFFFFF;border-left:4px solid #F7D417;padding:10px 12px;margin:0 0 8px;"><strong>' + esc(x.who) + '</strong><br>' + esc(x.what) + '<br><small>' + esc(x.how + (x.info ? ' · ' + x.info : '')) + '</small></div>'; }).join('') +
      (due.length ? '<p style="margin:14px 0 6px;"><strong>Dnes se ozvat</strong></p><p style="margin:0 0 14px;">' + due.map(esc).join('<br>') + '</p>' : '') +
      (leaving.length ? '<p style="margin:14px 0 6px;"><strong>Zavolat, než odejdou</strong></p><p style="margin:0 0 14px;">' + leaving.map(esc).join('<br>') + '</p>' : '') +
      (leads.length ? '<p style="margin:14px 0 6px;"><strong>Poptávky bez odpovědi</strong></p><p style="margin:0 0 14px;">' + leads.map(esc).join('<br>') + '</p>' : '') +
      (low.length ? '<p style="margin:14px 0 6px;"><strong>Dochází předplacené obědy</strong></p><p style="margin:0 0 14px;">' + low.map(esc).join('<br>') + '</p>' : '') +
      line_('Tržba z webu', s.total + ' Kč') + button_(sheetUrl_(), 'Otevřít tabulku')));
}

/* ---------- Nastavení a menu v tabulce ---------- */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('U Peryho')
    .addItem('Poslat dnešní souhrn kuchyně', 'posliSouhrn_menu')
    .addItem('Poslat mi ukázku pondělního menu', 'ukazkaMenu')
    .addItem('Poslat zítřejší menu firmám hned', 'pripomenout_menu')
    .addItem('Heslo do Správy', 'ukazHeslo')
    .addItem('Nové heslo a odhlásit všechna zařízení', 'noveHeslo')
    .addSeparator()
    .addItem('Vyzkoušet tabulku', 'vyzkouset')
    .addItem('Adresa webu a Správy', 'nastavitAdresy')
    .addItem('Zapnout ostrý provoz', 'zapnoutOstry')
    .addItem('Vrátit testovací režim', 'zapnoutTest')
    .addItem('Znovu nastavit tabulku', 'nastavit')
    .addToUi();
}
function posliSouhrn_menu() { posliSouhrn_(); toast_('Souhrn odeslán.'); }
function pripomenout_menu() { var n = pripomenoutFirmam(); toast_(n ? 'Odesláno firmám: ' + n : 'Teď není komu poslat. Menu musí být zapnuté v listu ' + S_CRM + ' a na zítřek musí být lístek.'); }
function ukazkaMenu() {
  var was = props_().getProperty('OSTRY_PROVOZ');
  props_().deleteProperty('OSTRY_PROVOZ');
  try { sendMenu_(ownerEmail_(), thisWeek_(readMenu_()), false); } finally { if (was) props_().setProperty('OSTRY_PROVOZ', was); }
  toast_('Ukázka je ve tvém e-mailu.');
}
function zapnoutOstry() {
  var ui = SpreadsheetApp.getUi();
  if (ui.alert('Zapnout ostrý provoz?', 'Od teď půjdou e-maily Hanušovi (' + HANUS_EMAIL + ') a odběratelům menu. Odesílatel: ' + ownerEmail_(), ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  props_().setProperty('OSTRY_PROVOZ', 'ano');
  toast_('Ostrý provoz běží.');
}
function zapnoutTest() { props_().deleteProperty('OSTRY_PROVOZ'); toast_('Testovací režim: e-maily chodí jen tobě.'); }
function ukazHeslo() {
  var ui = SpreadsheetApp.getUi();
  ui.alert('Heslo do Správy', password_() + '\n\nZadejte ho na ' + desk_() + ' a nikam jinam. Na velikosti písmen a pomlčkách nezáleží. Neposílejte ho nikomu dalšímu.', ui.ButtonSet.OK);
}
function noveHeslo() {
  var ui = SpreadsheetApp.getUi();
  if (ui.alert('Vyměnit heslo do Správy?', 'Staré přestane platit a všechna zařízení se odhlásí. Objednávky zůstanou.', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  newPassword_();
  ukazHeslo();
}
/* ---------- Zkouška tabulky ---------- */

/** Nejbližší pracovní den po dnešku. */
function nextWorkday_() {
  for (var n = 1; n < 9; n++) {
    var date = isoDate_(fmt_(new Date(isoDate_(todayIso_()).getTime() + n * 86400000 + 43200000), 'yyyy-MM-dd'));
    if (Number(fmt_(date, 'u')) <= 5) return fmt_(date, 'yyyy-MM-dd');
  }
}
/** Zeptá se nasazené adresy jako cizí člověk z internetu. null = místo odpovědi přišla stránka Googlu. */
function stranger_(url, body) {
  var res = UrlFetchApp.fetch(url, body ? { method: 'post', contentType: 'text/plain', payload: JSON.stringify(body), muteHttpExceptions: true } : { muteHttpExceptions: true });
  try { return JSON.parse(res.getContentText()); } catch (err) { return null; }
}
/**
 * Projde na skutečném Googlu všechno, na čem Správa stojí: listy, heslo, přihlášení, zápis, storno, receptury,
 * vzorce uzávěrky, časovače, menu z webu a nakonec nasazenou adresu očima cizího člověka.
 * Zkušební řádky po sobě smaže a nikomu nic nepošle. Výsledek zapíše do listu Zkouška tabulky.
 */
function vyzkouset() {
  ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL);
  var out = [], ss = SpreadsheetApp.getActiveSpreadsheet(), lock = LockService.getScriptLock(), saved = props_().getProperty('RELACE'), day = nextWorkday_(), id = 'UP-ZKOUSKA' + String(Date.now()).slice(-6);
  function ask(reply) { return JSON.parse(reply.getContent()); }
  /** Prázdná odpověď znamená v pořádku, jinak vrátí, co s tím. */
  function check(name, run) {
    var note;
    try { note = run() || ''; } catch (err) { note = 'Skript spadl: ' + (err && err.message || err); }
    out.push([new Date(), name, note ? 'NE' : 'ano', note]);
  }
  function mine(sheet, column, value) { var list = []; rows_(sheet, column).forEach(function (r, i) { if (String(r[column - 1]) === value) list.push(i + 2); }); return list; }
  QUIET = true;
  lock.waitLock(20000);
  try {
    check('Listy tabulky', function () {
      var missing = [S_ORDERS, S_FIRMS, S_CATERING, S_SUBS, S_MENU, S_STANDING, S_CREDIT, S_TOGO, S_CRM, S_WASTE, S_CLOSE, S_RECIPES, S_STOCK, S_NOTES].filter(function (name) { return !ss.getSheetByName(name); });
      return missing.length ? 'Chybí ' + missing.join(', ') + '. Dejte U Peryho → Znovu nastavit tabulku.' : '';
    });
    check('Čas a kalendář', function () { return ss.getSpreadsheetTimeZone() !== TZ ? 'Tabulka má jiné časové pásmo. Dejte U Peryho → Znovu nastavit tabulku.' : fmt_(isoDate_('2027-01-04'), 'yyyy-MM-dd u HH') !== '2027-01-04 1 00' ? 'Datum vychází jinak, než má.' : ''; });
    check('Špatné heslo se odmítne', function () { var kod = ask(login_({ heslo: 'AAAA-AAAA-AAAA' })).kod; return kod === 403 || kod === 429 ? '' : 'Špatné heslo prošlo. Nic nezapínejte a ozvěte se.'; });
    check('Přihlášení a odhlášení', function () {
      var token = ask(login_({ heslo: password_(), kde: 'Zkouška tabulky' })).token;
      if (!token) return 'Správné heslo neprošlo. Dejte U Peryho → Nové heslo a zkoušku zopakujte.';
      if (locked_({ token: token })) return 'Platné přihlášení se nepoznalo.';
      logout_({ token: token });
      return locked_({ token: token }) ? '' : 'Po odhlášení přihlášení pořád platí. Nic nezapínejte a ozvěte se.';
    });
    check('Objednávka: zápis, potvrzení, storno', function () {
      var order = { id: id, dayDate: day, name: 'ZKOUŠKA, smaže se sama', phone: '000 000 000', method: 'cash', fulfillment: 'pickup', pickupMode: 'dine', firstName: 'Zkušební jídlo', firstCount: 2 };
      var reply = ask(order_(order));
      if (!reply.ok) return 'Objednávka se nezapsala: ' + reply.error;
      if (!ask(order_(order)).duplicate) return 'Stejná objednávka se zapsala dvakrát.';
      function now() { return orders_().filter(function (x) { return x.id === id; })[0] || {}; }
      if (now().portions !== 2 || now().status !== 'Nová') return 'Zapsaná objednávka se nenačetla zpátky.';
      ownerStatus_({ id: id, day: day, status: 'confirmed' });
      if (now().status !== 'Připraveno') return 'Potvrzení se nezapsalo.';
      ownerStatus_({ id: id, day: day, status: 'off' });
      return now().status === 'Zrušeno' ? '' : 'Storno se nezapsalo.';
    });
    check('Receptura a sklad', function () {
      var dish = 'ZKOUŠKA ' + id, have = ask(recipeSave_({ recipes: [{ dish: dish, portions: 10, parts: [{ name: 'Zkušební surovina', amount: 1.25, unit: 'kg', left: 80 }] }] })).recipes.filter(function (x) { return x.dish === dish; })[0];
      var part = have && have.parts[0];
      if (!part || part.amount !== 1.25 || part.left !== 80 || have.portions !== 10) return 'Receptura se nenačetla zpátky stejná.';
      if (ask(recipeDelete_({ dish: dish })).recipes.some(function (x) { return x.dish === dish; })) return 'Receptura se nesmazala.';
      var stock = ask(stockSave_({ rows: [{ name: dish, amount: 0.5, unit: 'l' }] })).stock.filter(function (x) { return x.name === dish; })[0];
      if (!stock || stock.amount !== 0.5) return 'Sklad se nenačetl zpátky stejný.';
      return ask(stockSave_({ rows: [{ name: dish, amount: '', unit: 'l' }] })).stock.some(function (x) { return x.name === dish; }) ? 'Surovina ze skladu se nesmazala.' : '';
    });
    check('Vzorce v uzávěrce', function () {
      closeoutSave_({ rows: [{ date: '2001-01-01', cash: 100, card: 50, food: 60, note: 'ZKOUŠKA' }] });
      SpreadsheetApp.flush();
      var sheet = closeSheet_(), at = closeRows_().filter(function (x) { return x.date === '2001-01-01'; })[0], sums = at ? sheet.getRange(at.row, 6, 1, 2).getValues()[0] : [];
      return Number(sums[0]) === 150 && Number(sums[1]) === 90 ? '' : 'Tržba nebo marže se v listu ' + S_CLOSE + ' nespočítala.';
    });
  } finally {
    // Zkušební řádky zmizí, i když něco po cestě spadlo. Přihlášená zařízení zůstanou, jak byla.
    try {
      dropRows_(sheet_(S_ORDERS), mine(sheet_(S_ORDERS), 13, id));
      dropRows_(closeSheet_(), closeRows_().filter(function (x) { return x.date === '2001-01-01'; }).map(function (x) { return x.row; }));
    } catch (err) { out.push([new Date(), 'Úklid po zkoušce', 'NE', 'Smažte ručně řádky se slovem ZKOUŠKA: ' + err]); }
    if (saved) props_().setProperty('RELACE', saved); else props_().deleteProperty('RELACE');
    lock.releaseLock();
  }
  check('Pravidelné úlohy', function () {
    var have = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); }), missing = ['rozeslatPondelniMenu', 'ranniSouhrnKuchyne', 'pripomenoutFirmam', 'hlidatPoptavky'].filter(function (name) { return have.indexOf(name) < 0; });
    return missing.length ? 'Chybí ' + missing.join(', ') + '. Dejte U Peryho → Znovu nastavit tabulku.' : '';
  });
  check('E-maily', function () { var left = MailApp.getRemainingDailyQuota(); return left > 10 ? '' : 'Google dnes pustí už jen ' + left + ' e-mailů. Zítra se to obnoví.'; });
  check('Menu z webu', function () {
    var web = stranger_(web_('menu.json?t=' + Date.now()));
    return web && web.menu && Array.isArray(web.menu.days) ? '' : 'Na adrese ' + web_('') + ' menu není. Zkontrolujte U Peryho → Adresa webu a Správy.';
  });
  var url = props_().getProperty('EXEC_URL') || publicUrl_(ScriptApp.getService().getUrl()), live = /\/exec$/.test(url);
  check('Nasazená aplikace', function () {
    if (!live) return 'Aplikace není nasazená, nebo ji ještě nikdo neotevřel. Dejte Nasadit → Nové nasazení → Webová aplikace, její adresu jednou otevřete v prohlížeči a zkoušku zopakujte.';
    var reply = stranger_(url);
    if (!reply) return 'Adresa chce přihlášení ke Googlu. V nasazení nastavte přístup Kdokoli.';
    return reply.verze === VERSION ? '' : 'Nasazená je verze ' + (reply.verze || 'neznámá') + ', v editoru je ' + VERSION + '. Dejte Nasadit → Správa nasazení → tužka → Verze: Nová verze.';
  });
  check('Cizí člověk se k objednávkám nedostane', function () {
    if (!live) return 'Zkusí se, až bude aplikace nasazená.';
    var a = stranger_(url + '?akce=objednavky'), b = stranger_(url, { type: 'owner_all' }), c = stranger_(url, { type: 'login', heslo: 'AAAA-AAAA-AAAA' });
    if (!a || !b || !c) return 'Aplikace neodpověděla. Zkoušku zopakujte.';
    return a.kod === 401 && b.kod === 401 && !b.orders && (c.kod === 403 || c.kod === 429) && !c.token ? '' : 'Aplikace vydala víc, než má. Nasazení hned zrušte: Nasadit → Správa nasazení → Archivovat.';
  });
  QUIET = false;
  var sheet = table_(S_TEST, ['Kdy', 'Co se zkoušelo', 'V pořádku', 'Co s tím'], [140, 300, 100, 620]), bad = out.filter(function (x) { return x[2] !== 'ano'; });
  if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).clearContent();
  sheet.getRange(2, 1, out.length, 4).setValues(out);
  sheet.getRange('A2:A').setNumberFormat('dd.mm.yyyy hh:mm');
  var text = bad.length ? 'Nesedí ' + bad.length + ' z ' + out.length + ':\n\n' + bad.map(function (x) { return x[1] + '. ' + x[3]; }).join('\n\n') : 'Všech ' + out.length + ' zkoušek prošlo. Režim: ' + (isTest_() ? 'testovací, e-maily chodí jen majiteli tabulky.' : 'ostrý provoz.');
  try { SpreadsheetApp.getUi().alert('Zkouška tabulky', text, SpreadsheetApp.getUi().ButtonSet.OK); } catch (err) { toast_(text); }
  return { ok: bad.length === 0, count: out.length, bad: bad.map(function (x) { return x[1]; }) };
}

function toast_(text) { SpreadsheetApp.getActiveSpreadsheet().toast(text, 'U Peryho', 8); }

/** Kde je web pro hosty a kde Správa. Z těchhle adres se skládají odkazy v e-mailech a z webu se čte menu. */
function nastavitAdresy() {
  var ui = SpreadsheetApp.getUi(), list = [['WEB', 'Adresa webu pro hosty', web_('')], ['SPRAVA', 'Adresa Správy', desk_()]];
  for (var i = 0; i < list.length; i++) {
    var x = list[i], reply = ui.prompt(x[1], 'Teď platí ' + x[2] + '\nPrázdné políčko nic nemění.', ui.ButtonSet.OK_CANCEL);
    if (reply.getSelectedButton() !== ui.Button.OK) return;
    var url = reply.getResponseText().trim();
    if (!url) continue;
    if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[\w\-.\/]*)?(#sprava)?$/i.test(url)) { ui.alert(x[1], 'Tohle nevypadá jako adresa: ' + url + '. Má začínat https:// a nic se nezměnilo.', ui.ButtonSet.OK); return; }
    props_().setProperty(x[0], x[0] === 'WEB' || url.indexOf('#') < 0 ? url.replace(/#.*$/, '').replace(/\/*$/, '/') : url);
  }
  toast_('Web: ' + web_('') + ', Správa: ' + desk_());
}

/** Telefonická objednávka zapsaná ručně: po vyplnění dne doplní číslo a datum. U receptur a skladu poznamená, kdy se změnily. */
function onEdit(e) {
  var r = e && e.range, stamp = r ? { Receptury: 7, Sklad: 4 }[r.getSheet().getName()] : 0;
  if (stamp && r.getRow() > 1 && r.getColumn() < stamp) {
    r.getSheet().getRange(r.getRow(), stamp, r.getNumRows(), 1).setValue(new Date());
    return;
  }
  if (!r || r.getSheet().getName() !== S_ORDERS || r.getColumn() !== 2 || r.getNumRows() !== 1 || r.getRow() < 2) return;
  var iso = cellIso_('', r.getValue());
  if (!iso) return;
  var sheet = r.getSheet(), id = sheet.getRange(r.getRow(), 13);
  sheet.getRange(r.getRow(), 14).setValue(isoDate_(iso));
  if (!id.getValue()) id.setValue('TEL-' + fmt_(new Date(), 'ddHHmmss'));
  if (!sheet.getRange(r.getRow(), 12).getValue()) sheet.getRange(r.getRow(), 12).setValue('Nová');
}

/** Listy, do kterých píše web. V nové prázdné tabulce je založí nastavit. */
function baseSheets_() {
  var days = ['Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek'], pay = ['Hotově', 'Kartou / stravenkou'], ss = SpreadsheetApp.getActiveSpreadsheet();
  function base(name, head, widths, lists) {
    if (ss.getSheetByName(name)) return;
    var s = table_(name, head, widths);
    // Roletky hlídají slova, podle kterých skript počítá. Co v nich není, tabulka nevezme.
    for (var col in lists) s.getRange(2, Number(col), s.getMaxRows() - 1, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(lists[col], true).setAllowInvalid(false).build());
  }
  base(S_ORDERS, ['Datum a čas', 'Den oběda', 'Zákazník', 'Telefon', 'Způsob převzetí', 'Firma / Adresa', 'Platba', 'Položky', 'Počet porcí', 'Celkem (Kč)', 'Poznámka', 'Stav', 'Č. objednávky', 'Datum oběda', 'Polévka'], [130, 110, 160, 120, 190, 200, 140, 320, 90, 100, 260, 140, 120, 110, 180], { 12: ['Nová', 'Připraveno', 'Vydáno / Doručeno', 'Zrušeno'] });
  base(S_FIRMS, ['Datum zadání', 'Týden', 'Den', 'Firma', 'Zaměstnanec', 'Jídlo', 'Počet porcí', 'Balení', 'Platba', 'Cena celkem (Kč)', 'Zadal', 'Kontakt / Adresa', 'Stav', 'Č. objednávky', 'Datum oběda', 'Polévka'], [130, 160, 90, 180, 150, 320, 90, 140, 140, 120, 140, 260, 130, 120, 110, 180], { 3: days, 8: ['Vlastní kastrůlky', 'Menu boxy'], 9: pay, 11: ['Šéf / firma', 'Zaměstnanec sám'], 13: ['Nová', 'Připraveno', 'Rozvezeno', 'Zrušeno'] });
  base(S_CATERING, ['Datum přijetí', 'Termín akce', 'Typ akce', 'Zákazník', 'Telefon', 'E-mail', 'Počet hostů', 'Poznámka / Hudba', 'Stav'], [130, 110, 120, 160, 120, 200, 100, 320, 150], { 3: ['Svatba', 'Narozeniny', 'Firemní akce', 'Catering', 'Jiné'], 9: ['Nová poptávka', 'Odeslána nabídka', 'Potvrzeno', 'Hotovo', 'Zrušeno'] });
  base(S_SUBS, ['Datum přihlášení', 'E-mail', 'Firma / Jméno', 'Typ', 'Stav'], [130, 240, 200, 90, 100], { 4: ['Firma', 'Host'], 5: ['Aktivní', 'Odhlášen'] });
}

/** Spusť jednou, klidně v úplně prázdné tabulce. Opakované spuštění nic nezdvojí a nesmaže objednávky ani menu. */
function nastavit() {
  // Google dovolí odsouhlasit jen některá oprávnění. S chybějícím by časovače i e-maily mlčky padaly, tak se zeptá znovu na všechna.
  ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone(TZ);
  ss.setSpreadsheetLocale('cs_CZ');
  baseSheets_();
  var o = sheet_(S_ORDERS), f = sheet_(S_FIRMS), c = sheet_(S_CATERING), k = ss.getSheetByName(S_KITCHEN), calc = ss.getSheetByName(S_CALC);
  head_(o, 13, ['Č. objednávky', 'Datum oběda', 'Polévka']);
  head_(f, 14, ['Č. objednávky', 'Datum oběda', 'Polévka']);
  o.getRange('A2:A').setNumberFormat('dd.mm.yyyy hh:mm'); o.getRange('N2:N').setNumberFormat('dd.mm.yyyy');
  f.getRange('A2:A').setNumberFormat('dd.mm.yyyy hh:mm'); f.getRange('O2:O').setNumberFormat('dd.mm.yyyy');
  c.getRange('A2:A').setNumberFormat('dd.mm.yyyy hh:mm'); c.getRange('B2:B').setNumberFormat('dd.mm.yyyy');
  sheet_(S_SUBS).getRange('A2:A').setNumberFormat('dd.mm.yyyy hh:mm');

  // Platí se jen hotově, nebo kartou a stravenkou.
  f.getRange('I2:I').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Hotově', 'Kartou / stravenkou'], true).setAllowInvalid(false).build());

  menuSheet_(ss);
  password_();
  closeSheet_().getRange('A2:A').setNumberFormat('dd.mm.yyyy'); closeSheet_().getRange('H2:H').setNumberFormat('dd.mm.yyyy hh:mm'); notesSheet_().getRange('C2:C').setNumberFormat('dd.mm.yyyy hh:mm');
  recipeSheet_().getRange('G2:G').setNumberFormat('dd.mm.yyyy hh:mm'); stockSheet_().getRange('D2:D').setNumberFormat('dd.mm.yyyy hh:mm');
  [recipeSheet_().getRange('E2:E'), stockSheet_().getRange('C2:C')].forEach(function (r) { r.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(UNITS, true).setAllowInvalid(true).build()); });
  leadSheet_(); firmNote_(f); standingSheet_(); allergenSheet_(); voteSheet_(); crmSheet_(); wasteSheet_(); creditSheet_(); calendarSheet_(); togoSheet_();

  // Starší připravená tabulka má navíc přehled a kalkulačku. V nové je nahrazuje Správa.
  var q = "'" + S_ORDERS + "'!", w = "'" + S_FIRMS + "'!";
  if (k) {
    // Jedna objednávka může mít dva řádky, počítá se proto podle čísla objednávky.
    k.getRange('A3').setValue('Celkový souhrn (za celou dobu)');
    k.getRange('B4').setFormula('=COUNTUNIQUE(' + q + 'M2:M)');
    k.getRange('B5').setFormula('=SUMIFS(' + q + 'I2:I;' + q + 'L2:L;"<>Zrušeno")');
    k.getRange('B6').setFormula('=SUMIFS(' + q + 'J2:J;' + q + 'L2:L;"<>Zrušeno")');
    [['B10', 'E', '*jídeln*'], ['B11', 'E', '*kastr*'], ['B12', 'E', '*Rozvoz*'], ['B16', 'G', '*Hotov*'], ['B17', 'G', '*Kart*'], ['B21', 'L', 'Nová'], ['B22', 'L', 'Připraveno'], ['B23', 'L', 'Vydáno / Doručeno']].forEach(function (x) {
      k.getRange(x[0]).setFormula('=COUNTUNIQUEIFS(' + q + 'M2:M;' + q + x[1] + '2:' + x[1] + ';"' + x[2] + '")');
    });
    var week = w + 'O2:O;">="&(TODAY()-WEEKDAY(TODAY();2)+1);' + w + 'O2:O;"<"&(TODAY()-WEEKDAY(TODAY();2)+8)';
    k.getRange('A33').setValue('Tržba z firemních objednávek na tento týden');
    k.getRange('B32').setFormula('=SUMIFS(' + w + 'G2:G;' + w + 'M2:M;"<>Zrušeno";' + week + ')');
    k.getRange('B33').setFormula('=SUMIFS(' + w + 'J2:J;' + w + 'M2:M;"<>Zrušeno";' + week + ')');
  }
  if (calc) {
    // Kalkulačka: jen zvolený den, jednotlivci i firmy, včetně polévek.
    calc.getRange('K1').setValue('Den vaření (můžeš přepsat)').setFontWeight('bold');
    calc.getRange('K2').setFormula('=IF(HOUR(NOW())>=13;WORKDAY(TODAY();1);WORKDAY(TODAY()-1;1))').setNumberFormat('dd.mm.yyyy').setBackground('#F7D417');
    calc.setColumnWidth(11, 200);
    calc.getRange('A3:A10').getValues().forEach(function (r, i) {
      var name = String(r[0]);
      var key = /řízek/i.test(name) ? 'řízek' : name.replace(/ polévka$/i, '').slice(0, 12);
      function part(s, n, dish, status, date) {
        return 'SUMIFS(' + s + n + '2:' + n + ';' + s + dish + '2:' + dish + ';"*' + key + '*";' + s + status + '2:' + status + ';"<>Zrušeno";' + s + date + '2:' + date + ';$K$2)';
      }
      calc.getRange(3 + i, 3).setFormula('=' + [part(q, 'I', 'H', 'L', 'N'), part(q, 'I', 'O', 'L', 'N'), part(w, 'G', 'F', 'M', 'O'), part(w, 'G', 'P', 'M', 'O')].join('+'));
    });
    // Polévka je v každém obědě, do součtu porcí se proto nepočítá.
    ['B', 'C', 'D'].forEach(function (x) { calc.getRange(x + '11').setFormula('=SUM(' + x + '3:' + x + '7)'); });
    calc.getRange('A11').setValue('CELKEM HLAVNÍCH JÍDEL');
  }

  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (['rozeslatPondelniMenu', 'ranniSouhrnKuchyne', 'pripomenoutFirmam', 'hlidatPoptavky'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('rozeslatPondelniMenu').timeBased().inTimezone(TZ).everyWeeks(1).onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(7).nearMinute(50).create();
  ScriptApp.newTrigger('ranniSouhrnKuchyne').timeBased().inTimezone(TZ).everyDays(1).atHour(9).nearMinute(20).create();
  ScriptApp.newTrigger('pripomenoutFirmam').timeBased().inTimezone(TZ).everyDays(1).atHour(15).nearMinute(0).create();
  ScriptApp.newTrigger('hlidatPoptavky').timeBased().everyHours(1).create();
  // Prázdný list, se kterým nová tabulka vznikla, je navíc.
  ss.getSheets().forEach(function (x) { if (/^(List|Sheet) ?1$/.test(x.getName()) && x.getLastRow() === 0) ss.deleteSheet(x); });
  toast_('Hotovo. Režim: ' + (isTest_() ? 'testovací, e-maily chodí jen tobě.' : 'ostrý provoz.'));
}

/** @param {GoogleAppsScript.Spreadsheet.Sheet} sheet */
function head_(sheet, col, names) {
  var range = sheet.getRange(1, col, 1, names.length);
  range.setValues([names]);
  sheet.getRange(1, 1).copyFormatToRange(sheet, col, col + names.length - 1, 1, 1);
}

var MENU_HEAD = ['Datum', 'Polévka', 'Jídlo I', 'Jídlo I je GRIL', 'Jídlo I vyprodáno', 'Jídlo II', 'Jídlo II je GRIL', 'Jídlo II vyprodáno', 'Jídlo III', 'Jídlo III je GRIL', 'Jídlo III vyprodáno'];
/** Starší list měl jen dvě jídla. Doplní sloupce a už vyplněné údaje nechá. @param {GoogleAppsScript.Spreadsheet.Sheet} s */
function menuLayout_(s) {
  if (!s || s.getRange('G1').getValue() !== 'Jídlo II vyprodáno') return s;
  s.insertColumnsAfter(6, 1);
  s.insertColumnsAfter(8, 3);
  s.getRange('A1:K1').setValues([MENU_HEAD]);
  s.getRange('I2:I200').clearDataValidations().clearContent();
  ['G2:G200', 'J2:J200', 'K2:K200'].forEach(function (a) { s.getRange(a).insertCheckboxes(); });
  s.setColumnWidth(7, 90); s.setColumnWidth(9, 280); s.setColumnWidth(10, 90); s.setColumnWidth(11, 90);
  return s;
}
function menuSheet_(ss) {
  if (menuLayout_(ss.getSheetByName(S_MENU))) return;
  var s = ss.insertSheet(S_MENU, 0);
  s.getRange('A1:K1').setValues([MENU_HEAD]);
  s.getRange('A2:K6').setValues([
    [isoDate_('2027-01-04'), 'Křenová (krémová)', 'Pikantní flamendr, hranolky, dušená rýže', false, false, 'Smažený sýr, hranolky, vařené brambory, naše tatarská omáčka', false, false, 'Čočka na kyselo s klobáskou, chléb, okurka, osmažená cibulka', false, false],
    [isoDate_('2027-01-05'), 'Gulášová', 'Vepřová játra na cibulce se slaninou a červenou paprikou, dušená rýže', false, false, 'Smažený holandský řízek, bramborová kaše, okurkový salát', false, false, 'Vepřová panenka, pepřová omáčka, americké brambory', true, false],
    [isoDate_('2027-01-06'), 'Hovězí s těstovinou', 'Vepřové výpečky, bílé zelí, naše houskové knedlíky', false, false, '1/2 pečeného kuřete, chléb, okurka, křen, hořčice, beraní rohy', false, false, 'Naše švestková žemlovka s tvarohem, sypaná cukrem', false, false],
    [isoDate_('2027-01-07'), 'Řáholecká', 'Vepřový plátek, koprová omáčka, naše houskové knedlíky, vařené brambory', false, false, 'Vepřové lasagne sypané sýrem', false, false, 'Peryho hovězí burger s cheddarem, smažené chipsy', true, false],
    [isoDate_('2027-01-08'), 'Hovězí vývar s játrovou rýží', 'Smažený vepřový / kuřecí řízek, bramborový salát, bramborová kaše, okurka', false, false, 'Šopský salát, vepřový plátek na tymiánu', false, false, '', false, false]
  ]);
  s.getRange('M1:N1').setValues([['Ceny a vzkaz', '']]);
  s.getRange('M2:N6').setValues([['Menu hotově', 160], ['Menu kartou / stravenkou', 160], ['GRIL hotově', 180], ['GRIL kartou / stravenkou', 180], ['Vzkaz pod menu', 'Personál kuchyně vám přeje hodně zdraví a štěstí v novém roce 2027.']]);
  s.getRange('A1:N1').setBackground('#2A2723').setFontColor('#F7D417').setFontWeight('bold');
  s.getRange('A2:A200').setNumberFormat('ddd d. m. yyyy');
  ['D2:D200', 'E2:E200', 'G2:G200', 'H2:H200', 'J2:J200', 'K2:K200'].forEach(function (a) { s.getRange(a).insertCheckboxes(); });
  s.getRange('A2:N200').setWrap(true).setVerticalAlignment('top');
  s.setFrozenRows(1);
  [110, 200, 280, 90, 90, 280, 90, 90, 280, 90, 90, 20, 190, 280].forEach(function (w, i) { s.setColumnWidth(i + 1, w); });
}
