/* 临时邮箱：只保留 24mail（chacuo.net）
 * 所有第三方请求统一走云函数 tempMail，避免小程序合法域名限制。
 */
const STORE_KEY = 'tempMail'
const LAST_SLOT_KEY = 'lastMailSlot'

const SLOTS = {
  '1': {
    key: 'chacuo',
    name: '24mail',
    short: '24mail',
    host: 'https://24mail.chacuo.net',
    domain: '',
    retention: '约 24 小时',
    tag: '24mail 收件箱',
    privacy: '网页会话收信',
    desc: '24mail 网页版收件箱：进入即分配一个随机地址，24 小时内收验证码，到期自动失效。'
  }
}
const SLOT_ORDER = ['1']
const SLOT_LIST = SLOT_ORDER.map(function (slot) {
  const p = SLOTS[slot]
  return { slot: slot, name: p.name, short: p.short, retention: p.retention, tag: p.tag }
})

function fmtCountdown(sec) {
  if (sec <= 0) return '已过期'
  const d = Math.floor(sec / 86400)
  const h = Math.floor((sec % 86400) / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  const pad = function (x) { return String(x).padStart(2, '0') }
  if (d > 0) return d + '天 ' + pad(h) + ':' + pad(m) + ':' + pad(s)
  return pad(h) + ':' + pad(m) + ':' + pad(s)
}

function fmtDate(iso) {
  if (!iso) return ''
  const t = Date.parse(String(iso))
  if (isNaN(t)) return String(iso).replace('T', ' ').substring(0, 16)
  const d = new Date(t)
  const pad = function (x) { return String(x).padStart(2, '0') }
  return (d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes())
}

function fmtClock() {
  const d = new Date()
  const pad = function (x) { return String(x).padStart(2, '0') }
  return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds())
}


/* ---------------- 24mail（chacuo）直连：必须由手机直接请求 ----------------
 * 云函数出口是机房 IP，24mail 对机房 POST 一律返回 500，只有设备直连才能收信。
 * 需要在微信公众平台把 https://24mail.chacuo.net 加入 request 合法域名。
 */
const CHACUO_URL = 'https://24mail.chacuo.net/'

function chacuoHeader(cookie, post) {
  const h = {}
  if (post) h['content-type'] = 'application/x-www-form-urlencoded'
  if (cookie) h.Cookie = cookie
  return h
}

function chacuoReq(method, cookie, form) {
  return new Promise(function (resolve, reject) {
    wx.request({
      url: CHACUO_URL,
      method: method,
      header: chacuoHeader(cookie, method === 'POST'),
      data: form || '',
      timeout: 15000,
      success: function (res) { resolve(res) },
      fail: function (e) {
        const msg = (e && e.errMsg) || '网络请求失败'
        reject(new Error(/domain|白名单|url not in/.test(msg) ? '请在微信后台把 https://24mail.chacuo.net 加入 request 合法域名' : msg))
      }
    })
  })
}

function chacuoCookies(header) {
  const sc = String((header && (header['set-cookie'] || header['Set-Cookie'])) || '')
  const ck = (/(?:^|[;,\s])mail_ck=([^;,\s]*)/.exec(sc) || [])[1]
  const sid = (/(?:^|[;,\s])sid=([A-Za-z0-9]+)/.exec(sc) || [])[1]
  if (!sid) return ''
  return 'mail_ck=' + (ck || '1') + '; sid=' + sid
}

function chacuoLocalPart(html) {
  const m = /id="converts"[\s\S]{0,300}?value="([A-Za-z0-9_]{2,})"/i.exec(String(html || ''))
  return m ? m[1] : ''
}

function chacuoDomains(html) {
  const block = (/<select[^>]*prop=['"]d['"][\s\S]*?<\/select>/i.exec(String(html || '')) || [''])[0]
  const out = []
  const re = /value="([^"]+)"/g
  let m
  while ((m = re.exec(block))) {
    if (out.indexOf(m[1]) < 0) out.push(m[1])
  }
  return out
}

