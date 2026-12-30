const account = require('../../utils/account.js')
const session = require('../../utils/session.js')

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

  data: {
    account: null,
    nickName: '',
    avatar: '',
    avatarMark: '我',
    profileOpen: false,
    logging: false
  },

  observers: {
    open: function (open) {
      if (open) this.load()
    }
  },

  lifetimes: {
    attached() {
      this.load()
    }
  },

  methods: {
    load() {
      const acc = account.get()
      this.setData({
        account: acc,
        nickName: account.displayName(acc),
        avatar: (acc && acc.avatar) || '',
        avatarMark: account.avatarMark(acc)
      })
    },

    noop() {},

    /* 本机头像文件失效时退回文字头像 */
    onAvaErr() {
      this.setData({ avatar: '' })
    },

    close() {
      this.triggerEvent('close')
    },

    /* 未登录时点账号卡 = 微信静默登录 */
    tapAccount() {
      if (this.data.account) {
        this.setData({ profileOpen: true })
        return
      }
      const self = this
      if (this.data.logging) return
      this.setData({ logging: true })
      session
        .reset()
        .then(function (r) {
          self.setData({ logging: false })
          self.load()
          self.setData({ profileOpen: true })
          if (r && r.created) wx.showToast({ title: '已登录', icon: 'none' })
        })
        .catch(function (err) {
          self.setData({ logging: false })
          wx.showModal({
            title: '登录没成功',
            content: ((err && (err.errMsg || err.message)) || '网络异常') + '，请检查网络后重试。',
            showCancel: false,
            confirmText: '知道了'
          })
        })
    },

    closeProfile() {
      this.setData({ profileOpen: false })
      this.load()
    },

    onLogin() {
      this.setData({ profileOpen: false })
      this.load()
    },

    onLogout() {
      this.setData({ profileOpen: false })
      this.load()
    },

    clearCache() {
      const self = this
      wx.showModal({
        title: '清除本机缓存',
        content: '会清掉本机的登录缓存、视频列表和邮箱历史记录，云端头像昵称不受影响。',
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
          session
            .reset()
            .then(function () {
              self.load()
            })
            .catch(function () {
              self.load()
            })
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
