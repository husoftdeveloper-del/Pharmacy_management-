export const SIDEBAR_DEFAULTS={sidebar_style:'solid',sidebar_color:'#102e32',sidebar_glass_color:'#24545c',sidebar_accent:'#65d9b5',sidebar_glass_opacity:'86',sidebar_blur:'14'};

export function sidebarAppearance(p={}){
  const color=(key)=>/^#[0-9a-f]{6}$/i.test(p[key]||'')?p[key]:SIDEBAR_DEFAULTS[key];
  const bounded=(key,min,max)=>String(Math.min(max,Math.max(min,Number(p[key]??SIDEBAR_DEFAULTS[key])||min)));
  return {sidebar_style:p.sidebar_style==='glass'?'glass':'solid',sidebar_color:color('sidebar_color'),
    sidebar_glass_color:color('sidebar_glass_color'),sidebar_accent:color('sidebar_accent'),
    sidebar_glass_opacity:bounded('sidebar_glass_opacity',35,100),sidebar_blur:bounded('sidebar_blur',0,30)};
}

export function sidebarVariables(target,preferences){
  const p=sidebarAppearance(preferences);
  const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)).join(',');
  const light=hex=>{const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));return (r*299+g*587+b*114)/1000>150;};
  const bg=p.sidebar_style==='glass'?p.sidebar_glass_color:p.sidebar_color;
  target.dataset.sidebarStyle=p.sidebar_style;
  for(const [key,value] of Object.entries({'--custom-sidebar':`rgb(${rgb(bg)})`,'--sidebar-rgb':rgb(bg),
    '--sidebar-ink':light(bg)?'#182b34':'#edf7f7','--sidebar-muted-ink':light(bg)?'#344b56':'#b7cacc',
    '--sidebar-highlight':p.sidebar_accent,'--sidebar-highlight-rgb':rgb(p.sidebar_accent),
    '--sidebar-glass-alpha':String(Number(p.sidebar_glass_opacity)/100),'--sidebar-blur':`${p.sidebar_blur}px`}))target.style.setProperty(key,value);
}
