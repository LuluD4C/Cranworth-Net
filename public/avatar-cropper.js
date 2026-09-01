// Lightweight avatar cropper - no external dependencies. Wires a file input
// to a circular drag-to-reposition + zoom-to-resize preview, and produces a
// cropped square image on demand instead of just uploading the raw file
// as-is. frameSize must match the .cropper-frame CSS pixel size exactly.
function initAvatarCropper({ fileInput, container, frame, img, zoomSlider, frameSize = 220, outputSize = 400 }) {
  let naturalWidth = 0;
  let naturalHeight = 0;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let startOffsetX = 0;
  let startOffsetY = 0;

  function applyTransform() {
    img.style.width = `${naturalWidth * scale}px`;
    img.style.height = `${naturalHeight * scale}px`;
    img.style.transform = `translate(${offsetX}px, ${offsetY}px)`;
  }

  function clampOffset() {
    const w = naturalWidth * scale;
    const h = naturalHeight * scale;
    const minX = Math.min(0, frameSize - w);
    const minY = Math.min(0, frameSize - h);
    offsetX = Math.max(minX, Math.min(0, offsetX));
    offsetY = Math.max(minY, Math.min(0, offsetY));
  }

  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    if (!file) {
      naturalWidth = 0;
      container.style.display = 'none';
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      img.onload = () => {
        naturalWidth = img.naturalWidth;
        naturalHeight = img.naturalHeight;
        const minScale = Math.max(frameSize / naturalWidth, frameSize / naturalHeight);
        scale = minScale;
        offsetX = (frameSize - naturalWidth * scale) / 2;
        offsetY = (frameSize - naturalHeight * scale) / 2;
        zoomSlider.min = minScale;
        zoomSlider.max = minScale * 3;
        zoomSlider.step = (minScale * 2) / 100;
        zoomSlider.value = minScale;
        clampOffset();
        applyTransform();
        container.style.display = 'block';
      };
      img.onerror = () => {
        naturalWidth = 0;
        container.style.display = 'none';
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });

  zoomSlider.addEventListener('input', () => {
    const oldScale = scale;
    scale = Number(zoomSlider.value);
    const centre = frameSize / 2;
    offsetX = centre - ((centre - offsetX) / oldScale) * scale;
    offsetY = centre - ((centre - offsetY) / oldScale) * scale;
    clampOffset();
    applyTransform();
  });

  function pointerDown(x, y) {
    if (!naturalWidth) return;
    dragging = true;
    startX = x;
    startY = y;
    startOffsetX = offsetX;
    startOffsetY = offsetY;
    frame.classList.add('dragging');
  }
  function pointerMove(x, y) {
    if (!dragging) return;
    offsetX = startOffsetX + (x - startX);
    offsetY = startOffsetY + (y - startY);
    clampOffset();
    applyTransform();
  }
  function pointerUp() {
    dragging = false;
    frame.classList.remove('dragging');
  }

  frame.addEventListener('mousedown', (e) => { e.preventDefault(); pointerDown(e.clientX, e.clientY); });
  window.addEventListener('mousemove', (e) => pointerMove(e.clientX, e.clientY));
  window.addEventListener('mouseup', pointerUp);
  frame.addEventListener('touchstart', (e) => { const t = e.touches[0]; pointerDown(t.clientX, t.clientY); }, { passive: true });
  frame.addEventListener('touchmove', (e) => { const t = e.touches[0]; pointerMove(t.clientX, t.clientY); }, { passive: true });
  frame.addEventListener('touchend', pointerUp);

  return {
    hasImage: () => naturalWidth > 0,
    // Renders exactly what's visible in the frame onto a square canvas at
    // outputSize resolution, regardless of the original image's dimensions.
    getCroppedBlob: () => new Promise((resolve) => {
      if (!naturalWidth) { resolve(null); return; }
      const canvas = document.createElement('canvas');
      canvas.width = outputSize;
      canvas.height = outputSize;
      const ctx = canvas.getContext('2d');
      const drawScale = outputSize / frameSize;
      ctx.drawImage(
        img,
        0, 0, naturalWidth, naturalHeight,
        offsetX * drawScale, offsetY * drawScale, naturalWidth * scale * drawScale, naturalHeight * scale * drawScale
      );
      canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.9);
    }),
  };
}
