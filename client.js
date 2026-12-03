window.__ModuleLoader__.load({
  id: 'dsh-plugin-still-in-business',
  factory(require) {
    const {createElement: h, useEffect, useState} = require('react');

    // 托管壳（fw 是唯一玩家前端）：本面板不再自绘经营界面，只负责把
    // 游戏服务端的 /fw?server=1 装进受限 iframe。经济、身份与动作权威
    // 全在服务端；插件侧继续经 /api/still-in-business/* 代理动作、观测与幕僚产物。
    const frameStyle = {border: '0', width: '100%', height: '100%', display: 'block', background: '#f4f3ee'};
    const noticeStyle = {
      height: '100%', display: 'grid', placeItems: 'center', padding: '24px',
      font: "14px/1.7 'PingFang SC','Microsoft YaHei',system-ui,sans-serif", color: '#52685c',
    };

    function Panel() {
      const [panelUrl, setPanelUrl] = useState(null);
      const [message, setMessage] = useState('正在加载经营面板…');
      useEffect(() => {
        let alive = true;
        fetch(new URL('api/still-in-business/panel/config', document.baseURI).href, {headers: {Accept: 'application/json'}})
          .then(response => response.json())
          .then(data => {
            if (!alive) return;
            if (data.ok && data.panelUrl) setPanelUrl(data.panelUrl);
            else setMessage(data.message || '商业模拟面板暂未配置。');
          })
          .catch(() => { if (alive) setMessage('暂时无法连接商业模拟，请稍后重试。'); });
        return () => { alive = false; };
      }, []);
      if (panelUrl) return h('iframe', {src: panelUrl, title: 'Still in Business', style: frameStyle});
      return h('div', {role: 'status', style: noticeStyle}, message);
    }

    function Icon() {
      return h('svg', {width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, 'aria-hidden': true},
        h('path', {d: 'M3 10h18M5 10v10h14V10M3 10l3-6h12l3 6M9 20v-6h6v6', strokeLinecap: 'round', strokeLinejoin: 'round'}));
    }

    return {
      name: 'still-in-business',
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: 'still-in-business', order: 51, label: () => '商业模拟',
        }, Icon));
        ctx.slots.inject('main', () => ctx.slots.register({name: 'main', key: 'still-in-business'}, Panel));
      },
    };
  },
});
