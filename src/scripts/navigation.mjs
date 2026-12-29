const root = document.documentElement;
const toggle = document.querySelector('.theme');
const scheme = matchMedia('(prefers-color-scheme: dark)');
const key = 'blog-theme';
let manual = false;

/******************************************************************************
- brief     : 显示当前主题，并告诉读屏用户下一次点击的效果。
- param     : [in] dark - 是否显示深色
- Return    : None
- Note      : 不在切换系统主题时写入手动偏好。
 ******************************************************************************/
function setTheme(dark) {
  const value = dark ? 'dark' : 'light';
  if (root.dataset.theme !== value) root.dataset.theme = value;
  const label = dark ? '切换到浅色主题' : '切换到深色主题';
  toggle?.setAttribute('aria-label', label);
  toggle?.setAttribute('title', label);
}

/******************************************************************************
- brief     : 读取本地主题偏好，浏览器限制存储时继续跟随系统。
- param     : None
- Return    : None
- Note      : None
 ******************************************************************************/
function restoreTheme() {
  let saved;
  try { saved = localStorage.getItem(key); } catch { saved = null; }
  manual = saved === 'light' || saved === 'dark';
  setTheme(manual ? saved === 'dark' : scheme.matches);
}

/******************************************************************************
- brief     : 在当前页切换明暗，并尽量同步后续页面的选择。
- param     : None
- Return    : None
- Note      : 无法保存时仅在当前页生效。
 ******************************************************************************/
function switchTheme() {
  setTheme(root.dataset.theme !== 'dark');
  manual = true;
  try { localStorage.setItem(key, root.dataset.theme); } catch { /* 存储不可用时沿用本页选择。 */ }
}

/******************************************************************************
- brief     : 当系统主题变化时只更新未手动指定偏好的页面。
- param     : None
- Return    : None
- Note      : None
 ******************************************************************************/
function refreshScheme() {
  if (!manual) setTheme(scheme.matches);
}

/******************************************************************************
- brief     : 响应搜索快捷键，同时保留输入法、弹窗和浏览器的其他键盘操作。
- param     : [in] event - 当前键盘事件
- Return    : None
- Note      : None
 ******************************************************************************/
function searchShortcut(event) {
  if (event.isComposing || event.defaultPrevented || event.altKey || event.shiftKey) return;
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
  if (document.querySelector('dialog[open]')) return;
  event.preventDefault();
  const field = document.getElementById('search-input');
  if (field) {
    field.focus();
    field.select();
  } else {
    location.assign('/search/');
  }
}

if (toggle) {
  restoreTheme();
  toggle.hidden = false;
  toggle.addEventListener('click', switchTheme);
  scheme.addEventListener('change', refreshScheme);
  window.addEventListener('pageshow', restoreTheme);
  window.addEventListener('storage', restoreTheme);
  document.addEventListener('keydown', searchShortcut);
  if (/Mac|iPhone|iPad/u.test(navigator.platform)) document.querySelector('.site-search kbd').textContent = '⌘ K';
}
