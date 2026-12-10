import { collection } from './collection.js';
import { manifestPath, publishModel, saveModelCamera } from './github.js';

const byId = id => document.getElementById(id);
const viewer = byId('viewer');
const viewerStatus = byId('viewer-status');
const rotate = byId('rotate');
const reset = byId('reset');
const saveView = byId('save-view');
const cards = byId('cards');
const filters = byId('filters');
const dialog = byId('upload-dialog');
const uploadForm = byId('upload-form');
const uploadFile = byId('upload-file');
const uploadName = byId('upload-name');
const uploadPreview = byId('upload-preview');
const previewToggle = byId('upload-preview-toggle');
let previewUrl;
let previewElement;
let previewLoaded = false;
const uploadToken = byId('upload-token');
const uploadStatus = byId('upload-status');
const uploadSubmit = byId('upload-submit');
const uploadClose = byId('upload-close');
const notice = byId('notice');
const pendingModels = [];
let publishedModels = [];
const defaultOrbit = '25deg 75deg 110%';
const viewerScript = 'https://cdn.jsdelivr.net/npm/@google/model-viewer@4.1.0/dist/model-viewer.min.js';
let current;
let modelElement;
let filter = '';
let viewerReady = false;
let scriptUnavailable = false;
let autoRotate = true;
let viewEdit;
const thumbnails = new WeakMap();
const artworkByModel = new WeakMap();

function button(label) {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = label;
  return element;
}

function availableModels() {
  return [...pendingModels, ...publishedModels, ...collection];
}

function showCollection() {
  const models = availableModels();
  const categories = [...new Set(models.map(model => model.category))];
  const visible = filter ? models.filter(model => model.category === filter) : models;
  byId('count').textContent = `${visible.length} 件`;
  filters.replaceChildren();
  cards.replaceChildren();

  if (!models.length) {
    const empty = document.createElement('p');
    empty.className = 'collection-empty';
    empty.textContent = '展馆暂无藏品。';
    cards.append(empty);
    return;
  }

  for (const category of ['', ...categories]) {
    const control = button(category || '全部');
    control.setAttribute('aria-pressed', String(filter === category));
    control.addEventListener('click', () => {
      filter = category;
      showCollection();
      filters.children[categories.indexOf(category) + 1].focus();
    });
    filters.append(control);
  }

  for (const model of visible) {
    const card = button('');
    card.className = 'card';
    card.dataset.color = model.color || 'cool';
    card.setAttribute('aria-pressed', String(model === current));

    const artwork = document.createElement('span');
    artwork.className = 'card-art';
    artwork.setAttribute('aria-hidden', 'true');
    artworkByModel.set(model, artwork);
    showCardArt(model, artwork);

    const copy = document.createElement('span');
    copy.className = 'card-copy';
    const name = document.createElement('strong');
    name.textContent = model.title;
    const category = document.createElement('small');
    category.textContent = model.category;
    copy.append(name, category);
    card.append(artwork, copy);
    card.addEventListener('click', () => {
      selectModel(model);
      byId('exhibit').scrollIntoView({ block: 'nearest' });
    });
    cards.append(card);
  }
}

function applyCamera(element, model) {
  element.setAttribute('camera-orbit', model.orbit || defaultOrbit);
  if (model.target) element.setAttribute('camera-target', model.target);
  if (model.fieldOfView) element.setAttribute('field-of-view', model.fieldOfView);
}

function showCardArt(model, artwork) {
  const source = thumbnails.get(model) || model.poster;
  if (source) {
    const image = document.createElement('img');
    image.src = source;
    image.alt = '';
    image.loading = 'lazy';
    artwork.replaceChildren(image);
  } else {
    artwork.textContent = '◇';
  }
  // The main viewer supplies the thumbnail for the selected model.
  if (!viewerReady || thumbnails.has(model) || model === current) return;

  const preview = document.createElement('model-viewer');
  preview.className = 'card-preview';
  preview.setAttribute('tabindex', '-1');
  preview.setAttribute('interaction-prompt', 'none');
  preview.setAttribute('loading', 'lazy');
  applyCamera(preview, model);
  preview.addEventListener('load', () => {
    if (!preview.isConnected) return;
    preview.resetTurntableRotation(model.turntableRotation ?? 0);
    requestAnimationFrame(() => {
      if (!preview.isConnected) return;
      if (!captureThumbnail(model, preview)) preview.remove();
    });
  }, { once: true });
  preview.addEventListener('error', () => preview.remove(), { once: true });
  preview.src = model.model;
  artwork.append(preview);
}

