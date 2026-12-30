const shelf = require('../../utils/shelf.js')
const session = require('../../utils/session.js')

const SUGGESTS = ['邮箱', '视频']

Page({
  data: {
    kw: '',
    tools: [],
    total: shelf.count,
    suggests: SUGGESTS,
    mineOpen: false
  },

  onLoad() {
    this.applyNav()
    this.refresh()
    this.checkPrivacy()
    this.boot()
  },

  /* 静默登录只用来点亮抽屉里的账号卡，不影响首页内容 */
  boot() {
    if (this._booted) return
    this._booted = true
    session.ensure().catch(function () {})
  },

  applyNav() {
    wx.setNavigationBarColor({
      frontColor: '#000000',
      backgroundColor: '#FFFFFF',
      animation: { duration: 200, timingFunc: 'easeIn' }
    })
  },

  checkPrivacy() {
    if (wx.getStorageSync('privacyAccepted')) return
    wx.showModal({
      title: '隐私说明',
      content: '这些工具都不收集个人信息。「临时邮箱」把取信请求交给云函数转发，「视频去水印」只把链接交给云函数解析，「图片编辑器」全程在本机处理，网页类工具只是打开对应的公开网站。',
      confirmText: '我知道了',
      showCancel: false,
      success: function () {
        wx.setStorageSync('privacyAccepted', 1)
      }
    })
  },

  onShow() {
    this.applyNav()
    this.refresh()
    this.boot()
  },

  refresh() {
    this.setData({
      tools: shelf.search(this.data.kw),
      total: shelf.count
    })
  },

  onSearch(e) {
    this.setData({ kw: e.detail.value.trim() })
    this.refresh()
  },

  clearKw() {
    this.setData({ kw: '' })
    this.refresh()
  },

  onSuggest(e) {
    const kw = e.currentTarget.dataset.kw
    if (!kw) return
    this.setData({ kw: kw })
    this.refresh()
  },

  openTool(e) {
    const route = e.currentTarget.dataset.route
    if (route) wx.navigateTo({ url: route })
  },

  openMine() {
    this.setData({ mineOpen: true })
  },

  closeMine() {
    this.setData({ mineOpen: false })
  },

  onShareAppMessage() {
    return { title: '工具收集箱 · 临时邮箱 · 短视频 · 视频去水印', path: '/pages/index/index' }
  },

  onShareTimeline() {
    return { title: '工具收集箱 · 临时邮箱 · 短视频 · 视频去水印' }
  }
})
