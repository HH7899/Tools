/**
 * 网页工具（白描网页版 / DBXYS）
 * --------------------------------------------------------
 * web-view 只能加载「业务域名」里的地址，第三方站点无法在小程序后台完成校验，
 * 所以这里做成两段式：先给一张启动卡（标题 + 说明 + 复制链接），
 * 点「打开网页」再挂 web-view；加载失败就退回启动卡，提示复制到浏览器。
 */
Page({
  data: {
    title: '网页工具',
    kick: '网页工具',
    desc: '',
    url: '',
    opened: false,
    failed: false,
    launching: false
  },

  onLoad(q) {
    const url = decodeURIComponent((q && q.url) || '')
    const title = decodeURIComponent((q && q.title) || '网页工具')
    const kick = decodeURIComponent((q && q.kick) || '网页工具')
    const desc = decodeURIComponent((q && q.desc) || '')
    this.setData({ url: url, title: title, kick: kick, desc: desc })
    wx.setNavigationBarTitle({ title: title })
  },

  open() {
    if (!this.data.url) return
    this.setData({ opened: true, failed: false, launching: true })
    setTimeout(() => this.setData({ launching: false }), 1200)
  },

  close() {
    this.setData({ opened: false })
  },

  onError() {
    this.setData({ opened: false, failed: true })
  },

  copy() {
    if (!this.data.url) return
    wx.setClipboardData({
      data: this.data.url,
      success() { wx.showToast({ title: '链接已复制', icon: 'none' }) }
    })
  },

  onShareAppMessage() {
    const self = this
    return {
      title: self.data.title,
      path: '/pages/tools/webview/webview'
    }
  }
})
