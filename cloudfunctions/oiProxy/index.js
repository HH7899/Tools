// 云函数：oiProxy —— oi 后端中转代理（零依赖，不连数据库/云存储）
// --------------------------------------------------------
// 小程序不直连原后端（WAF 滑块 + 域名白名单限制），统一经本函数转发：
//   action: categories | tools | url | proxy
//     categories  GET  /v2/api/categories
//     tools       GET  /v2/api/tools/categories
//     url         POST /v2/api/url   { category, count }
//     proxy       通用 { path, method, body }
// 入参 cred（真机/浏览器滑过滑块后回填，本地缓存随请求带入，本函数不持久化）：
//   { cookie, uAsig, uAtoken, uAref, ua }
//
// 注意：WAF 会话凭证由真实环境（真机 WebView/浏览器）签发，云函数离线无法伪造；
// 本函数只负责带上会话凭证转发，并识别挑战页 / 业务 403，不绕过原生 body 加密。
const https = require('https')
const http = require('http')
const { URL } = require('url')

const HOSTS = ['ak-0001.yyywu.com', 'ikun.ikin6.qzz.io']
const DEFAULT_UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'

function isPrivateHost(host) {
  if (!host) return true
  if (host === 'localhost' || host === '::1') return true
  if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host)) return true
  if (/^169\.254\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true
  return false
}

// 命中滑块挑战特征即视为被 WAF 拦
function isCaptcha(body) {
  return /aliyunCaptcha|CF_APP_WAF|renderData|19x5u7lo|denied by http_security_level_rule|请按住滑块/i.test(String(body || ''))
}

function buildUrl(host, path, cred) {
  let base = 'https://' + host + path
  const q = []
  if (cred && cred.uAtoken) q.push('u_atoken=' + encodeURIComponent(cred.uAtoken))
  if (cred && cred.uAsig) q.push('u_asig=' + encodeURIComponent(cred.uAsig))
  if (cred && cred.uAref) q.push('u_aref=' + encodeURIComponent(cred.uAref))
  if (q.length) base += (path.indexOf('?') >= 0 ? '&' : '?') + q.join('&')
  return base
}

function forward(host, method, path, bodyObj, cred) {
  return new Promise(function (resolve) {
    const raw = buildUrl(host, path, cred)
    let u
    try { u = new URL(raw) } catch (e) { return resolve({ ok: false, error: '地址不合法' }) }
    if (isPrivateHost(u.hostname)) return resolve({ ok: false, error: '不允许内网地址' })

    const lib = u.protocol === 'http:' ? http : https
    const headers = {
      'User-Agent': (cred && cred.ua) || DEFAULT_UA,
      'Accept': 'application/json,text/plain,*/*',
      'Accept-Language': 'zh-CN,zh;q=0.9',
      'Referer': 'https://' + host + '/'
    }
    if (cred && cred.cookie) headers['Cookie'] = cred.cookie

    let payload = null
    if (bodyObj && Object.keys(bodyObj).length) {
      // 原版 POST 表单重放：把 NC 凭证并入表单字段
      const form = Object.assign({}, bodyObj)
      if (cred && cred.uAsig) form.u_asig = cred.uAsig
      if (cred && cred.uAtoken) form.u_atoken = cred.uAtoken
      if (cred && cred.uAref) form.u_aref = cred.uAref
      payload = JSON.stringify(form)
      headers['Content-Type'] = 'application/json'
    }

    const req = lib.request({
      hostname: u.hostname,
      port: u.port || undefined,
      path: u.pathname + u.search,
      method: method,
      headers: headers,
      timeout: 12000
    }, function (res) {
      const loc = res.headers.location
      if (res.statusCode >= 300 && res.statusCode < 400 && loc) {
        res.resume()
        return resolve(forward(host, 'GET', loc, null, cred))
      }
      let data = ''
      res.setEncoding('utf8')
      res.on('data', function (c) { data += c })
      res.on('end', function () {
        if (isCaptcha(data)) {
          return resolve({ ok: false, waf: true, status: res.statusCode, error: 'WAF 滑块挑战，会话凭证已失效，请重新在真机滑一次回填' })
        }
        let json = null
        try { json = JSON.parse(data) } catch (e) { json = null }
        resolve({
          ok: res.statusCode >= 200 && res.statusCode < 300,
          status: res.statusCode,
          json: json,
          text: json ? '' : data.slice(0, 300),
          waf: false
        })
      })
    })
    req.on('timeout', function () { req.destroy(); resolve({ ok: false, error: '请求超时' }) })
    req.on('error', function (e) { resolve({ ok: false, error: (e && e.message) || '请求失败' }) })
    if (payload) req.write(payload)
    req.end()
  })
}

async function tryHosts(method, path, bodyObj, cred) {
  let last = null
  for (let i = 0; i < HOSTS.length; i++) {
    const r = await forward(HOSTS[i], method, path, bodyObj, cred)
    last = r
    // 业务可达（非 WAF）就返回；被挑战才换备用主机
    if (!r.waf) return r
  }
  return last || { ok: false, error: '所有主机均不可达' }
}

exports.main = async function (event) {
  const p = event || {}
  const action = p.action || 'categories'
  const cred = p.cred || null
  try {
    if (action === 'categories') {
      return await tryHosts('GET', '/v2/api/categories', null, cred)
    }
    if (action === 'tools') {
      return await tryHosts('GET', '/v2/api/tools/categories', null, cred)
    }
    if (action === 'url') {
      const body = { category: Number(p.category || 999), count: Number(p.count || 20) }
      const r = await tryHosts('POST', '/v2/api/url', body, cred)
      // 业务 403：多为原生 body 加密未被认可，如实透传，前端不要再当 WAF 重试
      if (r.status === 403) r.error = '后端返回 403（原生加密信封未被认可），中转无法解密该接口'
      return r
    }
    if (action === 'proxy') {
      return await tryHosts(p.method || 'GET', p.path || '/', p.body || null, cred)
    }
    return { ok: false, error: '未知操作：' + action }
  } catch (e) {
    return { ok: false, error: (e && e.message) || '中转异常' }
  }
}
