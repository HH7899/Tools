const mail = require('../../../../utils/mailpro-mail.js');
const nav = require('../../../../utils/mailpro-nav.js');
const fmt = require('../../../../utils/mailpro-format.js');

Page({
  data: {
    headerHeight: 64,
    statusBarHeight: 20,
    navBarHeight: 44,
    id: '',
    address: '',
    mode: 'html',
    modes: [
      { key: 'html', label: '网页模式' },
      { key: 'text', label: '纯文本' },
      { key: 'plain', label: '一般模式' }
    ],
    subject: '',
    fromName: '',
    fromAddr: '',
    toAddr: '',
    timeText: '',
    bodyLines: [],
    text: '',
    loading: true
  },

  onLoad(options) {
    const g = nav.metrics();
    this.setData({
      headerHeight: g.headerHeight,
      statusBarHeight: g.statusBarHeight,
      navBarHeight: g.navBarHeight
    });
    const id = decodeURIComponent(options.id || '');
    const address = decodeURIComponent(options.address || '');
    const type = decodeURIComponent(options.type || '24h');
    const box = { address: address, type: type };
    this.setData({ id: id, address: address, toAddr: address });

    mail.getMessage(box, id).then(msg => {
      this.setData({
        subject: msg.subject || '(无主题)',
        fromName: msg.fromName || '未知发件人',
        fromAddr: msg.fromAddr || '',
        timeText: msg.createdAt ? fmt.ymdhms(msg.createdAt) : '',
        text: msg.text || '',
        bodyLines: (msg.text || '').split('\n').filter(Boolean),
        loading: false
      });
    }).catch(() => {
      this.setData({ loading: false, subject: '邮件加载失败', bodyLines: ['该邮件暂时无法读取，请返回刷新后重试。'] });
    });
  },

  switchMode(e) {
    this.setData({ mode: e.currentTarget.dataset.key });
  },

  copyFrom() {
    wx.setClipboardData({ data: this.data.fromAddr, success: () => wx.showToast({ title: '已复制发件人', icon: 'none' }) });
  },

  copyTo() {
    wx.setClipboardData({ data: this.data.toAddr, success: () => wx.showToast({ title: '已复制收件人', icon: 'none' }) });
  },

  back() {
    wx.navigateBack();
  }
});
