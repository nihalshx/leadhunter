// The Apps Script the owner pastes into his Google Sheet (Extensions → Apps Script).
// It runs inside his own Google account, free, with no Google Cloud project or API key.
// NextLead sends it the leads; it writes them into tabs and reports back any
// Status / Follow-up date / Notes changes made in the Sheet.

import { CRM_STATUSES } from '@shared/leads'

export const SCRIPT_VERSION = 1

export function buildAppsScript(token: string): string {
  return `// NextLead → Google Sheets connector (NextLead by Codifykit). Version ${SCRIPT_VERSION}.
// Paste this whole file into Extensions → Apps Script, replacing what is there.
// Then: Deploy → New deployment → type "Web app" → Execute as "Me" →
// Who has access "Anyone" → Deploy, and paste the Web app link into NextLead.
// The secret code below makes sure only your NextLead can write to this Sheet.

var SECRET = '${token}';
var STATUSES = ${JSON.stringify(CRM_STATUSES)};

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var req = JSON.parse(e.postData.contents);
    if (req.secret !== SECRET) return reply_({ ok: false, error: 'wrong-secret' });
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var out = { ok: true, version: ${SCRIPT_VERSION}, name: ss.getName(), url: ss.getUrl() };
    if (req.action === 'read') out.edits = readEdits_(ss);
    if (req.action === 'write') writeTables_(ss, req.tables);
    return reply_(out);
  } catch (err) {
    return reply_({ ok: false, error: String((err && err.message) || err) });
  } finally {
    lock.releaseLock();
  }
}

// Opening the Web app link in a browser shows this, to check the deployment works.
function doGet() {
  return reply_({ ok: true, app: 'NextLead', message: 'Connected. Paste this link into NextLead.' });
}

function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function letter_(n) {
  var s = '';
  while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

function readEdits_(ss) {
  var sh = ss.getSheetByName('Call List');
  if (!sh || sh.getLastRow() < 2) return [];
  var values = sh.getDataRange().getValues();
  var head = values[0].map(String);
  var c = { id: head.indexOf('NextLead ID'), status: head.indexOf('Status'), follow: head.indexOf('Follow-up date'), notes: head.indexOf('Notes') };
  if (c.id < 0) return [];
  var tz = ss.getSpreadsheetTimeZone();
  var out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var id = Number(row[c.id]);
    if (!id) continue;
    var f = c.follow >= 0 ? row[c.follow] : null;
    if (Object.prototype.toString.call(f) === '[object Date]') f = Utilities.formatDate(f, tz, 'yyyy-MM-dd');
    out.push({
      id: id,
      status: c.status >= 0 ? String(row[c.status]) : null,
      followUp: f === null ? null : String(f),
      notes: c.notes >= 0 ? String(row[c.notes]) : null
    });
  }
  return out;
}

function writeTables_(ss, tables) {
  tables.forEach(function (t) {
    var sh = ss.getSheetByName(t.name) || ss.insertSheet(t.name);
    var cols = t.headers.length;
    var data = [t.headers].concat(t.rows.map(function (row) {
      return row.map(function (v) { return v !== null && typeof v === 'object' ? v.f : v; });
    }));
    var filter = sh.getFilter();
    if (filter) filter.remove();
    sh.clear();
    sh.clearConditionalFormatRules();
    sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).clearDataValidations();
    sh.showColumns(1, sh.getMaxColumns());
    if (sh.getMaxColumns() < cols) sh.insertColumnsAfter(sh.getMaxColumns(), cols - sh.getMaxColumns());
    if (sh.getMaxRows() < data.length + 1) sh.insertRowsAfter(sh.getMaxRows(), data.length + 1 - sh.getMaxRows());
    sh.getRange(1, 1, data.length, cols).setValues(data);

    sh.getRange(1, 1, 1, cols).setFontWeight('bold').setBackground('#111111').setFontColor('#ffffff').setVerticalAlignment('middle').setWrap(true);
    sh.setFrozenRows(1);
    if (t.frozenColumns) sh.setFrozenColumns(t.frozenColumns);
    (t.widths || []).forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
    var n = data.length - 1;
    if (n > 0) {
      var body = sh.getRange(2, 1, n, cols);
      body.setVerticalAlignment('top').setWrap(true);
      var si = t.headers.indexOf('Status');
      var fi = t.headers.indexOf('Follow-up date');
      var sc = t.headers.indexOf('Score');
      if (t.statusDropdown && si >= 0) {
        var rule = SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).setAllowInvalid(false).build();
        sh.getRange(2, si + 1, n, 1).setDataValidation(rule);
      }
      if (fi >= 0) {
        sh.getRange(2, fi + 1, n, 1).setNumberFormat('dd-mmm-yyyy')
          .setDataValidation(SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(false).build());
      }
      if (t.colourRules) {
        var rules = [];
        if (fi >= 0) rules.push(SpreadsheetApp.newConditionalFormatRule()
          .whenFormulaSatisfied('=AND($' + letter_(fi + 1) + '2<>"",$' + letter_(fi + 1) + '2<=TODAY())')
          .setBackground('#fde2e2').setRanges([body]).build());
        if (si >= 0) rules.push(SpreadsheetApp.newConditionalFormatRule()
          .whenFormulaSatisfied('=$' + letter_(si + 1) + '2="Interested"')
          .setBackground('#dcfce7').setRanges([body]).build());
        if (sc >= 0) rules.push(SpreadsheetApp.newConditionalFormatRule()
          .whenFormulaSatisfied('=$' + letter_(sc + 1) + '2>=70')
          .setBold(true).setRanges([body]).build());
        sh.setConditionalFormatRules(rules);
      }
    }
    sh.getRange(1, 1, data.length, cols).createFilter();
    if (t.hideLastColumn) sh.hideColumns(cols);
  });
  // Remove the empty starter tab once NextLead's tabs exist.
  var first = ss.getSheetByName('Sheet1');
  if (first && ss.getSheets().length > 1 && first.getLastRow() === 0) ss.deleteSheet(first);
}
`
}
