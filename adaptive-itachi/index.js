(() => {
  'use strict';
  const { metro, patcher, themes, logger } = vendetta;
  const React = metro.common.React;
  const RN = metro.common.ReactNative;
  const { View, Image, Text, ScrollView, Appearance, AppState, StyleSheet } = RN;
  const WALLPAPER = 'https://raw.githubusercontent.com/gkpettitt/snowy-itachi/main/hashirama-madara-channels.png';
  const RAIL_WALLPAPER = 'https://raw.githubusercontent.com/gkpettitt/snowy-itachi/main/christmas-scroll-rail-narrow.png';
  const channelNames = new Set(['ChannelList','GuildChannelList','GuildChannels','GuildChannelsList','ChannelsList','ChannelListContainer','GuildChannelListContainer','GuildChannelListView','ChannelListScreen','GuildChannelListScreen','GuildChannelListConnected','GuildChannelsPanel']);
  const railNames = new Set(['GuildsBar','HomePanelContent','HomeDrawerPanelContent','GuildsBarContainer']);
  const undo = [], wrappers = new WeakMap(), found = new Set();
  let running = false, status = 'Not started', panelHits = 0, railHits = 0, switched = '', timer;
  let mode = 'dark';
  const listeners = new Set();
  const config=vendetta.plugin?.storage || {};
  const flags={ink:config.ink===true,shadow:config.shadow===true,green:config.green===true,round:config.round===true,blueDot:config.blueDot===true};
  const HeaderScope=React.createContext(false);
  const headers=new Set(['GuildHeader','GuildChannelListHeader','ChannelListHeader','GuildHeaderContainer','GuildHeaderContent','GuildHeaderWithBanner','ServerHeader','ServerHeaderContent','GuildChannelListHeaderContent']);
  const textNames=new Set(['Text','NativeText','ThemedText','LegacyText','DiscordText','RedesignText','BaseText','TextPrimitive','ChannelName','ChannelNameText','ChannelListItemText']);
  const candidates=new Set();
  let textHits=0,headerHits=0,greenHits=0,roundHits=0;
  let dotHits=0;
  const textCache=new Map(),headerCache=new Map();
  function namesOf(t){const names=[];for(let i=0;t&&i<5;i++,t=t.type||t.render){if(typeof t==='string'){names.push(t);break;}for(const n of [t.displayName,t.name])if(typeof n==='string'&&n)names.push(n);}return names;}
  function sample(type,props){for(const n of namesOf(type))if(/channel.*(list|row|name|header)|guild.*header|server.*header|DCD.*(channel|guild)/i.test(n)&&candidates.size<30)candidates.add(n+' ['+Object.keys(props||{}).filter(k=>/color|style|radius|header|text/i.test(k)).slice(0,7).join(',')+']');}
  function isText(t){return t===Text||t===RN.Animated?.Text||t==='RCTText'||t==='RCTVirtualText'||namesOf(t).some(n=>textNames.has(n));}
  function typographyFor(type){
    if(textCache.has(type))return textCache.get(type);
    const Wrapped=React.forwardRef(function ItachiTypography(props,ref){
      const scope=React.useContext(Scope),inHeader=React.useContext(HeaderScope);
      const next={...props};if(ref!=null)next.ref=ref;
      const style=flat(props.style), color=style.color;
      if(running&&inHeader&&flags.green&&greenHits>0){next.style=[props.style,{color:'#FFF4E0'}];}
      else if(running&&scope==='channel'&&mode==='light'){
        const delta={};
        // Preserve explicitly colored badges/links. Only alter neutral label colors.
        if(flags.ink&&(color==null||neutral(color)))delta.color='#211C24';
        if(flags.shadow){delta.textShadowColor='rgba(255,249,240,0.98)';delta.textShadowOffset={width:0,height:0.7};delta.textShadowRadius=3;}
        if(Object.keys(delta).length){next.style=[props.style,delta];textHits++;}
      }
      return element(type,next);
    });
    textCache.set(type,Wrapped);return Wrapped;
  }
  function headerFor(type){
    if(headerCache.has(type))return headerCache.get(type);
    const Wrapped=React.forwardRef(function ItachiHeader(props,ref){const next={...props};if(ref!=null)next.ref=ref;headerHits++;return element(HeaderScope.Provider,{value:true},element(type,next));});
    headerCache.set(type,Wrapped);return Wrapped;
  }

  const Scope = React.createContext(null);
  const surfaceWrappers = new WeakMap();
  const primitiveWrappers = new Map();
  const surfaceTypes = new Set([View, RN.Animated?.View, RN.ScrollView, RN.FlatList, RN.SectionList, 'RCTView', 'View'].filter(Boolean));
  const listNames = new Set(['FlashList','RecyclerListView','VirtualizedList','FlatList','SectionList','ScrollView']);
  let surfaceHits=0, skipIntercept=0;
  const stats={channel:{loads:0,errors:0,layout:'not measured',nested:0},rail:{loads:0,errors:0,layout:'not measured',nested:0}};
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
  const palette = (scheme=mode) => scheme === 'light'
    ? { rail:'#8C3036', railTint:'rgba(255,230,224,0.03)', tint:'rgba(250,245,242,0.74)', base:'#E6EFF5' }
    : { rail:'#44151D', railTint:'rgba(20,9,15,0.06)', tint:'rgba(29,22,32,0.55)', base:'#2D222D' };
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
      const nextMode = (scheme || Appearance?.getColorScheme?.()) === 'light' ? 'light' : 'dark';
      if(nextMode!==mode){mode=nextMode;for(const notify of listeners) notify(mode);}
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
    if (typeof bg==='number') { const n=bg>>>0; if((n>>>24)<200)return false; bg='#'+(n&0xffffff).toString(16).padStart(6,'0'); }
    if (typeof bg!=='string') return false;
    const c=bg.toLowerCase().replace(/\s/g,'');
    if (['white','black','#fff','#000','#ffffff','#000000','#f7f7f7','#f2f2f2','#f0f0f0','#e6eff5','#fff9f0','#d4e2ec','#18151d','#241f29','#2d222d','#382b39','#bccfdf','#110e16'].includes(c)) return true;
    const m=/^#([0-9a-f]{6})(?:ff)?$/.exec(c);
    if(m){const v=m[1].match(/../g).map(x=>parseInt(x,16));return Math.max(...v)-Math.min(...v)<=28;}
    const rgb=/^rgba?\((\d+),(\d+),(\d+)(?:,([\d.]+))?\)$/.exec(c);
    return !!rgb && (rgb[4]===undefined||Number(rgb[4])>.8) && Math.max(+rgb[1],+rgb[2],+rgb[3])-Math.min(+rgb[1],+rgb[2],+rgb[3])<=28;
  }
  // Keep the original component mounted normally. A context scopes style changes
  // to its descendants, including views created in later child renders.
  function listLike(t) {
    for(let i=0;t&&i<4;i++,t=t.type||t.render) {
      if(listNames.has(t.name)||listNames.has(t.displayName)) return true;
    }
    return false;
  }
  function isSurface(t) { return surfaceTypes.has(t)||listLike(t); }
  function neutralStyle(style, isList=false) {
    const s=flat(style);
    const structural=isList||(typeof s.flex==='number'&&s.flex>0)||s.flexGrow===1||s.height==='100%'||s.width==='100%'||
      (s.position==='absolute'&&s.top!==undefined&&s.bottom!==undefined)||
      (s.minHeight==='100%');
    return structural&&neutral(s.backgroundColor);
  }
  // Only match a small, rounded, neutral marker at the leading edge.
  // Preserve unread state and selected-row bars; inset only matched unread dots.
  function unreadDotStyle(props) {
    const s=flat(props?.style);
    const w=s.width,h=s.height;
    if(typeof w!=='number'||typeof h!=='number'||w<2||w>12||h<4||h>12) return false;
    if(!neutral(s.backgroundColor)||props.children!=null||props.onPress||props.onTouchStart) return false;
    const id=String(props.testID||props.nativeID||'');
    if(/mention|selected|active|badge|status/i.test(id)) return false;
    const named=/unread.*(dot|indicator|pill)|(?:dot|indicator|pill).*unread/i.test(id);
    const radius=Math.max(...['borderRadius','borderTopRightRadius','borderBottomRightRadius','borderTopEndRadius','borderBottomEndRadius'].map(k=>Number(s[k])||0));
    const edge=s.left??s.start??s.marginLeft??s.marginStart;
    return named || (radius>=2 && typeof edge==='number' && edge>=-12 && edge<=2 && (s.position==='absolute'||edge<0));
  }
  function dotStyle(props) {
    const s=flat(props.style);
    const blue=mode==='light'?'#167DE9':'#5CCBFF';
    const edge=s.left??s.start??s.marginLeft??s.marginStart;
    const inset=Math.max(5,typeof edge==='number'?3-edge:5);
    // Transform only the marker, not its row or the drawer. Preserve prior transforms.
    const transform=typeof s.transform==='string'
      ? s.transform+' translateX('+inset+'px)'
      : [...(Array.isArray(s.transform)?s.transform:[]),{translateX:inset}];
    const diameter=Math.max(4,Math.min(8,s.width,s.height));
    const delta={backgroundColor:blue,transform,borderRadius:diameter/2,
      borderTopLeftRadius:diameter/2,borderTopRightRadius:diameter/2,
      borderBottomLeftRadius:diameter/2,borderBottomRightRadius:diameter/2,
      borderTopStartRadius:diameter/2,borderTopEndRadius:diameter/2,
      borderBottomStartRadius:diameter/2,borderBottomEndRadius:diameter/2,
      shadowColor:'#38AFFF',shadowOffset:{width:0,height:0},shadowOpacity:0.95,shadowRadius:4};
    // Absolute markers can become circular without reflowing their channel row.
    if(s.position==='absolute'){const d=Math.max(5,Math.min(8,s.height));
      Object.assign(delta,{width:d,height:d,borderRadius:d/2,borderTopLeftRadius:d/2,borderTopRightRadius:d/2,borderBottomLeftRadius:d/2,borderBottomRightRadius:d/2,borderTopStartRadius:d/2,borderTopEndRadius:d/2,borderBottomStartRadius:d/2,borderBottomEndRadius:d/2});}

    // Android's Fabric renderer supports a true colored box shadow.
    if(typeof globalThis.nativeFabricUIManager!=='undefined') delta.boxShadow='0px 0px 5px 1px rgba(54,169,255,0.85)';
    return delta;
  }
  function surfaceFor(type) {
    const cache=typeof type==='string'?primitiveWrappers:surfaceWrappers;
    if(cache.has(type)) return cache.get(type);
    const Wrapped=React.forwardRef(function ItachiScopedSurface(props,ref){
      const scope=React.useContext(Scope);
      const inHeader=React.useContext(HeaderScope);
      const next={...props};
      if(ref!=null) next.ref=ref;
      if(running&&scope==='channel'&&!inHeader&&flags.blueDot&&unreadDotStyle(props)) {
        next.style=[props.style,dotStyle(props)];dotHits++;
      } else if(running&&inHeader&&flags.green&&neutral(flat(props.style).backgroundColor)) {
        next.style=[props.style,{backgroundColor:'#194537'}];greenHits++;
      } else if(running&&scope) {
        const isList=listLike(type)||type===RN.ScrollView||type===RN.FlatList||type===RN.SectionList;
        if(neutralStyle(props.style,isList)) {
          next.style=[props.style,{backgroundColor:'transparent'}]; surfaceHits++;
        }
        if(isList&&neutralStyle(props.contentContainerStyle,true)) {
          next.contentContainerStyle=[props.contentContainerStyle,{backgroundColor:'transparent'}]; surfaceHits++;
        }
      }
      return element(type,next);
    });
    cache.set(type,Wrapped); return Wrapped;
  }
  function wrapperFor(type,name) {
    if(wrappers.has(type)) return wrappers.get(type);
    const kind=railNames.has(name)?'rail':'channel';
    const Wrapped=React.forwardRef(function ItachiDrawerBoundary(props,ref){
      const parent=React.useContext(Scope);
      const currentMode=useMode();
      const next={...props}; if(ref!=null) next.ref=ref;
      const original=element(type,next);
      if(!running) return original;
      if(parent===kind){stats[kind].nested++;return original;}
      const pal=palette(currentMode);
      if(kind==='rail') railHits++; else panelHits++;
      const rail=kind==='rail';
      const info=stats[kind];
      const uri=rail?RAIL_WALLPAPER:WALLPAPER;
      if(!rail&&flags.round)roundHits++;
      return element(Scope.Provider,{value:kind},
        element(View,{style:{flex:1,minHeight:0,backgroundColor:rail?pal.rail:pal.base,overflow:'hidden'},
          onLayout:e=>{const l=e.nativeEvent.layout;info.layout=Math.round(l.width)+' x '+Math.round(l.height);}},
          element(View,{key:'itachi-wallpaper',pointerEvents:'none',style:!rail&&flags.round?[fill,{borderRadius:14,overflow:'hidden'}]:fill},
            element(Image,{source:{uri},resizeMode:rail?'stretch':'cover',style:rail?{position:'absolute',top:0,left:0,width:'100%',height:'100%'}:fill,
              onLoad:()=>{info.loads++;},onError:e=>{info.errors++;logger.warn(kind+' image failed: '+String(e?.nativeEvent?.error||''));}}),
            element(View,{style:[fill,{backgroundColor:rail?pal.railTint:pal.tint}]})),
          original));
    });
    wrappers.set(type,Wrapped); return Wrapped;
  }
  function intercept(args,ret) {
    if(!running||skipIntercept||!ret||!ret.type) return;
    try {
      const type=ret.type;
      const p=ret.props||{};
      sample(type,p);
      if(flags.green&&namesOf(type).some(n=>headers.has(n))){return {...ret,type:headerFor(type)};}
      if((flags.ink||flags.shadow||flags.green)&&isText(type))return {...ret,type:typographyFor(type)};
      const name=nameOf(type);
      if(name) {
        found.add(name);
        return {...ret,type:wrapperFor(type,name)};
      }
      // Only intercept explicit opaque structural styles; the context check
      // leaves all non-drawer appearances unchanged.
      if(isSurface(type)) {
        const p=ret.props||{};
        const isList=listLike(type)||type===RN.ScrollView||type===RN.FlatList||type===RN.SectionList;
        if((flags.blueDot&&!isList&&unreadDotStyle(p))||(flags.green&&neutral(flat(p.style).backgroundColor))||neutralStyle(p.style,isList)||(isList&&neutralStyle(p.contentContainerStyle,true)))
          return {...ret,type:surfaceFor(type)};
      }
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
      line('Adaptive Itachi • v1.2 — inset icy unread dot'),line(status),line('Drawer matches: '+([...found].join(', ')||'none yet')),
      line('Channel wallpaper renders: '+panelHits+' • Server rail renders: '+railHits),
      line('Cleared drawer surfaces: '+surfaceHits),
      line('Turn on ONE option, then restart Discord. Turning it off and restarting restores Stage A for that option.'),
      ...[['ink','Darker channel text (experimental)'],['shadow','Light channel text halo (experimental)'],['green','Evergreen server header (experimental)'],['round','Round channel wallpaper corners (experimental)'],['blueDot','Icy-blue unread channel dot (experimental)']].map(([key,title])=>React.createElement(View,{key,style:{flexDirection:'row',alignItems:'center',marginBottom:16}},React.createElement(Text,{style:{color:fg,flex:1}},title),React.createElement(RN.Switch,{value:config[key]===true,onValueChange:v=>{config[key]=v;setTick(tick+1);}}))),
      line('Blue unread markers styled: '+dotHits),
      line('Active since restart: '+Object.keys(flags).filter(k=>flags[k]).join(', ')),
      line('Text styled: '+textHits+' • Header matches: '+headerHits+' • Green surfaces: '+greenHits+' • Rounded wallpaper: '+roundHits),
      line('Discovered component names and style keys (no channel names or message data): '+([...candidates].join(' | ')||'none yet')),

      ...['channel','rail'].map(k=>line(k+' layout: '+stats[k].layout+' • loads: '+stats[k].loads+' • errors: '+stats[k].errors+' • nested: '+stats[k].nested)),
      line('Open the channel drawer before refreshing. A loaded image may still be covered by a native surface.'),
      React.createElement(RN.Button,{title:'Refresh status',onPress:()=>{sync();setTick(tick+1);}}),
      line('Disable the plugin and restart Discord to undo the drawer hooks.'));
  }
  return {onLoad,onUnload,settings:Settings};
})()
