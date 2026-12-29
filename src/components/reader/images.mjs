const article = document.querySelector('.reader-content');
const viewer = document.querySelector('.image-viewer');
const stage = viewer.querySelector('.viewer-stage');
const zoom = viewer.querySelector('.viewer-zoom');
const source = viewer.querySelector('.viewer-source');
const caption = viewer.querySelector('.viewer-caption');
const originals = new WeakMap();
const previous = viewer.querySelector('.viewer-prev');
const next = viewer.querySelector('.viewer-next');
const photos = [];
let position = 0;

/******************************************************************************
- brief     : 切换图片的适配和放大视图
- param     : [in] event - 图片或放大按钮的单击事件
- Return    : None
- Note      : 从图片上放大时，优先将被点击的细节移至可视区域中心
 ******************************************************************************/
function toggleZoom(event) {
    const image = stage.querySelector('img');
    if (!image || !image.naturalWidth) return;
    const rect = image.getBoundingClientRect();
    const x = event.target === image ? (event.clientX - rect.left) / rect.width : 0.5;
    const y = event.target === image ? (event.clientY - rect.top) / rect.height : 0.5;
    stage.style.setProperty('--reader-natural-width', image.naturalWidth + 'px');
    const expanded = stage.classList.toggle('is-zoomed');
    zoom.textContent = expanded ? '适应窗口' : '放大图片';
    if (expanded) {
        stage.scrollLeft = x * image.clientWidth - stage.clientWidth / 2;
        stage.scrollTop = y * image.clientHeight - stage.clientHeight / 2;
    }
}

/******************************************************************************
- brief     : 原图加载失败后尝试文章中的预览图片
- param     : [in] event - 弹窗图片的加载失败事件
- Return    : None
- Note      : 预览图最多尝试一次，避免远程图片反复请求
 ******************************************************************************/
function retryPreview(event) {
    const image = event.currentTarget;
    if (!stage.contains(image)) return;
    if (image.dataset.preview && image.src !== image.dataset.preview) {
        image.src = image.dataset.preview;
        delete image.dataset.preview;
        caption.textContent = '原图暂时不可用，当前显示预览图。';
        return;
    }
    zoom.disabled = true;
    caption.textContent = '图片未能加载，请检查网络后重试。';
}

/******************************************************************************
- brief     : 弹窗关闭后释放大图，并还原缩放控件
- param     : None
- Return    : None
- Note      : 由原生 dialog 负责焦点恢复和 Esc 键关闭
 ******************************************************************************/
function clearViewer() {
    stage.replaceChildren();
    stage.classList.remove('is-zoomed');
    zoom.disabled = false;
    zoom.textContent = '放大图片';
    source.removeAttribute('href');
    caption.textContent = '';
}

/******************************************************************************
- brief     : 将已清洗的正文图片加载到共用的预览窗口
- param     : [in] event - 查看大图按钮的单击事件
- Return    : None
- Note      : 优先加载原图，原图地址缺失时使用当前预览图
 ******************************************************************************/
function openViewer(event) {
    position = photos.indexOf(originals.get(event.currentTarget));
    showPhoto();
}

/******************************************************************************
- brief     : 在原有对话框内切换配图，只请求当前这一张原图。
- param     : None
- Return    : None
- Note      : 保留对话框与打开它的按钮之间的焦点关系。
 ******************************************************************************/
function showPhoto() {
    const original = photos[position];
    if (!original) return;
    const preview = original.currentSrc || original.src;
    let url;
    try {
        url = new URL(original.dataset.original || preview, document.baseURI);
    } catch {
        url = new URL(preview, document.baseURI);
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return;

    clearViewer();
    const image = new Image();
    image.alt = original.alt;
    image.referrerPolicy = 'no-referrer';
    image.dataset.preview = preview;
    image.addEventListener('error', retryPreview);
    image.addEventListener('click', toggleZoom);
    source.href = url.href;
    const order = photos.length > 1 ? (position + 1) + ' / ' + photos.length + '　' : '';
    caption.textContent = order + (original.alt || '图片预览');
    stage.replaceChildren(image);
    image.src = url.href;
    if (!viewer.open) viewer.showModal();
}

/******************************************************************************
- brief     : 使用按钮或左右方向键对照相邻图片。
- param     : [in] event - 切图按钮或键盘事件
- Return    : None
- Note      : 放大后方向键保留给图片滚动。
 ******************************************************************************/
function changePhoto(event) {
    if (event.type === 'keydown') {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return;
        if (stage.classList.contains('is-zoomed') || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        event.preventDefault();
    }
    const step = event.currentTarget === previous || event.key === 'ArrowLeft' ? -1 : 1;
    position = (position + photos.length + step) % photos.length;
    showPhoto();
}

/******************************************************************************
- brief     : 在正文中以替代文本说明加载失败的图片
- param     : [in] image - 加载失败的正文图片
- Return    : None
- Note      : 保留原链接和查看大图入口，方便读者重试
 ******************************************************************************/
function showFallback(image) {
    const alternate = document.createElement('span');
    alternate.className = 'image-fallback';
    alternate.textContent = '图片暂不可用 · ' + (image.alt || '查看原图');
    image.replaceWith(alternate);
}

viewer.addEventListener('close', clearViewer);
zoom.addEventListener('click', toggleZoom);
if (typeof viewer.showModal === 'function') {
    for (const image of article.querySelectorAll('img[src]')) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'reader-photo';
        button.setAttribute('aria-haspopup', 'dialog');
        button.setAttribute('aria-label', image.alt ? '查看大图 · ' + image.alt : '查看大图');
        originals.set(button, image);
        photos.push(image);
        button.addEventListener('click', openViewer);

        /* 外层链接仍然跳往原地址，不把按钮嵌入已有链接。 */
        const link = image.closest('a');
        if (link) {
            button.classList.add('reader-photo-link');
            button.textContent = '查看大图';
            link.after(button);
        } else {
            const picture = image.closest('picture') || image;
            picture.before(button);
            button.append(picture);
        }
        if (image.complete && !image.naturalWidth) {
            showFallback(image);
        } else {
            image.addEventListener('error', showFallback.bind(null, image), { once: true });
        }
    }
    if (photos.length > 1) {
        previous.hidden = next.hidden = false;
        previous.addEventListener('click', changePhoto);
        next.addEventListener('click', changePhoto);
        viewer.addEventListener('keydown', changePhoto);
    }
}
