const KEY = 'tm_data_v1';

const TYPES = {
  '10min': { key: '10min', label: '10分钟邮箱', short: '10分钟邮箱', duration: 10 * 60 * 1000, domains: ['chacuo.net'] },
  '24h': { key: '24h', label: '24小时邮箱', short: '24小时邮箱', duration: 24 * 60 * 60 * 1000, domains: ['chacuo.net', '027168.com'] },
  '7d': { key: '7d', label: '7天邮箱', short: '7天邮箱', duration: 7 * 24 * 60 * 60 * 1000, domains: ['027168.com'] }
};

const FREE_QUOTA = 10;
const NOTIFY_LIMIT = 20;

function pad(n) { return n < 10 ? '0' + n : '' + n; }

function dayKey(ts) {
  const d = ts ? new Date(ts) : new Date();
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function emptyData() {
  return {
    day: dayKey(),
    quotaUsed: 0,
    quotaExtra: 0,
    totalCreated: 0,
    todayCreated: 0,
    todayReceived: 0,
    notifySubscribed: 0,
    member: false,
    signDays: [],
    current: { '10min': null, '24h': null, '7d': null },
    history: []
  };
}

function get() {
  let data = null;
  try { data = wx.getStorageSync(KEY); } catch (e) { data = null; }
  if (!data || typeof data !== 'object' || !data.day) data = emptyData();
  if (data.day !== dayKey()) {
    data.day = dayKey();
    data.quotaUsed = 0;
    data.quotaExtra = 0;
    data.todayCreated = 0;
    data.todayReceived = 0;
    data.notifySubscribed = 0;
  }
  if (!data.current) data.current = { '10min': null, '24h': null, '7d': null };
  if (!Array.isArray(data.history)) data.history = [];
  if (!Array.isArray(data.signDays)) data.signDays = [];
  return data;
}

function save(data) {
  try { wx.setStorageSync(KEY, data); } catch (e) {}
  return data;
}

function ensure() { return save(get()); }

function quotaTotal(data) {
  const d = data || get();
  return FREE_QUOTA + (d.quotaExtra || 0);
}

function quotaLeft(data) {
  const d = data || get();
  return Math.max(0, quotaTotal(d) - (d.quotaUsed || 0));
}

function randomName(len) {
  const chars = 'abcdefghijkmnpqrstuvwxyz';
  const nums = '0123456789';
  const n = len || (9 + Math.floor(Math.random() * 2));
  let out = '';
  for (let i = 0; i < n; i++) {
    out += i < 5 ? chars[Math.floor(Math.random() * chars.length)]
      : nums[Math.floor(Math.random() * nums.length)];
  }
  return out;
}

function createMailbox(typeKey, opts) {
  const options = opts || {};
  const type = TYPES[typeKey] || TYPES['24h'];
  const data = get();
  if (!options.force && quotaLeft(data) <= 0) return { ok: false, reason: 'quota' };
  const name = options.name || randomName();
  const domain = options.domain || type.domains[Math.floor(Math.random() * type.domains.length)];
  const now = Date.now();
  const box = {
    id: 'm' + now + Math.floor(Math.random() * 1000),
    name: name,
    domain: domain,
    type: type.key,
    address: name + '@' + domain,
    createdAt: now,
    expireAt: now + type.duration,
    favorite: false
  };
  const prev = data.current[type.key];
  data.current[type.key] = box;
  data.history = [box].concat(data.history.filter(item => item.address !== box.address)).slice(0, 100);
  data.quotaUsed = (data.quotaUsed || 0) + 1;
  data.todayCreated = (data.todayCreated || 0) + 1;
  data.totalCreated = (data.totalCreated || 0) + 1;
  if (!prev) data.totalCreated = data.totalCreated;
  save(data);
  return { ok: true, box: box };
}

function activate(box) {
  const data = get();
  const key = box.type || '24h';
  data.current[key] = box;
  save(data);
  return box;
}

function setFavorite(address, favorite) {
  const data = get();
  Object.keys(data.current).forEach(k => {
    const b = data.current[k];
    if (b && b.address === address) b.favorite = !!favorite;
  });
  data.history.forEach(b => { if (b.address === address) b.favorite = !!favorite; });
  save(data);
}

function removeHistory(address) {
  const data = get();
  data.history = data.history.filter(b => b.address !== address);
  save(data);
}

function addReceived(count) {
  const data = get();
  data.todayReceived = (data.todayReceived || 0) + (count || 1);
  save(data);
}

function sign() {
  const data = get();
  const today = dayKey();
  if (data.signDays.indexOf(today) < 0) data.signDays.push(today);
  save(data);
  return data.signDays.length;
}

function addExtraQuota(n) {
  const data = get();
  data.quotaExtra = (data.quotaExtra || 0) + (n || 0);
  save(data);
  return data;
}

function addNotify(n) {
  const data = get();
  data.notifySubscribed = Math.min(NOTIFY_LIMIT, (data.notifySubscribed || 0) + (n || 1));
  save(data);
  return data;
}

function resetNotify() {
  const data = get();
  data.notifySubscribed = 0;
  save(data);
  return data;
}

function isExpired(box, now) {
  return !box || (box.expireAt || 0) <= (now || Date.now());
}

function remainText(box, now) {
  if (!box) return '';
  const t = (box.expireAt || 0) - (now || Date.now());
  if (t <= 0) return '该邮箱已失效';
  const sec = Math.floor(t / 1000);
  if (sec < 3600) {
    const m = Math.floor(sec / 60);
    if (m <= 0) return '剩余 ' + sec + '秒';
    return '剩余 ' + m + '分钟';
  }
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (days > 0) return '剩余 ' + days + '天 ' + hours + '时 ' + mins + '分';
  return '剩余 ' + hours + '时 ' + mins + '分';
}

module.exports = {
  TYPES, FREE_QUOTA, NOTIFY_LIMIT,
  get, save, ensure, emptyData,
  quotaTotal, quotaLeft,
  createMailbox, activate, setFavorite, removeHistory,
  addReceived, sign, addExtraQuota, addNotify, resetNotify,
  isExpired, remainText, dayKey, randomName
};
