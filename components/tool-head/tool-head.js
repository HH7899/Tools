Component({
  properties: {
    toolId: { type: String, value: '' },
    kicker: { type: String, value: '' },
    tname: { type: String, value: '' },
    tdesc: { type: String, value: '' },
    tchar: { type: String, value: '' },
    tcolor: { type: String, value: '' }
  },

  data: {
    view: {
      name: '常用工具',
      desc: '',
      char: '具',
      color: '#F26500',
      tint: 'rgba(242, 101, 0, 0.08)',
      kicker: 'TOOLS'
    }
  },

  observers: {
    'tname, tdesc, tchar, tcolor, kicker': function () {
      this.refresh()
    }
  },

  lifetimes: {
    attached() {
      this.refresh()
    }
  },

  methods: {
    refresh() {
      const color = this.data.tcolor || '#F26500'
      const view = {
        name: this.data.tname || '常用工具',
        desc: this.data.tdesc || '',
        char: this.data.tchar || '具',
        color: color,
        tint: this.hexA(color, 0.10),
        kicker: this.data.kicker || '常用工具'
      }
      this.setData({ view: view })
    },

    hexA(hex, alpha) {
      const text = String(hex || '').replace('#', '')
      if (text.length !== 6) return 'rgba(242, 101, 0, ' + alpha + ')'
      const r = parseInt(text.slice(0, 2), 16)
      const g = parseInt(text.slice(2, 4), 16)
      const b = parseInt(text.slice(4, 6), 16)
      return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')'
    }
  }
})
