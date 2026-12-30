// 临时邮箱云函数：聚合 6 家免费临时邮箱服务，统一成 create/messages/message/destroy
// 云函数出口不受小程序 request 合法域名限制，所有第三方请求都在这里代理。
const https = require('https')
const http = require('http')
const dns = require('dns')
const zlib = require('zlib')
const querystring = require('querystring')

const UA = 'Gongjuxiang-MiniProgram/1.0'
const TIMEOUT = 15000

function requestJson(host, path, method, headers, body) {
  headers = Object.assign({ 'User-Agent': UA, Accept: 'application/json' }, headers || {})
  let payload = ''
  if (body !== undefined) {
    payload = typeof body === 'string' ? body : JSON.stringify(body)
    headers['Content-Type'] = headers['Content-Type'] || 'application/json'
    headers['Content-Length'] = Buffer.byteLength(payload)
  }
  return new Promise(function (resolve, reject) {
    const req = https.request({ hostname: host, path: path, method: method || 'GET', family: 4, headers: headers }, function (res) {
      let raw = ''
      res.on('data', function (c) { raw += c })
      res.on('end', function () {
        let data = null
        try { data = raw ? JSON.parse(raw) : null } catch (e) { data = { raw: raw.substring(0, 500) } }
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(data)
        else {
          const msg = (data && (data.message || data.error || data.msg || (data.error && data.error.message))) || ('HTTP ' + res.statusCode)
          reject(Object.assign(new Error(String(msg)), { status: res.statusCode, data: data }))
        }
      })
    })
    req.on('error', reject)
    req.setTimeout(TIMEOUT, function () { req.destroy(new Error('请求超时')) })
    if (payload) req.write(payload)
    req.end()
  })
}

function graphql(host, path, query, variables) {
  return requestJson(host, path, 'POST', { 'Content-Type': 'application/json' }, { query: query, variables: variables || {} })
    .then(function (r) {
      if (r && r.errors && r.errors.length) throw new Error(r.errors[0].message || 'GraphQL 错误')
      return r.data || {}
    })
}

function randPrefix(n) {
  const s = 'abcdefghijklmnopqrstuvwxyz0123456789'
  let r = ''
  for (let i = 0; i < n; i++) r += s[Math.floor(Math.random() * s.length)]
  return r
}

function randPwd(n) {
  const s = 'abcdefghijklmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let r = ''
  for (let i = 0; i < n; i++) r += s[Math.floor(Math.random() * s.length)]
  return r
}

function toIso(v) {
  if (!v) return ''
  if (typeof v === 'number') {
    return new Date(v < 1e12 ? v * 1000 : v).toISOString()
  }
  const t = Date.parse(String(v))
  return isNaN(t) ? String(v) : new Date(t).toISOString()
}

function stripHtml(s) {
  if (!s) return ''
  return String(s)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(Number(n)) })
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function decodePart(body, encoding) {
  const s = String(body || '')
  encoding = String(encoding || '').toLowerCase()
  if (encoding.indexOf('base64') >= 0) {
    try { return Buffer.from(s.replace(/\s/g, ''), 'base64').toString('utf8') } catch (e) { return s }
  }
  if (encoding.indexOf('quoted-printable') >= 0) {
    const q = s.replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, function (_, h) {
      return String.fromCharCode(parseInt(h, 16))
    })
    return Buffer.from(q, 'binary').toString('utf8')
  }
  return s
}