function captureThumbnail(model, element) {
  try {
    const image = element.toDataURL('image/webp', 0.78);
    if (!image.startsWith('data:image/')) return false;
    thumbnails.set(model, image);
  } catch {
    return false;
  }
  const artwork = artworkByModel.get(model);
  if (artwork?.isConnected) showCardArt(model, artwork);
  return true;
}

function showPoster(model) {
  if (!model.poster) return;
  const image = document.createElement('img');
  image.className = 'poster';
  image.src = model.poster;
  image.alt = model.title;
  viewer.append(image);
}

function setRotation(active) {
  modelElement?.toggleAttribute('auto-rotate', active);
  rotate.setAttribute('aria-pressed', String(active));
  byId('rotate-label').textContent = active ? '暂停旋转' : '自动旋转';
}

function showViewer() {
  viewer.replaceChildren();
  modelElement = undefined;
  rotate.disabled = true;
  reset.disabled = true;
  saveView.disabled = true;
  setRotation(false);
  if (!current) {
    viewerStatus.textContent = '上传 GLB，开始添加藏品。';
    return;
  }

  const model = current;
  showPoster(model);
  if (!viewerReady) {
    viewerStatus.textContent = scriptUnavailable ? '3D 查看器未能加载，请检查网络连接后刷新。' : '正在启动 3D 查看器…';
    return;
  }

  const element = document.createElement('model-viewer');
  modelElement = element;
  element.setAttribute('alt', model.title);
  element.setAttribute('camera-controls', '');
  element.setAttribute('touch-action', 'pan-y');
  element.setAttribute('interaction-prompt', 'none');
  element.setAttribute('auto-rotate-delay', '0');
  applyCamera(element, model);
  element.setAttribute('shadow-intensity', '0.9');
  element.setAttribute('exposure', '1.1');
  element.setAttribute('loading', 'eager');
  viewerStatus.textContent = '正在加载模型…';

  element.addEventListener('load', () => {
    if (element !== modelElement) return;
    viewer.querySelector('.poster')?.remove();
    viewerStatus.textContent = '';
    element.resetTurntableRotation(model.turntableRotation ?? 0);
    requestAnimationFrame(() => {
      if (element !== modelElement) return;
      captureThumbnail(model, element);
      setRotation(autoRotate);
      rotate.disabled = false;
    });
    reset.disabled = false;
    saveView.disabled = false;
  });
  element.addEventListener('error', () => {
    if (element !== modelElement) return;
    element.remove();
    modelElement = undefined;
    rotate.disabled = true;
    reset.disabled = true;
    saveView.disabled = true;
    setRotation(false);
    showPosterIfMissing(model);
    viewerStatus.textContent = '无法显示模型。请确认 GLB 文件可用，并检查浏览器是否启用了 WebGL。';
  });
  element.setAttribute('src', model.model);
  viewer.append(element);
}

function showPosterIfMissing(model) {
  if (!viewer.querySelector('.poster')) showPoster(model);
}

function selectModel(model) {
  if (current === model) return;
  const previous = current;
  current = model;
  const previousArt = previous && artworkByModel.get(previous);
  if (previousArt?.isConnected && !thumbnails.has(previous)) showCardArt(previous, previousArt);
  saveView.hidden = !publishedModels.includes(model) && !pendingModels.includes(model);
  byId('exhibit').hidden = false;
  byId('category').textContent = model.category;
  byId('model-title').textContent = model.title;
  byId('description').textContent = model.description;
  byId('origin').textContent = model.origin || 'GLB 模型';
  const download = byId('download');
  download.href = model.model;
  download.download = model.filename || '';
  showViewer();
  const visible = filter ? availableModels().filter(item => item.category === filter) : availableModels();
  [...cards.querySelectorAll('.card')].forEach((card, index) => {
    card.setAttribute('aria-pressed', String(visible[index] === model));
  });
}

