const seedPosts=[{title:"社区更新：图片上传与桌面布局优化",description:"本次更新增加社区图片上传、优化桌面三栏布局，并持续完善社区互动体验。",type:"更新日志",tags:["更新","社区","功能"],read_time:"1 分钟",lead:"感谢大家使用 cnbdg 博客。本次更新重点改善社区发布和桌面端浏览体验。",body:"## 本次更新\n\n- 社区发帖支持上传图片。\n- 桌面端右侧区域重新规划。\n- 统一窗口、按钮和内容卡片风格。\n- 持续修复移动端体验。",status:"published",published_at:"2026-07-31"}];
const localUpdatePosts=()=>Array.from(window.LOCAL_UPDATE_POSTS||[],(post,index)=>({...post,id:window.blogContentLinks?.localId(post,9000000+index)??9000000+index,key:window.blogContentLinks?.localKey(post),desc:post.description,date:post.published_at,read:post.read_time}));
let posts=sortFeedPosts(localUpdatePosts());if(!posts.length)posts=[...seedPosts];
let filter="全部",page=1;const perPage=9,$=s=>document.querySelector(s);
const homePostParam=!document.body.dataset.readerKind&&location.search&&(!location.hash||["#home","#blog"].includes(location.hash))
 ?new URLSearchParams(location.search).get("post"):null;
let pendingFeedPost=/^[1-9]\d*$/.test(homePostParam||"")&&Number.isSafeInteger(Number(homePostParam))?Number(homePostParam):null;
let highlightedFeedPost=null, feedGuideFrame=0;
const reduceMotion=matchMedia("(prefers-reduced-motion: reduce)");
const compactPagination=matchMedia("(max-width: 520px)");
const postTimeFormatter=new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});

function normalizePostTimestamp(value){
 const text=String(value||"").trim();
 if(/^\d{4}-\d{2}-\d{2}$/.test(text))return `${text}T00:00:00+08:00`;
 if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(text))return `${text.length===16?text+":00":text}+08:00`;
 return text;
}
function postDate(value){return new Date(normalizePostTimestamp(value))}
function sortFeedPosts(items){
 return [...items].sort((a,b)=>
  (postDate(b.date||b.published_at).getTime()||0)-(postDate(a.date||a.published_at).getTime()||0)
  || (Number(b.dbId)||0)-(Number(a.dbId)||0));
}
function postTimeParts(value){
 const date=postDate(value);if(Number.isNaN(date.getTime()))return null;
 return Object.fromEntries(postTimeFormatter.formatToParts(date).filter(part=>part.type!=="literal").map(part=>[part.type,part.value]));
}
function formatPostTime(value){
 const parts=postTimeParts(value);if(!parts)return String(value||"未知时间");
 return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
}
function postTimeAttribute(value){const date=postDate(value);return Number.isNaN(date.getTime())?"":date.toISOString()}
function postTimeEditorValue(value=new Date()){
 const parts=postTimeParts(value);return parts?`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`:"";
}
window.blogPostTime={format:formatPostTime,toAttribute:postTimeAttribute,toEditor:postTimeEditorValue,toStorage:normalizePostTimestamp};

function paginationTokens(current,total,compact=compactPagination.matches){
 if(total<=1)return [];
 const directLimit=compact?4:7;
 if(total<=directLimit)return Array.from({length:total},(_,index)=>index+1);
 const radius=compact?0:2,keep=new Set([1,total,current]);
 for(let offset=1;offset<=radius;offset++){keep.add(current-offset);keep.add(current+offset)}
 if(compact&&current<=2)keep.add(2);
 if(compact&&current>=total-1)keep.add(total-1);
 const numbers=[...keep].filter(number=>number>=1&&number<=total).sort((a,b)=>a-b),tokens=[];
 numbers.forEach((number,index)=>{
  const previous=numbers[index-1];
  if(index&&number-previous>1)tokens.push({ jump:number<=current?number-1:previous+1 });
  tokens.push(number);
 });
 return tokens;
}

