function pad2(n) {
  n = Number(n)
  return n < 10 ? '0' + n : '' + n
}

function fmtDate(d) {
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
}

function fmtTime(d) {
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds())
}

function fmtDateTime(d) {
  return fmtDate(d) + ' ' + fmtTime(d)
}

function copy(text) {
  if (text === undefined || text === null || text === '') return
  wx.setClipboardData({
    data: String(text),
    success() {
      wx.showToast({ title: '已复制', icon: 'none' })
    }
  })
}

function toast(title) {
  wx.showToast({ title: title, icon: 'none' })
}

function parseYmd(str) {
  const p = String(str).split('-').map(Number)
  return new Date(p[0], (p[1] || 1) - 1, p[2] || 1)
}

module.exports = { pad2, fmtDate, fmtTime, fmtDateTime, copy, toast, parseYmd }