byId('download').addEventListener('click', async event => {
  const model = current;
  if (!model?.glbHeader) return;
  event.preventDefault();
  const download = event.currentTarget;
  if (download.dataset.busy) return;
  download.dataset.busy = 'true';

  try {
    notice.textContent = '正在准备 GLB 下载…';
    notice.hidden = false;
    const modelUrl = new URL(model.model, document.baseURI);
    const response = await fetch(modelUrl);
    if (!response.ok) throw new Error();
    const { buffers } = await response.json();
    const parts = await Promise.all(buffers.map(async buffer => {
      const result = await fetch(new URL(buffer.uri, modelUrl));
      if (!result.ok) throw new Error();
      return result.blob();
    }));
    const header = Uint8Array.from(atob(model.glbHeader), char => char.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([header, ...parts], { type: 'model/gltf-binary' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = model.filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    notice.hidden = true;
  } catch {
    notice.textContent = '无法下载 GLB，请检查网络连接后重试。';
  } finally {
    delete download.dataset.busy;
  }
});

async function isGlb(file) {
  if (!file || !/\.glb$/i.test(file.name) || file.size < 20) return false;
  const header = new DataView(await file.slice(0, 20).arrayBuffer());
  return header.getUint32(0, true) === 0x46546c67 &&
    header.getUint32(4, true) === 2 &&
    header.getUint32(8, true) === file.size &&
    header.getUint32(16, true) === 0x4e4f534a;
}

const pagesHost = location.hostname.match(/^([^.]+)\.github\.io$/i);
if (pagesHost) {
  const repoName = location.pathname.split('/')[1] || location.hostname;
  byId('upload-repo').value = `${pagesHost[1]}/${repoName}`;
}

function openPublishDialog(edit) {
  viewEdit = edit;
  const fields = byId('upload-model-fields');
  fields.hidden = Boolean(edit);
  fields.disabled = Boolean(edit);
  byId('upload-title').textContent = edit ? '保存初始视角' : '上传 GLB';
  uploadSubmit.textContent = edit ? '保存并发布' : '上传并发布';
  uploadStatus.textContent = '';
  dialog.showModal();
}

byId('import').addEventListener('click', () => openPublishDialog());
saveView.addEventListener('click', () => {
  if (!modelElement || saveView.disabled) return;
  autoRotate = false;
  setRotation(false);
  openPublishDialog({
    model: current,
    path: current.publishedPath || current.model,
    camera: readCamera(modelElement),
    viewer: modelElement,
  });
});
function clearUploadPreview() {
  uploadPreview.replaceChildren();
  uploadPreview.hidden = true;
  previewElement = undefined;
  previewLoaded = false;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = undefined;
}

uploadFile.addEventListener('change', () => {
  clearUploadPreview();
  previewToggle.disabled = !viewerReady || !uploadFile.files.length;
  if (uploadFile.files.length) uploadName.value = uploadFile.files[0].name.replace(/\.glb$/i, '');
});

previewToggle.addEventListener('click', async () => {
  const file = uploadFile.files[0];
  if (!await isGlb(file)) {
    uploadStatus.textContent = '请选择有效的 GLB 2.0 文件。';
    return;
  }
  if (file !== uploadFile.files[0] || !dialog.open) return;
  clearUploadPreview();
  uploadPreview.hidden = false;
  uploadStatus.textContent = '正在加载预览…';
  previewUrl = URL.createObjectURL(file);
  const element = document.createElement('model-viewer');
  previewElement = element;
  element.setAttribute('alt', '上传模型预览');
  element.setAttribute('camera-controls', '');
  element.setAttribute('touch-action', 'pan-y');
  element.setAttribute('interaction-prompt', 'none');
  element.setAttribute('camera-orbit', defaultOrbit);
  element.addEventListener('load', () => {
    if (previewElement !== element) return;
    previewLoaded = true;
    uploadStatus.textContent = '拖动旋转、滚动或双指缩放。上传时会保存当前视角。';
  });
  element.addEventListener('error', () => {
    if (previewElement !== element) return;
    clearUploadPreview();
    uploadStatus.textContent = '无法预览这个模型。';
  });
  element.src = previewUrl;
  uploadPreview.append(element);
});

function readCamera(element) {
  const { theta, phi, radius } = element.getCameraOrbit();
  const { x, y, z } = element.getCameraTarget();
  return {
    orbit: `${theta}rad ${phi}rad ${radius}m`,
    target: `${x}m ${y}m ${z}m`,
    fieldOfView: `${element.getFieldOfView()}deg`,
    turntableRotation: element.turntableRotation,
  };
}

uploadClose.addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => {
  uploadToken.value = '';
  clearUploadPreview();
});
dialog.addEventListener('cancel', event => {
  if (uploadSubmit.disabled) event.preventDefault();
});

uploadForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (uploadSubmit.disabled) return;

  const repo = byId('upload-repo').value.trim();
  const branch = byId('upload-branch').value.trim();
  const file = uploadFile.files[0];
  const title = uploadName.value.trim();
  const edit = viewEdit;
  if (!/^[a-z0-9-]+\/[a-z0-9_.-]+$/i.test(repo) || !branch || (!edit && !title)) {
    uploadStatus.textContent = '请填写必填项，并使用用户名/仓库名格式。';
    return;
  }

  const camera = previewLoaded ? readCamera(previewElement) : {};
  uploadSubmit.disabled = true;
  uploadClose.disabled = true;
  uploadStatus.textContent = edit ? '正在保存到 GitHub…' : '正在上传到 GitHub…';

  try {
    const token = uploadToken.value.trim();
    uploadToken.value = '';
    if (edit) {
      await saveModelCamera({ repo, branch, token, modelPath: edit.path, camera: edit.camera });
      Object.assign(edit.model, edit.camera);
      if (edit.viewer === modelElement) captureThumbnail(edit.model, edit.viewer);
      notice.textContent = '已保存初始视角。GitHub Pages 部署完成后，访客会看到这个视角。';
      notice.hidden = false;
      dialog.close();
      return;
    }

    if (!await isGlb(file)) throw new Error('请选择有效的 GLB 2.0 文件。');
    // GitHub repositories reject ordinary Git files over 100 MiB.
    if (file.size > 100 * 1024 * 1024) throw new Error('GLB 文件不能超过 100 MiB。');

    const entry = await publishModel({
      repo, branch, token, file,
      model: {
        ...camera,
        title,
        category: byId('upload-category').value.trim() || '我的藏品',
        description: byId('upload-description').value.trim(),
        filename: file.name,
      },
    });
    pendingModels.unshift({ ...entry, publishedPath: entry.model, model: URL.createObjectURL(file), origin: '已提交到 GitHub' });
    filter = '';
    selectModel(pendingModels[0]);
    showCollection();
    uploadFile.value = '';
    previewToggle.disabled = true;
    uploadName.value = '';
    byId('upload-description').value = '';
    dialog.close();
    notice.textContent = '已提交到 GitHub。GitHub Pages 部署完成后，其他设备也能看到这件藏品。';
    notice.hidden = false;
    byId('exhibit').scrollIntoView({ block: 'nearest' });
  } catch (error) {
    const hint = {
      401: '请重新输入有效的 GitHub Token。',
      403: '请确认 Token 对此仓库有 Contents 读写权限，且分支允许直接提交。',
      404: '请确认仓库名、发布分支和 Token 权限，并先将此版本的展馆推送到仓库。',
      409: '分支可能刚刚更新，请检查仓库后重试。',
    }[error.status];
    const tooLarge = error.status === 413 || /input was too large|payload too large/i.test(error.message);
    uploadStatus.textContent = tooLarge
      ? '这个模型超出网页上传接口的请求大小。请按照项目 README 中的说明用本地 Git 发布。'
      : hint || `${edit ? '保存' : '上传'}失败。 ${error.message}`;
  } finally {
    uploadToken.value = '';
    uploadSubmit.disabled = false;
    uploadClose.disabled = false;
  }
});

