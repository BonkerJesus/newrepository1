const imageInput = document.querySelector('#imageInput');
const dropzone = document.querySelector('#dropzone');
const dropzoneEmpty = document.querySelector('#dropzoneEmpty');
const previewWrap = document.querySelector('#previewWrap');
const previewImage = document.querySelector('#previewImage');
const analyzeButton = document.querySelector('#analyzeButton');
const colorCount = document.querySelector('#colorCount');
const countOutput = document.querySelector('#countOutput');
const status = document.querySelector('#status');
const emptyState = document.querySelector('#emptyState');
const paletteView = document.querySelector('#paletteView');
const paletteStrip = document.querySelector('#paletteStrip');
const colorList = document.querySelector('#colorList');
const exportButton = document.querySelector('#exportButton');
const toast = document.querySelector('#toast');
const savePaletteButton = document.querySelector('#savePaletteButton');
const saveDialog = document.querySelector('#saveDialog');
const paletteNameInput = document.querySelector('#paletteNameInput');
const confirmSaveButton = document.querySelector('#confirmSaveButton');
const cancelSaveButton = document.querySelector('#cancelSaveButton');
const libraryButton = document.querySelector('#libraryButton');
const libraryDialog = document.querySelector('#libraryDialog');
const closeLibraryButton = document.querySelector('#closeLibraryButton');
const libraryGrid = document.querySelector('#libraryGrid');
const eyedropperButton = document.querySelector('#eyedropperButton');
const customColorValue = document.querySelector('#customColorValue');
const pickedColorsList = document.querySelector('#pickedColorsList');
const clearPickedColors = document.querySelector('#clearPickedColors');
const universalEyedropperButton = document.querySelector('#universalEyedropperButton');
const universalColorValue = document.querySelector('#universalColorValue');
const universalPickedColorsList = document.querySelector('#universalPickedColorsList');
const clearUniversalColors = document.querySelector('#clearUniversalColors');

let selectedFile = null;
let currentData = null;
let displayedNaturalWidth = null;
let displayedNaturalHeight = null;
let eyedropperActive = false;
let pickedColors = [];
let eyedropperMode = null;
let universalPickedColors = [];

colorCount.addEventListener('input', () => {
  countOutput.value = String(colorCount.value).padStart(2, '0');
  countOutput.textContent = String(colorCount.value).padStart(2, '0');
});

imageInput.addEventListener('change', event => chooseFile(event.target.files[0]));

dropzone.addEventListener('click', event => {
  if (!previewWrap.hidden && event.target !== previewImage && !event.target.closest('.replace-button')) return;
  if (previewWrap.hidden || event.target.closest('.replace-button')) imageInput.click();
});

dropzone.addEventListener('dragover', event => {
  event.preventDefault();
  dropzone.classList.add('dragging');
});
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragging'));
dropzone.addEventListener('drop', event => {
  event.preventDefault();
  dropzone.classList.remove('dragging');
  chooseFile(event.dataTransfer.files[0]);
});

function resizeImagePanel() {
  if (!displayedNaturalWidth || !displayedNaturalHeight) return;

  const panelWidth = dropzone.clientWidth;
  if (!panelWidth) return;

  const exactHeight = panelWidth * (displayedNaturalHeight / displayedNaturalWidth);
  const minimumHeight = window.innerWidth <= 760 ? 220 : 180;
  dropzone.style.height = `${Math.round(Math.max(minimumHeight, exactHeight))}px`;
}

window.addEventListener('resize', resizeImagePanel);

function greatestCommonDivisor(a, b) {
  return b === 0 ? a : greatestCommonDivisor(b, a % b);
}

function chooseFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  selectedFile = file;
  pickedColors = [];
  renderPickedColors();

  const objectUrl = URL.createObjectURL(file);
  previewImage.onload = () => {
    const naturalWidth = previewImage.naturalWidth;
    const naturalHeight = previewImage.naturalHeight;
    const divisor = greatestCommonDivisor(naturalWidth, naturalHeight);
    const ratioWidth = naturalWidth / divisor;
    const ratioHeight = naturalHeight / divisor;

    const gcd = greatestCommonDivisor(naturalWidth, naturalHeight);
    const exactRatioWidth = naturalWidth / gcd;
    const exactRatioHeight = naturalHeight / gcd;
    const aspectValue = (naturalWidth / naturalHeight).toFixed(4);
    imageMeta.textContent = `${naturalWidth} × ${naturalHeight} px  ·  ${exactRatioWidth}:${exactRatioHeight}  ·  ${aspectValue}`;
    imageMeta.hidden = false;

    displayedNaturalWidth = naturalWidth;
    displayedNaturalHeight = naturalHeight;
    resizeImagePanel();
  };

  previewImage.src = objectUrl;
  document.querySelector('#resultImage')?.setAttribute('src', previewImage.src);
  dropzoneEmpty.hidden = true;
  previewWrap.hidden = false;
  analyzeButton.disabled = false;
  eyedropperButton.disabled = false;
  universalEyedropperButton.disabled = false;
}

analyzeButton.addEventListener('click', async () => {
  if (!selectedFile) return;
  const form = new FormData();
  form.append('image', selectedFile);
  form.append('count', colorCount.value);

  status.className = 'status loading';
  status.innerHTML = '<i></i> Analyzing';
  analyzeButton.disabled = true;

  try {
    const response = await fetch('/api/analyze', { method: 'POST', body: form });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Analysis failed');
    currentData = data;
    renderPalette(data);
  } catch (error) {
    showToast(error.message);
  } finally {
    analyzeButton.disabled = false;
    status.className = 'status';
    status.innerHTML = '<i></i> Complete';
  }
});

function renderPalette(data) {
  emptyState.hidden = true;
  paletteView.hidden = false;
  exportButton.disabled = false;
  document.querySelector('#savePaletteButton')?.removeAttribute('disabled');

  paletteStrip.innerHTML = '';
  colorList.innerHTML = '';
  data.colors.forEach((color, index) => {
    const swatch = document.createElement('button');
    swatch.className = 'palette-swatch';
    swatch.style.background = color.hex;
    swatch.title = `Copy ${color.hex}`;
    swatch.addEventListener('click', () => copyText(color.hex));
    paletteStrip.appendChild(swatch);

    const item = document.createElement('article');
    item.className = 'color-item';
    item.innerHTML = `<strong>${color.hex.toUpperCase()}</strong><span>RGB ${color.rgb.join(', ')} · ${color.percentage}% · ${color.name}</span>`;
    item.addEventListener('click', () => copyText(color.hex));
    colorList.appendChild(item);
  });

  // Adjust list to palette size on wide screens; CSS grid can handle extras.
  document.querySelectorAll('.color-item').forEach((item, index) => {
    item.style.borderRight = index === data.colors.length - 1 ? '0' : '';
  });

  const hueList = data.analysis.hueFamilies.slice(0, 5);
  document.querySelector('#dominantHue').textContent = data.analysis.dominantHue;
  document.querySelector('#hueBars').innerHTML = hueList.map(hue => `
    <div class="hue-row"><span>${hue.name}</span><i style="width:${hue.percentage}%"></i><b>${hue.percentage}%</b></div>
  `).join('');

  const warm = data.analysis.temperature.warm;
  const cool = data.analysis.temperature.cool;
  document.querySelector('#temperatureLabel').textContent = warm >= cool ? 'Warm' : 'Cool';
  document.querySelector('#warmBar').style.width = `${warm}%`;
  document.querySelector('#coolBar').style.width = `${cool}%`;

  document.querySelector('#contrastHint').textContent = data.analysis.contrastHint;
  const values = data.analysis.value;
  document.querySelector('#valueBars').innerHTML = `
    <i class="value-bar" title="Dark ${values.dark}%" style="height:${Math.max(8, values.dark)}%"></i>
    <i class="value-bar" title="Midtone ${values.midtone}%" style="height:${Math.max(8, values.midtone)}%"></i>
    <i class="value-bar" title="Light ${values.light}%" style="height:${Math.max(8, values.light)}%"></i>`;

  const colors = data.colors.map(color => color.hex);
  const gradient = `linear-gradient(135deg, ${colors.join(', ')})`;
  document.querySelector('#gradientPreview').style.background = gradient;
  document.querySelector('#gradientCode').textContent = gradient;
  document.querySelector('#copyGradient').onclick = () => copyText(`background: ${gradient};`);
}