function readableMail(raw, htmlFallback) {
  const s = String(raw || '')
  let boundary = ''
  const hm = s.match(/boundary="?([^";\s]+)"?/i)
  if (hm) boundary = hm[1]
  if (!boundary) {
    const first = s.split(/\r?\n/)[0] || ''
    if (/^--.{3,}/.test(first)) boundary = first.replace(/^--/, '').trim()
  }
  if (boundary) {
    const parts = s.split('--' + boundary)
    let htmlText = ''
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i]
      const ps = part.search(/\r?\n\r?\n/)
      if (ps < 0) continue
      const ph = part.slice(0, ps)
      const pb = part.slice(ps).replace(/^\r?\n\r?\n/, '')
      const pct = (ph.match(/Content-Type:\s*([^\r\n]+)/i) || [])[1] || ''
      const penc = (ph.match(/Content-Transfer-Encoding:\s*([^\r\n]+)/i) || [])[1] || ''
      const text = decodePart(pb, penc).trim()
      if (/text\/plain/i.test(pct) && text) return stripHtml(text)
      if (/text\/html/i.test(pct) && text && !htmlText) htmlText = text
    }
    if (htmlText) return stripHtml(htmlText)
  }
  const sep = s.search(/\r?\n\r?\n/)
  if (sep >= 0) {
    const head = s.slice(0, sep)
    const body = s.slice(sep).replace(/^\r?\n\r?\n/, '')
    const ctype = (head.match(/Content-Type:\s*([^\r\n]+)/i) || [])[1] || ''
    const encoding = (head.match(/Content-Transfer-Encoding:\s*([^\r\n]+)/i) || [])[1] || ''
    if (/text\/html/i.test(ctype)) return stripHtml(decodePart(body, encoding))
    return stripHtml(decodePart(body, encoding)) || stripHtml(htmlFallback)
  }
  return stripHtml(s) || stripHtml(htmlFallback)
}

