const thumbnails = [...document.querySelectorAll('.photo')];
const large = document.querySelector('.enlarge');
const preview = document.getElementById('selected-image');
const summary = document.getElementById('figure-summary');
const viewer = document.querySelector('.feature-viewer');
const stage = viewer.querySelector('.image-stage');
const scale = document.getElementById('viewer-scale');
let index = 0;

/******************************************************************************
- brief     : 切换大图尺寸，切到另一张时重新从完整画面开始。
- param     : [in] zoomed - true 显示原图细节，false 适应屏幕
- Return    : None
- Note      : None
 ******************************************************************************/
function zoom(zoomed) {
  stage.classList.toggle('zoomed', zoomed);
  stage.scrollTo(0, 0);
  scale.textContent = zoomed ? '适应宽度' : '查看细节';
}

/******************************************************************************
- brief     : 同步接线示意、选中状态、文字解释和已经打开的大图。
- param     : [in] position - 从零开始的整数索引，越过边界时循环
- Return    : None
- Note      : 初次打开首页不会请求后三张原图。
 ******************************************************************************/
function select(position) {
  index = (position + thumbnails.length) % thumbnails.length;
  const current = thumbnails[index];
  for (const link of thumbnails) link.removeAttribute('aria-current');
  current.setAttribute('aria-current', 'true');
  large.parentElement.toggleAttribute('data-photo', index !== 0);
  large.href = current.href;
  preview.src = current.href;
  preview.alt = current.dataset.alt;
  summary.textContent = current.dataset.caption;
  if (!viewer.open) return;
  zoom(false);
  const img = document.getElementById('viewer-image');
  img.src = current.href;
  img.alt = preview.alt;
  document.getElementById('viewer-title').textContent = current.textContent.trim();
  document.getElementById('viewer-caption').textContent = summary.textContent;
  document.getElementById('viewer-position').textContent = (index + 1) + ' / ' + thumbnails.length;
}

/******************************************************************************
- brief     : 处理缩略图选择和大图打开，保留浏览器的新窗口操作。
- param     : [in] event - 预览区内链接的点击事件
- Return    : None
- Note      : None
 ******************************************************************************/
function openPhoto(event) {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
  event.preventDefault();
  if (event.currentTarget === large) {
    viewer.showModal();
    select(index);
  } else {
    select(thumbnails.indexOf(event.currentTarget));
  }
}

/******************************************************************************
- brief     : 在大图模式提供键盘翻页，放大时保留方向键滚动。
- param     : [in] event - 弹窗键盘事件
- Return    : None
- Note      : None
 ******************************************************************************/
function navigate(event) {
  if (stage.classList.contains('zoomed')) return;
  if (event.key === 'ArrowLeft') select(index - 1);
  if (event.key === 'ArrowRight') select(index + 1);
}

/******************************************************************************
- brief     : 处理大图的缩放、关闭和翻页操作。
- param     : [in] event - 弹窗点击事件
- Return    : None
- Note      : None
 ******************************************************************************/
function controls(event) {
  const id = event.target.closest('button')?.id;
  if (id === 'viewer-close' || event.target === viewer) viewer.close();
  if (id === 'viewer-scale') zoom(!stage.classList.contains('zoomed'));
  if (id === 'viewer-prev') select(index - 1);
  if (id === 'viewer-next') select(index + 1);
}

for (const link of [large, ...thumbnails]) link.addEventListener('click', openPhoto);
viewer.addEventListener('keydown', navigate);
viewer.addEventListener('click', controls);