function hexToRgb(hex) {
  const bigint = parseInt(hex.slice(1), 16);
  const r = (bigint >> 16) & 255;
  const g = (bigint >> 8) & 255;
  const b = bigint & 255;
  return [r, g, b];
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(`Copied ${text}`);
  } catch (_) {
    showToast('Copy unavailable');
  }
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('show'), 1800);
}

exportButton.addEventListener('click', () => {
  if (!currentData) return;
  const exportData = { ...currentData, pickedColors: [...pickedColors] };
  delete exportData.universalPickedColors;
  const payload = JSON.stringify(exportData, null, 2);
  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'bonks-hues-palette.json';
  link.click();
  URL.revokeObjectURL(url);
});

savePaletteButton?.addEventListener('click', () => {
  if (!currentData || !selectedFile) return;
  paletteNameInput.value = '';
  saveDialog.showModal();
  paletteNameInput.focus();
});

cancelSaveButton?.addEventListener('click', event => {
  event.preventDefault();
  saveDialog.close();
});

confirmSaveButton?.addEventListener('click', async event => {
  event.preventDefault();
  const name = paletteNameInput.value.trim();
  if (!name) {
    paletteNameInput.focus();
    return;
  }

  const paletteToSave = { ...currentData, pickedColors: [...pickedColors] };
  delete paletteToSave.universalPickedColors;
  const form = new FormData();
  form.append('image', selectedFile);
  form.append('palette', JSON.stringify(paletteToSave));
  form.append('name', name);

  try {
    const response = await fetch('/api/palettes/save', { method: 'POST', body: form });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not save palette');
    saveDialog.close();
    showToast('Palette and image saved');
  } catch (error) {
    showToast(error.message);
  }
});

libraryButton?.addEventListener('click', openLibrary);
closeLibraryButton?.addEventListener('click', () => libraryDialog.close());

async function openLibrary() {
  libraryGrid.innerHTML = '<p>Loading…</p>';
  libraryDialog.showModal();
  try {
    const response = await fetch('/api/palettes');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not load library');

    if (!data.palettes.length) {
      libraryGrid.innerHTML = '<p>No saved palettes yet.</p>';
      return;
    }

    libraryGrid.innerHTML = data.palettes.map(item => {
      const palette = JSON.parse(item.palette_json);
      const colors = palette.colors.map(color => `<i style="flex:1;background:${color.hex}"></i>`).join('');
      return `
        <article class="library-card" data-id="${item.id}">
          <img class="library-card-image" src="/static/uploads/${item.image_filename}" alt="${item.name}">
          <div class="library-card-body">
            <strong>${escapeHtml(item.name)}</strong>
            <div class="library-card-colors">${colors}</div>
            <div class="library-card-actions">
              <button type="button" data-action="load">More</button>
              <button type="button" data-action="delete">Delete</button>
            </div>
          </div>
        </article>`;
    }).join('');

    libraryGrid.querySelectorAll('.library-card').forEach(card => {
      card.querySelector('[data-action="load"]').addEventListener('click', () => loadSavedPalette(card.dataset.id));
      card.querySelector('[data-action="delete"]').addEventListener('click', () => deleteSavedPalette(card.dataset.id));
    });
  } catch (error) {
    libraryGrid.innerHTML = `<p>${escapeHtml(error.message)}</p>`;
  }
}

