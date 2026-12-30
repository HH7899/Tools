const jsQRModule = require('../../../utils/jsQR.js')
const jsQR = jsQRModule.default || jsQRModule

function qrUrl(text, size) {
  const s = size || 520
  return 'https://api.qrserver.com/v1/create-qr-code/?size=' + s + 'x' + s +
    '&margin=12&ecc=M&data=' + encodeURIComponent(text)
}

Page({
  data: {
    text: '',
    img: '',
    err: '',
    saving: false,
    busy: false,
    decodeText: ''
  },

  /* ---------------- 生成 ---------------- */

  onText(e) {
    this.setData({ text: e.detail.value })
  },

  paste() {
    const self = this
    wx.getClipboardData({
      success(r) { self.setData({ text: String(r.data || ''), img: '', err: '' }) }
    })
  },

  clear() {
    this.setData({ text: '', img: '', err: '' })
  },

  make() {
    const text = String(this.data.text || '').trim()
    if (!text) return wx.showToast({ title: '先写点内容', icon: 'none' })
    this.setData({ img: qrUrl(text, 520), err: '' })
  },

  preview() {
    if (!this.data.img) return
    wx.previewImage({ urls: [this.data.img], current: this.data.img })
  },

  copyImg() {
    if (!this.data.img) return
    wx.setClipboardData({ data: this.data.img })
  },

  save() {
    const self = this
    if (!self.data.img || self.data.saving) return
    self.setData({ saving: true })
    wx.downloadFile({
      url: self.data.img,
      success(res) {
        if (res.statusCode !== 200) {
          self.setData({ saving: false })
          return wx.showToast({ title: '下载失败', icon: 'none' })
        }
        wx.saveImageToPhotosAlbum({
          filePath: res.tempFilePath,
          success() {
            self.setData({ saving: false })
            wx.showToast({ title: '已存相册', icon: 'success' })
          },
          fail() {
            self.setData({ saving: false })
            wx.showToast({ title: '存失败，检查相册权限', icon: 'none' })
          }
        })
      },
      fail() {
        self.setData({ saving: false })
        wx.showToast({ title: '下载失败', icon: 'none' })
      }
    })
  },

  /* ---------------- 识别 ---------------- */

  scan() {
    const self = this
    wx.scanCode({
      onlyFromCamera: false,
      success(res) {
        self.setData({ decodeText: String(res.result || ''), err: '' })
      },
      fail() {}
    })
  },

  pickAlbum() {
    const self = this
    if (this.data.busy) return
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album'],
      sizeType: ['compressed'],
      success(res) {
        const file = (res.tempFiles || [])[0]
        if (!file) return
        self.decodeFile(file.tempFilePath)
      }
    })
  },

  decodeFile(filePath) {
    const self = this
    this.setData({ busy: true, err: '' })
    const query = wx.createSelectorQuery().in(this)
    query.select('#qrCanvas').fields({ node: true, size: true }).exec(function (res) {
      const canvas = res && res[0] && res[0].node
      if (!canvas) {
        self.setData({ busy: false, err: '画布初始化失败，换一张试试' })
        return
      }
      const ctx = canvas.getContext('2d')
      const img = canvas.createImage()
      img.onload = function () {
        const max = 1000
        let w = img.width, h = img.height
        if (w > max || h > max) {
          const k = Math.min(max / w, max / h)
          w = Math.round(w * k); h = Math.round(h * k)
        }
        canvas.width = w; canvas.height = h
        ctx.drawImage(img, 0, 0, w, h)
        let imageData
        try {
          imageData = ctx.getImageData(0, 0, w, h)
        } catch (e) {
          self.setData({ busy: false, err: '读取图片像素失败，换一张试试' })
          return
        }
        let code = null
        try { code = jsQR(imageData.data, w, h) } catch (e) { code = null }
        self.setData({ busy: false })
        if (code && code.data) {
          self.setData({ decodeText: code.data, err: '' })
        } else {
          self.setData({ err: '这张图里没识别到二维码' })
        }
      }
      img.onerror = function () {
        self.setData({ busy: false, err: '图片加载失败，换一张试试' })
      }
      img.src = filePath
    })
  },

  copyText() {
    if (!this.data.decodeText) return
    wx.setClipboardData({ data: this.data.decodeText })
  },

  openText() {
    const t = String(this.data.decodeText || '').trim()
    if (!t) return
    if (/^https?:\/\//i.test(t)) {
      wx.navigateTo({ url: '/pages/tools/webview/webview?url=' + encodeURIComponent(t), fail() {
        wx.setClipboardData({ data: t })
        wx.showToast({ title: '链接已复制', icon: 'none' })
      } })
    } else {
      wx.setClipboardData({ data: t })
      wx.showToast({ title: '内容已复制', icon: 'none' })
    }
  },

  clearDecode() {
    this.setData({ decodeText: '' })
  },

  noop() {}
})
