/**
 * mailbox —— 临时邮箱云函数（Guerrilla Mail 中转）
 * --------------------------------------------------------
 * 小程序端只调 wx.cloud.callFunction，不直连第三方域名，无需备案/自有域名。
 * 动作：
 *   new    { name? }            新建地址（可带自定义前缀）
 *   inbox  { sid }              拉收件箱
 *   detail { sid, id }          读单封正文
 *   forget { sid }              销毁地址
 */
const https = require('https')

const HOST = 'api.guerrillamail.com'
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
const TTL = 3600 * 1000

function once(params) {
  return new Promise(function (resolve, reject) {
    const qs = Object.keys(params)
      .filter(function (k) { return params[k] !== undefined && params[k] !== null })
      .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]) })
      .join('&')
    const req = https.request({
      host: HOST,
      path: '/ajax.php?' + qs,
      method: 'GET',
      timeout: 9000,
      headers: { 'User-Agent': UA, Accept: 'application/json' }
    }, function (res) {
      let buf = ''
      res.setEncoding('utf8')
      res.on('data', function (c) { buf += c })
      res.on('end', function () {
        if (res.statusCode !== 200) return reject(new Error('mail ' + res.statusCode))
        try { resolve(JSON.parse(buf)) } catch (e) { reject(new Error('mail bad json')) }
      })
    })
    req.on('timeout', function () { req.destroy(new Error('mail timeout')) })
    req.on('error', reject)
    req.end()
  })
}

/* 机房出口偶尔抖一下，单次重试一次 */
function api(params) {
  return once(params).catch(function () {
    return new Promise(function (r) { setTimeout(r, 300) }).then(function () { return once(params) })
  })
}

function strip(html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function fromOf(str) {
  const t = String(str || '').trim()
  const m = /^(.*?)<([^>]+)>/.exec(t)
  if (m) return { name: m[1].replace(/"/g, '').trim(), address: m[2].trim() }
  return { name: '', address: t }
}

async function createAddress(name) {
  const base = await api({ f: 'get_email_address', lang: 'en', agent: UA, site: 'guerrillamail.com' })
  let sid = base && base.sid_token
  if (!sid) throw new Error('取地址失败')
  let addr = base.email_addr
  if (name) {
    const n = String(name).toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 20)
    if (n) {
      const r = await api({ f: 'set_email_user', email_user: n, sid_token: sid, lang: 'en' })
      if (r && r.email_addr) addr = r.email_addr
    }
  }
  const ts = Number(base.email_timestamp || Math.floor(Date.now() / 1000))
  return { sid: sid, address: addr, expireAt: ts * 1000 + TTL }
}

async function inbox(sid) {
  const r = await api({ f: 'check_email', seq: 0, sid_token: sid })
  const list = (r && r.list) || []
  return {
    address: (r && r.email) || '',
    count: Math.max(Number((r && r.count) || 0), list.length),
    list: list.map(function (m) {
      const f = fromOf(m.mail_from)
      return {
        id: String(m.mail_id),
        from: f.name || f.address,
        fromAddr: f.address,
        subject: m.mail_subject || '(无主题)',
        excerpt: m.mail_excerpt || '',
        time: Number(m.mail_timestamp || 0) * 1000,
        read: String(m.mail_read) === '1'
      }
    })
  }
}

async function detail(sid, id) {
  const r = await api({ f: 'fetch_email', email_id: id, sid_token: sid })
  const f = fromOf(r && r.mail_from)
  return {
    id: String(id),
    subject: (r && r.mail_subject) || '(无主题)',
    fromName: f.name,
    fromAddr: f.address,
    toAddr: (r && r.mail_recipient) || '',
    time: Number((r && r.mail_timestamp) || 0) * 1000,
    text: strip(r && r.mail_body)
  }
}

exports.main = async function (event) {
  const action = (event && event.action) || 'new'
  try {
    if (action === 'new') {
      const box = await createAddress(event.name)
      return { code: 0, box: box }
    }
    if (action === 'inbox') {
      const res = await inbox(event.sid)
      return { code: 0, data: res }
    }
    if (action === 'detail') {
      const res = await detail(event.sid, event.id)
      return { code: 0, data: res }
    }
    if (action === 'forget') {
      await api({ f: 'forget_me', sid_token: event.sid })
      return { code: 0 }
    }
    return { code: 1, msg: '未知动作' }
  } catch (e) {
    return { code: 1, msg: (e && e.message) || '请求失败' }
  }
}
