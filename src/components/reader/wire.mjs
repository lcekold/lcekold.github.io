const lesson = document.querySelector('.wire-lesson');

/******************************************************************************
- brief     : 在同一断点比较普通线型接线和线缆冗余接线
- param     : [in] event - 模拟断线开关的单击事件
- Return    : None
- Note      : 示意图仅描述从站可达性，不显示未实测的故障切换时间
 ******************************************************************************/
function switchCable(event) {
    const control = event.currentTarget;
    const figure = control.closest('figure');
    const broken = figure.classList.toggle('is-cut');
    control.setAttribute('aria-checked', String(broken));
    control.querySelector('.wire-action').textContent = broken ? '恢复接线' : '模拟断线';
    figure.querySelector('.wire-caption').textContent = broken
        ? '从站 1 和 2 之间断线。线型接线只能访问从站 1，虚线框内的从站失联。冗余主站可通过另一端口访问从站 2 和 3。'
        : '各从站正常供电，双口主站已启用线缆冗余。两种接线均可访问全部三台从站。';
}

/******************************************************************************
- brief     : 在图解预览窗口和原文之间切换同一个示意图
- param     : None
- Return    : None
- Note      : 原位置保留空间，移动节点时保留断线选择
 ******************************************************************************/
function viewDiagram() {
    const dialog = lesson.querySelector('dialog');
    if (dialog.open) {
        dialog.close();
        return;
    }
    lesson.style.minHeight = lesson.offsetHeight + 'px';
    dialog.append(lesson.querySelector('figure'));
    dialog.querySelector('.wire-zoom span').textContent = '回到正文';
    dialog.showModal();
}

/******************************************************************************
- brief     : 关闭预览后把图解放回原位并恢复按钮焦点
- param     : None
- Return    : None
- Note      : 同时处理关闭按钮与 Esc 键
 ******************************************************************************/
function restoreDiagram() {
    lesson.prepend(lesson.querySelector('figure'));
    lesson.style.removeProperty('min-height');
    const zoom = lesson.querySelector('.wire-zoom');
    zoom.querySelector('span').textContent = '放大图解';
    zoom.focus({ preventScroll: true });
}

/******************************************************************************
- brief     : 根据模拟断线状态打开文章中相应的接线原图
- param     : None
- Return    : None
- Note      : None
 ******************************************************************************/
function viewOriginal() {
    const photos = document.querySelectorAll('.reader-content .reader-photo');
    const broken = lesson.querySelector('.wire-demo').classList.contains('is-cut');
    (photos[Number(broken)] ?? photos[0])?.click();
}

if (lesson) {
    const control = lesson.querySelector('.wire-switch');
    control.hidden = false;
    control.addEventListener('click', switchCable);
    const dialog = lesson.querySelector('dialog');
    if (typeof dialog.showModal === 'function') {
        const enlarge = lesson.querySelector('.wire-zoom');
        enlarge.hidden = false;
        enlarge.addEventListener('click', viewDiagram);
        dialog.addEventListener('close', restoreDiagram);
        if (document.querySelector('.reader-content img[src]')) {
            const original = lesson.querySelector('.wire-original');
            original.hidden = false;
            original.addEventListener('click', viewOriginal);
        }
    }
}
