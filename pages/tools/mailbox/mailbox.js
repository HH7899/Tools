Page({
  data: {
    tab: 'mail'
  },

  onLoad(options) {
    const t = (options && options.tab) || 'mail'
    if (['mail', 'pro', 'cloud'].indexOf(t) >= 0) this.setData({ tab: t })
  },

  switchTab(e) {
    const t = e.currentTarget.dataset.tab
    if (t !== this.data.tab) this.setData({ tab: t })
  },

  back() {
    wx.navigateBack({
      fail: function () { wx.redirectTo({ url: '/pages/index/index' }) }
    })
  }
})
