/* 临时邮箱 · 云版（Guerrilla Mail，经云函数 mailbox 中转，不直连第三方）
 * 没有自有域名也能用：小程序只调 wx.cloud.callFunction，不触发合法域名校验。
 * 历史：地址 + 每个地址收到的邮件都留本地，可「再次使用」。
 */
const BOX_KEY = 'guerrillaBox'
const HIST_KEY = 'guerrillaHistory'
const HIST_MAX = 20
const MAIL_MAX = 30
const TEXT_MAX = 8000

function pad(n) { return String(n).padStart(2, '0') }

function expText(expireAt) {
  const left = Math.max(0, Number(expireAt || 0) - Date.now())
  if (left <= 0) return '已过期'
  const m = Math.floor(left / 60000)
  const s = Math.floor((left % 60000) / 1000)
  return pad(m) + ':' + pad(s)
}

function hm(ts) {
  if (!ts) return ''
  const d = new Date(Number(ts))
  return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes())
}

function callCloud(action, payload) {
  return new Promise(function (resolve, reject) {
    wx.cloud.callFunction({
      name: 'mailbox',
      data: Object.assign({ action: action }, payload || {}),
      success: function (res) {
        const r = (res && res.result) || {}
        if (r.code === 0) resolve(r)
        else reject(new Error(r.msg || '云函数返回异常'))
      },
      fail: function (e) {
        console.error('[mailbox] call fail', e)
        reject(new Error('云函数调用失败：' + ((e && (e.errMsg || e.errmsg)) || '未知')))
      }
    })
  })
}

/* ---------------- 历史存储 ---------------- */
function readHistory() {
  let list = null
  try { list = wx.getStorageSync(HIST_KEY) } catch (e) { list = null }
  if (!Array.isArray(list)) list = []
  return list
}

function capEntry(h) {
  const mails = (h.mails || []).slice(0, MAIL_MAX).map(function (m) {
    return (m.text && m.text.length > TEXT_MAX) ? Object.assign({}, m, { text: m.text.slice(0, TEXT_MAX) }) : m
  })
  return Object.assign({}, h, { mails: mails })
}

function saveHistory(list) {
  const arr = (list || []).slice()
    .sort(function (a, b) { return Number(b.lastAt || 0) - Number(a.lastAt || 0) })
    .slice(0, HIST_MAX)
    .map(capEntry)
  try { wx.setStorageSync(HIST_KEY, arr) } catch (e) { console.warn('[guerrilla] 历史存盘失败', e) }
  return arr
}

/* 同一封信的稳定指纹：服务商每次重建会话会换 mail_id，所以不能只按 id 去重 */
function mailKey(m) {
  return [m.fromAddr || '', Number(m.time) || 0, String(m.subject || '')].join('|')
}

function shapeMail(m) {
  return Object.assign({}, m, { timeText: hm(m.time) })
}

/* 只做并集：本地已有的邮件永不因为服务端没返回而消失（服务商读一次就清一次） */
function mergeMails(server, cached) {
  const out = []
  const at = {}
  function put(m) {
    const k = mailKey(m)
    if (at[k] !== undefined) {
      const i = at[k]
      out[i] = Object.assign({}, out[i], m, { text: m.text || out[i].text })
      return
    }
    at[k] = out.length
    out.push(Object.assign({}, m))
  }
  ;(cached || []).forEach(put)
  ;(server || []).forEach(put)
  return out.sort(function (a, b) { return Number(b.time || 0) - Number(a.time || 0) })
}

