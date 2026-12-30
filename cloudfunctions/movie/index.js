// 云函数：movie —— DBXYS 站内影视搜索/详情/选集解析
// 入参 action：list | search | detail | play
//   list   { tid, page, by }      分类/最新列表
//   search { wd }                 关键字搜索
//   detail { id }                 详情（简介 + 剧集）
//   play   { id, sid, nid }       取该集播放直链（m3u8）
// 返回 { ok, ... } 或 { ok:false, error }
const https = require('https')
const http = require('http')
const { URL } = require('url')

const HOST = 'dbxys.cc'
const BASE = 'https://' + HOST
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'

function req(url, opts, depth) {
  opts = opts || {}
  depth = depth || 0
  return new Promise(function (resolve, reject) {
    let u
    try { u = new URL(url) } catch (e) { return reject(new Error('链接格式不对')) }
    const lib = u.protocol === 'http:' ? http : https
    const r = lib.request({
      hostname: u.hostname,
      path: u.pathname + u.search,
      method: opts.method || 'GET',
      timeout: 15000,
      headers: Object.assign({
        'User-Agent': UA,
        'Accept': 'text/html,application/json,*/*',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        'Referer': BASE + '/'
      }, opts.headers || {})
    }, function (res) {
      const status = res.statusCode || 0
      const loc = res.headers.location
      if (status >= 300 && status < 400 && loc && depth < 6) {
        let next
        try { next = new URL(loc, url).toString() } catch (e) { return reject(new Error('跳转异常')) }
        return resolve(req(next, Object.assign({}, opts, { method: 'GET' }), depth + 1))
      }
      let data = ''
      res.setEncoding('utf8')
      res.on('data', function (c) { data += c })
      res.on('end', function () { resolve({ status: status, body: data, headers: res.headers }) })
    })
    r.on('timeout', function () { r.destroy(new Error('请求超时')) })
    r.on('error', reject)
    r.end()
  })
}

function unesc(s) {
  return String(s || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

function pickItem(v) {
  return {
    id: String(v.vod_id || ''),
    name: unesc(v.vod_name),
    pic: v.vod_pic || v.vod_pic_thumb || '',
    year: v.vod_year || '',
    area: v.vod_area || '',
    cls: v.vod_class || '',
    remarks: v.vod_remarks || '',
    actor: unesc(v.vod_actor || '').slice(0, 60)
  }
}

async function getJson(url) {
  const r = await req(url)
  try { return JSON.parse(r.body) } catch (e) { throw new Error('接口返回异常') }
}

async function actionList(p) {
  const tid = String(p.tid || '').replace(/[^0-9]/g, '')
  const page = Math.max(1, parseInt(p.page || 1, 10) || 1)
  const by = p.by === 'hits' ? 'hits' : 'time'
  const url = BASE + '/index.php/ajax/data?mid=1&tid=' + tid + '&limit=18&page=' + page + '&by=' + by
  const j = await getJson(url)
  const list = (j.list || []).map(pickItem).filter(function (x) { return x.id })
  return { ok: true, list: list, total: j.total || 0, page: page }
}

async function actionSearch(p) {
  const wd = String(p.wd || '').trim()
  if (!wd) return { ok: false, error: '请输入片名' }
  const url = BASE + '/index.php/ajax/suggest?mid=1&wd=' + encodeURIComponent(wd)
  const j = await getJson(url)
  const list = (j.list || []).map(function (x) {
    return { id: String(x.id), name: unesc(x.name), pic: x.pic || '', year: '', area: '', cls: '', remarks: '', actor: '' }
  }).filter(function (x) { return x.id })
  return { ok: true, list: list, total: j.total || list.length }
}

async function actionDetail(p) {
  const id = String(p.id || '').replace(/[^0-9]/g, '')
  if (!id) return { ok: false, error: '缺少影片编号' }
  const r = await req(BASE + '/voddetail/' + id + '.html')
  const h = r.body || ''
  if (r.status !== 200 || h.length < 500) return { ok: false, error: '影片页打不开，稍后再试' }

  const nameM = h.match(/<h1[^>]*>([\s\S]{0,80}?)<\/h1>/) || h.match(/<title>([\s\S]{0,80}?)<\/title>/)
  const name = unesc(nameM ? nameM[1] : '').replace(/\s*[-_|].*$/, '')
  const picM = h.match(/data-tv-cover-original="([^"]+)"/) || h.match(/<meta property="og:image" content="([^"]+)"/) || h.match(/data-original="([^"]+)"/)
  let pic = picM ? picM[1] : ''
  if (pic.indexOf('//') === 0) pic = 'https:' + pic
  const descM = h.match(/data-tv-expand-body>([\s\S]*?)<\/div>/) || h.match(/<meta name="description" content="([^"]*)"/)
  const desc = unesc(descM ? descM[1] : '').slice(0, 400)

  // 剧集：/vodplay/{id}-{sid}-{nid}.html，按线路(sid)分组
  const lines = {}
  const order = []
  const seen = {}
  const re = /href="\/vodplay\/\d+-(\d+)-(\d+)\.html"[^>]*>([\s\S]{0,40}?)</g
  let m
  while ((m = re.exec(h))) {
    const sid = parseInt(m[1], 10)
    const nid = parseInt(m[2], 10)
    const key = sid + '-' + nid
    if (seen[key]) continue
    seen[key] = 1
    if (!lines[sid]) { lines[sid] = []; order.push(sid) }
    lines[sid].push({ sid: sid, nid: nid, name: unesc(m[3]) || ('第' + m[2] + '集') })
  }
  const routes = order.map(function (sid) {
    return { sid: sid, eps: lines[sid] }
  })
  const eps = routes.length ? routes[0].eps : []
  return {
    ok: true,
    id: id,
    name: name,
    pic: pic,
    desc: desc,
    eps: eps,
    routes: routes,
    playUrl: BASE + '/vodplay/' + id + '-1-1.html'
  }
}

