Page({
  data: {
    text: '',
    api: '',
    apiOpen: false,
    loading: false,
    err: '',
    res: null,
    playing: false,
    saving: false,
    platform: '',
    platformName: '待识别'
  },

  onLoad() {
    this.setData({ api: wx.getStorageSync('parseApi') || '' })
  },

  onText(e) {
    const text = e.detail.value
    this.setData({ text: text, platform: this.detect(text), platformName: this.detectName(this.detect(text)), err: '' })
  },

  onApi(e) {
    const api = e.detail.value
    this.setData({ api: api })
    try { wx.setStorageSync('parseApi', api) } catch (err) {}
  },

  // 双击平台标签（待识别 / 抖音 / 快手 / 小红书 / B站）进短视频页；单击静默
  tapPlat() {
    const now = Date.now()
    if (this._platTapAt && now - this._platTapAt < 500) {
      this._platTapAt = 0
      wx.navigateTo({ url: '/pages/tools/videoFeed/videoFeed' })
      return
    }
    this._platTapAt = now
  },

  toggleApi() {
    this.setData({ apiOpen: !this.data.apiOpen })
  },

  detect(text) {
    const s = String(text || '')
    if (/douyin|iesdouyin|amemv/i.test(s)) return 'douyin'
    if (/kuaishou|chenzhongtech|gifshow/i.test(s)) return 'kuaishou'
    if (/xhslink|xiaohongshu/i.test(s)) return 'xhs'
    if (/b23\.tv|bilibili|bili2233|acg\.tv/i.test(s)) return 'bilibili'
    return ''
  },

  detectName(p) {
    const map = { douyin: '抖音', kuaishou: '快手', xhs: '小红书', bilibili: 'B站' }
    return map[p] || '待识别'
  },

  paste() {
    const self = this
    wx.getClipboardData({
      success(res) {
        const text = res.data || ''
        if (!text) return wx.showToast({ title: '剪贴板是空的', icon: 'none' })
        const p = self.detect(text)
        self.setData({ text: text, platform: p, platformName: self.detectName(p), err: '', res: null, playing: false })
      },
      fail() {
        wx.showToast({ title: '读不到剪贴板', icon: 'none' })
      }
    })
  },

  clearAll() {
    this.setData({ text: '', res: null, err: '', playing: false, platform: '', platformName: '待识别' })
  },

  parse() {
    const self = this
    if (this.data.loading) return
    const text = String(this.data.text || '').trim()
    if (!text) return wx.showToast({ title: '先粘贴分享链接', icon: 'none' })

    this.setData({ loading: true, err: '', res: null, playing: false })
    wx.cloud.callFunction({
      name: 'videoParse',
      data: { text: text, api: String(this.data.api || '').trim() },
      success(res) {
        const r = (res && res.result) || {}
        if (r.ok) {
          self.setData({
            loading: false,
            res: {
              url: r.url,
              title: r.title || '',
              author: r.author || '',
              cover: r.cover || '',
              platformName: self.detectName(r.platform || self.data.platform),
              via: r.via === 'api' ? '自备接口' : '内置解析'
            }
          })
        } else {
          self.setData({ loading: false, err: r.error || '解析失败，换个链接试试' })
        }
      },
      fail() {
        self.setData({ loading: false, err: '云函数调用失败，检查是否已部署 videoParse' })
      }
    })
  },

  copyLink() {
    if (!this.data.res) return
    wx.setClipboardData({
      data: this.data.res.url,
      success() { wx.showToast({ title: '直链已复制', icon: 'none' }) }
    })
  },

  togglePlay() {
    this.setData({ playing: !this.data.playing })
  },

  saveVideo() {
    const self = this
    const res = this.data.res
    if (!res || this.data.saving) return
    this.setData({ saving: true })
    wx.showLoading({ title: '转存中', mask: true })
    // 抖音 / 快手 / B 站的 CDN 不在 downloadFile 合法域名里，真机直下会失败，
    // 所以先让云函数把视频转存到云存储，再用 wx.cloud.downloadFile 取，云存储域名天然放行。
    wx.cloud.callFunction({
      name: 'videoParse',
      data: { action: 'save', url: res.url },
      success(out) {
        const r = (out && out.result) || {}
        if (r.ok && r.fileID) return self.grabFromCloud(r.fileID, res.url)
        if (r.hls) {
          wx.hideLoading()
          self.setData({ saving: false })
          return wx.showToast({ title: '这是 HLS 流，复制直链用浏览器打开', icon: 'none' })
        }
        self.grabDirect(res.url)
      },
      fail() {
        self.grabDirect(res.url)
      }
    })
  },

  grabFromCloud(fileID, fallbackUrl) {
    const self = this
    wx.cloud.downloadFile({
      fileID: fileID,
      success(r) {
        self.writeAlbum(r.tempFilePath, fileID)
      },
      fail() {
        self.grabDirect(fallbackUrl)
      }
    })
  },

  grabDirect(url) {
    const self = this
    wx.downloadFile({
      url: url,
      success(r) {
        if (r.statusCode !== 200) {
          wx.hideLoading()
          self.setData({ saving: false })
          return wx.showToast({ title: '保存失败，复制直链用浏览器打开', icon: 'none' })
        }
        self.writeAlbum(r.tempFilePath, '')
      },
      fail() {
        wx.hideLoading()
        self.setData({ saving: false })
        wx.showToast({ title: '保存失败，复制直链用浏览器打开', icon: 'none' })
      }
    })
  },

  writeAlbum(filePath, fileID) {
    const self = this
    wx.saveVideoToPhotosAlbum({
      filePath: filePath,
      success() {
        wx.hideLoading()
        self.setData({ saving: false })
        wx.showToast({ title: '已保存到相册', icon: 'success' })
        if (fileID) wx.cloud.deleteFile({ fileList: [fileID], fail() {} })
      },
      fail(err) {
        wx.hideLoading()
        self.setData({ saving: false })
        if (fileID) wx.cloud.deleteFile({ fileList: [fileID], fail() {} })
        const msg = (err && err.errMsg) || ''
        if (msg.indexOf('auth') > -1 || msg.indexOf('deny') > -1) {
          wx.showModal({
            title: '需要相册权限',
            content: '去设置里允许「保存到相册」，再点一次保存。',
            confirmText: '去设置',
            success(m) { if (m.confirm) wx.openSetting() }
          })
        } else {
          wx.showToast({ title: '保存失败，可复制直链', icon: 'none' })
        }
      }
    })
  }

})