Component({
  data: {
    has: false,
    address: '',
    name: '',
    domain: '',
    expireText: '',
    mails: [],
    count: 0,
    expired: false,
    loading: false,
    refreshing: false,
    err: '',
    showCustom: false,
    customName: '',
    openMail: null,
    openText: [],
    hist: [],
    histOpen: ''
  },

  lifetimes: {
    attached() {
      this.restore()
      if (this.data.has && !this.data.expired) this.startTimers()
    },
    detached() { this.stopTimers() }
  },

  methods: {

  stopTimers() {
    if (this.expTimer) { clearInterval(this.expTimer); this.expTimer = null }
    if (this.pollTimer) { clearInterval(this.pollTimer); this.pollTimer = null }
  },

  startTimers() {
    this.stopTimers()
    const that = this
    this.expTimer = setInterval(function () {
      that.setData({ expireText: expText(that.expireAt) })
      if (Number(that.expireAt || 0) <= Date.now() && !that.data.expired) that.markExpired()
    }, 1000)
    this.pollTimer = setInterval(function () { that.refresh(true) }, 8000)
  },

  markExpired() {
    this.stopTimers()
    this.setData({ expired: true, expireText: '已过期' })
  },

  /* 到期续用：同名重建会话，历史邮件原地保留 */
  renew() {
    const local = this.data.name
    if (!local) return this.create({})
    this.reuse({ currentTarget: { dataset: { address: this.data.address } } })
  },

  /* 历史列表：补齐展示字段 */
  refreshHist() {
    const cur = this.data.address
    const hist = readHistory().map(function (h) {
      const mails = h.mails || []
      return {
        address: h.address,
        local: h.local,
        domain: h.domain,
        lastText: hm(h.lastAt),
        mailCount: mails.length,
        latest: mails[0] ? mails[0].subject : '',
        current: h.address === cur,
        mails: mails.map(function (m) { return Object.assign({}, m, { timeText: hm(m.time) }) })
      }
    })
    this.setData({ hist: hist })
  },

  restore() {
    let box = null
    try { box = wx.getStorageSync(BOX_KEY) } catch (e) { box = null }
    this.refreshHist()
    if (!box || !box.sid || !box.address) return
    if (Number(box.expireAt || 0) < Date.now()) {
      // 过期不丢地址：留着地址卡与历史，让用户点「重新开通」续用同一个地址
      this.applyBox(box)
      this.paintCached(box.address)
      this.markExpired()
      return
    }
    this.applyBox(box)
    this.paintCached(box.address)
    this.refresh(true)
  },

  paintCached(address) {
    const h = readHistory().filter(function (x) { return x.address === address })[0]
    const list = (h && h.mails) || []
    const shaped = list.map(function (m) { return Object.assign({}, m, { timeText: hm(m.time) }) })
    this.setData({ mails: shaped, count: shaped.length })
  },

  applyBox(box) {
    const parts = String(box.address || '').split('@')
    this.expireAt = Number(box.expireAt || 0)
    this.setData({
      has: true,
      address: box.address,
      name: parts[0] || '',
      domain: parts[1] || '',
      expireText: expText(this.expireAt),
      expired: Number(box.expireAt || 0) <= Date.now(),
      err: ''
    })
    wx.setStorageSync(BOX_KEY, box)
    this.upsert(box.address, { sid: box.sid, expireAt: box.expireAt })
    this.startTimers()
    this.refreshHist()
  },

  upsert(address, patch) {
    const list = readHistory()
    const i = list.findIndex(function (x) { return x.address === address })
    const parts = String(address).split('@')
    if (i >= 0) {
      list[i] = Object.assign({}, list[i], patch, { lastAt: Date.now() })
    } else {
      list.unshift(Object.assign({
        address: address,
        local: parts[0],
        domain: parts[1],
        createdAt: Date.now(),
        lastAt: Date.now(),
        mails: []
      }, patch))
    }
    saveHistory(list)
    return list
  },

  addMails(address, server) {
    this.upsert(address, {})                       // 记录被误删也能自愈，不再把列表刷成空
    const list = readHistory()
    const i = list.findIndex(function (x) { return x.address === address })
    if (i < 0) return []
    const merged = mergeMails(server, list[i].mails || [])
    list[i].mails = merged
    list[i].lastAt = Date.now()
    saveHistory(list)
    return merged
  },

  create(e) {
    const that = this
    const name = (e && e.detail && e.detail.name) || ''
    if (this.data.loading) return
    this.setData({ loading: true, err: '' })
    callCloud('new', name ? { name: name } : {}).then(function (r) {
      that.setData({ loading: false })
      that.applyBox(r.box)
      that.paintCached(r.box.address)
      that.refresh(true)
    }).catch(function (err) {
      that.setData({ loading: false, err: err.message || '创建失败' })
    })
  },

  refresh(silent) {
    const that = this
    if (!this.data.has) return
    if (this.fetching) return                        // 同一时刻只发一个请求，避免并发互相覆盖
    if (Number(this.expireAt || 0) <= Date.now()) return this.markExpired()
    const sid = this.sid()
    if (!sid) return
    const addr = this.data.address
    const tick = this.tick = (this.tick || 0) + 1
    this.fetching = true
    if (!silent) this.setData({ refreshing: true, err: '' })
    callCloud('inbox', { sid: sid }).then(function (r) {
      that.fetching = false
      // 迟到的响应（已经换地址 / 已经换会话）直接丢弃，绝不再写进别的地址
      if (tick !== that.tick || addr !== that.data.address) return
      const d = (r && r.data) || {}
      const server = (d.list || []).map(shapeMail)
      const before = (readHistory().filter(function (x) { return x.address === addr })[0] || {}).mails || []
      const merged = that.addMails(addr, server)
      // 双保险：服务端清空/漏报时，列表与数量都不许变少
      const shown = merged.length < before.length ? mergeMails([], before) : merged
      that.setData({
        mails: shown.map(shapeMail),
        count: shown.length,
        refreshing: false,
        err: that.data.expired ? '这个地址的会话已过期' : ''
      })
      that.refreshHist()
      that.warmBodies(addr, shown)
    }).catch(function (err) {
      that.fetching = false
      if (tick !== that.tick || addr !== that.data.address) return
      that.setData({ refreshing: false, err: that.data.mails.length ? '' : (err.message || '刷新失败') })
    })
  },

  /* 服务商「读一次就清一次」，所以新邮件一出现就把正文抓回本地，之后永远能看 */
  warmBodies(addr, list) {
    if (this.warming) return
    const job = (list || []).filter(function (m) { return !m.text }).slice(0, 2)
    if (!job.length) return
    const that = this
    const sid = this.sid()
    this.warming = true
    let i = 0
    function next() {
      if (i >= job.length) { that.warming = false; that.refreshHist(); return }
      const m = job[i++]
      callCloud('detail', { sid: sid, id: m.id }).then(function (r) {
        const d = (r && r.data) || {}
        if (d.text) that.setMailText(addr, m.id, d.text)
        next()
      }).catch(function () { next() })
    }
    next()
  },

  sid() {
    let box = null
    try { box = wx.getStorageSync(BOX_KEY) } catch (e) { box = null }
    return box && box.sid
  },

  manualRefresh() {
    this.setData({ err: '' })
    this.refresh(false)
  },

  copyAddress() {
    wx.setClipboardData({
      data: this.data.address,
      success: function () { wx.showToast({ title: '地址已复制', icon: 'none', duration: 1200 }) }
    })
  },

  openCustom() { this.setData({ showCustom: true, customName: '' }) },
  closeCustom() { this.setData({ showCustom: false }) },
  noop() {},
  onCustomInput(e) { this.setData({ customName: e.detail.value.trim() }) },

  confirmCustom() {
    const n = this.data.customName
    this.setData({ showCustom: false })
    this.create({ detail: { name: n } })
  },

  /* 点邮件：先读缓存正文，取不到再问云端 */
  openMail(e) {
    const id = e.currentTarget.dataset.id
    const that = this
    if (this.openId === id) { this.openId = ''; this.setData({ openMail: null }); return }
    const item = (this.data.mails || []).filter(function (m) { return m.id === id })[0] || {}
    if (item.text) {
      this.openId = id
      this.setData({
        openMail: {
          subject: item.subject || '(无主题)',
          fromName: item.from || '',
          fromAddr: item.fromAddr || '',
          toAddr: this.data.address,
          timeText: item.timeText || '',
          text: item.text
        },
        openText: String(item.text).split('\n')
      })
      return
    }
    wx.showLoading({ title: '读取中', mask: true })
    callCloud('detail', { sid: this.sid(), id: id }).then(function (r) {
      wx.hideLoading()
      const d = (r && r.data) || {}
      if (d.toAddr && String(d.toAddr).indexOf('@') < 0) d.toAddr = String(d.toAddr) + '@' + (that.data.domain || '')
      that.openId = id
      that.setMailText(that.data.address, id, d.text || '')
      that.setData({
        openMail: Object.assign({}, d, { timeText: hm(d.time) }),
        openText: String(d.text || '').split('\n')
      })
      that.refreshHist()
    }).catch(function () {
      wx.hideLoading()
      that.openId = id
      that.setData({
        openMail: {
          subject: item.subject || '(无主题)',
          fromName: item.from || '',
          fromAddr: item.fromAddr || '',
          toAddr: that.data.address,
          timeText: item.timeText || '',
          text: item.excerpt || ''
        },
        openText: [(item.excerpt || ''), '', '完整正文没取到：这封信已被邮件服务器清理。']
      })
    })
  },

  setMailText(address, id, text) {
    const list = readHistory()
    const i = list.findIndex(function (x) { return x.address === address })
    if (i < 0) return
    list[i].mails = (list[i].mails || []).map(function (m) {
      return m.id === id ? Object.assign({}, m, { text: text }) : m
    })
    saveHistory(list)
  },

  closeMail() { this.openId = ''; this.setData({ openMail: null }) },

  destroy() {
    const that = this
    wx.showModal({
      title: '销毁当前地址',
      content: '只清掉这个地址的登录会话，历史记录会保留，之后还能再次使用。',
      confirmText: '销毁',
      confirmColor: '#E23D3D',
      success(res) {
        if (!res.confirm) return
        const addr = that.data.address
        callCloud('forget', { sid: that.sid() }).catch(function () {})
        wx.removeStorageSync(BOX_KEY)
        const list = readHistory()
        const i = list.findIndex(function (x) { return x.address === addr })
        if (i >= 0) { delete list[i].sid; delete list[i].expireAt; saveHistory(list) }
        that.stopTimers()
        that.fetching = false
        that.tick = (that.tick || 0) + 1
        that.openId = ''
        that.setData({ has: false, address: '', name: '', domain: '', mails: [], count: 0, expired: false, openMail: null, expireText: '' })
        that.refreshHist()
      }
    })
  },

  /* ---- 历史 ---- */
  toggleHist(e) {
    const addr = e.currentTarget.dataset.address
    this.setData({ histOpen: this.data.histOpen === addr ? '' : addr })
  },

  reuse(e) {
    const addr = e.currentTarget.dataset.address
    const local = String(addr).split('@')[0]
    const that = this
    if (this.data.loading) return
    const rec = readHistory().filter(function (x) { return x.address === addr })[0] || {}
    this.setData({ histOpen: '', err: '' })

    // 会话还没过期：本地直接切回去，不用再打云函数
    if (rec.sid && Number(rec.expireAt || 0) > Date.now() + 30000) {
      this.applyBox({ sid: rec.sid, address: rec.address, expireAt: rec.expireAt })
      this.paintCached(rec.address)
      this.refresh(true)
      wx.showToast({ title: '已切回该地址', icon: 'none' })
      return
    }

    this.setData({ loading: true })
    wx.showLoading({ title: '重新开通', mask: true })
    callCloud('new', { name: local }).then(function (r) {
      wx.hideLoading()
      that.setData({ loading: false })
      that.applyBox(r.box)
      that.paintCached(r.box.address)
      that.refresh(true)
      wx.showToast({ title: '已切回该地址', icon: 'none' })
    }).catch(function (err) {
      wx.hideLoading()
      that.setData({ loading: false })
      wx.showModal({
        title: '切换失败',
        content: (err && err.message ? err.message : '云函数没响应') + '\n稍等一下再点一次「再次使用此邮箱」即可。',
        showCancel: false,
        confirmText: '知道了'
      })
    })
  },

  openHistMail(e) {
    const ds = e.currentTarget.dataset
    const item = (this.data.hist.filter(function (h) { return h.address === ds.address })[0] || {})
    const mail = ((item.mails) || []).filter(function (m) { return m.id === ds.id })[0] || {}
    this.openId = ds.id
    this.setData({
      openMail: {
        subject: mail.subject || '(无主题)',
        fromName: mail.from || '',
        fromAddr: mail.fromAddr || '',
        toAddr: ds.address,
        timeText: mail.timeText || '',
        text: mail.text || mail.excerpt || ''
      },
      openText: String(mail.text || mail.excerpt || '').split('\n')
    })
  },

  delHist(e) {
    const addr = e.currentTarget.dataset.address
    const that = this
    const isCur = addr === this.data.address
    wx.showModal({
      title: isCur ? '删除当前地址的记录' : '删除这条历史',
      content: isCur
        ? '会连同当前地址卡片一起收起来，历史邮件记录删除后不可恢复。'
        : '只删除本地记录，不影响邮箱地址本身。',
      confirmText: '删除',
      confirmColor: '#E23D3D',
      success(res) {
        if (!res.confirm) return
        saveHistory(readHistory().filter(function (x) { return x.address !== addr }))
        if (isCur) {
          wx.removeStorageSync(BOX_KEY)
          that.stopTimers()
          that.fetching = false
          that.tick = (that.tick || 0) + 1
          that.setData({ has: false, address: '', name: '', domain: '', mails: [], count: 0, expired: false, openMail: null, expireText: '' })
        }
        that.refreshHist()
      }
    })
  }
  }
})
