const app = getApp();
const store = require('../../../../utils/mailpro-store.js');
const nav = require('../../../../utils/mailpro-nav.js');
const fmt = require('../../../../utils/mailpro-format.js');

Page({
  data: {
    headerHeight: 64,
    statusBarHeight: 20,
    navBarHeight: 44,
    keyword: '',
    filter: 'all',
    filters: [
      { key: 'all', label: '全部' },
      { key: 'alive', label: '未过期' },
      { key: 'dead', label: '已失效' }
    ],
    list: [],
    total: 0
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
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 1 });
    }
    this.load();
    this.startTimer();
  },

  onHide() { this.stopTimer(); },
  onUnload() { this.stopTimer(); },

  startTimer() {
    this.stopTimer();
    this.timer = setInterval(() => this.load(), 10000);
  },

  stopTimer() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
  },

  load() {
    const data = store.get();
    const keyword = (this.data.keyword || '').toLowerCase();
    const filter = this.data.filter;
    const list = (data.history || []).map(box => {
      const expired = store.isExpired(box);
      const type = store.TYPES[box.type] || store.TYPES['24h'];
      return Object.assign({}, box, {
        typeLabel: type.label,
        md: fmt.md(box.createdAt),
        hm: fmt.hm(box.createdAt),
        remain: store.remainText(box),
        expired: expired
      });
    }).filter(item => {
      if (keyword && item.address.toLowerCase().indexOf(keyword) < 0) return false;
      if (filter === 'alive' && item.expired) return false;
      if (filter === 'dead' && !item.expired) return false;
      return true;
    });
    this.setData({ list: list, total: (data.history || []).length });
  },

  onSearch(e) {
    this.setData({ keyword: e.detail.value }, () => this.load());
  },

  clearKeyword() {
    this.setData({ keyword: '' }, () => this.load());
  },

  pickFilter(e) {
    this.setData({ filter: e.currentTarget.dataset.key }, () => this.load());
  },

  copy(e) {
    const address = e.currentTarget.dataset.address;
    wx.setClipboardData({ data: address, success: () => wx.showToast({ title: '已复制', icon: 'none' }) });
  },

  use(e) {
    const address = e.currentTarget.dataset.address;
    const item = this.data.list.filter(i => i.address === address)[0];
    if (!item) return;
    if (item.expired) {
      wx.showModal({
        title: '该邮箱已失效',
        content: '失效邮箱无法继续使用，是否重新生成一个同类邮箱？',
        confirmText: '重新生成',
        success: res => {
          if (!res.confirm) return;
          const created = store.createMailbox(item.type, {});
          if (!created.ok) {
            wx.showToast({ title: '今日额度已用完', icon: 'none' });
            return;
          }
          wx.redirectTo({ url: '/pages/tools/mailpro/home/home' });
        }
      });
      return;
    }
    store.activate(item);
    wx.redirectTo({ url: '/pages/tools/mailpro/home/home' });
  },

  onLongPress(e) {
    const address = e.currentTarget.dataset.address;
    wx.showModal({
      title: '删除记录',
      content: '仅从历史记录中移除，不影响邮箱本身。',
      confirmText: '删除',
      success: res => {
        if (!res.confirm) return;
        store.removeHistory(address);
        this.load();
      }
    });
  },

  hideTip() {
    wx.showToast({ title: '仅显示最近 100 条记录', icon: 'none' });
  },

  goHome() {
    wx.redirectTo({ url: '/pages/tools/mailpro/home/home' });
  }
});
