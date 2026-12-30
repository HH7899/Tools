/**
 * 壁纸
 * --------------------------------------------------------
 * 界面对齐计算器壁纸页：一级分类网格 → 二级分类网格 → 全屏预览；
 * 收藏 / 浏览历史存本机。内容走云端 wallpaper 函数（必应 / Picsum 公开图源）。
 */
const FAV_KEY = 'wallpaperFavs'
const HIST_KEY = 'wallpaperHistory'
const HIST_CAP = 60

// 与云端 wallpaper 函数 CAT 键对齐，名称按计算器风格展示
const CATS = [
  { key: 'yanxuan', name: '严选', sub: '每日精选', char: '严', color: '#FF6B00' },
  { key: 'acg', name: '二次元', sub: '竖版插画', char: '二', color: '#7A5CFF' },
  { key: 'scenery', name: '风景', sub: '自然风光', char: '景', color: '#16A34A' },
  { key: '4k', name: '4K', sub: '高清横版', char: '4K', color: '#2563EB' },
  { key: '8k', name: '8K', sub: '超清竖版', char: '8K', color: '#0EA5A4' }
]

function readArr(key) {
  try {
    const v = wx.getStorageSync(key)
    return Array.isArray(v) ? v : []
  } catch (e) {
    return []
  }
}

