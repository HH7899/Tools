const STEP_KEY = 'stepAccount'

Page({
  data: {
    account: '',
    password: '',
    stepInput: '',
    busy: false,
    err: '',
    done: '',
    remember: false
  },

  onLoad() {
    const saved = wx.getStorageSync(STEP_KEY) || {}
    this.setData({
      account: saved.account || '',
      password: saved.password || '',
      remember: !!(saved.account && saved.password)
    })
  },

  toggleRemember() {
    const next = !this.data.remember
    this.setData({ remember: next })
    if (!next) wx.removeStorageSync(STEP_KEY)
  },

  onAccount(e) { this.setData({ account: e.detail.value }) },
  onPassword(e) { this.setData({ password: e.detail.value }) },
  onStep(e) { this.setData({ stepInput: e.detail.value }) },

  // 解析步数：固定值，或「最小 最大」区间随机
  parseSteps() {
    const raw = String(this.data.stepInput || '').trim()
    if (!raw) return { error: '请填写步数' }
    const parts = raw.split(/\s+/).filter(Boolean)
    if (parts.length === 1) {
      const n = Number(parts[0])
      if (!Number.isFinite(n) || n <= 0) return { error: '步数格式不对' }
      return { steps: Math.round(n) }
    }
    let a = Number(parts[0]), b = Number(parts[1])
    if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0) return { error: '区间格式不对，如 8000 12000' }
    if (a > b) { const t = a; a = b; b = t }
    const n = a + Math.random() * (b - a)
    return { steps: Math.round(n) }
  },

  submit() {
    const self = this
    if (this.data.busy) return
    const account = String(this.data.account || '').trim()
    const password = String(this.data.password || '')
    if (!account) return wx.showToast({ title: '先填账号', icon: 'none' })
    if (!password) return wx.showToast({ title: '先填密码', icon: 'none' })

    const parsed = this.parseSteps()
    if (parsed.error) return wx.showToast({ title: parsed.error, icon: 'none' })
    if (parsed.steps > 98000) return wx.showToast({ title: '步数不能超过 98000', icon: 'none' })

    const type = account.indexOf('@') >= 0 ? 'email' : 'phone'
    this.setData({ busy: true, err: '', done: '' })

    wx.cloud.callFunction({
      name: 'stepProxy',
      data: { action: 'run', account: account, password: password, steps: parsed.steps, type: type },
      success(res) {
        const r = (res && res.result) || { ok: false, error: '服务未响应' }
        if (r.ok) {
          self.setData({ done: '已提交 ' + r.steps + ' 步，到微信/支付宝运动里稍等刷新查看', busy: false })
          if (self.data.remember) self.saveRemember(account, password)
        } else {
          self.setData({ err: r.error || '提交失败', busy: false })
        }
      },
      fail(e) {
        self.setData({ err: (e && e.errMsg) || '网络异常', busy: false })
      }
    })
  },

  saveRemember(account, password) {
    wx.setStorageSync(STEP_KEY, { account: account, password: password })
  },

  clearRemember() {
    wx.removeStorageSync(STEP_KEY)
    this.setData({ remember: false, account: '', password: '' })
  },

  noop() {}
})
