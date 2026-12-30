/**
 * 接口管理
 * --------------------------------------------------------
 * 短视频的自定义接口都在这里维护：新增、编辑、删除、复制、
 * 检测有效/失效，以及一键恢复内置预设。
 * 数据与短视频页共用 videoFeedSources / videoFeedActive。
 */
const feedPresets = require('../../../utils/feedPresets')
const store = require('../../../utils/feedSourceStore')
const oiCats = require('../../../utils/oiCategories.js')

// 内置预设 + 本机保存项合并（与短视频页同一口径）；历史自定义不回流
function loadSources() {
  return feedPresets.merge(feedPresets.stripCustom(store.local()))
}

// OI1 固化分类条目（只读，点击返回播放页切换到对应分类）
function catEntries() {
  return oiCats.CATEGORIES.map(function (c) {
    return {
      id: 'cat-' + c.id,
      name: c.name,
      mode: 'category',
      source: 'oi1',
      categoryId: c.id,
      url: '',
      kind: 'direct',
      state: ''
    }
  })
}

// 按 source 聚合成分组区块，组内保持原顺序；默认全部折叠，展开状态记在 openSet
function buildSections(arr, openSet) {
  const cats = catEntries()
  return feedPresets.SOURCE_GROUPS.map(function (g) {
    const items = g.key === 'oi1'
      ? cats
      : arr.filter(function (s) {
        const src = s.source || s.group || 'custom'
        return src === g.key
      })
    return { key: g.key, name: g.name, count: items.length, items: items, open: !!(openSet && openSet[g.key]) }
  }).filter(function (g) { return g.count > 0 || g.key === 'custom' })
}