function parseFrom(value, fallbackName) {
  if (!value) return { name: fallbackName || '', address: '' }
  if (typeof value === 'object') {
    return { name: value.name || value.from_name || '', address: value.address || value.from || '' }
  }
  const s = String(value)
  const m = s.match(/^([\s\S]*?)<([^>]+)>/)
  if (m) return { name: (m[1] || '').replace(/^["']|["']$/g, '').trim(), address: (m[2] || '').trim() }
  return { name: fallbackName || '', address: s.trim() }
}

function detailShape(item, text) {
  const f = parseFrom(item.from || item.fromAddr || item.mail_from || item.headerfrom || item.fromAddress, item.fromName || item.from_name)
  return {
    id: String(item.id),
    subject: item.subject || item.headerSubject || item.mail_subject || '(无主题)',
    fromName: f.name,
    fromAddress: f.address,
    date: toIso(item.date || item.mail_timestamp || item.timestamp),
    text: String(text || '').trim()
  }
}

function messageShape(item) {
  const f = parseFrom(item.from || item.fromAddr || item.mail_from || item.headerfrom || item.fromAddress, item.fromName || item.from_name)
  return {
    id: String(item.id),
    subject: item.subject || item.headerSubject || item.mail_subject || '(无主题)',
    fromName: f.name,
    fromAddress: f.address,
    date: toIso(item.date || item.mail_timestamp || item.timestamp),
    intro: stripHtml(item.intro || item.mail_excerpt || item.text || item.data || '').substring(0, 140)
  }
}

/* ---------------- mail.tm ---------------- */
const MAILTM = 'api.mail.tm'
async function mailtmDomain() {
  const d = await requestJson(MAILTM, '/domains')
  const list = (Array.isArray(d) ? d : (d['hydra:member'] || [])).filter(function (x) { return x.isActive })
  if (!list.length) throw new Error('mail.tm 暂无可用域名')
  return list[0].domain
}
async function mailtmCreate(ctx) {
  const domain = await mailtmDomain()
  const address = ctx.local + '@' + domain
  const password = randPwd(12)
  const acc = await requestJson(MAILTM, '/accounts', 'POST', {}, { address: address, password: password })
  const tok = await requestJson(MAILTM, '/token', 'POST', {}, { address: address, password: password })
  return { address: address, creds: { token: tok.token, accountId: acc.id, password: password } }
}
async function mailtmMessages(ctx) {
  const d = await requestJson(MAILTM, '/messages', 'GET', { Authorization: 'Bearer ' + ctx.creds.token })
  const list = Array.isArray(d) ? d : (d['hydra:member'] || [])
  return list.map(messageShape)
}
async function mailtmMessage(ctx, id) {
  const m = await requestJson(MAILTM, '/messages/' + encodeURIComponent(id), 'GET', { Authorization: 'Bearer ' + ctx.creds.token })
  return detailShape(m, stripHtml(m.text) || stripHtml(m.html))
}
async function mailtmDestroy(ctx) {
  if (ctx.creds.accountId) {
    await requestJson(MAILTM, '/accounts/' + encodeURIComponent(ctx.creds.accountId), 'DELETE', { Authorization: 'Bearer ' + ctx.creds.token })
  }
}

/* ---------------- GrabMail ---------------- */
const GRAB_DOMAINS = ['grabmail.io', 'mixozia.com', 'linqmail.com']
function grabCreate(ctx) {
  const domain = ctx.domain && GRAB_DOMAINS.indexOf(ctx.domain) >= 0 ? ctx.domain : GRAB_DOMAINS[0]
  return Promise.resolve({ address: ctx.local + '@' + domain, creds: {} })
}
async function grabMessages(ctx) {
  const q = querystring.stringify({ address: ctx.address, limit: 50 })
  const d = await requestJson('grabmail.io', '/api/v1/mailbox?' + q)
  return (d.messages || []).map(messageShape)
}
async function grabMessage(ctx, id) {
  const q = querystring.stringify({ address: ctx.address })
  const m = await requestJson('grabmail.io', '/api/v1/message/' + encodeURIComponent(id) + '?' + q)
  return detailShape(m, m.text || stripHtml(m.html))
}
function grabDestroy() { return Promise.resolve() }

/* ---------------- Guerrilla Mail ---------------- */
const GMAIL = 'api.guerrillamail.com'
async function guerrillaCreate(ctx) {
  const base = await requestJson(GMAIL, '/ajax.php?' + querystring.stringify({ f: 'get_email_address', lang: 'en' }))
  if (!base || !base.sid_token) throw new Error('Guerrilla Mail 创建失败')
  let address = base.email_addr
  try {
    const set = await requestJson(GMAIL, '/ajax.php?' + querystring.stringify({ f: 'set_email_user', email_user: ctx.local, sid_token: base.sid_token, lang: 'en' }))
    if (set && set.email_addr) address = set.email_addr
  } catch (e) { /* 保留系统分配地址 */ }
  return { address: address, creds: { sid: base.sid_token } }
}
async function guerrillaMessages(ctx) {
  const d = await requestJson(GMAIL, '/ajax.php?' + querystring.stringify({ f: 'check_email', seq: 0, sid_token: ctx.creds.sid, lang: 'en' }))
  const list = (d.list || []).filter(function (x) { return Number(x.mail_id) > 0 })
  return list.map(function (m) {
    return messageShape({
      id: m.mail_id,
      subject: m.mail_subject,
      from: m.mail_from,
      date: m.mail_timestamp,
      intro: m.mail_excerpt || m.mail_body
    })
  })
}
async function guerrillaMessage(ctx, id) {
  const d = await requestJson(GMAIL, '/ajax.php?' + querystring.stringify({ f: 'fetch_email', email_id: id, sid_token: ctx.creds.sid, lang: 'en' }))
  return detailShape(d, d.mail_body || stripHtml(d.mail_body))
}
async function guerrillaDestroy(ctx) {
  try {
    await requestJson(GMAIL, '/ajax.php?' + querystring.stringify({ f: 'forget_email', sid_token: ctx.creds.sid, lang: 'en' }))
  } catch (e) { /* 过期也会自动删除 */ }
}

/* ---------------- Maildrop ---------------- */
function maildropCreate(ctx) {
  return Promise.resolve({ address: ctx.local + '@maildrop.cc', creds: { mailbox: ctx.local } })
}
async function maildropMessages(ctx) {
  const q = 'query { inbox(mailbox: "' + ctx.creds.mailbox + '") { id headerfrom mailfrom subject date } }'
  const d = await graphql('api.maildrop.cc', '/graphql', q)
  return (d.inbox || []).map(function (m) {
    return messageShape({ id: m.id, subject: m.subject, from: m.headerfrom || m.mailfrom, date: m.date })
  })
}
async function maildropMessage(ctx, id) {
  const q = 'query { message(mailbox: "' + ctx.creds.mailbox + '", id: "' + String(id).replace(/"/g, '') + '") { id headerfrom mailfrom subject date data html } }'
  const d = await graphql('api.maildrop.cc', '/graphql', q)
  const m = d.message || {}
  return detailShape({ id: id, subject: m.subject, from: m.headerfrom || m.mailfrom, date: m.date }, readableMail(m.data, m.html))
}
function maildropDestroy() { return Promise.resolve() }

/* ---------------- Catchmail ---------------- */
function catchmailCreate(ctx) {
  return Promise.resolve({ address: ctx.local + '@catchmail.io', creds: {} })
}
async function catchmailMessages(ctx) {
  const q = querystring.stringify({ address: ctx.address, page_size: 50 })
  const d = await requestJson('api.catchmail.io', '/api/v1/mailbox?' + q)
  return (d.messages || []).map(messageShape)
}
async function catchmailMessage(ctx, id) {
  const q = querystring.stringify({ mailbox: ctx.address })
  const m = await requestJson('api.catchmail.io', '/api/v1/message/' + encodeURIComponent(id) + '?' + q)
  return detailShape(m, stripHtml((m.body && m.body.text) || (m.body && m.body.html)))
}
function catchmailDestroy() { return Promise.resolve() }

/* ---------------- DropMail ---------------- */
async function dropToken() {
  const t = await requestJson('dropmail.me', '/api/token/generate', 'POST', { 'Content-Type': 'application/json' }, { type: 'af', lifetime: '1d' })
  if (!t || !t.token) throw new Error('DropMail 令牌创建失败')
  return t.token
}
async function dropCreate(ctx) {
  const token = await dropToken()
  const gqlPath = '/api/graphql/' + token
  const d = await graphql('dropmail.me', gqlPath, 'query { domains { id name availableVia } }')
  const domains = (d.domains || []).filter(function (x) { return (x.availableVia || []).indexOf('API') >= 0 })
  let domainId = ''
  if (ctx.domain) {
    const match = domains.filter(function (x) { return x.name === ctx.domain })[0]
    if (match) domainId = match.id
  }
  if (!domainId && domains.length) domainId = domains[0].id
  const input = domainId ? '{ withAddress: true, domainId: "' + domainId + '" }' : '{ withAddress: true }'
  const s = await graphql('dropmail.me', gqlPath, 'mutation { introduceSession(input: ' + input + ') { id addresses { address } } }')
  const sess = s.introduceSession || {}
  const addr = (sess.addresses || [])[0]
  if (!sess.id || !addr || !addr.address) throw new Error('DropMail 邮箱创建失败')
  return { address: addr.address, creds: { token: token, sessionId: sess.id } }
}
async function dropMails(ctx) {
  const gqlPath = '/api/graphql/' + ctx.creds.token
  const q = 'query { session(id: "' + String(ctx.creds.sessionId).replace(/"/g, '') + '") { mails { rawSize fromAddr toAddr downloadUrl text headerSubject } } }'
  const d = await graphql('dropmail.me', gqlPath, q)
  return ((d.session && d.session.mails) || []).map(function (m, i) {
    return messageShape({ id: String(i), subject: m.headerSubject, from: m.fromAddr, date: '', intro: m.text, text: m.text })
  })
}
async function dropMessage(ctx, id) {
  const gqlPath = '/api/graphql/' + ctx.creds.token
  const q = 'query { session(id: "' + String(ctx.creds.sessionId).replace(/"/g, '') + '") { mails { fromAddr headerSubject text downloadUrl } } }'
  const d = await graphql('dropmail.me', gqlPath, q)
  const m = ((d.session && d.session.mails) || [])[Number(id)] || {}
  return detailShape({ id: id, subject: m.headerSubject, from: m.fromAddr, date: '' }, m.text)
}
function dropDestroy() { return Promise.resolve() }


