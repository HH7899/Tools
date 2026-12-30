// 云函数：videoParse —— 抖音 / 快手 / 小红书 / B站 分享链接解析，取无水印视频直链
// 入参：{ text: '分享文案或链接', api: '可选，自备解析接口模板，含 {url} 占位' }
// 返回：{ ok, platform, title, author, cover, url, via } 或 { ok:false, error }
const https = require('https')
const http = require('http')
const { URL } = require('url')

const UA_M = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1'
const UA_D = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'

function request(url, opts, depth) {
  opts = opts || {}
  depth = depth || 0
  return new Promise(function (resolve, reject) {
    let u
    try { u = new URL(url) } catch (e) { return reject(new Error('链接格式不对')) }
    const lib = u.protocol === 'http:' ? http : https
    const req = lib.request({
      hostname: u.hostname,
      path: u.pathname + u.search,
      method: opts.method || 'GET',
      headers: Object.assign({
        'User-Agent': opts.mobile === false ? UA_D : UA_M,
        'Accept': opts.accept || 'text/html,application/json,*/*',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        'Referer': opts.referer || (u.origin + '/')
      }, opts.headers || {})
    }, function (res) {
      const status = res.statusCode || 0
      const loc = res.headers.location
      if (status >= 300 && status < 400 && loc && depth < 8) {
        let next
        try { next = new URL(loc, url).toString() } catch (e) { return reject(new Error('跳转异常')) }
        return resolve(request(next, Object.assign({}, opts, { method: 'GET' }), depth + 1))
      }
      let data = ''
      res.setEncoding('utf8')
      res.on('data', function (c) { data += c })
      res.on('end', function () { resolve({ status: status, url: url, headers: res.headers, body: data }) })
    })
    req.setTimeout(12000, function () { req.destroy(new Error('请求超时')) })
    req.on('error', reject)
    req.end()
  })
}

function pickUrl(text) {
  const m = String(text || '').match(/https?:\/\/[^\s，。、）)】"'<>]+/)
  return m ? m[0] : ''
}

function platformOf(link) {
  const host = (link.match(/^https?:\/\/([^/]+)/) || [])[1] || ''
  if (/douyin|iesdouyin|amemv/.test(host)) return 'douyin'
  if (/kuaishou|chenzhongtech|gifshow/.test(host)) return 'kuaishou'
  if (/xhslink|xiaohongshu|rednote/.test(host)) return 'xhs'
  if (/b23\.tv|bilibili|acg\.tv|bili2233/.test(host)) return 'bilibili'
  return ''
}

function dec(s) {
  return String(s || '')
    .replace(/\\u002F/gi, '/').replace(/\\\//g, '/')
    .replace(/\\u0026/gi, '&').replace(/&amp;/g, '&')
}

function firstString(v) {
  if (!v) return ''
  if (typeof v === 'string') return v
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) {
      const s = firstString(v[i])
      if (s) return s
    }
    return ''
  }
  if (typeof v === 'object') {
    if (Array.isArray(v.url_list)) return firstString(v.url_list)
    if (v.url) return firstString(v.url)
  }
  return ''
}

function deepFind(obj, key, out, depth) {
  out = out || []
  depth = depth || 0
  if (!obj || depth > 8) return out
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) deepFind(obj[i], key, out, depth + 1)
    return out
  }
  if (typeof obj === 'object') {
    const keys = Object.keys(obj)
    for (let i = 0; i < keys.length; i++) {
      if (keys[i] === key) out.push(obj[keys[i]])
      deepFind(obj[keys[i]], key, out, depth + 1)
    }
  }
  return out
}

function grabJson(html, marker) {
  const i = html.indexOf(marker)
  if (i < 0) return null
  const start = html.indexOf('{', i)
  if (start < 0) return null
  let depth = 0
  let inStr = false
  let esc = false
  for (let p = start; p < html.length; p++) {
    const ch = html[p]
    if (inStr) {
      if (esc) esc = false
      else if (ch === '\\') esc = true
      else if (ch === '"') inStr = false
      continue
    }
    if (ch === '"') inStr = true
    else if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) {
        try { return JSON.parse(html.slice(start, p + 1)) } catch (e) { return null }
      }
    }
  }
  return null
}