Page({
  data: {
    sources: [],
    sections: [],
    total: 0,
    okCount: 0,
    badCount: 0,
    checking: false,
    activeId: '',
    editId: '',
    editName: '',
    editUrl: '',
    sheet: false
  },

  onLoad() {
    this._openSet = {}
    this.load()
  },

  onShow() {
    this.load()
    this.pull()
  },

  // 云端才是准的：进来先拉一次，再落本地
  pull() {
    const self = this
    if (this.pulling) return
    this.pulling = true
    store
      .sync()
      .then(function (r) {
        self.pulling = false
        const list = feedPresets.stripCustom(r && r.exists ? r.sources || [] : [])
        const saved = store.saveLocal(list)
        self.setData({ sources: saved, total: saved.length })
        self.load()
      })
      .catch(function () {
        self.pulling = false
      })
  },

  back() {
    wx.navigateBack({ fail: function () { wx.redirectTo({ url: '/pages/tools/videoFeed/videoFeed' }) } })
  },

  load() {
    const arr = loadSources()
    const active = store.activeId()
    let ok = 0
    let bad = 0
    for (let i = 0; i < arr.length; i++) {
      if (arr[i].state === 'ok') ok++
      if (arr[i].state === 'bad') bad++
    }
    this.setData({
      sources: arr,
      sections: buildSections(arr, this._openSet),
      total: arr.length,
      okCount: ok,
      badCount: bad,
      activeId: active
    })
  },

  // 展开 / 收起分组
  toggleSection(e) {
    const key = e.currentTarget.dataset.key
    this._openSet = this._openSet || {}
    this._openSet[key] = !this._openSet[key]
    const open = this._openSet[key]
    const sections = this.data.sections.map(function (s) {
      return s.key === key ? Object.assign({}, s, { open: open }) : s
    })
    this.setData({ sections: sections })
  },

  // 每次增删改都：落本地 → 整份推云端备份
  save(next, active) {
    const list = store.saveLocal(next)
    if (active !== undefined) store.saveActive(active)
    this.load()
    const self = this
    store
      .push(list)
      .then(function () {
        wx.showToast({ title: '已备份到云端', icon: 'none' })
      })
      .catch(function () {
        wx.showToast({ title: '云端备份失败，稍后再试', icon: 'none' })
      })
  },

  /* ---------- 增删改 ---------- */
  add() {
    this.setData({ sheet: true, editId: '', editName: '', editUrl: '' })
  },

  closeSheet() {
    this.setData({ sheet: false })
  },

  onName(e) {
    this.setData({ editName: e.detail.value })
  },

  onUrl(e) {
    this.setData({ editUrl: e.detail.value })
  },

  edit(e) {
    const id = e.currentTarget.dataset.id
    const arr = this.data.sources
    let hit = null
    for (let i = 0; i < arr.length; i++) if (arr[i].id === id) hit = arr[i]
    if (!hit) return
    this.setData({ sheet: true, editId: id, editName: hit.name || '', editUrl: hit.url || '', editCloud: hit.cloud !== false })
  },

  submit() {
    const name = String(this.data.editName || '').trim()
    const url = String(this.data.editUrl || '').trim()
    if (!/^https?:\/\//i.test(url)) {
      wx.showToast({ title: '地址要以 http(s):// 开头', icon: 'none' })
      return
    }
    const arr = this.data.sources.slice()
    if (this.data.editId) {
      for (let i = 0; i < arr.length; i++) {
        if (arr[i].id === this.data.editId) {
          arr[i] = Object.assign({}, arr[i], { name: name || arr[i].name, url: url, state: '' })
        }
      }
    } else {
      arr.push({
        id: 's' + Date.now(),
        name: name || '接口 ' + (arr.length + 1),
        url: url,
        cloud: true,
        state: ''
      })
    }
    this.setData({ sheet: false })
    this.save(arr)
  },

  del(e) {
    const id = e.currentTarget.dataset.id
    const self = this
    wx.showModal({
      title: '删除接口',
      content: '只从本机列表里移除，不影响别的页面。',
      confirmColor: '#FF4D4F',
      success(res) {
        if (!res.confirm) return
        const arr = self.data.sources.filter(function (x) { return x.id !== id })
        let active = self.data.activeId
        if (active === id) active = (arr[0] && arr[0].id) || ''
        self.save(arr, active)
      }
    })
  },

  copy(e) {
    const url = e.currentTarget.dataset.url || ''
    if (!url) return
    wx.setClipboardData({ data: url })
  },

  use(e) {
    const id = e.currentTarget.dataset.id
    this.save(this.data.sources, id)
    wx.showToast({ title: '已设为当前接口', icon: 'none' })
  },

  // OI1 分类：记下要切换的分类，返回播放页后套用
  onPickCategory(e) {
    const id = e.currentTarget.dataset.cat
    try { wx.setStorageSync('videoFeedPickCat', Number(id)) } catch (err) {}
    wx.navigateBack({ fail: function () {} })
  },

  restore() {
    const self = this
    wx.showModal({
      title: '恢复默认接口',
      content: '只保留内置接口，当前已添加的自定义接口会全部删除。',
      confirmText: '清空',
      confirmColor: '#FF4D4F',
      success(res) {
        if (!res.confirm) return
        const arr = feedPresets.build()
        let active = self.data.activeId
        if (active && !feedPresets.isPreset(active)) active = (arr[0] && arr[0].id) || ''
        self.save(arr, active)
        wx.showToast({ title: '已恢复默认', icon: 'none' })
      }
    })
  },

  /* ---------- 检测 ---------- */
  probeOne(src) {
    return new Promise(function (resolve) {
      if (!wx.cloud || !wx.cloud.callFunction) {
        resolve('')
        return
      }
      const url = src.url
      wx.cloud
        .callFunction({ name: 'videoProxy', data: { url: url } })
        .then(function (res) {
          const r = (res && res.result) || {}
          if (r.error) {
            resolve('bad')
            return
          }
          const list = (r.data && r.data.list) || []
          resolve(list.length ? 'ok' : 'bad')
        })
        .catch(function () { resolve('bad') })
    })
  },

  checkAll() {
    if (this.data.checking) return
    const arr = this.data.sources.slice()
    if (!arr.length) {
      wx.showToast({ title: '还没有接口', icon: 'none' })
      return
    }
    const self = this
    let idx = 0
    let running = 0
    let done = 0
    this.setData({ checking: true })

    function next() {
      while (running < 3 && idx < arr.length) {
        const i = idx++
        running++
        ;(function (i) {
          self.probeOne(arr[i]).then(function (state) {
            arr[i] = Object.assign({}, arr[i], { state: state })
            running--
            done++
            self.setData({
              sources: arr.slice(),
              sections: buildSections(arr.slice(), self._openSet),
              okCount: arr.filter(function (x) { return x.state === 'ok' }).length,
              badCount: arr.filter(function (x) { return x.state === 'bad' }).length
            })
            if (done === arr.length) {
              store.saveLocal(arr)
              store.push(arr).catch(function () {})
              self.setData({ checking: false })
              wx.showToast({ title: '检测完成', icon: 'none' })
              return
            }
            next()
          })
        })(i)
      }
    }
    next()
  }
})
