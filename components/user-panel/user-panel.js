const account = require('../../utils/account.js')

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
    avatar: '',
    avatarMark: '我',
    nickName: '',
    saving: false
  },

  observers: {
    open: function (open) {
      if (!open) return
      const acc = account.get()
      this._newAvatar = ''
      this._removedLocal = ''
      this.setData({
        avatar: (acc && acc.avatar) || '',
        avatarMark: account.avatarMark(acc),
        nickName: account.displayName(acc),
        saving: false
      })
      /* 上次没推上云的昵称，趁打开面板补推一次 */
      if (acc && acc.dirtyNick) account.pushProfile()
    }
  },

  methods: {
    noop() {},

    close() {
      this.triggerEvent('close')
    },

    /* 头像文件失效时退回文字头像 */
    onAvaErr() {
      this.setData({ avatar: '' })
    },

    /* 微信头像：open-type=chooseAvatar 回传临时文件 */
    onChooseAvatar(e) {
      const tmp = (e.detail && e.detail.avatarUrl) || ''
      if (!tmp) return
      this._removedLocal = this.data.avatar
      this._newAvatar = tmp
      this.setData({ avatar: tmp })
    },

    /* 自定义头像：相册 / 拍照 */
    chooseCustom() {
      const self = this
      wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sizeType: ['compressed'],
        sourceType: ['album', 'camera'],
        success: function (res) {
          const f = (res.tempFiles && res.tempFiles[0]) || null
          if (!f || !f.tempFilePath) return
          self._removedLocal = self.data.avatar
          self._newAvatar = f.tempFilePath
          self.setData({ avatar: f.tempFilePath })
        },
        fail: function () {}
      })
    },

    onNick(e) {
      this.setNick((e.detail && e.detail.value) || '')
    },

    onNickBlur(e) {
      this.setNick((e.detail && e.detail.value) || '')
    },

    setNick(v) {
      const nickName = String(v || '')
      this.setData({
        nickName: nickName,
        avatarMark: nickName.trim() ? nickName.trim().charAt(0) : '我'
      })
    },

    /* 保存：先取输入框真实内容（微信「使用微信昵称」自动填入不一定触发 bindinput），取不到再用 data */
    submit(v) {
      if (this.data.saving) return
      const self = this
      if (typeof v === 'string') return this.doSubmit(v)
      try {
        const q = wx.createSelectorQuery().in(this)
        q.select('.up-nick').fields({ properties: ['value'] }, function (r) {
          const raw = r && typeof r.value === 'string' ? r.value : null
          self.doSubmit(raw === null ? self.data.nickName : raw)
        })
        q.exec()
      } catch (e) {
        this.doSubmit(this.data.nickName)
      }
    },

    doSubmit(picked) {
      if (this.data.saving) return
      const self = this
      const acc = account.get()
      if (!acc) {
        wx.showToast({ title: '请先微信登录', icon: 'none' })
        return
      }
      const nick = String(picked == null ? this.data.nickName : picked)
      this.setData({
        saving: true,
        nickName: nick,
        avatarMark: nick.trim() ? nick.trim().charAt(0) : '我'
      })
      wx.showLoading({ title: '保存中', mask: true })

      const wantAvatar = this._newAvatar

      /* 先落本机（界面立刻以本机为准），再推云端 */
      const finish = function (localPath, fileID) {
        if (localPath) account.save({ avatar: localPath, avatarFileID: fileID || acc.avatarFileID || '' })
        account.saveNick(nick).then(function (r) {
          wx.hideLoading()
          self._newAvatar = ''
          if (self._removedLocal && self._removedLocal !== localPath) account.removeLocal(self._removedLocal)
          self.setData({ saving: false })
          wx.showToast({ title: r.ok ? '已保存' : '已存本机，稍后自动同步', icon: 'none' })
          self.triggerEvent('login', { account: account.get() })
          self.triggerEvent('close')
        })
      }

      if (!wantAvatar) {
        finish('', '')
        return
      }

      account
        .uploadAvatar(wantAvatar, acc.openid)
        .then(function (fileID) {
          return account.saveLocal(wantAvatar).then(function (p) {
            return { fileID: fileID, localPath: p }
          })
        })
        .then(function (r) {
          finish(r.localPath, r.fileID)
        })
        .catch(function () {
          account.saveLocal(wantAvatar).then(function (p) {
            finish(p, '')
          })
        })
    },

    logout() {
      const self = this
      wx.showModal({
        title: '退出登录',
        content: '退出只清掉本机缓存，功能开关和头像昵称都还在云端，重新登录就回来。',
        confirmText: '退出',
        success: function (res) {
          if (!res.confirm) return
          account.logout()
          self.triggerEvent('logout')
          self.triggerEvent('close')
        }
      })
    }
  }
})