/* ---------------- 24mail（chacuo.net，站点写的是 24mail.chacuo.net） ---------------- */
const CHACUO_HOST = '24mail.chacuo.net'
const CHACUO_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1'

function chacuoRaw(method, cookie, form) {
  return new Promise(function (resolve, reject) {
    const headers = {
      'User-Agent': CHACUO_UA,
      Accept: form ? 'application/json, text/javascript, */*; q=0.01' : 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'zh-CN,zh;q=0.9',
      'Accept-Encoding': 'identity',
      Referer: 'https://' + CHACUO_HOST + '/',
      Origin: 'https://' + CHACUO_HOST,
      Connection: 'keep-alive'
    }
    if (cookie) headers.Cookie = cookie
    let payload = ''
    if (form) {
      payload = form
      headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8'
      headers['X-Requested-With'] = 'XMLHttpRequest'
      headers['Content-Length'] = Buffer.byteLength(payload)
    }
    const req = https.request({ hostname: CHACUO_HOST, path: '/', method: method, family: 4, headers: headers }, function (res) {
      let raw = ''
      res.setEncoding('utf8')
      res.on('data', function (c) { raw += c })
      res.on('end', function () { resolve({ status: res.statusCode, headers: res.headers, body: raw }) })
    })
    req.on('error', reject)
    req.setTimeout(TIMEOUT, function () { req.destroy(new Error('请求超时')) })
    if (payload) req.write(payload)
    req.end()
  })
}

