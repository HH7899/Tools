function pad(n) { return n < 10 ? '0' + n : '' + n; }

function dateParts(ts) {
  const d = new Date(ts || Date.now());
  return {
    y: d.getFullYear(),
    m: d.getMonth() + 1,
    d: d.getDate(),
    hh: pad(d.getHours()),
    mm: pad(d.getMinutes()),
    ss: pad(d.getSeconds())
  };
}

function mdhm(ts) {
  const p = dateParts(ts);
  return p.m + '-' + p.d + ' ' + p.hh + ':' + p.mm;
}

function md(ts) {
  const p = dateParts(ts);
  return p.m + '-' + p.d;
}

function hm(ts) {
  const p = dateParts(ts);
  return p.hh + ':' + p.mm;
}

function ymdhms(ts) {
  const p = dateParts(ts);
  return p.y + '-' + pad(p.m) + '-' + pad(p.d) + ' ' + p.hh + ':' + p.mm + ':' + p.ss;
}

function shortText(text, len) {
  const s = (text || '').replace(/\s+/g, ' ').trim();
  return s.length > len ? s.slice(0, len) + '…' : s;
}

module.exports = { dateParts, mdhm, md, hm, ymdhms, shortText };
