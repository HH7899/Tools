const app = getApp()

const CATS = [
  { tid: '', name: '推荐' },
  { tid: '1', name: '电影' },
  { tid: '2', name: '连续剧' },
  { tid: '3', name: '综艺' },
  { tid: '4', name: '动漫' }
]

Page({
  data: {
    cats: CATS,
    tid: '',
    wd: '',
    keyword: '',
    list: [],
    loading: false,
    err: '',
    page: 1,
    detail: null,
    routeIdx: 0,
    playNid: 0,
    playing: false,
    videoUrl: '',
    playName: '',
    playErr: ''
  },

  onLoad() {
    this.loadList(true)
  },

  onImgErr(e) {
    const i = Number(e.currentTarget.dataset.i)
    if (isNaN(i)) return
    const key = 'list[' + i + '].pic'
    const patch = {}
    patch[key] = ''
    this.setData(patch)
  },

  onUnload() {
    this.stopVideo()
  },

  noop() {},

  /* ---------------- 列表 ---------------- */

  call(data) {
    return new Promise((resolve) => {
      wx.cloud.callFunction({
        name: 'movie',
        data: data,
        success(res) { resolve((res && res.result) || { ok: false, error: '服务未响应' }) },
        fail(e) { resolve({ ok: false, error: (e && e.errMsg) || '网络异常' }) }
      })
    })
  },

  decorate(list) {
    return (list || []).map((x) => {
      x.char = String(x.name || '影').slice(0, 1)
      return x
    })
  },

  async loadList(reset) {
    if (this.data.loading) return
    const page = reset ? 1 : this.data.page + 1
    this.setData({ loading: true, err: '' })
    const r = await this.call({ action: 'list', tid: this.data.tid, page: page, by: 'time' })
    if (!r.ok) {
      this.setData({ loading: false, err: r.error || '片单没拉下来' })
      return
    }
    const add = this.decorate(r.list)
    this.setData({
      loading: false,
      page: page,
      keyword: '',
      list: reset ? add : this.data.list.concat(add)
    })
  },

  async doSearch() {
    const wd = String(this.data.wd || '').trim()
    if (!wd) {
      this.setData({ keyword: '', list: [] })
      this.loadList(true)
      return
    }
    if (this.data.loading) return
    this.setData({ loading: true, err: '' })
    const r = await this.call({ action: 'search', wd: wd })
    this.setData({
      loading: false,
      keyword: wd,
      list: r.ok ? this.decorate(r.list) : [],
      err: r.ok ? '' : (r.error || '搜索失败')
    })
  },

  onInput(e) {
    this.setData({ wd: e.detail.value })
  },

  clearWd() {
    this.setData({ wd: '' })
    if (this.data.keyword) this.loadList(true)
  },

  switchCat(e) {
    const tid = String(e.currentTarget.dataset.tid || '')
    if (tid === this.data.tid && !this.data.keyword) return
    this.setData({ tid: tid, keyword: '', wd: '' })
    this.loadList(true)
  },

  loadMore() {
    this.loadList(false)
  },

  /* ---------------- 详情 ---------------- */

  async openDetail(e) {
    const id = String(e.currentTarget.dataset.id || '')
    if (!id) return
    wx.showLoading({ title: '打开中', mask: true })
    const r = await this.call({ action: 'detail', id: id })
    wx.hideLoading()
    if (!r.ok) {
      wx.showToast({ title: r.error || '打不开', icon: 'none' })
      return
    }
    this.setData({ detail: r, routeIdx: 0, playNid: 0 })
  },

  closeDetail() {
    this.setData({ detail: null, routeIdx: 0 })
  },

  switchRoute(e) {
    this.setData({ routeIdx: Number(e.currentTarget.dataset.index) || 0 })
  },

  copyPage() {
    const d = this.data.detail
    if (!d || !d.playUrl) return
    wx.setClipboardData({ data: d.playUrl })
  },

  /* ---------------- 播放 ---------------- */

  async playEp(e) {
    const d = this.data.detail
    if (!d) return
    const sid = Number(e.currentTarget.dataset.sid)
    const nid = Number(e.currentTarget.dataset.nid)
    this.setData({ playNid: nid, playErr: '' })
    wx.showLoading({ title: '取片源', mask: true })
    const r = await this.call({ action: 'play', id: d.id, sid: sid, nid: nid })
    wx.hideLoading()
    if (!r.ok || !r.m3u8) {
      this.setData({ playErr: r.error || '这集没取到片源' })
      if (this.data.playing) return
      wx.showToast({ title: r.error || '取片源失败', icon: 'none' })
      return
    }
    this.setData({
      playing: true,
      videoUrl: r.m3u8,
      playName: d.name + ' · 第' + nid + '集',
      playErr: ''
    })
  },

  videoError() {
    this.setData({ playErr: '这台设备播放器解不了这个片源，点「复制直链」用浏览器打开即可。' })
  },

  copyVideo() {
    const u = this.data.videoUrl
    if (!u) return
    wx.setClipboardData({ data: u })
  },

  stopVideo() {
    try {
      const ctx = wx.createVideoContext('vd', this)
      ctx.stop()
    } catch (e) { /* 忽略 */ }
  },

  closePlayer() {
    this.stopVideo()
    this.setData({ playing: false, videoUrl: '', playNid: 0 })
  }
})