function chacuoDomains(html) {
  const block = (/<select[^>]*prop=['"]d['"][\s\S]*?<\/select>/i.exec(html || '') || [''])[0]
  const out = []
  const re = /value="([^"]+)"/g
  let m
  while ((m = re.exec(block))) {
    if (out.indexOf(m[1]) < 0) out.push(m[1])
  }
  return out
}

async function chacuoCreate(ctx) {
  const r = await chacuoRaw('GET', '', '')
  if (r.status !== 200) throw new Error('24mail 打开失败（HTTP ' + r.status + '）')
  const cookies = (r.headers['set-cookie'] || []).map(function (c) { return String(c).split(';')[0] }).join('; ')
  const m = /id="converts"[\s\S]{0,260}?value="([A-Za-z0-9]{3,})"/i.exec(r.body || '')
  const local = m ? m[1] : randPrefix(9)
  const domains = chacuoDomains(r.body)
  const domain = ctx.domain && domains.indexOf(ctx.domain) >= 0 ? ctx.domain : (domains[0] || 'chacuo.net')
  if (!cookies) throw new Error('24mail 没拿到会话，稍后重试')
  return { address: local + '@' + domain, creds: { cookie: cookies, local: local, domain: domain } }
}

async function chacuoPostRaw(strategy, cookie, local, type, arg) {
  const pair = 'data=' + encodeURIComponent(local || '') + '&type=' + encodeURIComponent(type) + '&arg=' + encodeURIComponent(arg || '')
  return new Promise(function (resolve) {
    const isHttp = strategy === 'http'
    const mod = isHttp ? require('http') : https
    const headers = {
      'User-Agent': CHACUO_UA,
      Accept: 'application/json, text/javascript, */*; q=0.01',
      'Accept-Language': 'zh-CN,zh;q=0.9',
      'Accept-Encoding': 'identity',
      Referer: 'https://' + CHACUO_HOST + '/',
      Origin: 'https://' + CHACUO_HOST,
      'X-Requested-With': 'XMLHttpRequest',
      Cookie: cookie || ''
    }
    let payload = pair
    if (strategy === 'multipart') {
      const bd = '----WxBoundary' + Date.now()
      headers['Content-Type'] = 'multipart/form-data; boundary=' + bd
      payload = '--' + bd + '\r\nContent-Disposition: form-data; name="data"\r\n\r\n' + (local || '') +
        '\r\n--' + bd + '\r\nContent-Disposition: form-data; name="type"\r\n\r\n' + type +
        '\r\n--' + bd + '\r\nContent-Disposition: form-data; name="arg"\r\n\r\n' + (arg || '') +
        '\r\n--' + bd + '--\r\n'
    } else {
      headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8'
    }
    if (strategy === 'chunked') {
      headers['Transfer-Encoding'] = 'chunked'
    } else {
      headers['Content-Length'] = Buffer.byteLength(payload)
    }
    const opt = { hostname: CHACUO_HOST, path: '/', method: 'POST', family: 4, headers: headers }
    if (isHttp) opt.port = 80
    const req = mod.request(opt, function (res) {
      let raw = ''
      res.setEncoding('utf8')
      res.on('data', function (c) { raw += c })
      res.on('end', function () { resolve({ status: res.statusCode, body: raw }) })
    })
    req.on('error', function (e) { resolve({ status: 0, body: String(e && e.message) }) })
    req.setTimeout(TIMEOUT, function () { req.destroy(); resolve({ status: 0, body: 'timeout' }) })
    if (strategy === 'chunked') {
      req.write(Buffer.byteLength(payload).toString(16) + '\r\n' + payload + '\r\n0\r\n\r\n')
    } else {
      req.write(payload)
    }
    req.end()
  })
}

let chacuoLastOk = ''