function cleanDouyinPlay(url) {
  return String(url || '').replace(/\/playwm\//g, '/play/').replace(/playwm/g, 'play').replace(/&watermark=1/g, '')
}

function rankUrls(list) {
  const seen = {}
  const out = []
  list.forEach(function (u) {
    if (!u) return
    let v = dec(u)
    if (v.indexOf('//') === 0) v = 'https:' + v
    if (!/^https?:\/\//.test(v)) return
    if (seen[v]) return
    seen[v] = 1
    out.push(v)
  })
  return out.sort(function (a, b) {
    const score = function (s) {
      let n = 0
      if (/\.mp4/i.test(s)) n += 4
      if (/watermark|wm=1|logo/i.test(s)) n -= 5
      if (/playwm/.test(s)) n -= 3
      if (/\/play\//.test(s)) n += 2
      return n
    }
    return score(b) - score(a)
  })
}

/* ---------------- 抖音 ---------------- */
async function parseDouyin(link) {
  const resolved = await request(link, { mobile: true })
  const finalUrl = resolved.url || link
  const m = (finalUrl + ' ' + link).match(/(?:video|note|slides)\/(\d{15,})/) ||
            (finalUrl + ' ' + link).match(/[?&](?:aweme_id|item_ids|modal_id)=(\d{15,})/)
  if (!m) throw new Error('没认出抖音作品 ID，请用 App 里的「复制链接」')
  const id = m[1]
  const urls = []
  const images = []
  let title = ''
  let author = ''
  let cover = ''

  let shareBody = ''
  try {
    const r = await request('https://www.iesdouyin.com/share/video/' + id + '/', { mobile: true })
    shareBody = r.body || ''
    const data = grabJson(shareBody, 'window._ROUTER_DATA')
    if (data) {
      const item = (deepFind(data, 'item_list')[0] || [])[0] || {}
      const play = firstString(deepFind(item, 'play_addr')[0])
      if (play) urls.push(cleanDouyinPlay(play))
      cover = firstString(deepFind(item, 'cover')[0]) || firstString(deepFind(item, 'origin_cover')[0])
      title = item.desc || ''
      author = (item.author && item.author.nickname) || ''
      const imgs = item.images || []
      imgs.forEach(function (im) {
        const u = firstString(im.url_list || im.url)
        if (u && images.indexOf(u) < 0) images.push(u)
      })
    }
  } catch (e) {}

  if (!urls.length) {
    try {
      const r = await request('https://www.douyin.com/video/' + id, { mobile: false })
      const pm = r.body.match(/"play_addr":\{[^}]*?"url_list":\["([^"]+)"/)
      if (pm) urls.push(cleanDouyinPlay(pm[1]))
      const dm = r.body.match(/"desc":"([^"]{2,120})"/)
      if (dm && !title) title = dm[1]
    } catch (e) {}
  }

  if (!urls.length && images.length) {
    return { platform: 'douyin', url: '', images: images.slice(0, 18), title: title, author: author, cover: cover }
  }
  if (!urls.length) {
    if (/作品.*?(删除|不存在|不可|私密)|该作品/.test(shareBody)) throw new Error('作品已删除或不公开，换一个链接试试')
    throw new Error('抖音解析被风控拦截，可在上方填一个自己的解析接口再试')
  }
  return { platform: 'douyin', url: urls[0], images: images.slice(0, 18), title: title, author: author, cover: cover }
}

/* ---------------- 快手 ---------------- */
async function parseKuaishou(link) {
  const resolved = await request(link, { mobile: true })
  const finalUrl = resolved.url || link
  const m = (finalUrl + ' ' + link).match(/(?:short-video|photo|fw\/photo|video)\/([A-Za-z0-9_-]{6,})/)
  const id = m ? m[1] : ''
  const pages = [resolved.body || '']
  if (id) {
    try { pages.push((await request('https://www.kuaishou.com/short-video/' + id, { mobile: false })).body) } catch (e) {}
    try { pages.push((await request('https://v.m.chenzhongtech.com/fw/photo/' + id, { mobile: true })).body) } catch (e) {}
    try { pages.push((await request('https://m.gifshow.com/fw/photo/' + id, { mobile: true })).body) } catch (e) {}
  }
  const urls = []
  let title = ''
  let author = ''
  let cover = ''
  pages.forEach(function (html) {
    if (!html) return
    const pats = [/"srcNoMark":"([^"]+)"/, /"photoUrl":"([^"]+)"/, /"playUrl":"([^"]+)"/,
                  /"mainMvUrls":\[\{"url":"([^"]+)"/, /"url":"(https?:[^"]+?\.mp4[^"]*)"/]
    pats.forEach(function (p) {
      const mm = html.match(p)
      if (mm) urls.push(mm[1])
    })
    if (!title) {
      const t = html.match(/"caption":"([^"]{2,120})"/)
      if (t) title = dec(t[1])
    }
    if (!author) {
      const a = html.match(/"userName":"([^"]{1,40})"/) || html.match(/"name":"([^"]{1,40})"/)
      if (a) author = dec(a[1])
    }
    if (!cover) {
      const c = html.match(/"coverUrl":"([^"]+)"/) || html.match(/"poster":"([^"]+)"/)
      if (c) cover = dec(c[1])
    }
  })
  const list = rankUrls(urls)
  if (!list.length) throw new Error('快手解析失败，作品可能已删，或需要自己的解析接口')
  return { platform: 'kuaishou', url: list[0], title: title, author: author, cover: cover }
}

