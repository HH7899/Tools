const app = getApp();
const store = require('../../../../utils/mailpro-store.js');
const nav = require('../../../../utils/mailpro-nav.js');

Page({
  data: {
    headerHeight: 64,
    statusBarHeight: 20,
    navBarHeight: 44,
    received: 0,
    createdToday: 0,
    createdTotal: 0,
    left: 0,
    used: 0,
    total: 0,
    free: 10,
    extra: 0,
    leftPercent: 100,
    notifyLimit: 20,
    notifyUsed: 0,
    notifyLeft: 20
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
      this.getTabBar().setData({ selected: 2 });
    }
    this.load();
  },

  load() {
    const d = store.get();
    const total = store.quotaTotal(d);
    const left = store.quotaLeft(d);
    this.setData({
      received: d.todayReceived || 0,
      createdToday: d.todayCreated || 0,
      createdTotal: d.totalCreated || 0,
      left: left,
      used: d.quotaUsed || 0,
      total: total,
      free: store.FREE_QUOTA,
      extra: d.quotaExtra || 0,
      leftPercent: Math.round((left / total) * 100),
      notifyUsed: d.notifySubscribed || 0,
      notifyLeft: Math.max(0, store.NOTIFY_LIMIT - (d.notifySubscribed || 0))
    });
  },

  showQuotaHelp() {
    wx.showModal({
      title: '额度说明',
      content: '免费额度每天 0 点重置，每天可创建 10 个邮箱。',
      showCancel: false,
      confirmText: '知道了'
    });
  },


});
