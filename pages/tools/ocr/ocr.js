const KEY = 'ocr_space_key'

Page({
  data: {
    img: '',
    text: '',
    err: '',
    busy: false,
    step: '',
    needKey: false,
    key: '',
    charCount: 0
  },

  onLoad() {
    let k = ''
    try { k = wx.getStorageSync(KEY) || '' } catch (e) { k = '' }
    this.setData({ key: k })
  },

  /* ---------------- 选图 ---------------- */

  pickCamera() {
    this.choose('camera')
  },

  pickAlbum() {
    this.choose('album')
  },

  choose(source) {
    const self = this
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: [source === 'camera' ? 'camera' : 'album'],
      sizeType: ['compressed'],
      success(res) {
        const file = (res.tempFiles || [])[0]
        if (!file) return
        self.setData({ img: file.tempFilePath, text: '', err: '', needKey: false })
        self.runOcr()
      }
    })
  },

  preview() {
    if (this.data.img) wx.previewImage({ urls: [this.data.img] })
  },

  /* ---------------- 识别 ---------------- */

  runOcr() {
    const self = this
    if (this.data.busy || !this.data.img) return
    if (this._done) return
    this._done = false
    this.setData({ busy: true, err: '', step: '上传图片' })

    // 兜底：40 秒还没结果就放开按钮，别让人一直卡在「识别中」
    clearTimeout(this._watch)
    this._watch = setTimeout(function () {
      if (self._done) return
      self._done = true
      self.cleanup()
      self.setData({ busy: false, step: '', err: '识别超时了（首次识别较慢），再点一次「重新识别」' })
    }, 40000)

    // 先登记到云存储，微信自带的识别能力要一个临时地址
    wx.cloud.uploadFile({
      cloudPath: 'ocr/' + Date.now() + '-' + Math.floor(Math.random() * 1e6) + '.png',
      filePath: this.data.img,
      success(up) {
        self._fileID = up.fileID
        self.setData({ step: '识别中' })
        wx.cloud.getTempFileURL({
          fileList: [up.fileID],
          success(t) {
            const url = (t.fileList && t.fileList[0] && t.fileList[0].tempFileURL) || ''
            self.send(url, '')
          },
          fail() { self.send('', '') }
        })
      },
      fail() {
        self.setData({ step: '识别中' })
        self.send('', '')
      }
    })
  },

  /* 识别完就把云存储里的图删掉，页面写的「不留在服务器」才成立 */
  cleanup() {
    clearTimeout(this._watch)
    this._watch = null
    const id = this._fileID
    this._fileID = ''
    if (id && wx.cloud) wx.cloud.deleteFile({ fileList: [id], fail() {} })
  },

  send(imgUrl, extra) {
    const self = this
    const fs = wx.getFileSystemManager()
    fs.readFile({
      filePath: this.data.img,
      encoding: 'base64',
      success(f) {
        wx.cloud.callFunction({
          name: 'ocr',
          data: { imgUrl: imgUrl, img: f.data, key: self.data.key || '' },
          success(res) {
            self.finish((res && res.result) || { ok: false, error: '识别服务没响应' })
          },
          fail(e) {
            console.warn('[ocr] callFunction fail', e)
            self.finish({ ok: false, error: (e && e.errMsg) || '网络异常' })
          }
        })
      },
      fail() {
        self._done = true
        self.cleanup()
        self.setData({ busy: false, step: '', err: '读不到这张图片，换一张试试' })
      }
    })
  },

  finish(r) {
    this._done = true
    this.cleanup()
    const res = r || {}
    if (res.ok && res.text) {
      this.setData({ busy: false, step: '', text: res.text, charCount: res.text.length, err: '', needKey: false })
      wx.showToast({ title: '取字完成', icon: 'success' })
      return
    }
    console.warn('[ocr] raw', res.error)
    let msg = String(res.error || '识别失败，再试一次')
    if (/TIMEOUT|timed out|超时/i.test(msg)) msg = '识别服务超时了，网络慢时再点一次「重新识别」'
    else if (/rate limit|E58\d|排队/i.test(msg)) msg = '免费识别通道排队满了，可以填自己的 ocr.space key，或过一会儿再试'
    this.setData({ busy: false, step: '', err: msg, needKey: !!res.needKey })
  },

  onUnload() {
    clearTimeout(this._watch)
  },

  onKey(e) {
    this.setData({ key: String(e.detail.value || '').trim() })
  },

  saveKey() {
    try {
      if (this.data.key) wx.setStorageSync(KEY, this.data.key)
      else wx.removeStorageSync(KEY)
    } catch (e) { /* 忽略 */ }
    wx.showToast({ title: this.data.key ? '已保存' : '已清空', icon: 'none' })
  },

  /* ---------------- 结果 ---------------- */

  onEdit(e) {
    const v = String(e.detail.value || '')
    this.setData({ text: v, charCount: v.length })
  },

  copy() {
    if (!this.data.text) return
    wx.setClipboardData({ data: this.data.text })
  },

  clearText() {
    this.setData({ text: '', charCount: 0 })
  }
})