/* ---------------- 小红书 ---------------- */
async function parseXhs(link) {
  const resolved = await request(link, { mobile: true })
  const finalUrl = resolved.url || link
  const noteM = (finalUrl + ' ' + link).match(/\/(?:explore|discovery\/item)\/([0-9a-f]{20,})/)
  const tokenM = finalUrl.match(/xsec_token=([^&]+)/)
  const noteId = noteM ? noteM[1] : ''
  if (!noteId) throw new Error('没认出小红书笔记 ID，请用 App 里的「复制链接」')

  const urls = []
  const images = []
  let title = ''
  let author = ''
  let cover = ''

  const pages = [resolved.body || '']
  const pageUrl = 'https://www.xiaohongshu.com/explore/' + noteId +
    (tokenM ? '?xsec_token=' + tokenM[1] + '&xsec_source=pc_share' : '')
  try { pages.push((await request(pageUrl, { mobile: true })).body) } catch (e) {}

  pages.forEach(function (html) {
    if (!html) return
    const data = grabJson(html, 'window.__INITIAL_STATE__')
    if (data) {
      const notes = deepFind(data, 'noteDetailMap')
      const map = (notes[0] || {})[noteId] || {}
      const note = map.note || {}
      const video = note.video || {}
      const media = (video.media && video.media.stream) || video.consumer || {}
      const h264 = (media.h264 && media.h264[0]) || (media.h265 && media.h265[0]) || {}
      const u = h264.masterUrl || firstString(h264.backupUrls)
      if (u) urls.push(u)
      title = note.title || note.desc || title
      author = (note.user && note.user.nickname) || author
      const imgs = note.imageList || []
      for (let k = 0; k < imgs.length; k++) {
        const iu = imgs[k].urlDefault || imgs[k].url || imgs[k].traceId || ''
        if (iu && images.indexOf(iu) < 0) images.push(iu)
      }
      cover = imgs[0] ? (imgs[0].urlDefault || imgs[0].url) : cover
    }
    const mm = html.match(/"masterUrl":"([^"]+)"/)
    if (mm) urls.push(mm[1])
    const bu = html.match(/"backupUrls":\["([^"]+)"/)
    if (bu) urls.push(bu[1])
  })

  if (!title) {
    for (let i = 0; i < pages.length; i++) {
      const tm = (pages[i] || '').match(/<title>([^<]{2,80})<\/title>/)
      if (tm && tm[1].indexOf('小红书') < 0) { title = tm[1]; break }
    }
  }
  const list = rankUrls(urls)
  if (!list.length) {
    // 图文笔记：只给图集，不给视频
    if (images.length) {
      return { platform: 'xhs', url: '', images: images.slice(0, 18), title: title, author: author, cover: cover }
    }
    throw new Error('小红书解析失败，链接可能已过期，可换自己的接口')
  }
  return { platform: 'xhs', url: list[0], images: images.slice(0, 18), title: title, author: author, cover: cover }
}