function renderPagination(totalItems){
 const target=$("#pagination"),totalPages=Math.ceil(totalItems/perPage);
 page=Math.max(1,Math.min(page,totalPages||1));
 target.hidden=totalPages<=1;
 target.setAttribute("aria-label",`博客文章分页，共 ${totalPages} 页`);
 if(totalPages<=1){target.innerHTML="";return}
 const numbers=paginationTokens(page,totalPages).map(token=>typeof token==="object"
  ?`<button type="button" class="pagination-ellipsis" data-page-num="${token.jump}" aria-label="跳到第 ${token.jump} 页">…</button>`
  :`<button type="button" class="pagination-page${token===page?" active":""}" data-page-num="${token}" aria-label="第 ${token} 页"${token===page?' aria-current="page"':''}>${token}</button>`).join("");
 target.innerHTML=`<div class="pagination-track"><button type="button" class="pagination-nav pagination-prev" data-page-num="${Math.max(1,page-1)}" aria-label="上一页"${page===1?" disabled":""}><span aria-hidden="true">←</span><span class="pagination-nav-label">上一页</span></button><div class="pagination-pages">${numbers}</div><button type="button" class="pagination-nav pagination-next" data-page-num="${Math.min(totalPages,page+1)}" aria-label="下一页"${page===totalPages?" disabled":""}><span class="pagination-nav-label">下一页</span><span aria-hidden="true">→</span></button></div><span class="pagination-summary" aria-live="polite">第 <b>${page}</b> / ${totalPages} 页 · 共 ${totalItems} 篇</span>`;
}

function setBlogWallpaper(url=""){
 const clean=String(url||"").trim();
 document.body.classList.toggle("has-wallpaper",Boolean(clean));
 if(clean)document.documentElement.style.setProperty("--wallpaper",`url("${clean.replace(/["\\\n\r]/g,"")}")`);
 else document.documentElement.style.removeProperty("--wallpaper");
}
window.setBlogWallpaper=setBlogWallpaper;
setBlogWallpaper(window.BLOG_CONFIG?.backgroundImageUrl);

function closeDialogAnimated(dialog){
 if(!dialog?.open)return;
 if(window.blogMotion?.closeDialog)return window.blogMotion.closeDialog(dialog);
 if(dialog.classList.contains("dialog-closing"))return;
 if(reduceMotion.matches){dialog.close();return}
 dialog.classList.add("dialog-closing");
 let closed=false;
 const finish=()=>{if(closed)return;closed=true;dialog.removeEventListener("animationend",onEnd);dialog.classList.remove("dialog-closing");dialog.close()};
 const onEnd=event=>{if(event.target===dialog&&!event.pseudoElement)finish()};
 dialog.addEventListener("animationend",onEnd);
 setTimeout(finish,260);
}
window.closeDialog=closeDialogAnimated;
function openDialogManaged(dialog){
 if(!dialog)return false;
 if(window.blogUI?.openDialog)return window.blogUI.openDialog(dialog);
 if(dialog.open)return true;
 dialog.showModal();return true;
}
document.querySelectorAll("dialog").forEach(dialog=>{
 dialog.addEventListener("cancel",event=>{event.preventDefault();closeDialogAnimated(dialog)});
 if(dialog.id!=="authDialog")dialog.addEventListener("click",event=>{if(event.target===dialog)closeDialogAnimated(dialog)});
});

