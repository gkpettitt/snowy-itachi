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
  const flags={ink:config.ink===true,shadow:config.shadow===true,green:config.green===true,round:config.round===true,blueDot:config.blueDot===true,rowGlow:config.rowGlow===true,chatGreen:config.chatGreen===true,navGreen:config.navGreen===true};
  const HeaderScope=React.createContext(false);
  const headers=new Set(['GuildHeader','GuildChannelListHeader','ChannelListHeader','GuildHeaderContainer','GuildHeaderContent','GuildHeaderWithBanner','ServerHeader','ServerHeaderContent','GuildChannelListHeaderContent']);
  const textNames=new Set(['Text','NativeText','ThemedText','LegacyText','DiscordText','RedesignText','BaseText','TextPrimitive','ChannelName','ChannelNameText','ChannelListItemText']);
  const candidates=new Set();
  let textHits=0,headerHits=0,greenHits=0,roundHits=0;
  let dotHits=0, structuralHeaderHits=0, diagTimer, rowGlowHits=0, chatGreenHits=0, topHits=0, bottomHits=0, navHits=0;
  const directHeaderCache=new Map();
  const textCache=new Map(),headerCache=new Map();
  function namesOf(t){const names=[];for(let i=0;t&&i<5;i++,t=t.type||t.render){if(typeof t==='string'){names.push(t);break;}for(const n of [t.displayName,t.name])if(typeof n==='string'&&n)names.push(n);}return names;}
  function sample(type,props){for(const n of namesOf(type))if(/channel.*(list|row|name|header)|guild.*header|server.*header|DCD.*(channel|guild)/i.test(n)&&candidates.size<30)candidates.add(n+' ['+Object.keys(props||{}).filter(k=>/color|style|radius|header|text/i.test(k)).slice(0,7).join(',')+']');}
  // Match only the server-details/header region, never the chat header or rail.
  function headerName(t){return namesOf(t).some(n=>!/^Itachi/.test(n)&&(headers.has(n)||/^(?:Guild|Server|GuildChannelList|ChannelListGuild)(?:Drawer|List|Panel|Details|Info|Navigation)*Header(?:View|Content|Container|Component|Connected|WithBanner)?$/i.test(n)||/^(?:Guild|Server)(?:Details|Info)(?:Header|PanelHeader)$/i.test(n)));}
  function headerID(p){return /^(?:(?:guild|server)[-_ ]?(?:channel[-_ ]?list[-_ ]?)?(?:header|details|info)(?:[-_ ]?(?:container|content|view))?|channel[-_ ]?list[-_ ]?header)$/i.test(String(p?.testID||p?.nativeID||''));}
  function headerShape(p){
    const st=flat(p?.style);
    if(!neutral(st.backgroundColor)||st.flex===1||st.flexGrow>0||st.height==='100%'||st.position==='absolute')return false;
    if(typeof st.height==='number'&&st.height>240)return false;
    let search=false, members=false, server=false, list=false, count=0;
    function walk(x,depth){
      if(depth<0||++count>100||x==null||typeof x==='boolean')return;
      if(Array.isArray(x)){for(const c of x)walk(c,depth-1);return;}
      if(typeof x==='string'){if(/^search$/i.test(x.trim()))search=true;if(/\b\d[\d,.]*\s+members?\b/i.test(x))members=true;return;}
      if(!React.isValidElement(x))return;
      const q=x.props||{},n=namesOf(x.type).join(' ');
      if(listLike(x.type)||q.data&&q.renderItem){list=true;return;}
      const label=typeof q.accessibilityLabel==='string'?q.accessibilityLabel:'';
      const id=String(q.testID||q.nativeID||'');
      if(/search/i.test(n+' '+id+' '+label)||q.placeholder==='Search')search=true;
      if(/member.?count|guild.?member|server.?member/i.test(n+' '+id)||typeof q.memberCount==='number'||typeof q.approximateMemberCount==='number'||/\b\d[\d,.]*\s+members?\b/i.test(label))members=true;
      if(headerName(x.type)||headerID(q)||q.guild!=null||q.guildId!=null||/guild.?name|server.?name|guild.?banner|server.?banner/i.test(n+' '+id))server=true;
      walk(q.children,depth-1);
    }
    walk(p.children,6);
    return !list&&search&&members&&(server||count>=5);
  }
  const greenColor='#194537', ivoryColor='#FFF4E0';
  const headerRadius={borderTopLeftRadius:16,borderTopRightRadius:16,borderTopStartRadius:16,borderTopEndRadius:16,overflow:'hidden'};
  function isText(t){return t===Text||t===RN.Animated?.Text||t==='RCTText'||t==='RCTVirtualText'||namesOf(t).some(n=>textNames.has(n));}
  // The actual editor may be a Discord rich/native text input, not RN.TextInput.
  let composerInkHits=0;
  const editorCache=new Map();
  function isEditor(t,p){
    if(t===RN.TextInput||t===RN.Animated?.TextInput)return true;
    const n=namesOf(t).join(' ');
    if(/(?:TextInput|RichTextInput|RichTextEditor|MarkdownInput|AndroidTextInput|ChatInputEditor|MessageEditor|ComposerEditor|DCDChatInput|DCDTextInput|NativeTextInput)/i.test(n))return true;
    return typeof p?.onChangeText==='function'&&(p?.editable!==undefined||p?.placeholder!==undefined||p?.multiline!==undefined);
  }
  function messageEditor(p){
    const id=String(p?.testID||p?.nativeID||'');
    const label=typeof p?.accessibilityLabel==='string'?p.accessibilityLabel:'';
    const hint=typeof p?.placeholder==='string'?p.placeholder:'';
    return /(?:chat|message|channel)[-_ ]?(?:text[-_ ]?)?(?:input|editor|composer)|composer[-_ ]?(?:input|editor)/i.test(id)||/^(?:message\s+(?:#|@)|message\s+(?:in|to)\b|send a message|type a message|write a message)/i.test(hint)||/^(?:message input|message composer|chat input|message text field)$/i.test(label);
  }
  function editorFor(type){
    if(editorCache.has(type))return editorCache.get(type);
    const Wrapped=React.forwardRef(function ItachiComposerInk(props,ref){
      const scope=React.useContext(Scope), chrome=React.useContext(HeaderScope);
      const next={...props};if(ref!=null)next.ref=ref;
      const bottom=typeof chrome==='string'&&chrome.startsWith('chat-bottom');
      const explicit=messageEditor(props);
      if(running&&flags.chatGreen&&!scope&&(bottom||explicit)){
        const delta={color:'#FFFFFF'};
        // If the editor is positively identified but outside the painted wrapper,
        // provide its own matching green surface to guarantee readable white ink.
        if(chrome!=='chat-bottom-painted')delta.backgroundColor=greenColor;
        next.style=[props.style,delta];
        next.placeholderTextColor='#D5E4D6';
        next.selectionColor='#BEE8D4';
        if(RN.Platform?.OS==='android')next.cursorColor='#FFFFFF';
        // Only supply additional custom color props that the original editor accepts.
        for(const key of ['textColor','color','foregroundColor','inputTextColor','editorTextColor']){
          if(key in props)next[key]=typeof props[key]==='number'&&RN.processColor?RN.processColor('#FFFFFF'):'#FFFFFF';
        }
        for(const key of ['textStyle','inputStyle','editorStyle']){
          if(key in props)next[key]=[props[key],{color:'#FFFFFF'}];
        }
        composerInkHits++;
      }
      return element(type,next);
    });
    editorCache.set(type,Wrapped);return Wrapped;
  }
  function typographyFor(type){
    if(textCache.has(type))return textCache.get(type);
    const Wrapped=React.forwardRef(function ItachiTypography(props,ref){
      const scope=React.useContext(Scope),inHeader=React.useContext(HeaderScope);
      const next={...props};if(ref!=null)next.ref=ref;
      const style=flat(props.style), color=style.color;
      if(running&&isChatScope(inHeader)&&flags.chatGreen){
        // Only use ivory when this particular chrome surface was confirmed green.
        const confirmed=inHeader==='chat-top-painted'||inHeader==='chat-bottom-painted';
        if(confirmed&&(color==null||neutral(color))){next.style=[props.style,{color:ivoryColor}];if(typeof props.color==='string'&&neutral(props.color))next.color=ivoryColor;if(type===RN.TextInput)next.placeholderTextColor='#D5E4D6';}
      }
      else if(running&&inHeader&&!isChatScope(inHeader)&&flags.green&&(inHeader==='styled'||greenHits>0)&&(color==null||neutral(color))){next.style=[props.style,{color:ivoryColor}];}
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
  function headerFor(type,direct=false){
    const cache=direct?directHeaderCache:headerCache;
    if(cache.has(type))return cache.get(type);
    const Wrapped=React.forwardRef(function ItachiHeader(props,ref){
      const next={...props};if(ref!=null)next.ref=ref;
      const parent=React.useContext(HeaderScope);
      if(!running||parent||(!flags.green&&!flags.round))return element(type,next);
      headerHits++;
      if(direct){
        structuralHeaderHits++;
        const delta={};
        if(flags.green){delta.backgroundColor=greenColor;greenHits++;}
        if(flags.round){Object.assign(delta,headerRadius);roundHits++;}
        next.style=[props.style,delta];
      }
      return element(HeaderScope.Provider,{value:direct?'styled':'named'},element(type,next));
    });
    cache.set(type,Wrapped);return Wrapped;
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
    const inset=Math.max(8,typeof edge==='number'?6-edge:8);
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
  const RowScope=React.createContext(false);
  const MarkerScope=React.createContext(null);
  const markerRowCache=new Map();
  const chromeSamples=new Set();
  let markerRowCandidates=0, markerRegistrations=0, nativeRowHits=0, orphanMarkers=0;
  const rowSamples=new Set();
  // Some ordinary channels use a native row with no press handler; the
  // interaction lives in a separate component. Prefer the full-size native row
  // rather than assuming a custom component forwards its style prop.
  function nativeRowCandidate(t,p){
    if(!viewLike({type:t})||unreadDotStyle(p)||!p?.children)return false;
    const st=flat(p.style),h=st.height??st.minHeight;
    if(st.position==='absolute'||st.height==='100%'||st.flexDirection==='column'||st.flexGrow>0)return false;
    if(typeof h==='number'&&(h<24||h>80))return false;
    const wide=st.width==='100%'||st.alignSelf==='stretch'||(typeof st.width==='number'&&st.width>=150);
    const rowHeight=typeof h==='number'&&h>=24&&h<=80;
    const horizontal=st.flexDirection==='row';
    const interactive=!!(p.onPress||p.onLongPress||p.accessibilityRole==='button');
    // Do not decorate broad list containers or nested icon/label fragments.
    if(typeof st.width==='number'&&st.width<150)return false;
    return (rowHeight&&(wide||horizontal||interactive))||
      (horizontal&&wide&&st.flex!==1)||
      ((rowHeight||horizontal)&&rowMarker(p));
  }
  function rowCandidate(t,p){
    if(nativeRowCandidate(t,p))return true;
    if(!rowSurface(t)||listLike(t)||unreadDotStyle(p))return false;
    const st=flat(p.style),h=st.height??st.minHeight;
    if(st.position==='absolute'||st.flex===1||st.height==='100%'||typeof h==='number'&&(h<24||h>90))return false;
    if(namedRow(t))return true;
    return !!(p.onPress||p.onLongPress||p.accessibilityRole==='button')&&(st.flexDirection==='row'||typeof h==='number'||typeof p.style==='function');
  }
  function markerRowFor(type){
    if(markerRowCache.has(type))return markerRowCache.get(type);
    const Wrapped=React.forwardRef(function ItachiMarkerRow(props,ref){
      const scope=React.useContext(Scope),header=React.useContext(HeaderScope),parent=React.useContext(MarkerScope);
      const [count,setCount]=React.useState(0);
      const native=nativeRowCandidate(type,props);
      const register=React.useCallback(()=>{setCount(n=>n+1);return ()=>setCount(n=>Math.max(0,n-1));},[]);
      const registration=React.useMemo(()=>({register,native}),[register,native]);
      const next={...props};if(ref!=null)next.ref=ref;
      if(!running||!flags.rowGlow||scope!=='channel'||header)return element(type,next);
      // An inner native row can take over from a custom wrapper whose style
      // may be ignored. Keep the outer native row when already identified.
      if(parent&&(!native||parent.native))return element(type,next);
      markerRowCandidates++;
      if(rowSamples.size<24){const st=flat(props.style);rowSamples.add((namesOf(type).join('/')||'unnamed')+' '+(native?'native':'custom')+' h:'+String(st.height??st.minHeight??'auto')+' w:'+String(st.width??'auto'));}
      if(count>0||explicitUnread(props)||rowMarker(props)){
        const delta=rowGlowStyle();
        next.style=typeof props.style==='function'?state=>[props.style(state),delta]:[props.style,delta];rowGlowHits++;if(native)nativeRowHits++;
      }
      return element(MarkerScope.Provider,{value:registration},element(type,next));
    });markerRowCache.set(type,Wrapped);return Wrapped;
  }
  function observeChrome(t,p){
    if(chromeSamples.size>=48)return;
    const ns=namesOf(t).filter(n=>/^[A-Za-z_$][\w$]{2,80}$/.test(n)&&/header|navigation|composer|chatinput|messageinput|textarea|safearea|inset/i.test(n));
    if(!ns.length)return;
    const st=flat(p?.style);
    chromeSamples.add(ns.join('/')+' [style:'+Object.keys(st).filter(k=>/background|height|padding|radius/i.test(k)).slice(0,8).join(',')+'; bg:'+String(neutral(st.backgroundColor)?'neutral':st.backgroundColor==null?'none':'other')+']');
  }
  const rowCache=new Map(), chatCache=new Map();
  function namedRow(t){return namesOf(t).some(n=>/^(?:Guild)?Channel(?:List)?(?:Row|Item|Cell)(?:Connected|Container|Content|View)?$/i.test(n));}
  function explicitUnread(p){return p?.unread===true||p?.isUnread===true||p?.hasUnread===true||p?.hasUnreadMessages===true;}
  function rowMarker(p){
    const st=flat(p?.style);
    if(st.position==='absolute'||st.flex===1||st.height==='100%')return false;
    const h=st.height??st.minHeight;
    if(typeof h==='number'&&(h<22||h>90))return false;
    if(!p?.onPress&&!p?.onLongPress&&st.flexDirection!=='row'&&typeof h!=='number')return false;
    let hit=false,count=0;
    function walk(x,d){if(hit||d<0||++count>40||x==null)return;if(Array.isArray(x)){for(const y of x)walk(y,d-1);return;}if(!React.isValidElement(x))return;const q=x.props||{};if(unreadDotStyle(q)){hit=true;return;}if(!listLike(x.type))walk(q.children,d-1);}
    walk(p.children,4);return hit;
  }
  function rowFor(type){
    if(rowCache.has(type))return rowCache.get(type);
    const Wrapped=React.forwardRef(function ItachiUnreadRow(props,ref){
      const scope=React.useContext(Scope),next={...props};if(ref!=null)next.ref=ref;
      const original=element(type,next);
      if(!running||!flags.rowGlow||scope!=='channel'||!explicitUnread(props))return original;
      return element(RowScope.Provider,{value:true},original);
    });rowCache.set(type,Wrapped);return Wrapped;
  }
  function rowGlowStyle(){return {backgroundColor:mode==='light'?'rgba(57,155,255,0.16)':'rgba(76,185,255,0.18)',borderRadius:8};}
  function isChatScope(v){return typeof v==='string'&&v.startsWith('chat-');}
  function chatPart(t,p){
    const n=namesOf(t).join(' '),id=String(p?.testID||p?.nativeID||'');
    if(/(?:Guild|Server|ChannelList|Drawer)/i.test(n+' '+id))return '';
    if(namesOf(t).some(v=>/^(?:ChatHeader|ChannelHeader|ChannelScreenHeader|MessageScreenHeader|ChatNavigationHeader|ChannelChatHeader|ChannelHeaderBar|ChatHeaderBar)(?:View|Content|Container|Connected)?$/i.test(v))||/^(?:chat|channel|message)[-_ ]?header(?:[-_ ]?(?:bar|container|view))?$/i.test(id))return 'top';
    if(namesOf(t).some(v=>/^(?:ChatInput|ChatInputBar|ChatInputContainer|ChatInputConnected|ChatInputToolbar|ChannelTextArea|ChannelTextAreaContainer|MessageComposer|MessageInput|MessageInputBar|MessageInputContainer)(?:View|Content|Container|Connected)?$/i.test(v))||/^(?:chat|channel|message)[-_ ]?(?:input|composer|text[-_ ]?area)(?:[-_ ]?(?:bar|container|view))?$/i.test(id))return 'bottom';
    if(/^(?:chat|channel|message)[-_ ]?(?:input|composer|text[-_ ]?area)(?:[-_ ]?(?:bar|container|view))?$/i.test(id))return 'bottom';
    return '';
  }
  function chatTopShape(p){
    const st=flat(p?.style); if(!neutral(st.backgroundColor)||st.flex===1||st.flexGrow>0||st.height==='100%'||st.position==='absolute')return false;
    if(typeof st.height==='number'&&(st.height<30||st.height>115))return false;
    let back=false,search=false,channel=false,count=0;
    function walk(x,d){if(d<0||++count>80||x==null)return;if(Array.isArray(x)){for(const c of x)walk(c,d-1);return;}if(typeof x==='string'){if(/\b\d+\s+online\b/i.test(x))channel=true;return;}if(!React.isValidElement(x))return;
      const q=x.props||{},n=namesOf(x.type).join(' '),id=String(q.testID||q.nativeID||''),label=typeof q.accessibilityLabel==='string'?q.accessibilityLabel:'';
      const tag=n+' '+id+' '+label;
      if(/(?:go.?back|back.?button|back.?icon|arrow.?left|navigate.?back|^back$)/i.test(tag.trim()))back=true;
      if(/search/i.test(tag))search=true;
      if(/channel.?name|channel.?title|channel.?header|online.?count/i.test(tag)||/\b\d+\s+online\b/i.test(label))channel=true;
      if(!listLike(x.type))walk(q.children,d-1);
    }walk(p.children,6);return back&&search&&channel;
  }
  function chatFor(type,part,direct){
    const cacheKey=part+(direct?'direct':'named');let cache=chatCache.get(type);if(!cache){cache={};chatCache.set(type,cache);}if(cache[cacheKey])return cache[cacheKey];
    const Wrapped=React.forwardRef(function ItachiChatChrome(props,ref){
      const parent=React.useContext(HeaderScope),scope=React.useContext(Scope),next={...props};if(ref!=null)next.ref=ref;
      if(!running||!flags.chatGreen||scope||parent&&!isChatScope(parent))return element(type,next);
      const painted=direct&&chatSurface(type,props);
      if(painted){next.style=[props.style,{backgroundColor:greenColor}];chatGreenHits++;if(part==='top')topHits++;else bottomHits++;}
      const value=painted?'chat-'+part+'-painted':parent||'chat-'+part;
      return element(HeaderScope.Provider,{value},element(type,next));
    });cache[cacheKey]=Wrapped;return Wrapped;
  }
  function chatSurface(type,p){const st=flat(p.style);return !listLike(type)&&neutral(st.backgroundColor)&&st.position!=='absolute'&&st.height!=='100%'&&!(typeof st.height==='number'&&st.height>180);}
  function rowSurface(t){return isSurface(t)||t===RN.Pressable||t===RN.TouchableOpacity||t===RN.TouchableHighlight||namesOf(t).some(n=>/^(?:Pressable|TouchableOpacity|TouchableHighlight|ChannelListRow|ChannelRow|ChannelListItem)$/.test(n));}
  function installNavColor(){
    // Only the dedicated Android navigation-bar token; never global background colors.
    if(!flags.navGreen)return;
    try{const tokens=metro.findByProps('SemanticColor','RawColor');const resolver=tokens?.default?.meta??tokens?.default?.internal;
      if(!resolver||typeof resolver.resolveSemanticColor!=='function')return;
      const keys=['ANDROID_NAVIGATION_BAR_BACKGROUND','MOBILE_NAVIGATION_BAR_BACKGROUND','NAVIGATION_BAR_BACKGROUND'];
      undo.push(patcher.after('resolveSemanticColor',resolver,([theme,token],ret)=>{
        if(!running||!flags.navGreen||!token)return;
        const matched=keys.some(k=>tokens.SemanticColor?.[k]===token)||Object.getOwnPropertySymbols(token).some(sym=>keys.includes(token[sym]));
        if(matched){navHits++;return greenColor;}
      }));
    }catch(e){logger.warn('Navigation strip token unavailable: '+String(e));}
  }
  function surfaceFor(type) {
    const cache=typeof type==='string'?primitiveWrappers:surfaceWrappers;
    if(cache.has(type)) return cache.get(type);
    const Wrapped=React.forwardRef(function ItachiScopedSurface(props,ref){
      const scope=React.useContext(Scope);
      const inHeader=React.useContext(HeaderScope);
      const inUnread=React.useContext(RowScope);
      const registerMarker=React.useContext(MarkerScope);
      const actualMarker=running&&flags.rowGlow&&scope==='channel'&&!inHeader&&unreadDotStyle(props);
      React.useEffect(()=>{
        if(actualMarker&&registerMarker?.register){markerRegistrations++;return registerMarker.register();}
        if(actualMarker&&!registerMarker)orphanMarkers++;
      },[actualMarker,registerMarker]);
      const next={...props};
      if(ref!=null) next.ref=ref;
      if(running&&scope==='channel'&&!inHeader&&flags.blueDot&&unreadDotStyle(props)) {
        next.style=[props.style,dotStyle(props)];dotHits++;
      } else if(running&&isChatScope(inHeader)&&flags.chatGreen&&chatSurface(type,props)) {
        next.style=[props.style,{backgroundColor:greenColor}];chatGreenHits++;
        if(inHeader.startsWith('chat-top'))topHits++;else bottomHits++;
        // Scope ivory text to descendants of the surface that actually changed.
        return element(HeaderScope.Provider,{value:inHeader.startsWith('chat-top')?'chat-top-painted':'chat-bottom-painted'},element(type,next));
      } else if(running&&scope==='channel'&&!inHeader&&flags.rowGlow&&!listLike(type)&&!unreadDotStyle(props)&&
        (rowMarker(props)||(inUnread&&(props.onPress||props.onLongPress)&&flat(props.style).flexDirection==='row'))){
        next.style=typeof props.style==='function'?state=>[props.style(state),rowGlowStyle()]:[props.style,rowGlowStyle()];rowGlowHits++;
      } else if(running&&inHeader&&!isChatScope(inHeader)&&(flags.green||flags.round)&&neutral(flat(props.style).backgroundColor)) {
        const st=flat(props.style),delta={};
        if(flags.green){delta.backgroundColor=greenColor;greenHits++;}
        // Round only a large header surface or a positively identified header root;
        // never modify the outer drawer, rail, row, or scrolling container.
        if(flags.round&&inHeader==='named'&&!listLike(type)&&!st.flex&&st.position!=='absolute'&&
          (headerID(props)||headerShape(props)||(typeof st.borderTopLeftRadius==='number'&&st.borderTopLeftRadius>=8))){Object.assign(delta,headerRadius);roundHits++;}
        if(Object.keys(delta).length)next.style=[props.style,delta];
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
      return element(Scope.Provider,{value:kind},
        element(View,{style:{flex:1,minHeight:0,backgroundColor:rail?pal.rail:pal.base,overflow:'hidden'},
          onLayout:e=>{const l=e.nativeEvent.layout;info.layout=Math.round(l.width)+' x '+Math.round(l.height);}},
          element(View,{key:'itachi-wallpaper',pointerEvents:'none',style:fill},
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
      sample(type,p); observeChrome(type,p);
      if(flags.chatGreen&&isEditor(type,p))return {...ret,type:editorFor(type)};
      if((flags.green||flags.round)&&!nameOf(type)){
        // Direct view is a safer place to recolor/round than a full drawer wrapper.
        if(viewLike(ret)&&(headerID(p)||headerShape(p)))return {...ret,type:headerFor(type,true)};
        if(headerName(type)||headerID(p))return {...ret,type:headerFor(type)};
      }
      if(flags.chatGreen&&!nameOf(type)){
        const part=chatPart(type,p)||(viewLike(ret)&&chatTopShape(p)?'top':'');
        if(part)return {...ret,type:chatFor(type,part,viewLike(ret))};
      }
      if(flags.rowGlow&&rowCandidate(type,p))return {...ret,type:markerRowFor(type)};
      if(flags.rowGlow&&namedRow(type)&&explicitUnread(p))return {...ret,type:rowFor(type)};
      if((flags.ink||flags.shadow||flags.green||flags.chatGreen)&&(isText(type)||(flags.chatGreen&&type===RN.TextInput)))return {...ret,type:typographyFor(type)};
      const name=nameOf(type);
      if(name) {
        found.add(name);
        return {...ret,type:wrapperFor(type,name)};
      }
      // Only intercept explicit opaque structural styles; the context check
      // leaves all non-drawer appearances unchanged.
      if(isSurface(type)||(flags.rowGlow&&rowSurface(type)&&rowMarker(p))) {
        const p=ret.props||{};
        const isList=listLike(type)||type===RN.ScrollView||type===RN.FlatList||type===RN.SectionList;
        if(((flags.blueDot||flags.rowGlow)&&!isList&&unreadDotStyle(p))||(flags.rowGlow&&!isList&&(rowMarker(p)||((p.onPress||p.onLongPress)&&flat(p.style).flexDirection==='row')))||(flags.chatGreen&&chatSurface(type,p))||((flags.green||flags.round)&&neutral(flat(p.style).backgroundColor))||neutralStyle(p.style,isList)||(isList&&neutralStyle(p.contentContainerStyle,true)))
          return {...ret,type:surfaceFor(type)};
      }
    }catch(e){logger.warn('Drawer hook skipped: '+String(e));}
  }
  function saveDiagnostic(){
    try{if(panelHits||railHits||headerHits||dotHits||greenHits||roundHits||chatGreenHits||markerRowCandidates||chromeSamples.size||composerInkHits)config.lastVisualTest={version:"1.8",nativeRowHits,orphanMarkers,rowSamples:[...rowSamples],composerInkHits,panelHits,railHits,headerHits,greenHits,roundHits,dotHits,structuralHeaderHits,topHits,bottomHits,navHits,rowGlowHits,markerRowCandidates,markerRegistrations,chrome:[...chromeSamples]};}catch{}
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
      const app=AppState?.addEventListener?.('change',s=>{if(s==='active')sync();else saveDiagnostic();});
      if(app) undo.push(()=>app.remove());
    }catch(e){logger.warn('Appearance listener unavailable: '+String(e));}
    installNavColor(); sync(); timer=setTimeout(()=>sync(),1500); diagTimer=setInterval(saveDiagnostic,5000);
  }
  function onUnload(){saveDiagnostic();running=false;clearTimeout(timer);clearInterval(diagTimer);for(const f of undo.splice(0).reverse()){try{f();}catch{}}}
  function Settings(){
    const [tick,setTick]=React.useState(0);
    const fg=mode==='light'?'#302931':'#F7EDE8';
    const line=(s)=>React.createElement(Text,{style:{color:fg,fontSize:15,marginBottom:12}},s);
    return React.createElement(ScrollView,{contentContainerStyle:{padding:16,backgroundColor:palette().base}},
      line('Adaptive Itachi • v1.8 — native unread rows'),line(status),line('Drawer matches: '+([...found].join(', ')||'none yet')),
      line('Channel wallpaper renders: '+panelHits+' • Server rail renders: '+railHits),
      line('Cleared drawer surfaces: '+surfaceHits),
      line('Turn on ONE option, then restart Discord. Turning it off and restarting restores Stage A for that option.'),
      ...[['ink','Darker channel text (experimental)'],['shadow','Light channel text halo (experimental)'],['green','Evergreen server header (experimental)'],['round','Round server header corners (experimental)'],['blueDot','Icy-blue unread channel dot'],['rowGlow','Faint blue unread channel highlight (experimental)'],['chatGreen','Evergreen chat header and composer (experimental)'],['navGreen','Evergreen Android bottom strip (experimental)']].map(([key,title])=>React.createElement(View,{key,style:{flexDirection:'row',alignItems:'center',marginBottom:16}},React.createElement(Text,{style:{color:fg,flex:1}},title),React.createElement(RN.Switch,{value:config[key]===true,onValueChange:v=>{config[key]=v;setTick(tick+1);}}))),
      line('Blue unread markers styled: '+dotHits+' • Unread row highlights: '+rowGlowHits+' • Chat green surfaces: '+chatGreenHits+' • Top: '+topHits+' • Bottom: '+bottomHits+' • Nav token: '+navHits),
      line('Message editors styled white: '+composerInkHits),
      line('Marker row candidates: '+markerRowCandidates+' • Marker registrations: '+markerRegistrations),
      line('Native rows highlighted: '+nativeRowHits+' • Unlinked dots: '+orphanMarkers),
      line('Row layout samples (no channel names): '+([...rowSamples].join(' | ')||'none yet')),
      line('Chat component samples: '+([...chromeSamples].join(' | ')||'none yet')),
      line('Last nonempty visual test (may be an earlier session): '+JSON.stringify(config.lastVisualTest||{})),
      line('Active since restart: '+Object.keys(flags).filter(k=>flags[k]).join(', ')),
      line('Text styled: '+textHits+' • Header matches: '+headerHits+' • Green surfaces: '+greenHits+' • Rounded header surfaces: '+roundHits+' • Structural header matches: '+structuralHeaderHits),
      line('Discovered component names and style keys (no channel names or message data): '+([...candidates].join(' | ')||'none yet')),

      ...['channel','rail'].map(k=>line(k+' layout: '+stats[k].layout+' • loads: '+stats[k].loads+' • errors: '+stats[k].errors+' • nested: '+stats[k].nested)),
      line('Open the channel drawer before refreshing. A loaded image may still be covered by a native surface.'),
      React.createElement(RN.Button,{title:'Refresh status',onPress:()=>{sync();saveDiagnostic();setTick(tick+1);}}),
      line('Disable the plugin and restart Discord to undo the drawer hooks.'));
  }
  return {onLoad,onUnload,settings:Settings};
})()
