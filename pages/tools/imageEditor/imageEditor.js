/**
 * 图片编辑器
 * --------------------------------------------------------
 * 三件事：换底色（纯色背景、证件照常用）、裁剪尺寸（比例或自定义像素）、压缩体积。
 * 全部在本地 Canvas 2D 里算，不上传服务器；结果可直接保存到相册。
 */
const MAX_SIDE = 2000

const BG_COLORS = [
  { key: 'white', name: '白底', hex: '#FFFFFF' },
  { key: 'blue', name: '蓝底', hex: '#438EDB' },
  { key: 'red', name: '红底', hex: '#D93A3A' },
  { key: 'gray', name: '灰底', hex: '#EDEFF2' }
]

const RATIOS = [
  { key: '1:1', name: '1:1', w: 1, h: 1 },
  { key: '4:3', name: '4:3', w: 4, h: 3 },
  { key: '3:4', name: '3:4', w: 3, h: 4 },
  { key: '16:9', name: '16:9', w: 16, h: 9 },
  { key: '9:16', name: '9:16', w: 9, h: 16 }
]

function fmtSize(n) {
  if (!n) return '—'
  if (n < 1024) return n + ' B'
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'
  return (n / 1024 / 1024).toFixed(2) + ' MB'
}

Page({
  data: {
    src: '',
    imgW: 0,
    imgH: 0,
    srcSize: 0,
    srcSizeText: '—',
    tab: 'bg',

    colors: BG_COLORS,
    bgKey: 'blue',
    tolerance: 46,

    ratios: RATIOS,
    ratioKey: '1:1',
    customW: '',
    customH: '',

    quality: 80,
    outW: 0,

    result: '',
    resultSize: 0,
    resultSizeText: '—',
    busy: false,
    tip: ''
  },

  onLoad() {
    this.ready = false
  },

  /* ---------------- 选图 ---------------- */
  pick() {
    const self = this
    // chooseMedia 返回的是 tempFilePath，老版本没有这个接口就退回 chooseImage
    function handle(path, size) {
      if (!path) {
        self.setData({ tip: '没拿到图片，再选一次试试' })
        return
      }
      wx.getImageInfo({
        src: path,
        fail() {
          self.setData({ tip: '这张图读不出来（可能是 iCloud 未下载的原图），换一张试试' })
        },
        success(info) {
          let w = info.width || info.oriWidth || 0
          let h = info.height || info.oriHeight || 0
          if (!w || !h) {
            self.setData({ tip: '这张图尺寸读不出来，换一张试试' })
            return
          }
          if (Math.max(w, h) > MAX_SIDE) {
            const k = MAX_SIDE / Math.max(w, h)
            w = Math.round(w * k)
            h = Math.round(h * k)
          }
          self.setData({
            src: info.path || path,
            imgW: w,
            imgH: h,
            outW: w,
            result: info.path || path,
            resultSize: size || 0,
            resultSizeText: fmtSize(size || 0),
            srcSize: size || 0,
            srcSizeText: fmtSize(size || 0),
            tip: ''
          })
          self.ready = false
          self.loadCanvas().then(function () {
            self.drawSource()
          }).catch(function (e) {
            self.setData({ tip: (e && e.message) || '画布没准备好，退出重进试试' })
          })
        }
      })
    }

    if (wx.chooseMedia) {
      wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sourceType: ['album', 'camera'],
        success(res) {
          const f = (res.tempFiles || [])[0] || {}
          handle(f.tempFilePath || f.path, f.size)
        },
        fail(err) {
          const msg = (err && err.errMsg) || ''
          if (msg.indexOf('cancel') < 0) self.setData({ tip: '打开相册失败：' + msg })
        }
      })
      return
    }
    wx.chooseImage({
      count: 1,
      sizeType: ['original'],
      sourceType: ['album', 'camera'],
      success(res) {
        handle((res.tempFilePaths || [])[0], ((res.tempFiles || [])[0] || {}).size)
      },
      fail(err) {
        const msg = (err && err.errMsg) || ''
        if (msg.indexOf('cancel') < 0) self.setData({ tip: '打开相册失败：' + msg })
      }
    })
  },

  loadCanvas() {
    const self = this
    if (this.canvas) return Promise.resolve(this.canvas)
    return new Promise(function (resolve, reject) {
      wx.createSelectorQuery()
        .select('#cv')
        .fields({ node: true })
        .exec(function (r) {
          const node = r && r[0] && r[0].node
          if (!node) return reject(new Error('画布还没准备好'))
          self.canvas = node
          self.ctx = node.getContext('2d')
          resolve(node)
        })
    })
  },

  image(path) {
    const canvas = this.canvas
    return new Promise(function (resolve, reject) {
      const img = canvas.createImage()
      img.onload = function () { resolve(img) }
      img.onerror = function () { reject(new Error('图片加载失败')) }
      img.src = path
    })
  },

  async drawSource() {
    if (!this.data.src) return
    const canvas = await this.loadCanvas()
    const img = await this.image(this.data.src)
    canvas.width = this.data.imgW
    canvas.height = this.data.imgH
    this.ctx.clearRect(0, 0, canvas.width, canvas.height)
    this.ctx.drawImage(img, 0, 0, this.data.imgW, this.data.imgH)
    this.ready = true
    await this.preview()
  },

  preview() {
    const self = this
    if (!this.canvas) return
    return new Promise(function (resolve) {
      wx.canvasToTempFilePath({
        canvas: self.canvas,
        fileType: 'jpg',
        quality: 0.92,
        success(r) {
          wx.getFileSystemManager().getFileInfo({
            filePath: r.tempFilePath,
            success(f) {
              self.setData({ result: r.tempFilePath, resultSize: f.size, resultSizeText: fmtSize(f.size) })
              resolve()
            },
            fail() {
              self.setData({ result: r.tempFilePath })
              resolve()
            }
          })
        },
        fail() { resolve() }
      })
    })
  },

  /* ---------------- 换底色 ---------------- */
  pickColor(e) {
    const key = e.currentTarget.dataset.key
    this.setData({ bgKey: key })
    this.applyBg()
  },

  onTolerance(e) {
    this.setData({ tolerance: Number(e.detail.value) })
  },

  async applyBg() {
    if (!this.ready || this.data.busy) return
    const self = this
    this.setData({ busy: true, tip: '' })
    try {
      await this.redrawSource()
      const canvas = this.canvas
      const ctx = this.ctx
      const w = canvas.width
      const h = canvas.height
      const data = ctx.getImageData(0, 0, w, h)
      const px = data.data
      const corners = []
      const pts = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]
      for (let i = 0; i < pts.length; i++) {
        const idx = (pts[i][1] * w + pts[i][0]) * 4
        corners.push([px[idx], px[idx + 1], px[idx + 2]])
      }
      const target = this.hexToRgb(this.colorHex())
      const tol = this.data.tolerance * this.data.tolerance * 3
      for (let i = 0; i < px.length; i += 4) {
        const r = px[i]
        const g = px[i + 1]
        const b = px[i + 2]
        let hit = false
        for (let c = 0; c < corners.length; c++) {
          const dr = r - corners[c][0]
          const dg = g - corners[c][1]
          const db = b - corners[c][2]
          if (dr * dr + dg * dg + db * db <= tol) { hit = true; break }
        }
        if (hit) {
          px[i] = target[0]
          px[i + 1] = target[1]
          px[i + 2] = target[2]
          px[i + 3] = 255
        }
      }
      ctx.putImageData(data, 0, 0)
      await this.preview()
      this.setData({ busy: false, tip: '按四角取色替换，纯色背景效果最好' })
    } catch (e) {
      this.setData({ busy: false, tip: (e && e.message) || '处理失败' })
    }
  },

  colorHex() {
    for (let i = 0; i < BG_COLORS.length; i++) {
      if (BG_COLORS[i].key === this.data.bgKey) return BG_COLORS[i].hex
    }
    return '#FFFFFF'
  },

  hexToRgb(hex) {
    const s = String(hex).replace('#', '')
    return [parseInt(s.substring(0, 2), 16), parseInt(s.substring(2, 4), 16), parseInt(s.substring(4, 6), 16)]
  },

  async redrawSource() {
    const canvas = this.canvas
    const img = await this.image(this.data.src)
    canvas.width = this.data.imgW
    canvas.height = this.data.imgH
    this.ctx.clearRect(0, 0, canvas.width, canvas.height)
    this.ctx.drawImage(img, 0, 0, this.data.imgW, this.data.imgH)
  },

  /* ---------------- 裁剪尺寸 ---------------- */
  pickRatio(e) {
    const key = e.currentTarget.dataset.key
    this.setData({ ratioKey: key })
    if (this.data.src) this.applyCrop()
  },

  onCustomW(e) { this.setData({ customW: e.detail.value }) },
  onCustomH(e) { this.setData({ customH: e.detail.value }) },

  async applyCrop() {
    if (!this.data.src || this.data.busy) return
    this.setData({ busy: true, tip: '' })
    try {
      await this.loadCanvas()
      const img = await this.image(this.data.src)
      // 一律按图片真实像素算裁剪框，避免大图被缩到 2000 后裁错位置
      const nw = img.width || this.data.imgW
      const nh = img.height || this.data.imgH
      const cw = Number(this.data.customW) || 0
      const ch = Number(this.data.customH) || 0
      let r = 1
      if (cw && ch) {
        r = cw / ch
      } else {
        for (let i = 0; i < RATIOS.length; i++) {
          if (RATIOS[i].key === this.data.ratioKey) r = RATIOS[i].w / RATIOS[i].h
        }
      }
      let sw = nw
      let sh = nh
      if (nw / nh > r) sw = Math.round(nh * r)
      else sh = Math.round(nw / r)
      const sx = Math.max(0, Math.round((nw - sw) / 2))
      const sy = Math.max(0, Math.round((nh - sh) / 2))

      let outW = cw && ch ? Math.min(cw, 3000) : Math.min(sw, MAX_SIDE)
      let outH = cw && ch ? Math.min(ch, 3000) : Math.round((outW / sw) * sh)

      this.canvas.width = outW
      this.canvas.height = outH
      this.ctx.clearRect(0, 0, outW, outH)
      this.ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH)
      await this.preview()
      this.setData({ busy: false, outW: outW, tip: '已裁成 ' + outW + '×' + outH })
    } catch (e) {
      this.setData({ busy: false, tip: (e && e.message) || '裁剪失败' })
    }
  },

  /* ---------------- 压缩 ---------------- */
  onQuality(e) { this.setData({ quality: Number(e.detail.value) }) },
  onOutW(e) { this.setData({ outW: Number(e.detail.value) }) },
  onOutWInput(e) { this.setData({ outW: Number(e.detail.value) || this.data.imgW }) },

  async applyZip() {
    if (!this.data.src || this.data.busy) return
    const self = this
    this.setData({ busy: true, tip: '' })
    try {
      await this.loadCanvas()
      const img = await this.image(this.data.src)
      const nw = img.width || this.data.imgW
      const nh = img.height || this.data.imgH
      const outW = Math.max(200, Math.min(Number(this.data.outW) || this.data.imgW, this.data.imgW))
      const outH = Math.max(1, Math.round((outW / nw) * nh))
      this.canvas.width = outW
      this.canvas.height = outH
      this.ctx.clearRect(0, 0, outW, outH)
      this.ctx.drawImage(img, 0, 0, nw, nh, 0, 0, outW, outH)
      wx.canvasToTempFilePath({
        canvas: this.canvas,
        fileType: 'jpg',
        quality: this.data.quality / 100,
        success(r) {
          wx.getFileSystemManager().getFileInfo({
            filePath: r.tempFilePath,
            success(f) {
              self.setData({
                result: r.tempFilePath,
                resultSize: f.size,
                resultSizeText: fmtSize(f.size),
                busy: false,
                tip: outW + '×' + outH + ' · 质量 ' + self.data.quality + '%'
              })
            },
            fail() {
              self.setData({ result: r.tempFilePath, busy: false })
            }
          })
        },
        fail() {
          self.setData({ busy: false, tip: '导出失败，换个小一点的尺寸试试' })
        }
      })
    } catch (e) {
      this.setData({ busy: false, tip: (e && e.message) || '压缩失败' })
    }
  },

  /* ---------------- 通用 ---------------- */
  switchTab(e) {
    const tab = e.currentTarget.dataset.tab
    this.setData({ tab: tab, tip: '' })
    if (!this.data.src) return
    const self = this
    // 只切面板，不自动处理；要改图由用户点对应按钮
    this.loadCanvas().then(function () { return self.redrawSource() }).then(function () {
      return self.preview()
    }).catch(function () {})
  },

  save() {
    const path = this.data.result
    if (!path) return
    wx.saveImageToPhotosAlbum({
      filePath: path,
      success() { wx.showToast({ title: '已保存到相册', icon: 'success' }) },
      fail(err) {
        const msg = (err && err.errMsg) || ''
        if (msg.indexOf('auth') > -1 || msg.indexOf('deny') > -1) {
          wx.showModal({
            title: '需要相册权限',
            content: '去设置里允许「保存到相册」，再点一次保存。',
            confirmText: '去设置',
            success(m) { if (m.confirm) wx.openSetting() }
          })
        } else {
          wx.showToast({ title: '保存失败', icon: 'none' })
        }
      }
    })
  },

  reset() {
    this.ready = false
    this.setData({
      src: '', result: '', srcSizeText: '—', resultSizeText: '—', tip: '',
      customW: '', customH: '', quality: 80, outW: 0, ratioKey: '1:1', bgKey: 'blue', tab: 'bg'
    })
  },

  onShareAppMessage() {
    return { title: '图片编辑器 · 换底色 / 裁剪 / 压缩', path: '/pages/tools/imageEditor/imageEditor' }
  }
})
