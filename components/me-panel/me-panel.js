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
      wx.showModal({
        title: '关于工具收集箱',
        content:
          '现有工具：临时邮箱、临时邮箱Pro、临时邮箱·云、视频去水印、白描取字、图片编辑器、影视搜索。不读取手机号，不上传通讯录，粘贴的链接只存在本机。',
        showCancel: false,
        confirmText: '知道了'
      })
    }
  }
})