async function loadSavedPalette(id) {
  try {
    const response = await fetch(`/api/palettes/${id}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not open palette');

    const imageResponse = await fetch(data.image_url);
    const imageBlob = await imageResponse.blob();
    const imageFile = new File([imageBlob], data.image_filename, { type: imageBlob.type });
    chooseFile(imageFile);
    pickedColors = Array.isArray(data.palette.pickedColors) ? [...data.palette.pickedColors] : [];
    renderPickedColors();
    currentData = data.palette;
    renderPalette(data.palette);
    document.querySelector('#savePaletteButton')?.removeAttribute('disabled');
    libraryDialog.close();
    showToast('Analyzing saved image…');

    requestAnimationFrame(() => analyzeButton.click());
  } catch (error) {
    showToast(error.message);
  }
}

async function deleteSavedPalette(id) {
  try {
    const response = await fetch(`/api/palettes/${id}/delete`, { method: 'POST' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not delete palette');
    openLibrary();
  } catch (error) {
    showToast(error.message);
  }
}

function escapeHtml(value) {
  const element = document.createElement('span');
  element.textContent = value;
  return element.innerHTML;
}

document.querySelector('#themeButton').addEventListener('click', () => {
  document.body.classList.toggle('dark');
});

function toggleEyedropperMode(mode) {
  if (mode === 'z' && eyedropperButton.disabled) return;
  if (mode === 'x' && universalEyedropperButton.disabled) return;

  const nextMode = eyedropperMode === mode ? null : mode;
  eyedropperMode = nextMode;
  eyedropperActive = nextMode !== null;

  eyedropperButton.classList.toggle('active', nextMode === 'z');
  universalEyedropperButton.classList.toggle('active', nextMode === 'x');
  previewWrap.classList.toggle('eyedropper-active', eyedropperActive);

  if (nextMode === 'z') showToast('Z eyedropper: click this image');
  else if (nextMode === 'x') showToast('X universal eyedropper: click any image');
  else showToast('Eyedropper off');
}

function toggleEyedropper() { toggleEyedropperMode('z'); }
eyedropperButton?.addEventListener('click', () => toggleEyedropperMode('z'));
universalEyedropperButton?.addEventListener('click', () => toggleEyedropperMode('x'));

document.addEventListener('keydown', event => {
  const key = event.key.toLowerCase();
  if (!['z', 'x'].includes(key) || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;

  const target = event.target;
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target.isContentEditable) return;

  event.preventDefault();
  event.stopImmediatePropagation();
  toggleEyedropperMode(key);
});

previewImage.addEventListener('click', async event => {
  event.preventDefault();
  event.stopPropagation();
  if (!eyedropperActive || !selectedFile) return;

  const rect = previewImage.getBoundingClientRect();
  const scale = Math.min(rect.width / previewImage.naturalWidth, rect.height / previewImage.naturalHeight);
  const renderedWidth = previewImage.naturalWidth * scale;
  const renderedHeight = previewImage.naturalHeight * scale;
  const offsetX = (rect.width - renderedWidth) / 2;
  const offsetY = (rect.height - renderedHeight) / 2;
  const localX = event.clientX - rect.left - offsetX;
  const localY = event.clientY - rect.top - offsetY;

  if (localX < 0 || localY < 0 || localX > renderedWidth || localY > renderedHeight) return;

  const sourceX = Math.max(0, Math.min(previewImage.naturalWidth - 1, Math.floor(localX / scale)));
  const sourceY = Math.max(0, Math.min(previewImage.naturalHeight - 1, Math.floor(localY / scale)));

  const canvas = document.createElement('canvas');
  canvas.width = previewImage.naturalWidth;
  canvas.height = previewImage.naturalHeight;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(previewImage, 0, 0);
  const [r, g, b] = context.getImageData(sourceX, sourceY, 1, 1).data;
  const hex = rgbToHex(r, g, b);

  if (eyedropperMode === 'z') addPickedColor(hex);
  if (eyedropperMode === 'x') addUniversalPickedColor(hex);

  eyedropperMode = null;
  eyedropperActive = false;
  eyedropperButton.classList.remove('active');
  universalEyedropperButton.classList.remove('active');
  previewWrap.classList.remove('eyedropper-active');
});

function rgbToHex(r, g, b) {
  const toHex = value => value.toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function renderPickedColors(lastPicked) {
  if (!pickedColors.length) {
    pickedColorsList.innerHTML = '<p>Use the eyedropper on the image to add colors.</p>';
    customColorValue.textContent = 'Select from image';
    return;
  }

  pickedColorsList.innerHTML = pickedColors.map(color => `
    <button class="picked-color" type="button" data-color="${color}" title="Copy ${color}">
      <i style="background:${color}"></i><code>${color}</code>
    </button>
  `).join('');

  pickedColorsList.querySelectorAll('.picked-color').forEach(item => {
    item.addEventListener('click', () => copyText(item.dataset.color));
  });
  customColorValue.textContent = lastPicked || pickedColors[pickedColors.length - 1];
}

function addPickedColor(hex) {
  if (!pickedColors.includes(hex)) pickedColors.push(hex);
  renderPickedColors(hex);
  showToast(`Picked ${hex}`);
}

clearPickedColors.addEventListener('click', () => {
  pickedColors = [];
  renderPickedColors();
});

function renderUniversalPickedColors(lastPicked) {
  if (!universalPickedColors.length) {
    universalPickedColorsList.innerHTML = '<p>Use the eyedropper on the image to add universal colors.</p>';
    universalColorValue.textContent = 'Select from image';
    return;
  }

  universalPickedColorsList.innerHTML = universalPickedColors.map(color => `
    <button class="picked-color" type="button" data-color="${color}" title="Copy ${color}">
      <i style="background:${color}"></i><code>${color}</code>
    </button>
  `).join('');

  universalPickedColorsList.querySelectorAll('.picked-color').forEach(item => {
    item.addEventListener('click', () => copyText(item.dataset.color));
  });
  universalColorValue.textContent = lastPicked || universalPickedColors[universalPickedColors.length - 1];
}

function addUniversalPickedColor(hex) {
  if (!universalPickedColors.includes(hex)) universalPickedColors.push(hex);
  renderUniversalPickedColors(hex);
  showToast(`Picked ${hex}`);
}

clearUniversalColors.addEventListener('click', () => {
  universalPickedColors = [];
  renderUniversalPickedColors();
});

eyedropperButton?.addEventListener('click', () => {
  if (eyedropperButton.disabled) return;
  eyedropperActive = !eyedropperActive;
  eyedropperButton.classList.toggle('active', eyedropperActive);
  previewWrap.classList.toggle('eyedropper-active', eyedropperActive);
  showToast(eyedropperActive ? 'Click the image to pick a color (Z to turn off)' : 'Eyedropper off');
});

document.addEventListener('keydown', event => {
  if (event.key.toLowerCase() !== 'z' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;

  const target = event.target;
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target.isContentEditable) return;

  event.preventDefault();
  toggleEyedropper();
});

previewImage.addEventListener('click', async event => {
  event.preventDefault();
  event.stopPropagation();
  if (!eyedropperActive || !selectedFile) return;

  const rect = previewImage.getBoundingClientRect();
  const scale = Math.min(rect.width / previewImage.naturalWidth, rect.height / previewImage.naturalHeight);
  const renderedWidth = previewImage.naturalWidth * scale;
  const renderedHeight = previewImage.naturalHeight * scale;
  const offsetX = (rect.width - renderedWidth) / 2;
  const offsetY = (rect.height - renderedHeight) / 2;
  const localX = event.clientX - rect.left - offsetX;
  const localY = event.clientY - rect.top - offsetY;

  if (localX < 0 || localY < 0 || localX > renderedWidth || localY > renderedHeight) return;

  const sourceX = Math.max(0, Math.min(previewImage.naturalWidth - 1, Math.floor(localX / scale)));
  const sourceY = Math.max(0, Math.min(previewImage.naturalHeight - 1, Math.floor(localY / scale)));

  const canvas = document.createElement('canvas');
  canvas.width = previewImage.naturalWidth;
  canvas.height = previewImage.naturalHeight;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(previewImage, 0, 0);
  const [r, g, b] = context.getImageData(sourceX, sourceY, 1, 1).data;
  const hex = rgbToHex(r, g, b);

  if (eyedropperMode === 'z') addPickedColor(hex);
  if (eyedropperMode === 'x') addUniversalPickedColor(hex);

  eyedropperMode = null;
  eyedropperActive = false;
  eyedropperButton.classList.remove('active');
  universalEyedropperButton.classList.remove('active');
  previewWrap.classList.remove('eyedropper-active');
});

const fontOptions = document.querySelectorAll('.font-option');

function applyWebsiteFont(font) {
  document.body.classList.toggle('minecraft-font', font === 'minecraft');
  fontOptions.forEach(option => {
    option.classList.toggle('active', option.dataset.font === font);
  });
  localStorage.setItem('bonks-hues-font', font);
}

fontOptions.forEach(option => {
  option.addEventListener('click', () => applyWebsiteFont(option.dataset.font));
});

applyWebsiteFont(localStorage.getItem('bonks-hues-font') || 'current');