Page({
  data: {
    view: 'grid', // grid | detail | fav | history
    cats: [],
    activeKey: '',
    activeName: '',
    items: [],
    page: 0,
    hasMore: true,
    loading: false,
    loadingMore: false,
    listTip: '',
    preview: null,
    favIds: {},
    favList: [],
    histList: []
  },

  onLoad() {
    const favList = readArr(FAV_KEY)
    const histList = readArr(HIST_KEY)
    const favIds = {}
    favList.forEach(function (it) { favIds[it.id] = 1 })
    this.setData({
      cats: CATS.map(function (c) { return Object.assign({ cover: '' }, c) }),
      favList: favList,
      histList: histList,
      favIds: favIds
    })
    this.loadCovers()
  },

  /* ---------- 一级分类封面 ---------- */
  loadCovers() {
    const self = this
    if (!wx.cloud || !wx.cloud.callFunction) return
    CATS.forEach(function (c, idx) {
      wx.cloud.callFunction({ name: 'wallpaper', data: { tab: c.key, page: 0 } })
        .then(function (res) {
          const r = (res && res.result) || {}
          const list = (r && r.list) || []
          const cover = list[0] ? list[0].thumb : ''
          if (!cover) return
          const cats = self.data.cats.slice()
          cats[idx] = Object.assign({}, cats[idx], { cover: cover })
          self.setData({ cats: cats })
        })
        .catch(function () {})
    })
  },

  /* ---------- 进入分类 ---------- */
  openCat(e) {
    const key = e.currentTarget.dataset.key
    const cat = CATS.find(function (c) { return c.key === key })
    if (!cat) return
    this.setData({
      activeKey: key,
      activeName: cat.name,
      view: 'detail',
      items: [],
      page: 0,
      hasMore: true,
      listTip: ''
    })
    this.loadPage(true)
  },

  loadPage(reset) {
    const self = this
    if (this.data.loading || this.data.loadingMore) return
    if (!this.data.hasMore && !reset) return
    if (!wx.cloud || !wx.cloud.callFunction) {
      this.setData({ listTip: '当前环境没有云开发' })
      return
    }
    const page = reset ? 0 : this.data.page + 1
    this.setData(reset ? { loading: true } : { loadingMore: true })

    wx.cloud.callFunction({ name: 'wallpaper', data: { tab: this.data.activeKey, page: page } })
      .then(function (res) {
        const r = (res && res.result) || {}
        if (!r.ok) {
          self.setData({ loading: false, loadingMore: false, listTip: r.error || '加载失败，请返回重试' })
          return
        }
        const fresh = r.list || []
        const seen = {}
        self.data.items.forEach(function (it) { seen[it.id] = 1 })
        const added = fresh.filter(function (it) { return !seen[it.id] })
        const list = reset ? added : self.data.items.concat(added)
        self.setData({
          items: list,
          page: page,
          hasMore: fresh.length >= 8,
          loading: false,
          loadingMore: false,
          listTip: list.length ? '' : '暂无壁纸'
        })
      })
      .catch(function () {
        self.setData({ loading: false, loadingMore: false, listTip: '加载失败，请返回重试' })
      })
  },

  onReachBottom() {
    if (this.data.view === 'detail') this.loadPage(false)
  },

  /* ---------- 预览 ---------- */
  openPreview(e) {
    const id = e.currentTarget.dataset.id
    const list = this.data.items.concat(this.data.favList).concat(this.data.histList)
    const item = list.find(function (it) { return it.id === id })
    if (!item) return
    this.pushHistory(item)
    this.setData({ preview: item })
  },

  closePreview() {
    this.setData({ preview: null })
  },

  pushHistory(item) {
    const hist = this.data.histList.filter(function (it) { return it.id !== item.id })
    hist.unshift({ id: item.id, url: item.url, thumb: item.thumb, title: item.title })
    const capped = hist.slice(0, HIST_CAP)
    this.setData({ histList: capped })
    try { wx.setStorageSync(HIST_KEY, capped) } catch (e) {}
  },

  /* ---------- 收藏 ---------- */
  toggleFav() {
    const p = this.data.preview
    if (!p) return
    const favIds = Object.assign({}, this.data.favIds)
    let favList = this.data.favList.slice()
    if (favIds[p.id]) {
      delete favIds[p.id]
      favList = favList.filter(function (it) { return it.id !== p.id })
      wx.showToast({ title: '已取消收藏', icon: 'none' })
    } else {
      favIds[p.id] = 1
      favList.unshift({ id: p.id, url: p.url, thumb: p.thumb, title: p.title })
      wx.showToast({ title: '已收藏', icon: 'none' })
    }
    this.setData({ favIds: favIds, favList: favList })
    try { wx.setStorageSync(FAV_KEY, favList) } catch (e) {}
  },

  /* ---------- 保存 / 复制 ---------- */
  save() {
    const self = this
    const p = this.data.preview
    if (!p) return
    wx.downloadFile({
      url: p.full || p.url,
      success(res) {
        if (res.statusCode !== 200) {
          wx.showToast({ title: '下载失败', icon: 'none' })
          return
        }
        wx.saveImageToPhotosAlbum({
          filePath: res.tempFilePath,
          success() { wx.showToast({ title: '已存相册', icon: 'success' }) },
          fail() { wx.showToast({ title: '存失败，检查相册权限', icon: 'none' }) }
        })
      },
      fail() { wx.showToast({ title: '下载失败，可改用复制链接', icon: 'none' }) }
    })
  },

  copyLink() {
    const p = this.data.preview
    if (!p) return
    wx.setClipboardData({
      data: p.full || p.url,
      success() { wx.showToast({ title: '链接已复制', icon: 'none' }) }
    })
  },

  /* ---------- 收藏 / 历史子页 ---------- */
  openFav() { this.setData({ view: 'fav' }) },
  openHistory() { this.setData({ view: 'history' }) },

  clearHistory() {
    const self = this
    wx.showModal({
      title: '清空历史',
      content: '确定清空全部浏览记录？',
      confirmText: '清空',
      success(res) {
        if (!res.confirm) return
        self.setData({ histList: [] })
        try { wx.removeStorageSync(HIST_KEY) } catch (e) {}
      }
    })
  },

  back() {
    if (this.data.preview) { this.setData({ preview: null }); return }
    if (this.data.view !== 'grid') this.setData({ view: 'grid' })
  },

  noop() {}
})