async function chacuoPost(ctx, type, arg) {
  // 24mail 的会话可能绑定请求出口 IP：每次读信先在本进程内拿一次新会话，保证 GET/POST 同源同 IP
  {
    try {
      const g = await chacuoRaw('GET', '', '')
      const ck = (g.headers['set-cookie'] || []).map(function (c) { return String(c).split(';')[0] }).join('; ')
      if (ck) { ctx.creds.cookie = ck; ctx.creds.fresh = true }
    } catch (e) { /* 拿不到就沿用旧 cookie */ }
  }
  const order = ['form', 'chunked', 'multipart', 'http']
  const tries = chacuoLastOk ? [chacuoLastOk].concat(order.filter(function (x) { return x !== chacuoLastOk })) : order
  let last = ''
  for (let i = 0; i < tries.length; i++) {
    const r = await chacuoPostRaw(tries[i], ctx.creds.cookie, ctx.creds.local, type, arg)
    let j = null
    try { j = JSON.parse(r.body) } catch (e) { j = null }
    if (r.status === 200 && j && j.status === 1) {
      chacuoLastOk = tries[i]
      return j.data || []
    }
    last += ' | ' + (r.status ? 'HTTP ' + r.status : '网络错误') + '[' + tries[i] + ']' + String(r.body || '').replace(/\s+/g, ' ').slice(0, 60)
  }
  throw new Error('24mail 读取失败：' + last)
}

async function chacuoMessages(ctx) {
  const data = await chacuoPost(ctx, 'refresh', '')
  const box = (data[0] || {})
  const list = box.list || []
  return list.map(function (x, i) {
    return messageShape({
      id: String(x.MID || x.ID || i),
      subject: x.SUBJECT || '(无主题)',
      from: x.FROM || '',
      to: x.TO || '',
      date: x.SENDTIME || '',
      intro: x.SUBJECT || ''
    })
  })
}

async function chacuoMessage(ctx, id) {
  const data = await chacuoPost(ctx, 'mailinfo', 'f=' + id)
  const row = (data[0] || [])
  const meta = row[0] || {}
  let body = ''
  try {
    const cand = row[1][0].DATA
    body = Array.isArray(cand) ? String(cand[1] || cand[0] || '') : String(cand || '')
  } catch (e) { body = '' }
  return detailShape({
    id: String(meta.MID || id),
    subject: meta.SUBJECT || '(无主题)',
    from: meta.FROM || '',
    date: meta.SENDTIME || ''
  }, stripHtml(body))
}

function chacuoProbeRaw(opt) {
  return new Promise(function (resolve) {
    const headers = Object.assign({ 'User-Agent': CHACUO_UA, Accept: '*/*', Referer: 'https://' + CHACUO_HOST + '/' }, opt.headers || {})
    const mod = opt.port === 80 ? require('http') : https
    const req = mod.request({ hostname: opt.host || CHACUO_HOST, port: opt.port || 443, path: opt.path || '/', method: opt.method || 'POST', family: 4, headers: headers }, function (res) {
      let raw = ''
      res.setEncoding('utf8')
      res.on('data', function (c) { raw += c })
      res.on('end', function () { resolve({ name: opt.name, status: res.statusCode, body: String(raw).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 120) }) })
    })
    req.on('error', function (e) { resolve({ name: opt.name, status: -1, body: e.message }) })
    req.setTimeout(12000, function () { req.destroy(new Error('timeout')) })
    if (opt.body) req.write(opt.body)
    req.end()
  })
}

function chacuoDestroy() { return Promise.resolve() }

/* ---------------- 统一路由 ---------------- */
const PROVIDERS = {
  chacuo: { create: chacuoCreate, messages: chacuoMessages, message: chacuoMessage, destroy: chacuoDestroy, retention: '约 1 天', name: '临时邮箱1' },
  mailtm: { create: mailtmCreate, messages: mailtmMessages, message: mailtmMessage, destroy: mailtmDestroy, retention: '7 天', name: 'mail.tm' },
  grabmail: { create: grabCreate, messages: grabMessages, message: grabMessage, destroy: grabDestroy, retention: '5 天', name: 'GrabMail' },
  guerrilla: { create: guerrillaCreate, messages: guerrillaMessages, message: guerrillaMessage, destroy: guerrillaDestroy, retention: '约 1 小时', name: 'Guerrilla Mail' },
  maildrop: { create: maildropCreate, messages: maildropMessages, message: maildropMessage, destroy: maildropDestroy, retention: '约 24 小时', name: 'Maildrop' },
  catchmail: { create: catchmailCreate, messages: catchmailMessages, message: catchmailMessage, destroy: catchmailDestroy, retention: '7 天', name: 'Catchmail' },
  dropmail: { create: dropCreate, messages: dropMails, message: dropMessage, destroy: dropDestroy, retention: '约 1 天', name: 'DropMail' }
}

