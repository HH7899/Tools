const app = getApp();
const store = require('../../../../utils/mailpro-store.js');
const nav = require('../../../../utils/mailpro-nav.js');
const mail = require('../../../../utils/mailpro-mail.js');
const fmt = require('../../../../utils/mailpro-format.js');

const TYPES = [
  { key: '10min', label: '10分钟邮箱' },
  { key: '24h', label: '24小时邮箱' },
  { key: '7d', label: '7天邮箱' }
];

Page({
  data: {
    headerHeight: 64,
    statusBarHeight: 20,
    navBarHeight: 44,
    types: TYPES,
    type: '24h',
    typesLabel: '24小时邮箱',
    box: null,
    name: '',
    domain: '',
    emails: [],
    mailCount: 0,
    countdown: 5,
    remain: '',
    quotaLeft: 0,
    favorite: false,
    showCustom: false,
    customName: '',
    customDomain: '',
    customDomains: []
  },

  goBack() {
    wx.navigateBack({
      fail: function () { wx.redirectTo({ url: '/pages/index/index' }) }
    })
  },

  onLoad() {
    const g = nav.metrics();
    this.setData({
      headerHeight: g.headerHeight,
      statusBarHeight: g.statusBarHeight,
      navBarHeight: g.navBarHeight
    });
    const data = store.get();
    let type = '24h';
    let box = data.current[type];
    if (!box || store.isExpired(box)) {
      const res = store.createMailbox(type, {});
      box = res.ok ? res.box : null;
    }
    this.applyBox(box, type);
    this.tick();
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0 });
    }
    this.refreshQuota();
    this.startTimer();
    this.refresh(false);
  },

  onHide() { this.stopTimer(); },
  onUnload() { this.stopTimer(); },

  startTimer() {
    this.stopTimer();
    this.timer = setInterval(() => this.tick(), 1000);
  },

  stopTimer() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
  },

  tick() {
    const box = this.data.box;
    if (!box) return;
    const remain = store.remainText(box);
    let countdown = this.data.countdown - 1;
    if (countdown <= 0) {
      countdown = 5;
      this.refresh(false);
    }
    this.setData({ remain: remain, countdown: countdown });
  },

  applyBox(box, type) {
    if (!box) {
      this.setData({ box: null, name: '', domain: '', emails: [], remain: '', favorite: false });
      return;
    }
    this.setData({
      box: box,
      type: type || box.type,
      typesLabel: (TYPES.filter(t => t.key === (type || box.type))[0] || TYPES[1]).label,
      name: box.name,
      domain: box.domain,
      remain: store.remainText(box),
      favorite: !!box.favorite,
      customDomain: box.domain
    });
    this.refresh(true);
  },

  switchType(e) {
    const type = e.currentTarget.dataset.type;
    if (type === this.data.type) return;
    const data = store.get();
    let box = data.current[type];
    if (!box || store.isExpired(box)) {
      const res = store.createMailbox(type, {});
      if (!res.ok) { this.quotaTip(); return; }
      box = res.box;
    }
    this.setData({ countdown: 5 });
    this.applyBox(box, type);
    this.refreshQuota();
  },

  refreshQuota() {
    const data = store.get();
    this.setData({ quotaLeft: store.quotaLeft(data) });
  },

  refresh(showToast) {
    const box = this.data.box;
    if (!box) return;
    const that = this;
    mail.listMessages(box).then(list => {
      const items = (list || []).map(item => Object.assign({}, item, {
        timeText: fmt.mdhm(item.createdAt),
        desc: item.intro || fmt.shortText(item.text, 40)
      }));
      that.setData({ emails: items, mailCount: (list || []).length });
      if (showToast) wx.showToast({ title: '已刷新', icon: 'none' });
    }).catch(() => {
      that.setData({ emails: [], mailCount: 0 });
      if (showToast) wx.showToast({ title: '刷新失败，请检查网络', icon: 'none' });
    });
  },

  manualRefresh() {
    this.setData({ countdown: 5 });
    this.refresh(true);
  },

  quotaTip() {
    wx.showModal({
      title: '今日额度已用完',
      content: '免费额度每天 0 点重置，明天再来即可继续创建。',
      confirmText: '知道了',
      showCancel: false
    });
  },

  copyAddress() {
    const box = this.data.box;
    if (!box) return;
    wx.setClipboardData({
      data: box.address,
      success: () => wx.showToast({ title: '邮箱已复制', icon: 'none' })
    });
  },

  toggleFav() {
    const box = this.data.box;
    if (!box) return;
    const favorite = !this.data.favorite;
    store.setFavorite(box.address, favorite);
    this.setData({ favorite: favorite });
    wx.showToast({ title: favorite ? '已收藏' : '已取消收藏', icon: 'none' });
  },

  changeMailbox() {
    const res = store.createMailbox(this.data.type, {});
    if (!res.ok) { this.quotaTip(); return; }
    this.setData({ countdown: 5 });
    this.applyBox(res.box, this.data.type);
    this.refreshQuota();
    wx.showToast({ title: '已生成新邮箱', icon: 'none' });
  },

  openCustom() {
    const box = this.data.box;
    this.setData({
      showCustom: true,
      customName: '',
      customDomain: box ? box.domain : '',
      customDomains: store.TYPES[this.data.type].domains
    });
  },

  closeCustom() {
    this.setData({ showCustom: false });
  },

  onCustomInput(e) {
    this.setData({ customName: e.detail.value.trim() });
  },

  pickDomain(e) {
    this.setData({ customDomain: e.currentTarget.dataset.domain });
  },

  confirmCustom() {
    const name = this.data.customName;
    if (!name) { wx.showToast({ title: '请输入账号名', icon: 'none' }); return; }
    if (!/^[a-zA-Z0-9._-]{2,20}$/.test(name)) {
      wx.showToast({ title: '账号名仅支持字母数字._-', icon: 'none' });
      return;
    }
    const res = store.createMailbox(this.data.type, { name: name, domain: this.data.customDomain });
    if (!res.ok) { this.setData({ showCustom: false }); this.quotaTip(); return; }
    this.setData({ showCustom: false, countdown: 5 });
    this.applyBox(res.box, this.data.type);
    this.refreshQuota();
    wx.showToast({ title: '创建成功', icon: 'none' });
  },


  openMail(e) {
    const id = e.currentTarget.dataset.id;
    const box = this.data.box;
    if (!box) return;
    wx.navigateTo({
      url: '/pages/tools/mailpro/mail/detail?id=' + encodeURIComponent(id) + '&address=' + encodeURIComponent(box.address) + '&type=' + box.type
    });
  },


  noop() {}
});
