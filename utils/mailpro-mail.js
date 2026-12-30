/**
 * 邮件服务层
 * mode:
 *   mock   —— 本地演示，不请求网络（默认）
 *   mailtm —— 使用 mail.tm 免费临时邮箱接口（开发工具勾选“不校验合法域名”可联调）
 *   custom —— 使用自己的后端，按 config.custom 的接口约定
 */
const store = require('./mailpro-store.js');
const direct = require('./mailpro-24mail.js');

const config = {
  // 24mail：手机端直连 24mail.chacuo.net 真实收信；要域名校验放行
  mode: '24mail',
  mailtm: { base: 'https://api.mail.tm' },
  custom: {
    base: 'https://your-domain.com/api',
    create: '/mailbox/create',
    list: '/mailbox/messages',
    detail: '/mailbox/message'
  }
};

const SAMPLE = {
  id: 'sample',
  isSample: true,
  subject: '样例邮件',
  fromName: '邮箱客服',
  fromAddr: '892357968@qq.com',
  createdAt: 0,
  text: '感谢您的使用和支持，祝您生活愉快：\n\n1、此邮件为样例邮件，收到真实邮件会像此样例邮件一样显示，没显示就是没收到\n\n2、临时邮箱有10分钟、24小时和7天三种,到期系统会自动删除账号,保护您的隐私\n\n3、本服务仅提供临时邮箱接收邮件功能,目前暂无发邮件功能\n\n4、勿用临时邮箱接收重要内容，邮件账号所有人都可以使用，以免给您造成损失',
  html: ''
};

function request(options) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: options.url,
      method: options.method || 'GET',
      header: options.header || {},
      data: options.data || {},
      timeout: 15000,
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(res.data);
        else reject(new Error('HTTP ' + res.statusCode));
      },
      fail(err) { reject(err); }
    });
  });
}

function passwordOf(box) {
  return 'tm-' + (box.id || box.address) + '-pwd';
}

const mailtm = {
  tokenCache: {},
  domains: null,

  getDomains() {
    if (this.domains) return Promise.resolve(this.domains);
    return request({ url: config.mailtm.base + '/domains' }).then(data => {
      const list = (data['hydra:member'] || []).filter(d => d.isActive && !d.isPrivate).map(d => d.domain);
      this.domains = list;
      return list;
    });
  },

  register(box) {
    return request({
      url: config.mailtm.base + '/accounts',
      method: 'POST',
      header: { 'content-type': 'application/json' },
      data: { address: box.address, password: passwordOf(box) }
    }).then(() => this.login(box));
  },

  login(box) {
    return request({
      url: config.mailtm.base + '/token',
      method: 'POST',
      header: { 'content-type': 'application/json' },
      data: { address: box.address, password: passwordOf(box) }
    }).then(data => {
      this.tokenCache[box.address] = data.token;
      return data.token;
    });
  },

  withToken(box, fn) {
    const token = this.tokenCache[box.address];
    if (token) return fn(token).catch(() => this.login(box).then(fn));
    return this.register(box).then(() => fn(this.tokenCache[box.address]));
  },

  list(box) {
    return this.withToken(box, token => request({
      url: config.mailtm.base + '/messages?page=1',
      header: { authorization: 'Bearer ' + token }
    })).then(data => (data['hydra:member'] || []).map(m => ({
      id: m.id,
      subject: m.subject || '(无主题)',
      fromName: (m.from && (m.from.name || m.from.address)) || '未知发件人',
      fromAddr: (m.from && m.from.address) || '',
      createdAt: new Date(m.createdAt).getTime(),
      intro: m.intro || '',
      text: '',
      html: ''
    })));
  },

  detail(box, id) {
    return this.withToken(box, token => request({
      url: config.mailtm.base + '/messages/' + id,
      header: { authorization: 'Bearer ' + token }
    })).then(m => ({
      id: m.id,
      subject: m.subject || '(无主题)',
      fromName: (m.from && (m.from.name || m.from.address)) || '未知发件人',
      fromAddr: (m.from && m.from.address) || '',
      createdAt: new Date(m.createdAt).getTime(),
      text: m.text || '',
      html: (m.html && m.html[0]) || ''
    }));
  }
};

const custom = {
  create(box) {
    return request({
      url: config.custom.base + config.custom.create,
      method: 'POST',
      header: { 'content-type': 'application/json' },
      data: { address: box.address, type: box.type, expireAt: box.expireAt }
    });
  },
  list(box) {
    return request({
      url: config.custom.base + config.custom.list + '?address=' + encodeURIComponent(box.address)
    }).then(data => data.list || []);
  },
  detail(box, id) {
    return request({
      url: config.custom.base + config.custom.detail + '?address=' + encodeURIComponent(box.address) + '&id=' + id
    });
  }
};

function createRemote(box) {
  if (config.mode === 'mailtm') return mailtm.register(box).then(() => box).catch(() => box);
  if (config.mode === 'custom') return custom.create(box).then(() => box).catch(() => box);
  return Promise.resolve(box);
}

function listMessages(box) {
  if (!box) return Promise.resolve([]);
  if (config.mode === '24mail') return direct.list(box);
  if (config.mode === 'mailtm') return mailtm.list(box);
  if (config.mode === 'custom') return custom.list(box);
  return Promise.resolve([]);
}

function getMessage(box, id) {
  if (id === 'sample' || id === 'sample0') return Promise.resolve(SAMPLE);
  if (config.mode === '24mail') return direct.detail(box, id);
  if (config.mode === 'mailtm') return mailtm.detail(box, id);
  if (config.mode === 'custom') return custom.detail(box, id);
  return Promise.resolve(SAMPLE);
}

function sample(now) {
  const item = Object.assign({}, SAMPLE);
  item.createdAt = now || Date.now();
  return item;
}

function randomDomains(typeKey) {
  const type = store.TYPES[typeKey];
  if (!type) return [];
  if (config.mode === 'mailtm' && mailtm.domains && mailtm.domains.length) return mailtm.domains;
  return type.domains;
}

module.exports = {
  config, SAMPLE,
  createRemote, listMessages, getMessage, sample, randomDomains,
  getDomains: () => mailtm.getDomains().catch(() => [])
};