/* ============================ 公开视频直链解析 ============================ */
/* 只解析公开网页里本来就暴露的 mp4/m3u8 直链，不绕过登录、会员或付费限制 */

function isPrivateIp(ip) {
  const v = String(ip || '').toLowerCase()
  if (!v) return true
  if (v === '::1' || /^(fc|fd|fe80|::ffff:127)/.test(v)) return true
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(v)
  if (!m) return false
  const a = Number(m[1])
  const b = Number(m[2])
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
}

function lookupAll(host) {
  return new Promise(function (resolve, reject) {
    dns.lookup(host, { all: true }, function (err, list) {
      if (err) reject(err)
      else resolve(list || [])
    })
  })
}

async function assertPublicUrl(raw) {
  let u
  try { u = new URL(raw) } catch (e) { throw new Error('链接格式不正确') }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('只支持 http / https 链接')
  const host = u.hostname
  if (!host || /^localhost$/i.test(host)) throw new Error('不支持内网地址')
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    if (isPrivateIp(host)) throw new Error('不支持内网地址')
  } else {
    const list = await lookupAll(host)
    if (!list.length) throw new Error('域名无法解析')
    for (let i = 0; i < list.length; i++) {
      if (isPrivateIp(list[i].address)) throw new Error('不支持内网地址')
    }
  }
  return u
}

function fetchText(url, redirects) {
  redirects = redirects === undefined ? 0 : redirects
  return assertPublicUrl(url).then(function (u) {
    const lib = u.protocol === 'http:' ? http : https
    return new Promise(function (resolve, reject) {
      const req = lib.request({
        hostname: u.hostname,
        port: u.port || undefined,
        path: u.pathname + u.search,
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/122 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'zh-CN,zh;q=0.9'
        }
      }, function (res) {
        if ([301, 302, 303, 307, 308].indexOf(res.statusCode) >= 0) {
          const loc = res.headers.location
          res.resume()
          if (!loc || redirects >= 3) return reject(new Error('网页重定向过多'))
          let next
          try { next = new URL(loc, u).href } catch (e) { return reject(new Error('重定向地址无效')) }
          fetchText(next, redirects + 1).then(resolve, reject)
          return
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume()
          return reject(new Error('网页返回 HTTP ' + res.statusCode))
        }
        let stream = res
        const enc = String(res.headers['content-encoding'] || '').toLowerCase()
        if (enc === 'gzip') stream = res.pipe(zlib.createGunzip())
        else if (enc === 'deflate') stream = res.pipe(zlib.createInflate())
        let raw = ''
        let size = 0
        stream.on('data', function (c) {
          size += c.length
          if (size > 2 * 1024 * 1024) {
            req.destroy(new Error('网页内容过大'))
            return
          }
          raw += c.toString('utf8')
        })
        stream.on('end', function () { resolve({ body: raw, finalUrl: u.href }) })
        stream.on('error', reject)
      })
      req.on('error', reject)
      req.setTimeout(12000, function () { req.destroy(new Error('解析超时')) })
      req.end()
    })
  })
}

function decodeEntities(s) {
  return String(s || '')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
}

function absoluteUrl(src, base) {
  const v = decodeEntities(String(src || '').trim())
  if (!v || /^(data:|blob:|javascript:)/i.test(v)) return ''
  try { return new URL(v, base).href } catch (e) { return '' }
}

function videoType(url) {
  const m = /\.(mp4|m3u8|mov|webm|flv)(\?|$)/i.exec(url)
  return m ? m[1].toLowerCase() : 'video'
}

function collectMeta(html) {
  const out = []
  const re = /<meta\b[^>]*>/gi
  let m
  while ((m = re.exec(html))) {
    const tag = m[0]
    const prop = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)
    const content = /content\s*=\s*["']([^"']*)["']/i.exec(tag)
    if (prop && content) out.push({ key: prop[1].toLowerCase(), value: content[1] })
  }
  return out
}