async function loadPublishedModels() {
  try {
    const response = await fetch('./' + manifestPath, { cache: 'no-cache' });
    if (!response.ok) throw new Error();
    const models = await response.json();
    if (!Array.isArray(models)) throw new Error();
    publishedModels = models;
    if (!current && availableModels().length) selectModel(availableModels()[0]);
    showCollection();
  } catch {
    notice.textContent = '已发布的藏品暂时无法加载，请刷新后重试。';
    notice.hidden = false;
  }
}

rotate.addEventListener('click', () => {
  autoRotate = !autoRotate;
  setRotation(autoRotate);
});
reset.addEventListener('click', () => {
  if (!modelElement) return;
  autoRotate = false;
  setRotation(false);
  modelElement.resetTurntableRotation(current.turntableRotation ?? 0);
  modelElement.cameraTarget = current.target || 'auto auto auto';
  modelElement.cameraOrbit = current.orbit || defaultOrbit;
  modelElement.fieldOfView = current.fieldOfView || 'auto';
  modelElement.jumpCameraToGoal();
});

if (collection.length) selectModel(collection[0]);
else byId('exhibit').hidden = true;
showCollection();
void loadPublishedModels();

const timeout = setTimeout(() => {
  scriptUnavailable = true;
  showViewer();
}, 12000);
try {
  await import(viewerScript);
  await customElements.whenDefined('model-viewer');
  viewerReady = true;
  previewToggle.disabled = !uploadFile.files.length;
} catch {
  scriptUnavailable = true;
} finally {
  clearTimeout(timeout);
  showViewer();
  showCollection();
}