let themeReveal=null;
function animateThemeChange(event){
 const current=themeReveal;
 const dark=!(current?.dark??document.body.classList.contains("dark"));
 const root=document.documentElement;
 const finish=change=>{
  if(themeReveal!==change)return;
  themeReveal=null;
  root.classList.remove("theme-reveal");
  ["--theme-x","--theme-y","--theme-radius"].forEach(name=>root.style.removeProperty(name));
 };
 if(current){
  current.transition?.skipTransition();
  finish(current);
  setTheme(dark);
  return;
 }
 if(reduceMotion.matches||!event?.detail||typeof document.startViewTransition!=="function"){setTheme(dark);return}
 const {clientX:x,clientY:y}=event;
 const radius=Math.hypot(Math.max(x,window.innerWidth-x),Math.max(y,window.innerHeight-y))+1;
 const change={dark,transition:null};
 themeReveal=change;
 root.style.setProperty("--theme-x",`${x}px`);
 root.style.setProperty("--theme-y",`${y}px`);
 root.style.setProperty("--theme-radius",`${radius}px`);
 root.classList.add("theme-reveal");
 try{
  change.transition=document.startViewTransition(()=>{if(themeReveal===change)setTheme(dark)});
  change.transition.ready.catch(()=>{});
  change.transition.finished.then(()=>finish(change),()=>finish(change));
 }catch{finish(change);setTheme(dark)}
}
reduceMotion.addEventListener?.("change",()=>{
 if(!reduceMotion.matches||!themeReveal)return;
 const current=themeReveal;
 current.transition?.skipTransition();
});
function syncBlogMeta(){
 const tags=[...new Set(posts.flatMap(post=>post.tags||[]))];
 $("#postStat").textContent=posts.length;
 $("#tagStat").textContent=tags.length;
 $("#filters").innerHTML=["全部","更新日志","作文","学习笔记"].map(item=>`<button type="button" class="${filter===item?"active":""}" data-filter="${esc(item)}" aria-pressed="${filter===item}">${esc(item)}</button>`).join("");
 document.querySelector(".tag-cloud").innerHTML=tags.length
  ?tags.slice(0,10).map(tag=>`<button data-tag="${esc(tag)}"># ${esc(tag)}</button>`).join("")
  :`<span class="tag-empty">发布文章后会显示在这里</span>`;
}
function filtered(){return posts.filter(p=>filter==="全部"||p.type===filter||p.tags.includes(filter))}
function syncFeedGuide(){
 feedGuideFrame=0;
 const list=$("#postList"), existing=list.querySelector(".feed-guide");
 const columns=getComputedStyle(list).gridTemplateColumns.split(/\s+/).filter(value=>value.endsWith("px")).length;
 const count=list.querySelectorAll(".post-item").length;
 const span=(columns>1&&count%columns)?columns-count%columns:0;
 if(!span){existing?.remove();return}
 if(!existing)list.insertAdjacentHTML("beforeend",`<article class="feed-guide glass-tile" data-glass-tone="violet">
  <div class="glass-tile-icon" aria-hidden="true"><svg class="ui-icon"><use href="#icon-community"/></svg></div>
  <h2>看看社区里在聊什么</h2><p>去社区发一条动态，或者翻翻更早的文章。</p>
  <div class="feed-guide-actions"><a class="primary-btn" href="#forum" data-page="forum">进入社区</a><a class="secondary-btn" href="#blog" data-feed-archive>看全部文章</a></div>
 </article>`);
 list.querySelector(".feed-guide").style.setProperty("--feed-guide-span",span);
}
function scheduleFeedGuide(){
 if(!feedGuideFrame)feedGuideFrame=requestAnimationFrame(syncFeedGuide);
}
function render(){
 syncBlogMeta();
 const list=filtered(),totalPages=Math.ceil(list.length/perPage);page=Math.max(1,Math.min(page,totalPages||1));const start=(page-1)*perPage;
 $("#postList").innerHTML=list.slice(start,start+perPage).map((p,i)=>{
  const topic=[p.type,...(p.tags||[])].join(" ");
  const tone=/bug|修复/i.test(topic)?"rose":/更新/.test(topic)?"amber":/作文|随笔/.test(topic)?"violet":/学习|笔记/.test(topic)?"mint":["blue","amber","violet","mint","rose"][i%5];
  const href=esc(window.blogContentLinks.article(p));
  return `<article class="post-item glass-tile${p.id===highlightedFeedPost?" is-deep-linked":""}" data-glass-tone="${tone}" data-id="${p.id}" tabindex="0"><div class="glass-tile-top"><span class="glass-tile-icon" aria-hidden="true"><svg class="ui-icon"><use href="#icon-pen"/></svg></span><a class="glass-tile-open" href="${href}" aria-label="打开文章：${esc(p.title)}">⋯</a></div><div class="post-top"><span class="type glass-chip">${esc(p.type)}</span><span>·</span><span>${esc(p.read)}</span></div><h2><a href="${href}">${esc(p.title)}</a></h2><p>${esc(p.desc)}</p><div class="post-bottom"><div class="tags">${(p.tags||[]).map(t=>`<span>#${esc(t)}</span>`).join("")}</div><time datetime="${esc(postTimeAttribute(p.date))}" title="北京时间">${esc(formatPostTime(p.date))}</time></div></article>`;
 }).join("")||`<article class="empty-post feed-empty"><h2>${filter==="全部"?"暂时还没有文章":"这个分类还没有内容"}</h2><button type="button" class="secondary-btn" data-feed-all>返回全部</button></article>`;
 renderPagination(list.length);
 scheduleFeedGuide();
 gridAnimate();
}
function gridAnimate(){if(reduceMotion.matches)return;$("#postList").classList.remove("is-refreshing");requestAnimationFrame(()=>$("#postList").classList.add("is-refreshing"))}
render();
if(typeof ResizeObserver==="function")new ResizeObserver(scheduleFeedGuide).observe($("#postFeedSurface"));
else window.addEventListener("resize",scheduleFeedGuide);
let postRefreshRequest = 0;
let lastPostRefresh = 0;
let feedBoot="idle", feedBootTimer;
function endFeedBoot(failed){
 if(feedBoot!=="waiting")return;
 feedBoot="done";
 clearTimeout(feedBootTimer);
 const surface=$("#postFeedSurface"), skeleton=$("#postSkeleton");
 surface.classList.remove("is-loading");
 surface.removeAttribute("aria-busy");
 const hide=()=>{skeleton.hidden=true};
 if(reduceMotion.matches)hide();else setTimeout(hide,200);
 showPostFeedError(failed);
 if(failed&&pendingFeedPost!==null)applyPostRefresh(posts);
}
function startFeedBoot(){
 if(feedBoot!=="idle")return;
 feedBoot="waiting";
 $("#postSkeleton").hidden=false;
 $("#postFeedSurface").classList.add("is-loading");
 $("#postFeedSurface").setAttribute("aria-busy","true");
 feedBootTimer=setTimeout(()=>endFeedBoot(true),8000);
}
function applyPostRefresh(nextPosts, revealId = null) {
 const reveal=revealId!=null&&nextPosts.find(post=>Number(post.dbId)===Number(revealId));
 const deep=!reveal&&pendingFeedPost!==null&&$("#home").classList.contains("active")&&
  (nextPosts.find(post=>Number(post.dbId)===pendingFeedPost)||nextPosts.find(post=>Number(post.id)===pendingFeedPost));
 if (JSON.stringify(posts) === JSON.stringify(nextPosts) && !reveal && !deep) return;
 posts = nextPosts;
 if(reveal||deep){
  filter="全部";
  page=Math.floor(posts.indexOf(reveal||deep)/perPage)+1;
  highlightedFeedPost=deep?deep.id:null;
  if(deep)pendingFeedPost=null;
 }
 render(); // render clamps the page only if the new list is actually shorter.
 if(deep)requestAnimationFrame(()=>{
  const card=$("#home.active .post-item.is-deep-linked");
  if(card){scrollToFeed(card,"instant");card.focus({preventScroll:true})}
 });
}
function showPostFeedError(failed){
 let status=$("#postFeedStatus");
 if(!status){
  status=document.createElement("div");status.id="postFeedStatus";status.className="search-hint";
  status.setAttribute("role","status");status.setAttribute("aria-live","polite");
  $("#postFeedSurface").before(status);
 }
 status.hidden=!failed;
 status.innerHTML=failed?'云端文章暂时未能加载，当前列表可能不完整。<button type="button" class="text-button" data-retry-posts>重新加载</button>':"";
}
async function refreshRemotePosts({revealId=null}={}){
 const request = ++postRefreshRequest;
 const localLogs=localUpdatePosts();
 if(!window.blogAuth?.listPublishedPosts){applyPostRefresh(sortFeedPosts(localLogs.length?localLogs:[...seedPosts]));return}
 startFeedBoot();
 let rows;
 try{rows=await window.blogAuth.listPublishedPosts()}catch{rows=null}
 if(request !== postRefreshRequest)return;
 if(!Array.isArray(rows)){
  if(feedBoot!=="waiting")showPostFeedError(true);
  return;
 }
 endFeedBoot(false);
 showPostFeedError(false);
 lastPostRefresh=Date.now();
 const remote=rows.map(p=>({id:1000000+Number(p.id),dbId:p.id,title:p.title,desc:p.description,date:p.published_at,type:p.type,tags:p.tags||[],read:p.read_time||"5 分钟"}));
 // Bundled logs and database articles share one chronological feed.
 applyPostRefresh(sortFeedPosts([...localLogs,...remote]),revealId);
}
window.refreshRemotePosts=refreshRemotePosts;
window.addEventListener("blog-auth-change",refreshRemotePosts);
window.addEventListener("blog-page-change",event=>{if(event.detail?.page==="home")return refreshRemotePosts()});
window.addEventListener("online",()=>refreshRemotePosts());
document.addEventListener("visibilitychange",()=>{
 if(document.visibilityState==="visible"&&$("#home")?.classList.contains("active")&&Date.now()-lastPostRefresh>30000)refreshRemotePosts();
});
setTimeout(refreshRemotePosts,0);
function scrollToFeed(target=$("#home .feed-head"),behavior=reduceMotion.matches?"instant":"smooth"){
 if(!target)return;
 const top=Math.max(0,target.getBoundingClientRect().top+scrollY-(document.querySelector(".topbar")?.offsetHeight||0)-16);
 scrollTo({top,behavior});
}
function setFeedFilter(next){
 pendingFeedPost=highlightedFeedPost=null;
 filter=next;page=1;render();scrollToFeed();
}
function showFeedArchive(){
 showPage("home");
 setFeedFilter("全部");
}
document.addEventListener("click",e=>{
 if(e.target.closest("[data-retry-posts]"))refreshRemotePosts();
 if(e.target.closest("[data-feed-archive]")){
  e.preventDefault();
  if(location.hash!=="#blog")history.pushState({page:"home"},"","#blog");
  showFeedArchive();return;
 }
 if(e.target.closest("[data-feed-all]")){setFeedFilter("全部");$("#filters .active")?.focus({preventScroll:true});return}
 const nav=e.target.closest("a[data-page],button[data-page]");if(nav&&!e.defaultPrevented){e.preventDefault();showPage(nav.dataset.page,true)}
 const post=e.target.closest(".post-item,.search-result");if(post?.dataset.id&&!e.target.closest("a,button"))openArticle(Number(post.dataset.id));
 const close=e.target.closest("[data-close]");if(close)closeDialogAnimated(document.getElementById(close.dataset.close));
 const p=e.target.closest("[data-page-num]");if(p&&!p.disabled){const nextPage=Number(p.dataset.pageNum);if(nextPage===page)return;pendingFeedPost=highlightedFeedPost=null;page=nextPage;render();scrollToFeed();requestAnimationFrame(()=>$("#pagination .pagination-page[aria-current=page]")?.focus({preventScroll:true}))}
});
compactPagination.addEventListener?.("change",()=>renderPagination(filtered().length));
document.addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target.matches(".post-item"))openArticle(Number(e.target.dataset.id))});
function closeMenu(){if(window.blogMobileShell?.setDrawer&&matchMedia("(max-width:1023px)").matches){window.blogMobileShell.setDrawer(false);return}document.querySelector("nav").classList.remove("open");document.body.classList.remove("nav-open");$("#menuBtn").textContent="☰";$("#menuBtn").setAttribute("aria-expanded","false")}
function showPage(id,push=false){
 if(window.blogUI?.navigate)return window.blogUI.navigate(id,{history:push});
 const target=document.getElementById(id);
 if(!target?.classList.contains("page"))return;
 const current=document.querySelector(".page.active");
 closeMenu();
 if(current===target)return;
 const update=()=>{
  document.querySelectorAll(".page").forEach(x=>x.classList.toggle("active",x===target));
  document.querySelectorAll("nav a").forEach(x=>x.classList.toggle("active",x.dataset.page===id));
 };
 update();
 if(push)history.pushState({page:id},"","#"+id);else history.replaceState({page:id},"","#"+id);
 scrollTo({top:0,behavior:"auto"});
}
window.showPage=showPage;
$("#filters").onclick=e=>{const b=e.target.closest("[data-filter]");if(b){setFeedFilter(b.dataset.filter);$("#filters .active")?.focus({preventScroll:true})}};
document.querySelector(".tag-cloud").onclick=e=>{const b=e.target.closest("[data-tag]");if(b)setFeedFilter(b.dataset.tag)};
$("#menuBtn").setAttribute("aria-expanded","false");$("#menuBtn").onclick=()=>{const open=!document.querySelector("nav").classList.contains("open");document.querySelector("nav").classList.toggle("open",open);document.body.classList.toggle("nav-open",open);$("#menuBtn").textContent=open?"×":"☰";$("#menuBtn").setAttribute("aria-expanded",String(open))};$("#navBackdrop").onclick=closeMenu;
// Pointer gestures are owned by mobile-shell.js; a second touch handler would
// override its velocity-based landing and intercept taps on drawer controls.
const setTheme=d=>{document.body.classList.toggle("dark",d);document.querySelector('meta[name="theme-color"]').content=d?"#080b0e":"#f4f7fa";localStorage.setItem("yu-theme",d?"dark":"light")};setTheme(localStorage.getItem("yu-theme")==="dark"||(!localStorage.getItem("yu-theme")&&matchMedia("(prefers-color-scheme:dark)").matches));$("#themeBtn").onclick=animateThemeChange;
$("#searchBtn").onclick=()=>{openDialogManaged($("#searchDialog"));$("#searchInput").value="";search("");$("#searchInput").focus()};
let searchRequest = 0;
$("#searchInput").oninput = e => search(e.target.value, { delay: 180, composing: e.isComposing });
$("#searchInput").addEventListener("compositionend", e => search(e.target.value, { delay: 180 }));
$("#searchDialog").addEventListener("close", () => { searchRequest += 1; $("#userSearchResults").removeAttribute("aria-busy"); });
async function search(value, { delay = 0, composing = false } = {}) {
 const request = ++searchRequest;
 const q = String(value || "").trim();
 const list = q ? posts.filter(p => (p.title + p.desc + p.tags).toLowerCase().includes(q.toLowerCase())).slice(0, 20) : posts.slice(0, 4);
 $("#searchResults").innerHTML = list.map(p => `<a class="search-result" data-id="${p.id}" href="${esc(window.blogContentLinks.article(p))}"><small>${esc(formatPostTime(p.date))} · ${p.tags.map(esc).join(" / ")}</small><span>${esc(p.title)}</span></a>`).join("") || `<p class="search-hint">${posts.length ? "没有找到相关文章" : "暂时还没有发布文章"}</p>`;
 const target = $("#userSearchResults");
 target.setAttribute("aria-busy", String(Boolean(q && !composing)));
 target.innerHTML = q ? `<p class="search-hint">${composing ? "完成输入后搜索用户" : "正在搜索用户…"}</p>` : "";
 if (!q || composing) return;
 if (delay) await new Promise(resolve => setTimeout(resolve, delay));
 if (request !== searchRequest) return;
 try {
  const users = await window.blogAuth?.searchUsers?.(q) || [];
  if (request !== searchRequest) return;
  target.innerHTML = users.length ? `<div class="user-search-heading">社区用户</div>` + users.map(user => `<div class="user-search-item"><button type="button" class="search-user-identity" data-user-profile="${esc(user.id)}"><strong>${esc(user.username)}</strong><span>UID ${esc(user.user_uid)} · ${esc(user.display_title || "社区成员")}</span></button><div><button type="button" class="follow-button" data-follow-user="${esc(user.id)}">关注</button><button type="button" class="chat-button" data-chat-user="${esc(user.id)}" data-chat-name="${esc(user.username)}">私聊</button></div></div>`).join("") : `<p class="search-hint">没有找到用户，试试用户名或 UID</p>`;
  target.querySelectorAll("[data-follow-user]").forEach(button => window.hydrateFollowButton?.(button));
 } catch {
  if (request === searchRequest) target.innerHTML = `<p class="search-hint">用户搜索暂时不可用，请稍后重新输入。</p>`;
 } finally {
  if (request === searchRequest) target.setAttribute("aria-busy", "false");
 }
}
window.search = search;
$("#toTop").onclick=()=>scrollTo({top:0,behavior:reduceMotion.matches?"auto":"smooth"});
let currentPost;
function openArticle(id){const post=posts.find(p=>p.id===id);if(post)location.assign(window.blogContentLinks.article(post))}
function renderArticle(post){
 currentPost=post;window.currentPost=post;
 const body=window.blogMarkdown?window.blogMarkdown.render(post.body):esc(post.body);
 $("#articleContent").innerHTML=`<div class="article-body"><div class="article-meta">${esc(post.type)} · <time datetime="${esc(postTimeAttribute(post.date))}">${esc(formatPostTime(post.date))}</time> · ${esc(post.read)}</div><h1>${esc(post.title)}</h1>${String(post.lead||"").trim()?`<p class="lead">${esc(String(post.lead).trim())}</p>`:""}<div class="article-text">${body}</div></div>`;
 openDialogManaged($("#articleDialog"));
 renderComments();
}
window.blogArticles={localPosts:localUpdatePosts,render:renderArticle,profileFeed:target=>{
 const articles=target&&(target.is_owner===true||Number(target.user_uid)===1)?posts.slice():[];
 return {articles,logs:articles.filter(post=>post.type==="更新日志")};
}};
function getComments(){return JSON.parse(localStorage.getItem(`yu-comments-${currentPost.id}`)||"null")||[]}function saveComments(v){localStorage.setItem(`yu-comments-${currentPost.id}`,JSON.stringify(v))}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]))}
let commentRequest=0;
async function renderComments(){
 if(!currentPost)return;
 const id=currentPost.id,request=++commentRequest;
 let l;
 try{if(window.blogAuth?.configured){$("#commentList").innerHTML=`<p class="search-hint">正在加载评论…</p>`;l=await window.blogAuth.listComments(id)}else{l=getComments()}}
 catch{if(request===commentRequest)$("#commentList").innerHTML=`<p class="search-hint">评论暂时无法加载。<button type="button" data-retry-comments>重试</button></p>`;return}
 if(request!==commentRequest||currentPost?.id!==id)return;
 if(!Array.isArray(l)){$("#commentList").innerHTML=`<p class="search-hint">评论暂时无法加载。<button type="button" data-retry-comments>重试</button></p>`;return}
 $("#commentCount").textContent=l.length;$("#commentList").innerHTML=l.length?l.map(c=>`<article class="comment"><div class="avatar">${esc(String(c.name||"访客")[0].toUpperCase())}</div><div><div class="comment-head"><strong>${esc(c.name)}</strong><time>${esc(c.time)}</time></div><p>${esc(c.text)}</p><button class="like-btn" data-like="${c.id}" data-likes="${c.likes||0}">♡ ${c.likes||0}</button>${c.own?`<button class="comment-delete" data-delete="${c.id}">删除</button>`:""}<button class="comment-report" data-report-type="blog_comment" data-report-id="${c.id}">举报</button></div></article>`).join(""):`<p class="search-hint">还没有评论，来留下第一条吧。</p>`;
}
document.addEventListener("click",event=>{if(event.target.closest("[data-retry-comments]"))renderComments()});
window.renderComments=renderComments;
$("#commentForm textarea").oninput=e=>$("#charCount").textContent=e.target.value.length;
$("#commentForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),content=f.get("content").trim();if(window.blogAuth?.configured){const ok=await window.blogAuth.addComment(currentPost.id,content);if(!ok)return}else{const l=getComments();l.unshift({id:Date.now(),name:"本地访客",text:content,time:new Date().toLocaleString("zh-CN",{hour12:false}),likes:0});saveComments(l)}e.target.reset();$("#charCount").textContent=0;await renderComments();toast("评论发表成功")};
$("#commentList").onclick=async e=>{const like=e.target.closest("[data-like]"),del=e.target.closest("[data-delete]");if(del){if(window.blogAuth?.configured&&await window.blogAuth.deleteComment(Number(del.dataset.delete))){await renderComments();toast("评论已删除")}return}if(!like)return;if(window.blogAuth?.configured){if(await window.blogAuth.likeComment(Number(like.dataset.like),Number(like.dataset.likes)))await renderComments()}else{const l=getComments(),c=l.find(x=>x.id===Number(like.dataset.like));c.likes++;saveComments(l);renderComments()}};
function toast(t){const target=$("#toast");target.textContent=t;target.classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>target.classList.remove("show"),1800)}window.toast=toast;
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeMenu()});
window.addEventListener("popstate",()=>{if(!window.blogUI?.navigate)showPage(location.hash.slice(1)||"home")});
if(!document.body.dataset.readerKind){
 const visitArchive=()=>{if(location.hash==="#blog"&&pendingFeedPost===null)showFeedArchive()};
 window.addEventListener("hashchange",visitArchive);
 if(location.hash==="#blog")requestAnimationFrame(visitArchive);
 else if(document.getElementById(location.hash.slice(1))?.classList.contains("page"))showPage(location.hash.slice(1));
 else history.replaceState({page:"home"},"","#home");
}
requestAnimationFrame(()=>document.body.classList.add("motion-ready"));
