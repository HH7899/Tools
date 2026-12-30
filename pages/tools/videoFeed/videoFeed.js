/**
 * 短视频（对齐计算器 App HomeScreen + FeedPager）
 * --------------------------------------------------------
 * 抽屉条目与分组原样对齐 com.calculator.app BuiltInApiDefaults / CategoryDefaultsKt：
 *  - 分组 chips：全部 / OI1 / OI2 / 赏颜悦色 / 小姐姐 / 看看侠 / 自定义
 *  - OI1 分组为加密分类：推荐(999) + 严选/颜值/cos/少萝/爱看/樱花妹/泡菜妹/东南亚/狱卒(1..9)
 *  - 其余为在线直源（direct）与本地快照（local），自定义源进「自定义」
 * 进入播放页直接加载首批片单，分类/源通过右侧抽屉切换。
 */
const KEY_LIST = 'videoFeedList'
const KEY_LIKES = 'videoFeedLikes'
const KEY_LOOP = 'videoFeedLoop'
const KEY_MUTED = 'videoFeedMuted'
const KEY_PICK_CAT = 'videoFeedPickCat'
// 取不到片时自动换源，整轮最多试这么多个
const MAX_FALLBACK = 6
const store = require('../../../utils/feedSourceStore')
const feedPresets = require('../../../utils/feedPresets')
const localVideos = require('../../../utils/localVideos.js')
const oiCats = require('../../../utils/oiCategories.js')
const DEMO = store.DEMO
const DEMO_ID = store.DEMO_ID

// 对齐计算器 FeedPager：初始一批 6 条，临近末尾（剩 2 条）续拉
const PAGE_SIZE = 6
const LOAD_AHEAD = 2

function isMedia(url) {
  return /\.(mp4|m3u8|mov|webm|flv)(\?|$)/i.test(url)
}

// 默认进入：OI1 推荐分类（DEFAULT_CATEGORY = 999）
function defaultEntry() {
  return {
    mode: 'category',
    id: 'cat-999',
    name: '推荐',
    source: 'oi1',
    categoryId: 999,
    url: null,
    kind: 'direct'
  }
}