async function parsePublicVideo(rawUrl) {
  const url = String(rawUrl || '').trim()
  if (!url) throw new Error('请填写视频网页链接')
  if (/^https?:\/\/[^\s]+\.(mp4|m3u8|mov|webm|flv)(\?[^\s]*)?$/i.test(url)) {
    return { title: '视频直链', links: [{ url: url, type: videoType(url), source: '直链' }] }
  }
  const page = await fetchText(url)
  const html = page.body
  const base = page.finalUrl
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)
  let title = titleMatch ? decodeEntities(titleMatch[1].replace(/<[^>]+>/g, '')).trim() : ''
  if (!title) {
    const og = collectMeta(html).filter(function (x) { return x.key === 'og:title' })[0]
    if (og) title = decodeEntities(og.value)
  }
  const links = []
  const seen = {}
  function push(src, source) {
    const u = absoluteUrl(src, base)
    if (!u || seen[u]) return
    if (!/^https?:\/\//i.test(u)) return
    if (!/\.(mp4|m3u8|mov|webm|flv)(\?|$)/i.test(u) && !/video|stream|play/i.test(source)) return
    seen[u] = true
    links.push({ url: u, type: videoType(u), source: source })
  }
  collectMeta(html).forEach(function (x) {
    if (['og:video', 'og:video:url', 'og:video:secure_url', 'twitter:player:stream'].indexOf(x.key) >= 0) push(x.value, '页面元信息')
  })
  const mediaRe = /<(video|source)\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi
  let mm
  while ((mm = mediaRe.exec(html))) push(mm[2], 'HTML 视频标签')
  const rawRe = /https?:\/\/[^\s"'<>\\]+?\.(mp4|m3u8|mov|webm|flv)(\?[^\s"'<>\\]*)?/gi
  while ((mm = rawRe.exec(html))) push(mm[0], '网页直链')
  if (!links.length) {
    return { title: title || '未识别到标题', links: [], tip: '网页里没有公开的视频直链，可能需要登录或该站不提供直链。' }
  }
  return { title: title.slice(0, 80), links: links.slice(0, 12) }
}

exports.main = async function (event) {
  event = event || {}
  if (event.action === 'parseVideo') {
    try {
      const r = await parsePublicVideo(event.url)
      return { code: 0, title: r.title, links: r.links || [], tip: r.tip || '' }
    } catch (e) {
      return { code: 1, msg: (e && e.message) || '解析失败' }
    }
  }
  const p = PROVIDERS[event.provider || 'mailtm']
  if (!p) return { code: 1, msg: '不支持的邮箱服务：' + event.provider }
  const slot = event.slot ? String(event.slot) : ''
  const ctx = {
    provider: event.provider || 'mailtm',
    slot: slot,
    address: event.address || '',
    creds: event.creds || {},
    domain: event.domain || '',
    local: randPrefix(7) + slot
  }
  try {
    if (event.action === 'domains') {
      const d = await requestJson(MAILTM, '/domains')
      return { code: 0, raw: d, domains: (d['hydra:member'] || []).filter(function (x) { return x.isActive }).map(function (x) { return x.domain }) }
    }
    if (event.action === 'create') {
      const r = await p.create(ctx)
      return {
        code: 0,
        address: r.address,
        provider: ctx.provider,
        providerName: p.name,
        retention: p.retention,
        retentionSeconds: p.retention === '约 1 小时' ? 3600 : p.retention === '约 24 小时' ? 86400 : p.retention === '约 1 天' ? 86400 : p.retention === '5 天' ? 432000 : 604800,
        creds: r.creds || {}
      }
    }
    if (event.action === 'messages') {
      return { code: 0, provider: ctx.provider, messages: await p.messages(ctx) }
    }
    if (event.action === 'message') {
      return { code: 0, provider: ctx.provider, message: await p.message(ctx, String(event.id || '')) }
    }
    if (event.action === 'destroy') {
      await p.destroy(ctx)
      return { code: 0 }
    }
    return { code: 1, msg: '未知操作：' + event.action }
  } catch (e) {
    return {
      code: 1,
      provider: ctx.provider,
      msg: (e && e.message) || '请求失败',
      status: e && e.status,
      detail: e && e.data ? e.data : undefined
    }
  }
}
