(() => {
  'use strict';
  const { metro, patcher, themes, logger } = vendetta;
  const React = metro.common.React;
  const RN = metro.common.ReactNative;
  const { View, Image, Text, ScrollView, Appearance, AppState, StyleSheet } = RN;
  const WALLPAPER = 'https://raw.githubusercontent.com/gkpettitt/snowy-itachi/main/file_0000000034088212896ee14868e6e50e.png';
  const channelNames = new Set(['ChannelList','GuildChannelList','GuildChannels','GuildChannelsList','ChannelsList','ChannelListContainer','GuildChannelListContainer','GuildChannelListView','ChannelListScreen','GuildChannelListScreen','GuildChannelListConnected','GuildChannelsPanel']);
  const railNames = new Set(['GuildsBar','HomePanelContent','HomeDrawerPanelContent','GuildsBarContainer']);
  const undo = [], wrappers = new WeakMap(), found = new Set();
  let running = false, status = 'Not started', panelHits = 0, railHits = 0, switched = '', timer;
  let mode = 'dark';
  const palette = () => mode === 'light'
    ? { rail:'#BCCFDF', tint:'rgba(230,239,245,0.82)', base:'#E6EFF5' }
    : { rail:'#110E16', tint:'rgba(29,22,32,0.64)', base:'#2D222D' };
  const fill = {position:'absolute',top:0,right:0,bottom:0,left:0};
  function nameOf(t) {
    for (let i=0;t && i<5;i++) {
      for (const n of [t.displayName,t.name]) if (channelNames.has(n)||railNames.has(n)) return n;
      t=t.type||t.render;
    }
    return '';
  }
  function allThemes() { return Object.values(themes.themes || {}).filter(t=>t && t.data); }
  function family(t) { return /^(Snowy Uchiha Christmas|Midnight Uchiha Christmas|Uchiha Christmas)/i.test(t?.data?.name || ''); }
  function sync(scheme) {
    if (!running) return;
    try {
      mode = (scheme || Appearance?.getColorScheme?.()) === 'light' ? 'light' : 'dark';
      const installed = allThemes();
      const current = installed.find(t=>t.selected);
      if (!current || !family(current)) { status='Select an Uchiha Christmas theme first.'; return; }
      const prefix = mode==='light'?'Snowy Uchiha Christmas':'Midnight Uchiha Christmas';
      const candidates = installed.filter(t=>t.data.name.startsWith(prefix));
      const target = candidates.find(t=>/Sidebar Edition/i.test(t.data.name)) || candidates[0];
      if (!target) { status='Install both original light and dark themes for automatic switching.'; return; }
      if (target.id !== current.id) {
        if (switched === target.id) { status='Theme switch requested; reopen Discord if needed.'; return; }
        switched = target.id;
        const result=themes.selectTheme(target.id);
        if (result && typeof result.catch==='function') result.catch(e=>{status='Theme switch failed';switched='';logger.warn(String(e));});
      } else switched='';
      status='Android reports '+mode+' • '+target.data.name;
    } catch(e) { status='Appearance switch unavailable'; logger.warn(String(e)); }
  }
  function flat(style) { try { return StyleSheet.flatten(style)||{}; } catch {return {}; } }
  function viewLike(el) {
    const t=el?.type;
    return t===View || t===RN.Animated?.View || t==='RCTView' || t==='View';
  }
  function neutral(bg) {
    if (typeof bg!=='string') return false;
    const c=bg.toLowerCase().replace(/\s/g,'');
    if (['white','black','#fff','#000','#ffffff','#000000','#f7f7f7','#f2f2f2','#f0f0f0','#e6eff5','#fff9f0','#d4e2ec','#18151d','#241f29','#2d222d','#382b39','#bccfdf','#110e16'].includes(c)) return true;
    const m=/^#([0-9a-f]{6})$/.exec(c);
    if(m){const v=m[1].match(/../g).map(x=>parseInt(x,16));return Math.max(...v)-Math.min(...v)<=14;}
    const rgb=/^rgba?\((\d+),(\d+),(\d+)(?:,([\d.]+))?\)$/.exec(c);
    return !!rgb && (rgb[4]===undefined||Number(rgb[4])>.8) && Math.max(+rgb[1],+rgb[2],+rgb[3])-Math.min(+rgb[1],+rgb[2],+rgb[3])<=14;
  }
  // Only process existing view containers inside the identified drawer render tree.
  // Leave row highlights, icons, text, images and event handlers alone.
  function clearSurfaces(el, depth) {
    if (!React.isValidElement(el)||depth<0) return el;
    const props=el.props||{}, s=flat(props.style), changes={};
    const structural = s.flex===1 || s.flexGrow===1 || s.height==='100%' || s.position==='absolute';
    if (viewLike(el) && structural && neutral(s.backgroundColor)) changes.style=[props.style,{backgroundColor:'transparent'}];
    if (props.children && typeof props.children!=='function') {
      const next=React.Children.map(props.children,c=>clearSurfaces(c,depth-1));
      if(next!==null && next!==undefined) changes.children=next;
    }
    return Object.keys(changes).length?React.cloneElement(el,changes):el;
  }
  function decorate(el,kind,depth=0) {
    if(!running||!React.isValidElement(el)||depth>3) return el;
    const p=el.props||{};
    if (!viewLike(el)) {
      if (React.isValidElement(p.children)) {
        const child=decorate(p.children,kind,depth+1);
        if(child!==p.children) return React.cloneElement(el,{},child);
      }
      return el;
    }
    if(kind==='rail') {
      railHits++;
      return React.cloneElement(el,{style:[p.style,{backgroundColor:palette().rail}]});
    }
    // The image is a non-interactive first child so it does not intercept gestures.
    panelHits++;
    const children=React.Children.map(p.children,c=>clearSurfaces(c,4));
    return React.cloneElement(el,{style:[p.style,{backgroundColor:palette().base,overflow:'hidden'}]},
      React.createElement(View,{key:'itachi-wallpaper',pointerEvents:'none',style:fill},
        React.createElement(Image,{source:{uri:WALLPAPER},resizeMode:'cover',style:fill}),
        React.createElement(View,{style:[fill,{backgroundColor:palette().tint}]})),children);
  }
  function renderSafely(result,kind){try{return decorate(result,kind);}catch(e){logger.warn('Drawer styling skipped: '+String(e));return result;}}
  function wrapperFor(type,name) {
    if(wrappers.has(type)) return wrappers.get(type);
    const kind=railNames.has(name)?'rail':'channel';
    let result;
    if (typeof type==='function' && !type.prototype?.isReactComponent) {
      result=function ItachiDrawer(props){return renderSafely(type(props),kind);};
    } else if (type && typeof type==='object' && typeof type.render==='function' && React.forwardRef) {
      result=React.forwardRef(function ItachiDrawerRef(props,ref){return renderSafely(type.render(props,ref),kind);});
    } else if(type && typeof type==='object' && type.type && React.memo) {
      const wrapped=wrapperFor(type.type,name);
      if(wrapped!==type.type) result=React.memo(wrapped,type.compare||undefined);
    }
    result=result||type;
    wrappers.set(type,result);
    return result;
  }
  function intercept(args,ret) {
    if(!running||!ret||!ret.type) return;
    try {
      const name=nameOf(ret.type);
      if(!name) return;
      found.add(name);
      const wrapped=wrapperFor(ret.type,name);
      if(wrapped!==ret.type) return {...ret,type:wrapped};
    }catch(e){logger.warn('Drawer hook skipped: '+String(e));}
  }
  function onLoad() {
    running=true;
    try {
      const jsx=metro.findByProps('jsx','jsxs');
      for(const key of ['jsx','jsxs']) if(typeof jsx?.[key]==='function') undo.push(patcher.after(key,jsx,intercept));
      if(typeof React.createElement==='function') undo.push(patcher.after('createElement',React,intercept));
    }catch(e){logger.warn('Drawer hooks unavailable: '+String(e));}
    try {
      const sub=Appearance?.addChangeListener?.(({colorScheme})=>sync(colorScheme));
      if(sub) undo.push(()=>sub.remove());
      const app=AppState?.addEventListener?.('change',s=>{if(s==='active')sync();});
      if(app) undo.push(()=>app.remove());
    }catch(e){logger.warn('Appearance listener unavailable: '+String(e));}
    sync(); timer=setTimeout(()=>sync(),1500);
  }
  function onUnload(){running=false;clearTimeout(timer);for(const f of undo.splice(0).reverse()){try{f();}catch{}}}
  function Settings(){
    const [tick,setTick]=React.useState(0);
    const fg=mode==='light'?'#302931':'#F7EDE8';
    const line=(s)=>React.createElement(Text,{style:{color:fg,fontSize:15,marginBottom:12}},s);
    return React.createElement(ScrollView,{contentContainerStyle:{padding:16,backgroundColor:palette().base}},
      line('Adaptive Itachi • experimental v0.1'),line(status),line('Drawer matches: '+([...found].join(', ')||'none yet')),
      line('Channel wallpaper renders: '+panelHits+' • Server rail renders: '+railHits),
      line('If the counts stay at zero after opening your channel drawer, this Discord build uses a different component name.'),
      React.createElement(RN.Button,{title:'Refresh status',onPress:()=>{sync();setTick(tick+1);}}),
      line('Disable the plugin and restart Discord to undo the drawer hooks.'));
  }
  return {onLoad,onUnload,settings:Settings};
})()
