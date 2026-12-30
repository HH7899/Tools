// 云函数：wallpaper —— 壁纸列表中转（服务端拉取必应 / Picsum，归一化后返回前端）
// 入参：{ tab: 'yanxuan' | 'acg' | 'scenery' | '4k' | '8k', page: 0 }
// 返回：{ ok, list: [{ id, kind, thumb, full, title, sub, day }] } 或 { ok:false, error }
// 说明：后端原版 wallpaper/categories、wallpaper/list 被 WAF + 原生加密信封拦截，
// 云端取不到明文；这里按原版顶栏分类名（严选/二次元/风景/4K/8K）做骨架，内容由公开图源分流。
const https = require('https')
const http = require('http')
const { URL } = require('url')

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1'

// 分类 → 图源 / 尺寸策略。offset 让不同分类错开 Picsum 分页，减少首屏重复。
const CAT = {
  yanxuan: { src: 'bing', pageOffset: 0 },
  acg:     { src: 'picsum', mode: 'portrait', pageOffset: 0 },
  scenery: { src: 'picsum', mode: 'landscape', pageOffset: 12 },
  '4k':    { src: 'picsum', mode: 'hd', pageOffset: 24 },
  '8k':    { src: 'picsum', mode: 'orig', pageOffset: 36 }
}

function get(target, depth) {
  depth = depth || 0
  return new Promise(function (resolve, reject) {
    let u
    try { u = new URL(target) } catch (e) { return reject(new Error('地址格式不对')) }
    const lib = u.protocol === 'http:' ? http : https
    const req = lib.request({
      hostname: u.hostname,
      path: u.pathname + u.search,
      method: 'GET',
      headers: { 'User-Agent': UA, 'Accept': 'application/json,*/*', 'Referer': 'https://www.bing.com/' }
    }, function (res) {
      const loc = res.headers.location
      if (res.statusCode >= 300 && res.statusCode < 400 && loc && depth < 6) {
        let next
        try { next = new URL(loc, target).toString() } catch (e) { return reject(new Error('跳转异常')) }
        res.resume()
        return resolve(get(next, depth + 1))
      }
      let body = ''
      res.setEncoding('utf8')
      res.on('data', function (c) { body += c })
      res.on('end', function () { resolve({ status: res.statusCode, body: body }) })
    })
    req.setTimeout(12000, function () { req.destroy(new Error('请求超时')) })
    req.on('error', reject)
    req.end()
  })
}

// Picsum 不同模式的缩略/大图尺寸
function picsumSize(mode) {
  switch (mode) {
    case 'portrait': return { tw: 720, th: 1280, fw: 1080, fh: 1920 }
    case 'landscape': return { tw: 900, th: 600, fw: 1600, fh: 1000 }
    case 'hd': return { tw: 960, th: 540, fw: 3840, fh: 2160 }
    case 'orig': return { tw: 720, th: 1280, orig: true }
    default: return { tw: 720, th: 1280, fw: 1080, fh: 1920 }
  }
}

exports.main = async function (event) {
  const tab = (event && event.tab) || 'yanxuan'
  const page = Number((event && event.page) || 0)
  const cat = CAT[tab] || CAT.yanxuan

  try {
    if (cat.src === 'bing') {
      const r = await get('https://www.bing.com/HPImageArchive.aspx?format=js&idx=' + (page * 8) + '&n=8&mkt=zh-CN')
      if (r.status !== 200) return { ok: false, error: '必应 HTTP ' + r.status }
      let d
      try { d = JSON.parse(r.body) } catch (e) { return { ok: false, error: '必应返回解析失败' } }
      const imgs = (d.images || []).map(function (it) {
        const full = 'https://www.bing.com' + it.url
        return {
          id: 'bing-' + it.hsh,
          kind: 'image',
          thumb: full,
          full: full,
          title: it.title || '必应每日壁纸',
          sub: it.copyright || '',
          day: it.startdate || ''
        }
      })
      return { ok: true, list: imgs }
    }

    const size = picsumSize(cat.mode)
    const p = page + cat.pageOffset
    const r = await get('https://picsum.photos/v2/list?page=' + (p + 1) + '&limit=24')
    if (r.status !== 200) return { ok: false, error: 'Picsum HTTP ' + r.status }
    let arr
    try { arr = JSON.parse(r.body) } catch (e) { return { ok: false, error: 'Picsum 返回解析失败' } }
    const list = (arr || []).map(function (it) {
      const thumb = 'https://picsum.photos/id/' + it.id + '/' + size.tw + '/' + size.th
      const full = size.orig
        ? (it.download_url || thumb)
        : 'https://picsum.photos/id/' + it.id + '/' + size.fw + '/' + size.fh
      return {
        id: 'pic-' + it.id,
        kind: 'image',
        thumb: thumb,
        full: full,
        title: '随机壁纸 · ' + it.id,
        sub: it.author || '',
        day: ''
      }
    })
    return { ok: true, list: list }
  } catch (e) {
    return { ok: false, error: e.message || '取图失败' }
  }
}
