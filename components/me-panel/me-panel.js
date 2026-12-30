Component({
  options: {
    styleIsolation: 'apply-shared'
  },

  properties: {
    open: {
      type: Boolean,
      value: false
    }
  },

  data: {},

  methods: {
    noop() {},

    close() {
      this.triggerEvent('close')
    },

    clearCache() {
      const self = this
      wx.showModal({
        title: '清除本机缓存',
        content: '会清掉本机的视频列表和邮箱历史记录，仅保存在本机。',
        confirmText: '清除',
        success: function (res) {
          if (!res.confirm) return
          let privacy = 1
          try {
            privacy = wx.getStorageSync('privacyAccepted') || 1
          } catch (e) {}
          wx.clearStorageSync()
          try {
            wx.setStorageSync('privacyAccepted', privacy)
          } catch (e) {}
          wx.showToast({ title: '已清除', icon: 'none' })
        }
      })
    },

    showAbout() {
      this.triggerEvent('close')
      wx.navigateTo({ url: '/pages/tools/about/about' })
    }
  }
})