/* ---------------- B 站 ---------------- */
async function parseBilibili(link) {
  const resolved = await request(link, { mobile: false, referer: 'https://www.bilibili.com/' })
  const finalUrl = resolved.url || link
  const bv = (finalUrl + ' ' + link).match(/(BV[0-9A-Za-z]{10})/)
  const av = (finalUrl + ' ' + link).match(/\/av(\d+)/)
  if (!bv && !av) throw new Error('没认出 B 站视频号')
  const key = bv ? 'bvid=' + bv[1] : 'aid=' + av[1]

  const headers = {
    'Referer': 'https://www.bilibili.com/',
    'Accept': 'application/json, text/plain, */*',
    'Cookie': 'buvid3=' + Date.now() + 'infoc; b_nut=' + Date.now()
  }
  const view = await request('https://api.bilibili.com/x/web-interface/view?' + key, { mobile: false, headers: headers })
  let info
  try { info = JSON.parse(view.body) } catch (e) { throw new Error('B 站接口被拦截（412），稍后再试') }
  if (!info || info.code !== 0) throw new Error((info && info.message) || 'B 站解析失败')

  const cid = info.data.cid
  const play = await request(
    'https://api.bilibili.com/x/player/playurl?' + key + '&cid=' + cid + '&qn=64&fnval=1&platform=html5',
    { mobile: false, headers: headers })
  let pj
  try { pj = JSON.parse(play.body) } catch (e) { pj = null }
  const durl = pj && pj.data && pj.data.durl && pj.data.durl[0]
  if (!durl || !durl.url) throw new Error('B 站没有返回可播地址（可能需登录或大会员）')
  return {
    platform: 'bilibili',
    url: dec(durl.url),
    backup: rankUrls(durl.backup_url || []),
    title: info.data.title || '',
    author: (info.data.owner && info.data.owner.name) || '',
    cover: dec(info.data.pic || '')
  }
}

