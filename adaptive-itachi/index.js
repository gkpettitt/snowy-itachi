(() => {
  'use strict';
  const { metro, patcher, themes, logger } = vendetta;
  const React = metro.common.React;
  const RN = metro.common.ReactNative;
  const { View, Image, Text, ScrollView, Appearance, AppState, StyleSheet } = RN;
  const WALLPAPER = 'https://raw.githubusercontent.com/gkpettitt/snowy-itachi/main/hashirama-madara-channels.png';
  const RAIL_WALLPAPER = 'https://raw.githubusercontent.com/gkpettitt/snowy-itachi/main/christmas-scroll-rail-narrow.png';
  const channelNames = new Set(['ChannelList','GuildChannelList','GuildChannels','GuildChannelsList','ChannelsList','ChannelListContainer','GuildChannelListContainer','GuildChannelListView','ChannelListScreen','GuildChannelListScreen','GuildChannelListConnected','GuildChannelsPanel']);
  const headerNames = new Set(['GuildHeader','GuildChannelListHeader','ChannelListHeader','ServerHeader','GuildHeaderContainer','GuildHeaderConnected','GuildChannelHeader','GuildChannelListHeaderContainer','GuildHeaderView','GuildHeaderContent','GuildHeaderComponent','GuildNavigationHeader','GuildHeaderWithBanner','GuildHeaderBanner','GuildBannerHeader','GuildChannelListBanner']);
  const railNames = new Set(['GuildsBar','HomePanelContent','HomeDrawerPanelContent','GuildsBarContainer']);
  const listNames = new Set(['FlashList','RecyclerListView','VirtualizedList','FlatList','SectionList','ScrollView']);
  const undo = [], wrappers = new WeakMap(), found = new Set();
  const listeners = new Set();
  const Scope = React.createContext(null);
  const surfaceWrappers = new WeakMap();
  const primitiveWrappers = new Map();
  const textWrappers = new WeakMap();
  const textPrimitiveWrappers = new Map();
  const surfaceTypes = new Set([View, RN.Animated?.View, RN.ScrollView, RN.FlatList, RN.SectionList, 'RCTView', 'View'].filter(Boolean));
  const textTypes = new Set([Text, RN.Animated?.Text, 'RCTText', 'Text'].filter(Boolean));
  let running = false, status = 'Not started', panelHits = 0, railHits = 0, switched = '', timer;
  let mode = 'dark', surfaceHits = 0, textHits = 0, headerHits = 0, skipIntercept = 0;
  const stats = { channel: { loads: 0, errors: 0, layout: 'not measured', nested: 0 }, rail: { loads: 0, errors: 0, layout: 'not measured', nested: 0 } };

  function element(type, props, ...children) {
    skipIntercept++;
    try { return React.createElement(type, props, ...children); }
    finally { skipIntercept--; }
  }

  function useMode() {
    const [current, setCurrent] = React.useState(mode);
    React.useEffect(() => {
      listeners.add(setCurrent); setCurrent(mode);
      return () => listeners.delete(setCurrent);
    }, []);
    return current;
  }

  const palette = (scheme = mode) => scheme === 'light'
    ? {
        rail: '#8C3036',
        railTint: 'rgba(255,230,224,0.04)',
        tint: 'rgba(244,238,245,0.62)',
        base: '#E6EFF5',
        textShadow: 'rgba(255,249,240,0.96)'
      }
    : {
        rail: '#44151D',
        railTint: 'rgba(20,9,15,0.08)',
        tint: 'rgba(29,22,32,0.55)',
        base: '#2D222D',
        textShadow: 'rgba(0,0,0,0)'
      };

  const fill = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 };
  const imageFill = { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' };
  const headerGreen = '#194537', headerButton = '#285747', headerInk = '#FFF4E0';

  function nameOf(t) {
    for (let i = 0; t && i < 5; i++) {
      for (const n of [t.displayName, t.name]) if (channelNames.has(n) || railNames.has(n) || headerNames.has(n)) return n;
      t = t.type || t.render;
    }
    return '';
  }

  function allThemes() { return Object.values(themes.themes || {}).filter(t => t && t.data); }
  function family(t) { return /^(Snowy Uchiha Christmas|Midnight Uchiha Christmas|Uchiha Christmas)/i.test(t?.data?.name || ''); }

  function sync(scheme) {
    if (!running) return;
    try {
      const nextMode = (scheme || Appearance?.getColorScheme?.()) === 'light' ? 'light' : 'dark';
      if (nextMode !== mode) { mode = nextMode; for (const notify of listeners) notify(mode); }
      const installed = allThemes();
      const current = installed.find(t => t.selected);
      if (!current || !family(current)) { status = 'Select an Uchiha Christmas theme first.'; return; }
      const prefix = mode === 'light' ? 'Snowy Uchiha Christmas' : 'Midnight Uchiha Christmas';
      const candidates = installed.filter(t => t.data.name.startsWith(prefix));
      const target = candidates.find(t => /Sidebar Edition/i.test(t.data.name)) || candidates[0];
      if (!target) { status = 'Install both original light and dark themes for automatic switching.'; return; }
      if (target.id !== current.id) {
        if (switched === target.id) { status = 'Theme switch requested; reopen Discord if needed.'; return; }
        switched = target.id;
        const result = themes.selectTheme(target.id);
        if (result && typeof result.catch === 'function') result.catch(e => { status = 'Theme switch failed'; switched = ''; logger.warn(String(e)); });
      } else switched = '';
      status = 'Android reports ' + mode + ' • ' + target.data.name;
    } catch (e) {
      status = 'Appearance switch unavailable';
      logger.warn(String(e));
    }
  }

  function flat(style) { try { return StyleSheet.flatten(style) || {}; } catch { return {}; } }

  function neutral(bg) {
    if (typeof bg === 'number') { const n = bg >>> 0; if ((n >>> 24) < 200) return false; bg = '#' + (n & 0xffffff).toString(16).padStart(6, '0'); }
    if (typeof bg !== 'string') return false;
    const c = bg.toLowerCase().replace(/\s/g, '');
    if (['white','black','#fff','#000','#ffffff','#000000','#f7f7f7','#f2f2f2','#f0f0f0','#e6eff5','#fff9f0','#d4e2ec','#18151d','#241f29','#2d222d','#382b39','#bccfdf','#110e16'].includes(c)) return true;
    const m = /^#([0-9a-f]{6})(?:ff)?$/.exec(c);
    if (m) { const v = m[1].match(/../g).map(x => parseInt(x, 16)); return Math.max(...v) - Math.min(...v) <= 28; }
    const rgb = /^rgba?\((\d+),(\d+),(\d+)(?:,([\d.]+))?\)$/.exec(c);
    return !!rgb && (rgb[4] === undefined || Number(rgb[4]) > .8) && Math.max(+rgb[1], +rgb[2], +rgb[3]) - Math.min(+rgb[1], +rgb[2], +rgb[3]) <= 28;
  }

  function listLike(t) {
    for (let i = 0; t && i < 4; i++, t = t.type || t.render) {
      if (listNames.has(t.name) || listNames.has(t.displayName)) return true;
    }
    return false;
  }

  function neutralStyle(style, isList = false) {
    const s = flat(style);
    const structural = isList || (typeof s.flex === 'number' && s.flex > 0) || s.flexGrow === 1 || s.height === '100%' || s.width === '100%' || ((s.position === 'absolute') && s.top !== undefined && s.bottom !== undefined) || (s.minHeight === '100%');
    return structural && neutral(s.backgroundColor);
  }

  function isTextLike(type) {
    if (textTypes.has(type)) return true;
    return type?.name === 'Text' || type?.displayName === 'Text' || type?.type?.name === 'Text' || type?.type?.displayName === 'Text';
  }

  function surfaceFor(type) {
    const cache = typeof type === 'string' ? primitiveWrappers : surfaceWrappers;
    if (cache.has(type)) return cache.get(type);
    const Wrapped = React.forwardRef(function ItachiScopedSurface(props, ref) {
      const scope = React.useContext(Scope);
      const next = { ...props };
      if (ref != null) next.ref = ref;
      if (running && scope === 'header') {
        const bg = flat(props.style).backgroundColor;
        if (neutral(bg)) {
          const st = flat(props.style);
          next.style = [props.style, {backgroundColor: (st.borderRadius >= 5 && st.flex !== 1) ? headerButton : headerGreen}];
        }
      } else if (running && scope) {
        const isList = listLike(type) || type === RN.ScrollView || type === RN.FlatList || type === RN.SectionList;
        if (neutralStyle(props.style, isList)) { next.style = [props.style, { backgroundColor: 'transparent' }]; surfaceHits++; }
        if (isList && neutralStyle(props.contentContainerStyle, true)) { next.contentContainerStyle = [props.contentContainerStyle, { backgroundColor: 'transparent' }]; surfaceHits++; }
      }
      return element(type, next);
    });
    cache.set(type, Wrapped);
    return Wrapped;
  }

  function textFor(type) {
    const cache = typeof type === 'string' ? textPrimitiveWrappers : textWrappers;
    if (cache.has(type)) return cache.get(type);
    const Wrapped = React.forwardRef(function ItachiScopedText(props, ref) {
      const scope = React.useContext(Scope);
      const currentMode = useMode();
      const next = { ...props };
      if (ref != null) next.ref = ref;
      if (running && scope === 'header') {
        next.style = [props.style, {color: headerInk, textShadowColor: 'rgba(0,0,0,0.24)', textShadowOffset:{width:0,height:1}, textShadowRadius:1}];
        if (typeof props.color === 'string') next.color = headerInk;
      } else if (running && scope === 'channel' && currentMode === 'light') {
        next.style = [props.style, {
          textShadowColor: palette('light').textShadow,
          textShadowOffset: { width: 0, height: 0 },
          textShadowRadius: 3.2
        }];
        textHits++;
      }
      return element(type, next);
    });
    cache.set(type, Wrapped);
    return Wrapped;
  }

  function wrapperFor(type, name) {
    if (wrappers.has(type)) return wrappers.get(type);
    const kind = headerNames.has(name) ? 'header' : railNames.has(name) ? 'rail' : 'channel';
    const Wrapped = React.forwardRef(function ItachiDrawerBoundary(props, ref) {
      const parent = React.useContext(Scope);
      const currentMode = useMode();
      const next = { ...props };
      if (ref != null) next.ref = ref;
      const original = element(type, next);
      if (!running) return original;
      if (kind === 'header') {
        if (parent === 'header') return original;
        headerHits++;
        return element(Scope.Provider,{value:'header'},
          element(View,{style:{backgroundColor:headerGreen,borderTopLeftRadius:18,borderTopRightRadius:18,overflow:'hidden'}},original));
      }
      // Prefer the actual GuildsBar bounds if nested inside HomePanelContent.
      // Keep the outer rail art to preserve the decorated top edge.
      const innerRail = kind === 'rail' && parent === 'rail' && /GuildsBar/.test(name);
      if (parent === kind && !innerRail || kind === 'rail' && parent === 'railInner') { stats[kind].nested++; return original; }
      const pal = palette(currentMode);
      if (kind === 'rail') railHits++; else panelHits++;
      const rail = kind === 'rail';
      const info = stats[kind];
      const uri = rail ? RAIL_WALLPAPER : WALLPAPER;
      return element(Scope.Provider, { value: innerRail ? 'railInner' : kind },
        element(View, {
          style: { flex: 1, minHeight: 0, backgroundColor: rail ? pal.rail : pal.base, overflow: 'hidden', ...(rail ? {} : {borderTopLeftRadius:18,borderTopRightRadius:18}) },
          onLayout: e => { const l = e.nativeEvent.layout; info.layout = Math.round(l.width) + ' x ' + Math.round(l.height); }
        },
          element(View, { key: 'itachi-wallpaper', pointerEvents: 'none', style: fill },
            element(Image, {
              source: { uri },
              resizeMode: rail ? 'stretch' : 'cover',
              style: imageFill,
              onLoad: () => { info.loads++; },
              onError: e => { info.errors++; logger.warn(kind + ' image failed: ' + String(e?.nativeEvent?.error || '')); }
            }),
            element(View, { style: [fill, { backgroundColor: rail ? pal.railTint : pal.tint }] })
          ),
          original
        )
      );
    });
    wrappers.set(type, Wrapped);
    return Wrapped;
  }

  function intercept(args, ret) {
    if (!running || skipIntercept || !ret || !ret.type) return;
    try {
      const type = ret.type;
      const id = ret.props?.nativeID || ret.props?.testID;
      const name = nameOf(type) || (typeof id === 'string' && /^(guild|server)[-_]?(channel[-_]?list[-_]?)?header(?:[-_]?container)?$/i.test(id) ? 'GuildHeader' : '');
      if (name && (typeof type === 'function' || (type && typeof type === 'object'))) {
        found.add(name);
        return { ...ret, type: wrapperFor(type, name) };
      }
      if (isTextLike(type)) return { ...ret, type: textFor(type) };
      if (surfaceTypes.has(type) || listLike(type)) {
        const p = ret.props || {};
        const isList = listLike(type) || type === RN.ScrollView || type === RN.FlatList || type === RN.SectionList;
        if (neutral(flat(p.style).backgroundColor) || neutralStyle(p.style, isList) || (isList && neutralStyle(p.contentContainerStyle, true))) return { ...ret, type: surfaceFor(type) };
      }
    } catch (e) {
      logger.warn('Drawer hook skipped: ' + String(e));
    }
  }

  function onLoad() {
    running = true;
    try {
      const jsx = metro.findByProps('jsx', 'jsxs');
      for (const key of ['jsx', 'jsxs']) if (typeof jsx?.[key] === 'function') undo.push(patcher.after(key, jsx, intercept));
      if (typeof React.createElement === 'function') undo.push(patcher.after('createElement', React, intercept));
    } catch (e) { logger.warn('Drawer hooks unavailable: ' + String(e)); }
    try {
      const sub = Appearance?.addChangeListener?.(({ colorScheme }) => sync(colorScheme));
      if (sub) undo.push(() => sub.remove());
      const app = AppState?.addEventListener?.('change', s => { if (s === 'active') sync(); });
      if (app) undo.push(() => app.remove());
    } catch (e) { logger.warn('Appearance listener unavailable: ' + String(e)); }
    sync();
    timer = setTimeout(() => sync(), 1500);
  }

  function onUnload() {
    running = false; clearTimeout(timer);
    for (const f of undo.splice(0).reverse()) { try { f(); } catch {} }
  }

  function Settings() {
    const [tick, setTick] = React.useState(0);
    const fg = mode === 'light' ? '#302931' : '#F7EDE8';
    const line = s => React.createElement(Text, { style: { color: fg, fontSize: 15, marginBottom: 12 } }, s);
    return React.createElement(ScrollView, { contentContainerStyle: { padding: 16, backgroundColor: palette().base } },
      line('Adaptive Itachi • experimental v0.7'),
      line(status),
      line('Drawer matches: ' + ([...found].join(', ') || 'none yet')),
      line('Channel wallpaper renders: ' + panelHits + ' • Server rail renders: ' + railHits),
      line('Cleared drawer surfaces: ' + surfaceHits + ' • Text shadowed: ' + textHits + ' • Evergreen headers: ' + headerHits),
      ...['channel','rail'].map(k => line(k + ' layout: ' + stats[k].layout + ' • loads: ' + stats[k].loads + ' • errors: ' + stats[k].errors + ' • nested: ' + stats[k].nested)),
      line('Open the channel drawer before refreshing. Disable the plugin and restart Discord to undo the drawer hooks.'),
      React.createElement(RN.Button, { title: 'Refresh status', onPress: () => { sync(); setTick(tick + 1); } })
    );
  }

  return { onLoad, onUnload, settings: Settings };
})();
