Component({
  data: {
    selected: 0,
    list: [
      { pagePath: '/pages/tools/mailpro/home/home', text: '首页', icon: '/assets/tab/home-g.png', iconActive: '/assets/tab/home.png' },
      { pagePath: '/pages/tools/mailpro/history/history', text: '历史邮箱', icon: '/assets/tab/history-g.png', iconActive: '/assets/tab/history.png' },
      { pagePath: '/pages/tools/mailpro/stats/stats', text: '统计', icon: '/assets/tab/stats-g.png', iconActive: '/assets/tab/stats.png' }
    ]
  },
  lifetimes: {
    attached() {
      const pages = getCurrentPages();
      const cur = pages.length ? '/' + pages[pages.length - 1].route : '';
      const idx = this.data.list.findIndex(function (x) { return x.pagePath === cur });
      if (idx >= 0) this.setData({ selected: idx });
    }
  },
  methods: {
    switchTab(e) {
      const index = Number(e.currentTarget.dataset.index);
      const path = e.currentTarget.dataset.path;
      if (index === this.data.selected) return;
      wx.redirectTo({ url: path });
      this.setData({ selected: index });
    }
  }
});
