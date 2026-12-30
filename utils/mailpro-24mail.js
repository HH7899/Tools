/**
 * 24mail（chacuo.net）直连收信
 * --------------------------------------------------------
 * 手机端 wx.request 直连站点，不需要云函数；域名校验靠「开发调试 / 合法域名」。
 * 邮箱按名字标识：新会话 + data=名字 就能读到该名字的邮箱。
 */
const HOST = 'https://24mail.chacuo.net/'

function header(cookie, post) {
  const h = {}
  if (post) h['content-type'] = 'application/x-www-form-urlencoded'
  if (cookie) h.Cookie = cookie
  return h
}

function req(method, cookie, body) {
  return new Promise(function (resolve, reject) {
    wx.request({
      url: HOST,
      method: method,
      header: header(cookie, method === 'POST'),
      data: body || '',
      timeout: 15000,
      success: function (res) { resolve(res) },
      fail: function () { reject(new Error('连不上 24mail')) }
    })
  })
}

function cookies(h) {
  const sc = String((h && (h['set-cookie'] || h['Set-Cookie'])) || '')
  const ck = (/(?:^|[;,\s])mail_ck=([^;,\s]*)/.exec(sc) || [])[1]
  const sid = (/(?:^|[;,\s])sid=([A-Za-z0-9]+)/.exec(sc) || [])[1]
  if (!sid) return ''
  return 'mail_ck=' + (ck || '1') + '; sid=' + sid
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

// 取一次会话 cookie，用来给后续 POST 用
async function session() {
  const r = await req('GET', '', '')
  if (r.statusCode !== 200) throw new Error('24mail 打不开（' + r.statusCode + '）')
  const ck = cookies(r.header)
  if (!ck) throw new Error('24mail 没拿到会话')
  return ck
}

async function post(ck, local, type, arg) {
  const body = 'data=' + encodeURIComponent(local) + '&type=' + type + '&arg=' + encodeURIComponent(arg || '')
  const r = await req('POST', ck, body)
  if (r.statusCode !== 200) throw new Error('24mail 返回 ' + r.statusCode)
  let j = null
  try { j = typeof r.data === 'string' ? JSON.parse(r.data) : r.data } catch (e) { j = null }
  if (!j || j.status !== 1) throw new Error((j && j.info) || '24mail 响应异常')
  return j.data || []
}

function localOf(box) {
  return String((box && box.address) || '').split('@')[0]
}

async function list(box) {
  const local = localOf(box)
  if (!local) return []
  const ck = await session()
  const data = await post(ck, local, 'refresh', '')
  const mailbox = data[0] || {}
  const arr = mailbox.list || []
  return arr.map(function (x, i) {
    const f = fromOf(x.FROM)
    return {
      id: String(x.MID || i),
      subject: x.SUBJECT || '(无主题)',
      fromName: f.name,
      fromAddr: f.address,
      fromAddress: f.address,
      date: x.SENDTIME || '',
      createdAt: Date.parse(String(x.SENDTIME || '').replace(/-/g, '/')) || Date.now(),
      intro: String(x.SUBJECT || ''),
      text: '',
      html: ''
    }
  })
}

async function detail(box, id) {
  const local = localOf(box)
  const ck = await session()
  const data = await post(ck, local, 'mailinfo', 'f=' + id)
  const row = data[0] || []
  const meta = (row && row[0]) || {}
  let body = ''
  try {
    const cand = row[1][0].DATA
    body = Array.isArray(cand) ? String(cand[1] || cand[0] || '') : String(cand || '')
  } catch (e) { body = '' }
  const f = fromOf(meta.FROM)
  return {
    id: String(meta.MID || id),
    subject: meta.SUBJECT || '(无主题)',
    fromName: f.name,
    fromAddr: f.address,
    fromAddress: f.address,
    date: meta.SENDTIME || '',
    createdAt: Date.parse(String(meta.SENDTIME || '').replace(/-/g, '/')) || Date.now(),
    text: strip(body),
    html: ''
  }
}

module.exports = { list: list, detail: detail }