/* ---------------- 自备接口 ---------------- */
async function parseByApi(link, api) {
  const url = String(api).replace(/\{url\}/g, encodeURIComponent(link)).replace(/\{raw\}/g, link)
  const r = await request(url, { accept: 'application/json,text/plain,*/*' })
  const body = r.body || ''
  const urls = []
  let title = ''
  let cover = ''
  try {
    const j = JSON.parse(body)
    deepFind(j, 'url').forEach(function (v) { urls.push(firstString(v)) })
    deepFind(j, 'play').forEach(function (v) { urls.push(firstString(v)) })
    deepFind(j, 'video').forEach(function (v) { urls.push(firstString(v)) })
    const t = deepFind(j, 'title')[0] || deepFind(j, 'desc')[0]
    title = typeof t === 'string' ? t : ''
    cover = firstString(deepFind(j, 'cover')[0] || deepFind(j, 'pic')[0] || '')
  } catch (e) {
    const hits = body.match(/https?:\/\/[^"'\\\s]+?\.mp4[^"'\\\s]*/g) || []
    hits.forEach(function (u) { urls.push(u) })
  }
  const list = rankUrls(urls)
  if (!list.length) throw new Error('接口返回里没找到 mp4 直链')
  return { platform: platformOf(link) || 'custom', url: list[0], title: title, author: '', cover: cover, via: 'api' }
}


// ---------------------------------------------------------------- 转存到云存储（给「保存相册」用）
// 小程序 wx.downloadFile 要求域名在 downloadFile 合法域名里，抖音 / 快手 / B 站的 CDN 都不会配，
// 真机会直接 fail（开发者工具勾了「不校验域名」才看起来正常）。这里由云函数把视频下回来，
// 存进云存储，前端用 wx.cloud.downloadFile 取文件——云存储域名天然放行。
const MAX_BYTES = 60 * 1024 * 1024

function fetchBinary(url, depth) {
  depth = depth || 0
  return new Promise(function (resolve, reject) {
    let u
    try { u = new URL(url) } catch (e) { return reject(new Error('地址格式不对')) }
    const lib = u.protocol === 'http:' ? http : https
    const req = lib.request({
      hostname: u.hostname,
      path: u.pathname + u.search,
      method: 'GET',
      headers: {
        'User-Agent': UA_M,
        'Accept': '*/*',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        'Referer': 'https://www.douyin.com/'
      }
    }, function (res) {
      const status = res.statusCode || 0
      const loc = res.headers.location
      if (status >= 300 && status < 400 && loc && depth < 8) {
        let next
        try { next = new URL(loc, url).toString() } catch (e) { return reject(new Error('跳转异常')) }
        res.resume()
        return resolve(fetchBinary(next, depth + 1))
      }
      if (status !== 200 && status !== 206) {
        res.resume()
        return reject(new Error('下载失败 HTTP ' + status))
      }
      const type = String(res.headers['content-type'] || '')
      if (/mpegurl/i.test(type)) {
        res.resume()
        return reject(new Error('HLS'))
      }
      const total = parseInt(res.headers['content-length'] || '0', 10)
      if (total > MAX_BYTES) {
        res.resume()
        return reject(new Error('文件超过 60MB，先复制直链用浏览器打开'))
      }
      const chunks = []
      let size = 0
      res.on('data', function (c) {
        size += c.length
        if (size > MAX_BYTES) {
          req.destroy(new Error('文件超过 60MB，先复制直链用浏览器打开'))
          return
        }
        chunks.push(c)
      })
      res.on('end', function () {
        if (!size) return reject(new Error('下载到空文件'))
        resolve({ buffer: Buffer.concat(chunks), size: size, contentType: type })
      })
    })
    req.setTimeout(40000, function () { req.destroy(new Error('下载超时，先复制直链用浏览器打开')) })
    req.on('error', reject)
    req.end()
  })
}

async function saveToCloud(url) {
  if (/\.m3u8(\?|$)/i.test(url)) throw new Error('HLS')
  const file = await fetchBinary(url)
  // 这台运行时（node16 早期小版本）没有挂 WritableStream 全局，@cloudbase/manager-node 加载时会直接抛
  // ReferenceError，这里先补上 web streams 的全局，再 require SDK。
  try {
    const web = require('stream/web')
    if (typeof WritableStream === 'undefined') global.WritableStream = web.WritableStream
    if (typeof ReadableStream === 'undefined') global.ReadableStream = web.ReadableStream
    if (typeof TransformStream === 'undefined') global.TransformStream = web.TransformStream
  } catch (e) {}
  const cloud = require('wx-server-sdk')
  cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
  const fs = require('fs')
  const tmp = '/tmp/vp-' + Date.now() + '.mp4'
  fs.writeFileSync(tmp, file.buffer)
  const cloudPath = 'videoParse/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.mp4'
  let up
  try {
    up = await cloud.uploadFile({ cloudPath: cloudPath, fileContent: fs.createReadStream(tmp) })
  } catch (e1) {
    try {
      up = await cloud.uploadFile({ cloudPath: cloudPath, fileContent: fs.readFileSync(tmp) })
    } catch (e2) {
      const sdk = (function () { try { return require('wx-server-sdk/package.json').version } catch (x) { return '?' } })()
      throw new Error((e2.message || e1.message) + ' [' + process.version + ' sdk ' + sdk + ']')
    }
  } finally {
    try { fs.unlinkSync(tmp) } catch (e) {}
  }
  return { ok: true, fileID: up.fileID, size: file.size }
}

exports.main = async function (event) {
  if (event && event.action === 'save') {
    const target = (event.url || '').trim()
    if (!target) return { ok: false, error: '没有可保存的地址' }
    try {
      return await saveToCloud(target)
    } catch (e) {
      const msg = e.message || '转存失败'
      if (msg === 'HLS') return { ok: false, hls: true, error: '这是 HLS 流，先复制直链用浏览器打开' }
      return { ok: false, error: '转存失败：' + msg }
    }
  }
  const text = (event && (event.text || event.url)) || ''
  const api = (event && event.api) || ''
  const link = pickUrl(text)
  if (!link) return { ok: false, error: '没找到链接，把整段分享文案粘进来就行' }
  const platform = platformOf(link)
  if (!platform) return { ok: false, error: '只支持抖音、快手、小红书、B站' }

  if (api) {
    try {
      const r = await parseByApi(link, api)
      return Object.assign({ ok: true }, r)
    } catch (e) {
      // 接口失败就继续走内置
    }
  }

  try {
    let r
    if (platform === 'douyin') r = await parseDouyin(link)
    else if (platform === 'kuaishou') r = await parseKuaishou(link)
    else if (platform === 'xhs') r = await parseXhs(link)
    else r = await parseBilibili(link)
    r.via = 'builtin'
    r.ok = true
    return r
  } catch (e) {
    return { ok: false, error: e.message || '解析失败', platform: platform }
  }
}