function chacuoStrip(html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function chacuoFrom(str) {
  const t = String(str || '').trim()
  const m = /^(.*?)<([^>]+)>/.exec(t)
  if (m) return { name: m[1].replace(/"/g, '').trim(), address: m[2].trim() }
  return { name: '', address: t }
}

async function chacuoDirectCreate() {
  const r = await chacuoReq('GET', '', '')
  if (r.statusCode !== 200) throw new Error('24mail 打开失败（HTTP ' + r.statusCode + '）')
  const cookie = chacuoCookies(r.header)
  if (!cookie) throw new Error('24mail 没拿到会话，稍后重试')
  const local = chacuoLocalPart(r.data)
  if (!local) throw new Error('24mail 页面结构变了，取不到地址')
  const doms = chacuoDomains(r.data)
  const domain = doms.indexOf('chacuo.net') >= 0 ? 'chacuo.net' : (doms[0] || 'chacuo.net')
  return { address: local + '@' + domain, creds: { cookie: cookie, local: local, domain: domain } }
}

async function chacuoDirectPost(creds, type, arg) {
  const body = 'data=' + encodeURIComponent(creds.local || '') + '&type=' + encodeURIComponent(type) + '&arg=' + encodeURIComponent(arg || '')
  const r = await chacuoReq('POST', creds.cookie, body)
  if (r.statusCode !== 200) throw new Error('24mail 返回 HTTP ' + r.statusCode)
  let j = null
  try { j = typeof r.data === 'string' ? JSON.parse(r.data) : r.data } catch (e) { j = null }
  if (!j || j.status !== 1) throw new Error((j && j.info) || '24mail 响应异常')
  return j.data || []
}

async function chacuoDirectMessages(creds) {
  const data = await chacuoDirectPost(creds, 'refresh', '')
  const box = data[0]
  const list = (box && box.list) || []
  return list.map(function (x, i) {
    const f = chacuoFrom(x.FROM)
    return {
      id: String(x.MID || i),
      subject: x.SUBJECT || '(无主题)',
      fromName: f.name,
      fromAddress: f.address,
      date: x.SENDTIME || '',
      intro: String(x.SUBJECT || '').substring(0, 140)
    }
  })
}

async function chacuoDirectMessage(creds, id) {
  const data = await chacuoDirectPost(creds, 'mailinfo', 'f=' + id)
  const row = data[0] || []
  const meta = (row && row[0]) || {}
  let body = ''
  try {
    const cand = row[1][0].DATA
    body = Array.isArray(cand) ? String(cand[1] || cand[0] || '') : String(cand || '')
  } catch (e) { body = '' }
  const f = chacuoFrom(meta.FROM)
  return {
    id: String(meta.MID || id),
    subject: meta.SUBJECT || '(无主题)',
    fromName: f.name,
    fromAddress: f.address,
    date: meta.SENDTIME || '',
    text: chacuoStrip(body)
  }
}

async function chacuoDirectDelete(creds, id) {
  await chacuoDirectPost(creds, 'delmail', 'f=' + id)
  return true
}

async function chacuoDeleteVia(creds, id) { return await chacuoDirectDelete(creds, id) }

function isChacuo(provider) { return provider === 'chacuo' || provider === '24mail' }

// 从正文里挑验证码：优先 4-8 位验证码关键词邻近的字母数字串
function pickCode(text) {
  const t = String(text || '')
  const pats = [
    /(?:验证码|校验码|动态码|确认码|code|Code|CODE)[^0-9A-Za-z]{0,8}([0-9]{4,8})/,
    /([0-9]{6})/,
    /([0-9]{4,8})/,
    /([A-Za-z0-9]{4,8})[^0-9A-Za-z]{0,6}(?:验证码|校验码)/
  ]
  for (let i = 0; i < pats.length; i++) {
    const m = pats[i].exec(t)
    if (m && m[1]) return m[1]
  }
  return ''
}

// 24mail 只能手机直连：它对云函数机房出口的 POST 一律 500（GET 正常），
// 因此真机上要么把 https://24mail.chacuo.net 加进 request 合法域名，要么开体验版调试模式。
async function chacuoCreateVia() {
  const d = await chacuoDirectCreate()
  d.creds.via = 'direct'
  return { address: d.address, creds: d.creds, provider: 'chacuo', providerName: '临时邮箱1' }
}

async function chacuoMessagesVia(creds) { return await chacuoDirectMessages(creds) }

async function chacuoMessageVia(creds, id) { return await chacuoDirectMessage(creds, id) }

// 域名没放行时会报 request:fail url not in domain list，给出可操作的提示
function isDomainBlocked(e) {
  const msg = String((e && (e.errMsg || e.message)) || '')
  return /domain list|not in domain|合法域名/i.test(msg)
}

function showDomainTip() {
  wx.showModal({
    title: '24mail 需要放行域名',
    content: '真机上直接访问 24mail 会被域名校验拦下。任选一种即可：\n1）右上角 “…” → 开发调试 → 打开调试，重进小程序（配置文件已允许不校验域名）；\n2）在微信公众平台把 https://24mail.chacuo.net 加入 request 合法域名（该站无 ICP 备案，可能加不上）。',
    confirmText: '知道了',
    showCancel: false
  })
}

function cloudReady() {
  const app = getApp()
  return !!(wx.cloud && app && app.globalData && app.globalData.cloudReady)
}

function callCloud(action, payload) {
  return new Promise(function (resolve, reject) {
    if (!cloudReady()) {
      reject(new Error('云环境未就绪，请稍后重试'))
      return
    }
    wx.cloud.callFunction({
      name: 'tempMail',
      data: Object.assign({ action: action }, payload || {}),
      success: function (res) {
        const r = (res && res.result) || {}
        if (r.code === 0) resolve(r)
        else reject(new Error(r.msg || '云函数错误'))
      },
      fail: function (e) {
        reject(new Error((e && e.errMsg) || '云函数调用失败'))
      }
    })
  })
}

Page({
  data: {
    has: false,
    address: '',
    provider: SLOTS['1'],
    providerName: 'mail.tm',
    countdownText: '',
    expired: false,
    messages: [],
    detailId: '',
    detail: null,
    loading: false,
    refreshing: false,
    lastRefresh: '',
    slots: SLOT_LIST,
    activeSlot: '1',
    autoOn: true,
    code: ''
  },

  onLoad() {
    let auto = true
    try { auto = wx.getStorageSync('tempMailAuto') !== false } catch (e) {}
    this.setSlot('1', false)
    this.setData({ autoOn: auto })
    wx.setNavigationBarTitle({ title: '临时邮箱' })
  },

  setSlot(slot, resetView) {
    this.slot = String(slot)
    this.provider = SLOTS[this.slot] || SLOTS['1']
    this.storeKey = STORE_KEY + '_' + this.slot
    wx.setStorageSync(LAST_SLOT_KEY, this.slot)
    if (resetView) {
      this.stopTimers()
      this.setData({
        has: false,
        address: '',
        provider: this.provider,
        providerName: this.provider.name,
        countdownText: '',
        expired: false,
        messages: [],
        detail: null,
        detailId: '',
        lastRefresh: '',
        activeSlot: this.slot
      })
    } else {
      this.setData({
        provider: this.provider,
        providerName: this.provider.name,
        activeSlot: this.slot
      })
    }
  },

  toggleAuto() {
    const on = !this.data.autoOn
    this.setData({ autoOn: on })
    try { wx.setStorageSync('tempMailAuto', on) } catch (e) {}
    const mb = this.normalizeBox(wx.getStorageSync(this.storeKey))
    if (mb && mb.expireAt > Date.now()) this.startTimers(mb)
    wx.showToast({ title: on ? '已开启自动收信' : '已关闭自动收信', icon: 'none' })
  },

  onShow() {
    this.restore()
  },

  onHide() { this.stopTimers() },
  onUnload() { this.stopTimers() },

  stopTimers() {
    if (this.pollTimer) clearInterval(this.pollTimer)
    if (this.tickTimer) clearInterval(this.tickTimer)
    this.pollTimer = null
    this.tickTimer = null
  },

  normalizeBox(mb) {
    if (!mb) return null
    if (!mb.provider) {
      mb.provider = 'mailtm'
      mb.providerName = 'mail.tm'
      mb.creds = { token: mb.token, accountId: mb.id, password: mb.password }
      if (!mb.expireAt) mb.expireAt = Date.now() + 604800 * 1000
    }
    if (!mb.providerName) {
      const p = SLOTS[this.slot] || SLOTS['1']
      mb.providerName = p.name
    }
    return mb
  },

  restore() {
    const own = wx.getStorageSync(this.storeKey || (STORE_KEY + '_1'))
    const legacy = this.slot === '1' ? wx.getStorageSync(STORE_KEY) : null
    const mb = this.normalizeBox(own || legacy)
    if (mb && mb.expireAt > Date.now()) {
      this.setData({
        has: true,
        address: mb.address,
        providerName: mb.providerName || this.provider.name,
        expired: false,
        detail: null,
        detailId: '',
        messages: [],
        lastRefresh: ''
      })
      this.startTimers(mb)
    } else {
      this.setData({ has: false, address: '', messages: [], detail: null, detailId: '', expired: false, lastRefresh: '' })
    }
  },

  async create() {
    if (this.data.loading) return
    const seq = this._reqSeq = (this._reqSeq || 0) + 1
    this.setData({ loading: true })
    try {
      const p = this.provider
      let r
      if (p.key === 'chacuo') {
        const d = await chacuoCreateVia()
        r = {
          provider: 'chacuo',
          providerName: p.name,
          address: d.address,
          creds: d.creds,
          retention: p.retention,
          retentionSeconds: 86400
        }
      } else {
        r = await callCloud('create', { provider: p.key, slot: this.slot, domain: p.domain || '' })
      }
      if (seq !== this._reqSeq) return
      const mb = {
        provider: r.provider || p.key,
        providerName: r.providerName || p.name,
        address: r.address,
        creds: r.creds || {},
        retention: r.retention || p.retention,
        duration: r.retentionSeconds || 604800,
        expireAt: Date.now() + (r.retentionSeconds || 604800) * 1000,
        createdAt: Date.now()
      }
      wx.setStorageSync(this.storeKey, mb)
      this.setData({
        has: true,
        address: mb.address,
        providerName: mb.providerName,
        expired: false,
        messages: [],
        detail: null,
        detailId: '',
        lastRefresh: ''
      })
      this.startTimers(mb)
      wx.showToast({ title: '邮箱已创建', icon: 'success' })
    } catch (e) {
      if (seq === this._reqSeq) {
        if (isDomainBlocked(e)) showDomainTip()
        else wx.showToast({ title: (e && e.message) || '创建失败，请检查网络', icon: 'none' })
      }
    } finally {
      if (seq === this._reqSeq) this.setData({ loading: false })
    }
  },

  startTimers(mb) {
    const self = this
    this.stopTimers()
    const tick = function () {
      const left = Math.max(0, Math.round((mb.expireAt - Date.now()) / 1000))
      if (left <= 0) {
        self.setData({ expired: true, countdownText: '已过期' })
        self.stopTimers()
        return
      }
      self.setData({ countdownText: fmtCountdown(left) })
    }
    tick()
    this.tickTimer = setInterval(tick, 1000)
    this.refresh(false)
    if (!this.data.autoOn) return
    this.pollTimer = setInterval(function () {
      if (!self.data.expired) self.refresh(false)
    }, 8000)
  },

  async refresh(manual) {
    if (this._refreshing) return
    const slot = this.slot
    const mb = this.normalizeBox(wx.getStorageSync(this.storeKey) || (slot === '1' ? wx.getStorageSync(STORE_KEY) : null))
    if (!mb || !mb.creds) {
      if (manual) wx.showToast({ title: '还没有邮箱', icon: 'none' })
      return
    }
    const seq = this._reqSeq = (this._reqSeq || 0) + 1
    this._refreshing = true
    if (manual) this.setData({ refreshing: true })
    try {
      let r
      if (isChacuo(mb.provider)) {
        r = { messages: await chacuoMessagesVia(mb.creds) }
      } else {
        r = await callCloud('messages', {
          provider: mb.provider,
          slot: slot,
          address: mb.address,
          creds: mb.creds
        })
      }
      if (seq !== this._reqSeq || slot !== this.slot) return
      const list = (r.messages || []).map(function (m) {
        return {
          id: m.id,
          subject: m.subject || '(无主题)',
          fromName: m.fromName || '',
          fromAddress: m.fromAddress || '',
          date: fmtDate(m.date),
          intro: m.intro || ''
        }
      })
      this.setData({ messages: list, lastRefresh: fmtClock() })
      if (manual) {
        wx.showToast({ title: list.length ? '已刷新，共 ' + list.length + ' 封' : '已刷新，暂无邮件', icon: 'none' })
      }
    } catch (e) {
      if (manual && seq === this._reqSeq && slot === this.slot) {
        if (isDomainBlocked(e)) showDomainTip()
        else wx.showToast({ title: (e && e.message) || '刷新失败', icon: 'none' })
      }
    } finally {
      this._refreshing = false
      if (manual && seq === this._reqSeq) this.setData({ refreshing: false })
    }
  },

  copy() {
    wx.setClipboardData({ data: this.data.address, success: function () { wx.showToast({ title: '地址已复制', icon: 'none' }) } })
  },

  copyCode() {
    const c = this.data.code
    if (!c) {
      wx.showToast({ title: '这封没识别到验证码', icon: 'none' })
      return
    }
    wx.setClipboardData({ data: c, success: function () { wx.showToast({ title: '验证码 ' + c + ' 已复制', icon: 'none' }) } })
  },

  copyText() {
    const d = this.data.detail
    if (!d || !d.text) return
    wx.setClipboardData({ data: d.text })
  },

  async newAddress() {
    this._reqSeq = (this._reqSeq || 0) + 1
    this.stopTimers()
    wx.removeStorageSync(this.storeKey)
    this.setData({ has: false, address: '', messages: [], detail: null, detailId: '', code: '', lastRefresh: '' })
    await this.create()
  },

  delMail(e) {
    const id = String(e.currentTarget.dataset.id || '')
    const self = this
    const mb = this.normalizeBox(wx.getStorageSync(this.storeKey))
    if (!mb || !id) return
    wx.showModal({
      title: '删除这封邮件',
      content: '删除后不可恢复，确定删除？',
      success: async function (r) {
        if (!r.confirm) return
        wx.showLoading({ title: '删除中' })
        try {
          await chacuoDeleteVia(mb.creds, id)
          const list = self.data.messages.filter(function (m) { return String(m.id) !== id })
          self.setData({ messages: list, detailId: '', detail: null, code: '' })
          wx.hideLoading()
          wx.showToast({ title: '已删除', icon: 'success' })
        } catch (err) {
          wx.hideLoading()
          if (isDomainBlocked(err)) showDomainTip()
          else wx.showToast({ title: (err && err.message) || '删除失败', icon: 'none' })
        }
      }
    })
  },

  async openMail(e) {
    const id = e.currentTarget.dataset.id
    const slot = this.slot
    const mb = this.normalizeBox(wx.getStorageSync(this.storeKey) || (slot === '1' ? wx.getStorageSync(STORE_KEY) : null))
    if (!mb) return
    if (this.data.detailId === id) {
      this.setData({ detailId: '', detail: null })
      return
    }
    const seq = this._reqSeq = (this._reqSeq || 0) + 1
    try {
      let r
      if (isChacuo(mb.provider)) {
        r = { message: await chacuoMessageVia(mb.creds, id) }
      } else {
        r = await callCloud('message', {
          provider: mb.provider,
          slot: slot,
          address: mb.address,
          creds: mb.creds,
          id: id
        })
      }
      if (seq !== this._reqSeq || slot !== this.slot) return
      const m = r.message || {}
      const text = m.text || ''
      this.setData({
        detailId: id,
        code: pickCode(text),
        detail: {
          id: id,
          subject: m.subject || '(无主题)',
          fromName: m.fromName || '',
          fromAddress: m.fromAddress || '',
          date: fmtDate(m.date),
          text: text
        }
      })
    } catch (e) {
      if (seq === this._reqSeq) wx.showToast({ title: (e && e.message) || '读取失败', icon: 'none' })
    }
  },

  destroy() {
    const mb = this.normalizeBox(wx.getStorageSync(this.storeKey) || (this.slot === '1' ? wx.getStorageSync(STORE_KEY) : null))
    if (mb && mb.creds && !isChacuo(mb.provider)) {
      callCloud('destroy', {
        provider: mb.provider,
        slot: this.slot,
        address: mb.address,
        creds: mb.creds
      }).catch(function () {})
    }
    wx.removeStorageSync(this.storeKey)
    if (this.slot === '1') wx.removeStorageSync(STORE_KEY)
    this.stopTimers()
    this.setData({ has: false, address: '', messages: [], detail: null, detailId: '', expired: false, lastRefresh: '' })
    wx.showToast({ title: '已销毁', icon: 'success' })
  }
})
