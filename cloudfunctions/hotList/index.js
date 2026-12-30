// 云函数：hotList —— 实时热点热搜榜（服务端抓取，绕开小程序域名白名单）
// 入参：{}
// 返回：{ ok, source, list: [{ rank, title, url, tag, isTop }] } 或 { ok:false, error }
const https = require('https')
const http = require('http')
const { URL } = require('url')

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1'

function get(url, depth) {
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
        'User-Agent': UA,
        'Accept': 'application/json,text/plain,*/*',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        'Referer': 'https://top.baidu.com/'
      }
    }, function (res) {
      const status = res.statusCode || 0
      const loc = res.headers.location
      if (status >= 300 && status < 400 && loc && depth < 6) {
        let next
        try { next = new URL(loc, url).toString() } catch (e) { return reject(new Error('跳转异常')) }
        res.resume()
        return resolve(get(next, depth + 1))
      }
      let data = ''
      res.setEncoding('utf8')
      res.on('data', function (c) { data += c })
      res.on('end', function () { resolve({ status: status, body: data }) })
    })
    req.setTimeout(12000, function () { req.destroy(new Error('请求超时')) })
    req.on('error', reject)
    req.end()
  })
}

function parseBaidu(body) {
  let d
  try { d = JSON.parse(body) } catch (e) { return [] }
  const cards = (d.data && d.data.cards) || []
  const node = (cards[0] && cards[0].content && cards[0].content[0]) || {}
  const content = node.content || []
  const list = []
  content.forEach(function (x) {
    if (!x || !x.word) return
    list.push({
      rank: Number(x.index) || list.length + 1,
      title: String(x.word),
      url: String(x.url || ''),
      tag: String(x.hotTag || ''),
      isTop: !!x.isTop
    })
  })
  return list
}

exports.main = async function () {
  try {
    const r = await get('https://top.baidu.com/api/board?platform=wise&tab=realtime')
    if (r.status !== 200) return { ok: false, error: '热点源 HTTP ' + r.status }
    const list = parseBaidu(r.body)
    if (!list.length) return { ok: false, error: '榜单为空，稍后再试' }
    return { ok: true, source: '百度热搜', list: list.slice(0, 30) }
  } catch (e) {
    return { ok: false, error: e.message || '热点拉取失败' }
  }
}