Page({
  data: {
    list: [],
    cur: 0,
    muted: false,
    playing: true,
    // 当前条首帧是否已上屏：未就绪前压半透明黑底，避免翻页透出上一条末帧
    ready: true,
    // true=循环播放当前条，false=顺序播完自动下一条
    loopMode: false,
    badTip: '',
    likes: {},

    // —— 抽屉条目（分类 + 接口源 + 自定义）——
    chips: feedPresets.GROUPS,
    activeGroup: 'all',
    drawerEntries: [],
    activeEntry: defaultEntry(),
    activeName: '推荐',
    sources: [],
    selectedId: 'cat-999',
    syncing: false,
    panel: false,
    stage: 'list',
    formId: '',
    formName: '',
    formUrl: '',
    formCloud: true,
    formErr: '',
    busy: false,
    listTip: '',
    page: 0,
    hasMore: true,
    loadingMore: false
  },

  onLoad() {
    let likes = {}
    let loop = false
    let muted = false
    try {
      likes = wx.getStorageSync(KEY_LIKES) || {}
      loop = wx.getStorageSync(KEY_LOOP) === 1
      muted = wx.getStorageSync(KEY_MUTED) === 1
    } catch (e) {}

    this.seen = {}
    this.pageNo = 0
    this.hasMore = true
    this.badCount = 0
    this.tried = {}
    this._restored = false

    const saved = feedPresets.stripCustom(store.local())
    const sources = this.mergeSources(saved)
    this.setData({
      list: [],
      likes: likes,
      loopMode: loop,
      muted: muted,
      sources: sources,
      activeEntry: defaultEntry(),
      activeName: '推荐',
      selectedId: 'cat-999',
      activeGroup: 'all',
      page: 0,
      hasMore: true
    })
    this.refreshDrawer()
    try { wx.removeStorageSync(KEY_LIST) } catch (e) {}
    // 先静默跟一次云端源配置，同时直接加载首批片单
    this.pullCloud()
    this.loadBatch(true)
  },

  onShow() {
    // 从接口管理页选了 OI1 分类：返回后切到对应分类
    let pickCat = null
    try { pickCat = wx.getStorageSync(KEY_PICK_CAT) } catch (e) {}
    if (pickCat) {
      try { wx.removeStorageSync(KEY_PICK_CAT) } catch (e) {}
      this.pickCategory(Number(pickCat))
    }
    // 从接口管理等二级页返回：复用已加载列表与当前位置，不重新拉取；
    // 若用户没手动暂停，恢复续播（对齐计算器 LifecycleAwarePlayer）。
    if (!this._restored) {
      this._restored = true
      return
    }
    if (this.data.playing && this.data.list.length) {
      try { this.ctx(this.data.cur).play() } catch (e) {}
    }
  },

  onHide() {
    this.stopAll()
  },

  nameOf(id, sources) {
    if (!id || id === DEMO_ID) return '示例片源'
    const arr = sources || this.data.sources || []
    for (let i = 0; i < arr.length; i++) {
      if (arr[i].id === id) return arr[i].name || '未命名接口'
    }
    return '示例片源'
  },

  // 内置预设 + 本机自定义合并；同 id 以预设为准，旧缓存只覆盖运行态
  mergeSources(saved) {
    return feedPresets.merge(saved)
  },

  /* ---------- 抽屉：分类 + 接口源，按分组 chips 过滤 ---------- */
  refreshDrawer() {
    const sources = this.data.sources || []
    const catEntries = oiCats.CATEGORIES.map(function (c) {
      return {
        id: 'cat-' + c.id,
        name: c.name,
        mode: 'category',
        source: 'oi1',
        categoryId: c.id,
        url: null,
        kind: 'direct',
        iconUrl: c.imageUrl || '',
        needUnlock: c.needUnlock || 0
      }
    })
    const srcEntries = sources.map(function (s) {
      return {
        id: s.id,
        name: s.name,
        mode: 'source',
        source: s.source || s.group || 'custom',
        url: s.url,
        kind: s.kind || 'direct',
        iconUrl: s.iconUrl || ''
      }
    })
    let all = catEntries.concat(srcEntries)
    const g = this.data.activeGroup
    if (g !== 'all') all = all.filter(function (e) { return e.source === g })
    this.setData({ drawerEntries: all })
  },

  onPickGroup(e) {
    const key = e.currentTarget.dataset.key
    if (key === this.data.activeGroup) return
    this.setData({ activeGroup: key })
    this.refreshDrawer()
  },

  pickEntry(e) {
    const d = e.currentTarget.dataset
    if (d.mode === 'category') {
      this.pickCategory(Number(d.cat))
      return
    }
    const src = this.sourceById(d.id)
    if (src) this.playSource(src)
  },

  /* ---------- 云端同步：云端存整份，本地只是缓存 ---------- */
  pullCloud() {
    const self = this
    if (this.syncing) return Promise.resolve(null)
    this.syncing = true
    return store
      .sync()
      .then(function (r) {
        self.syncing = false
        const list = feedPresets.stripCustom((r && r.sources) || [])
        const saved = store.saveLocal(r && r.exists ? list : [])
        const after = self.mergeSources(saved)
        self.setData({ sources: after })
        self.refreshDrawer()
        return r
      })
      .catch(function (e) {
        self.syncing = false
        return null
      })
  },

  pushCloud(arr) {
    const self = this
    store
      .push(arr)
      .catch(function () {
        // 云端暂时不通就只留本地，下次进页面会再对一次
      })
  },

  /* ---------- 当前条目 / 片源 ---------- */
  currentEntry() {
    return this.data.activeEntry || defaultEntry()
  },

  sourceById(id) {
    const arr = this.data.sources || []
    for (let i = 0; i < arr.length; i++) {
      if (arr[i].id === id) return arr[i]
    }
    return null
  },

  // 取分类预设链里还没试过的下一个源
  nextPreset(cat) {
    const ids = (cat && cat.presets) || []
    for (let i = 0; i < ids.length; i++) {
      if (this.tried[ids[i]]) continue
      const s = this.sourceById(ids[i])
      if (s) return s
    }
    return null
  },

  // 分类固化片单（保序，来自 oiFeedData 真机抓包快照）
  feedPool(cat) {
    return oiCats.feedPool(cat)
  },

  /* ---------- 分批取视频：一次 6 条，快播完时提前补 ---------- */
  withPage(url, page) {
    if (!url) return url
    const src = this.data.sources
    for (let i = 0; i < src.length; i++) {
      if (src[i].url === url && src[i].noPage) return url
    }
    if (/\{page\}/i.test(url) || /\{count\}/i.test(url)) {
      return url.replace(/\{page\}/gi, page).replace(/\{count\}/gi, PAGE_SIZE)
    }
    if (/[?&]page=/i.test(url)) {
      return url.replace(/([?&])page=[^&]*/i, '$1page=' + page).replace(/([?&])count=[^&]*/i, '$1count=' + PAGE_SIZE)
    }
    const sep = url.indexOf('?') >= 0 ? '&' : '?'
    return url + sep + 'page=' + page + '&count=' + PAGE_SIZE
  },

  markNoPage(url) {
    const arr = this.data.sources.slice()
    for (let i = 0; i < arr.length; i++) {
      if (arr[i].url === url) arr[i].noPage = true
    }
    store.saveLocal(arr)
    this.setData({ sources: arr })
  },

  loadBatch(reset) {
    const self = this
    const now = Date.now()
    // 手动切换分类/源（reset=true）不受 12 秒节流挡住；续拉才节流
    if (!reset && this._lock && now - this._lock < 12000) return
    this._lock = now
    if (reset) {
      this.badCount = 0
      this.seen = {}
      this.tried = {}
      this.pageNo = 0
      this.hasMore = true
      this._shuffled = null
      this.stopAll()
      this.setData({ list: [], cur: 0, playing: true, ready: false, page: 0, hasMore: true, listTip: '', badTip: '' })
    }
    const unlock = function () {
      self._lock = 0
      self.setData({ loadingMore: false })
    }
    if (!this.hasMore) { unlock(); return }

    const entry = this.currentEntry()

    // 1) 固化/本地片单：分类固化片单 / local 接口源，不依赖在线接口
    const catMode = entry.mode === 'category'
    let pool = []
    if (entry.mode === 'source' && entry.kind === 'local') {
      pool = localVideos.LISTS[entry.url] || []
    } else if (catMode) {
      pool = this.feedPool(oiCats.byId(entry.categoryId))
    }
    if (pool.length) {
      let picked = []
      if (catMode) {
        // 固化片单整体打乱后分页：不重复，取尽即止，不再走公开源兜底
        let deck = this._shuffled
        if (!deck) {
          deck = pool.slice()
          for (let i = deck.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1))
            const t = deck[i]; deck[i] = deck[j]; deck[j] = t
          }
          this._shuffled = deck
        }
        const start = this.pageNo * PAGE_SIZE
        const slice = deck.slice(start, start + PAGE_SIZE)
        const used = this.seen || {}
        slice.forEach(function (it) {
          const u = it.url
          if (used[u]) return
          used[u] = 1
          picked.push({ url: u, title: entry.name, author: '原App', cover: '', kind: 'video' })
        })
        if (!picked.length) {
          this.hasMore = false
          this.setData({ loadingMore: false, hasMore: false, listTip: '' })
          unlock()
          return
        }
        this.pageNo = this.pageNo + 1
        const list = reset ? picked : this.data.list.concat(picked)
        this.setData({
          list: list,
          cur: reset ? 0 : this.data.cur,
          playing: true,
          hasMore: start + slice.length < pool.length,
          listTip: ''
        })
        unlock()
        return
      }
      // local 接口源：原有随机抽取
      const used = this.seen || {}
      const copy = pool.slice()
      while (picked.length < PAGE_SIZE && copy.length) {
        const i = Math.floor(Math.random() * copy.length)
        const u = copy.splice(i, 1)[0]
        if (used[u]) continue
        used[u] = 1
        picked.push({ url: u, title: entry.name, author: '本地片单', cover: '', kind: 'video' })
      }
      if (picked.length) {
        const list = reset ? picked : this.data.list.concat(picked)
        this.setData({
          list: list,
          cur: reset ? 0 : this.data.cur,
          playing: true,
          hasMore: copy.length > 0,
          listTip: picked.length ? '' : '该接口暂无片源'
        })
        unlock()
        return
      }
    }

    // 2) 在线源：分类走预设兜底链；source 直源走云函数取 JSON / 直链
    let preset = null
    if (entry.mode === 'category') {
      preset = this.nextPreset(oiCats.byId(entry.categoryId))
    } else {
      preset = { id: entry.id, name: entry.name, url: entry.url }
    }
    if (!preset) {
      // 预设也取不到：示例片源兜底
      this.setData({ list: DEMO, cur: 0, playing: true, hasMore: false, listTip: '' })
      unlock()
      return
    }

    if (!wx.cloud || !wx.cloud.callFunction) {
      this.setData({ listTip: '当前环境没有云开发，只能播视频直链' })
      unlock()
      return
    }

    const page = this.pageNo + 1
    this.setData({ loadingMore: true })
    const picked = []

    function collect(raw) {
      let added = 0
      for (let i = 0; i < raw.length && picked.length < PAGE_SIZE; i++) {
        const u = raw[i].url
        if (!u || self.seen[u]) continue
        self.seen[u] = 1
        picked.push({
          url: u,
          title: raw[i].title || preset.name,
          author: raw[i].author || '未知作者',
          cover: raw[i].cover || '',
          kind: isMedia(u) ? 'video' : 'image'
        })
        added++
      }
      return added
    }

    function one(url) {
      return wx.cloud.callFunction({ name: 'videoProxy', data: { url: url } }).then(function (res) {
        return (res && res.result) || {}
      })
    }

    function round(url, left) {
      return one(url).then(function (r) {
        if (r.error) return { error: r.error }
        const raw = (r.data && r.data.list) || []
        if (!raw.length) return { empty: true }
        const added = collect(raw)
        if (added && picked.length < PAGE_SIZE && left > 1) return round(url, left - 1)
        return { ok: added > 0 }
      })
    }

    const firstUrl = this.withPage(preset.url, page)
    round(firstUrl, 6)
      .then(function (r) {
        if ((r.empty || r.ok === false) && firstUrl !== preset.url) {
          return round(preset.url, 6).then(function (r2) {
            if (r2.ok) self.markNoPage(preset.url)
            return r2
          })
        }
        return r
      })
      .then(function (r) {
        if (r && r.error) {
          self.hasMore = false
          self.setData({ loadingMore: false, list: self.data.list.length ? self.data.list : DEMO, listTip: '「' + preset.name + '」' + r.error })
          return
        }
        if (!picked.length) {
          // 分类预设取不到：换下一个预设；全空再兜底示例
          if (entry.mode === 'category' && self.fallbackPreset(preset)) return
          self.hasMore = false
          self.setData({ loadingMore: false, hasMore: false })
          if (!self.data.list.length) {
            self.setData({ list: DEMO, listTip: '片源都没取到，可在「管理接口」里改地址' })
          }
          return
        }
        self.pageNo = page
        const list = self.data.list.concat(picked)
        const patch = { list: list, page: page, loadingMore: false, listTip: '' }
        if (!self.data.list.length) {
          patch.cur = 0
          patch.playing = true
        }
        self.setData(patch)
        try { wx.setStorageSync(KEY_LIST, list) } catch (e) {}
      })
      .catch(function (err) {
        self.setData({ loadingMore: false, listTip: '「' + preset.name + '」取源失败，检查云函数 videoProxy 是否已部署' })
      })
  },

  // 当前预设取不到：换下一个预设源；整轮最多试 MAX_FALLBACK 个（仅分类预设链）
  fallbackPreset(cur) {
    if (!cur) return false
    this.tried[cur.id] = 1
    const entry = this.currentEntry()
    const cat = oiCats.byId(entry.categoryId)
    const ids = (cat.presets || []).slice()
    let tries = 0
    ids.forEach(function (id) { if (this.tried[id]) tries++ }, this)
    if (tries >= MAX_FALLBACK) return false
    const next = this.nextPreset(cat)
    if (!next) return false
    this.tried[next.id] = 1
    this.setData({ list: [], page: 0, hasMore: true, listTip: '', loadingMore: false })
    const self = this
    this._lock = 0
    setTimeout(function () { self.loadBatch(false) }, 150)
    return true
  },

  ensureBuffer() {
    if (!this.hasMore) return
    if (this.data.list.length - this.data.cur > LOAD_AHEAD) return
    this.loadBatch(false)
  },

  onUnload() {
    if (this._errTimer) clearTimeout(this._errTimer)
    this.stopAll()
  },

  /* ---------- 播放控制 ---------- */
  ctx(i) {
    return wx.createVideoContext('v' + i, this)
  },

  stopAll() {
    for (let i = 0; i < this.data.list.length; i++) {
      try {
        this.ctx(i).pause()
      } catch (e) {}
    }
  },

  onSwiper(e) {
    const cur = e.detail.current
    const prev = this.data.cur
    if (prev !== cur) {
      try {
        this.ctx(prev).pause()
        this.ctx(prev).seek(0)
      } catch (err) {}
      this.setData({ cur: cur, playing: true, ready: false })
      try {
        this.ctx(cur).play()
      } catch (err) {}
      this.ensureBuffer()
    }
  },

  togglePlay() {
    const cur = this.data.cur
    const on = !this.data.playing
    this.setData({ playing: on })
    try {
      if (on) this.ctx(cur).play()
      else this.ctx(cur).pause()
    } catch (e) {}
  },

  onFirstFrame() {
    this.badCount = 0
    if (this.data.badTip) this.setData({ badTip: '' })
    if (!this.data.ready) this.setData({ ready: true })
  },

  onEnded() {
    const cur = this.data.cur
    if (this.data.loopMode) {
      try {
        this.ctx(cur).seek(0)
        this.ctx(cur).play()
      } catch (e) {}
      return
    }
    const total = this.data.list.length
    if (!total) return
    const next = cur + 1 < total ? cur + 1 : 0
    this.ensureBuffer()
    this.setData({ cur: next, playing: true, ready: false })
    try {
      this.ctx(next).play()
    } catch (e) {}
  },

  toggleLoop() {
    const on = !this.data.loopMode
    this.setData({ loopMode: on })
    try { wx.setStorageSync(KEY_LOOP, on ? 1 : 0) } catch (e) {}
  },

  toggleMute() {
    const muted = !this.data.muted
    this.setData({ muted: muted })
    try { wx.setStorageSync(KEY_MUTED, muted ? 1 : 0) } catch (e) {}
  },

  onVideoErr(e) {
    const i = Number((e.currentTarget.dataset || {}).i)
    if (i !== this.data.cur) return
    if (this._errTimer) clearTimeout(this._errTimer)
    this._errTimer = setTimeout(function () {
      this.skipBad('这条视频加载不了，已自动跳过')
    }.bind(this), 600)
  },

  onPicErr() {
    this.skipBad('这张图加载不了，已自动跳过')
  },

  skipBad(tip) {
    this.badCount = (this.badCount || 0) + 1
    const total = this.data.list.length
    if (this.badCount >= 3 || total <= 1) {
      this.setData({ badTip: '这个接口的片源加载不出来，点右侧接口按钮换一个' })
      return
    }
    this.setData({ listTip: tip })
    wx.showToast({ title: tip, icon: 'none' })
    const next = this.data.cur + 1 < total ? this.data.cur + 1 : 0
    this.setData({ cur: next, playing: true, ready: false })
    this.ensureBuffer()
  },

  /* ---------- 抽屉开关 ---------- */
  openPanel() {
    this.setData({ panel: true, stage: 'list', listTip: '' })
    this.refreshDrawer()
    this.pullCloud()
  },

  closePanel() {
    this.setData({ panel: false, stage: 'list', formErr: '' })
  },

  pickCategory(id) {
    const cat = oiCats.byId(id)
    this._lock = 0
    const entry = {
      mode: 'category',
      id: 'cat-' + id,
      name: cat.name,
      source: 'oi1',
      categoryId: id,
      url: null,
      kind: 'direct'
    }
    this.setData({
      activeEntry: entry,
      activeName: cat.name,
      selectedId: 'cat-' + id,
      panel: false,
      listTip: '',
      badTip: ''
    })
    this.tried = {}
    this.loadBatch(true)
  },

  /* ---------- 接口列表（原有自定义源管理，保留入口） ---------- */
  saveSources(arr) {
    const list = store.saveLocal(arr)
    this.setData({ sources: list, activeName: this.nameOf(this.data.selectedId, list) })
    this.refreshDrawer()
    this.pushCloud(list)
  },

  goBack() {
    const pages = getCurrentPages()
    if (pages && pages.length > 1) wx.navigateBack({ delta: 1 })
    else wx.reLaunch({ url: '/pages/index/index' })
  },

  openManager() {
    this.setData({ panel: false })
    wx.navigateTo({ url: '/pages/tools/videoFeed/sources' })
  },

  playSource(src) {
    if (!src) return
    this._lock = 0
    const entry = {
      mode: 'source',
      id: src.id,
      name: src.name,
      source: src.source || src.group || 'custom',
      url: src.url,
      kind: src.kind || 'direct'
    }
    this.setData({
      activeEntry: entry,
      selectedId: src.id,
      activeName: this.nameOf(src.id),
      panel: false,
      stage: 'list',
      listTip: '',
      badTip: ''
    })
    store.saveActive(src.id)
    this.loadBatch(true)
  },

  /* ---------- 新建 / 编辑自定义接口 ---------- */
  newSource() {
    this.setData({
      stage: 'form',
      formId: '',
      formName: '',
      formUrl: '',
      formCloud: true,
      formErr: ''
    })
  },

  editSource(e) {
    const id = e.currentTarget.dataset.id
    const arr = this.data.sources
    let src = null
    for (let i = 0; i < arr.length; i++) {
      if (arr[i].id === id) src = arr[i]
    }
    if (!src) return
    this.setData({
      stage: 'form',
      formId: src.id,
      formName: src.name || '',
      formUrl: src.url || '',
      formCloud: src.cloud !== false,
      formErr: ''
    })
  },

  onFormName(e) {
    this.setData({ formName: e.detail.value })
  },

  onFormUrl(e) {
    this.setData({ formUrl: e.detail.value })
  },

  toggleFormCloud() {
    this.setData({ formCloud: !this.data.formCloud })
  },

  pasteUrl() {
    const self = this
    wx.getClipboardData({
      success: function (r) {
        if (r && r.data) self.setData({ formUrl: String(r.data).trim(), formErr: '' })
      }
    })
  },

  saveForm() {
    const name = String(this.data.formName || '').trim()
    const url = String(this.data.formUrl || '').trim()
    if (!/^https?:\/\//i.test(url)) {
      this.setData({ formErr: '地址要以 http:// 或 https:// 开头' })
      return
    }
    if (!this.data.formCloud && !isMedia(url)) {
      this.setData({ formErr: '关闭转发时只能填视频直链（mp4 / m3u8）' })
      return
    }
    const arr = this.data.sources.slice()
    let id = this.data.formId
    if (id) {
      for (let i = 0; i < arr.length; i++) {
        if (arr[i].id === id) {
          arr[i] = Object.assign({}, arr[i], { name: name || arr[i].name, url: url, cloud: this.data.formCloud, state: '' })
        }
      }
    } else {
      id = 's' + Date.now()
      arr.push({ id: id, name: name || '接口 ' + (arr.length + 1), url: url, source: 'custom', group: 'custom', kind: 'direct', cloud: this.data.formCloud, state: '' })
    }
    this.saveSources(arr)
    this.setData({ stage: 'list', selectedId: id, formErr: '', listTip: '' })
  },

  cancelForm() {
    this.setData({ stage: 'list', formErr: '' })
  },

  delSource() {
    const self = this
    const id = this.data.formId
    if (!id) return
    wx.showModal({
      title: '删除这个接口',
      content: '删除后需要重新填写地址，确定删除？',
      confirmText: '删除',
      success: function (res) {
        if (!res.confirm) return
        const arr = self.data.sources.filter(function (x) {
          return x.id !== id
        })
        self.saveSources(arr)
        if (self.data.selectedId === id) self.setData({ selectedId: '' })
        self.setData({ stage: 'list', formErr: '', listTip: '' })
      }
    })
  },

  onShareAppMessage() {
    const item = this.data.list[this.data.cur]
    return {
      title: item ? item.title : '短视频',
      path: '/pages/tools/videoFeed/videoFeed'
    }
  },

  noop() {}
})