async function actionPlay(p) {
  const id = String(p.id || '').replace(/[^0-9]/g, '')
  const sid = parseInt(p.sid || 1, 10) || 1
  const nid = parseInt(p.nid || 1, 10) || 1
  if (!id) return { ok: false, error: '缺少影片编号' }
  const pageUrl = BASE + '/vodplay/' + id + '-' + sid + '-' + nid + '.html'
  const r = await req(pageUrl)
  const h = r.body || ''
  const i = h.indexOf('player_aaaa=')
  if (i < 0) return { ok: false, error: '这一集暂时没有片源' }
  const tail = h.slice(i + 'player_aaaa='.length)
  const end = tail.indexOf('</script>')
  let cfg
  try { cfg = JSON.parse(tail.slice(0, end).replace(/;\s*$/, '')) } catch (e) { return { ok: false, error: '片源解析失败' } }
  let url = String(cfg.url || '')
  let m3u8 = ''

  if (/^https?:\/\//.test(url)) {
    m3u8 = url
  } else {
    // 站点把播放地址加密了，交给它自己的解密接口换出真实链接
    const dec = await req(BASE + '/index.php/label/tvideovr2.html?url=' + encodeURIComponent(url), {
      headers: { 'Referer': pageUrl }
    })
    const body = dec.body || ''
    const pp = body.match(/window\.__PP\s*=\s*(\{[\s\S]*?\});/)
    if (pp) {
      try {
        const cfg2 = JSON.parse(pp[1])
        if (cfg2 && cfg2.urls) m3u8 = String(cfg2.urls)
      } catch (e) { /* 落到正则兜底 */ }
    }
    if (!m3u8) {
      const found = body.match(/https?:\/\/[^"'\s<>\\]+?\.(?:m3u8|mp4)[^"'\s<>\\]*/)
      if (found) m3u8 = found[0]
    }
  }
  if (!m3u8) return { ok: false, error: '没取到播放直链，换一集或稍后再试' }
  return { ok: true, id: id, sid: sid, nid: nid, m3u8: m3u8, from: cfg.from || '', page: pageUrl }
}

exports.main = async function (event) {
  const p = event || {}
  const action = p.action || 'list'
  try {
    if (action === 'list') return await actionList(p)
    if (action === 'search') return await actionSearch(p)
    if (action === 'detail') return await actionDetail(p)
    if (action === 'play') return await actionPlay(p)
    return { ok: false, error: '未知操作' }
  } catch (e) {
    return { ok: false, error: (e && e.message) || '网络异常' }
  }
}
