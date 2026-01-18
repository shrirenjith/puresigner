const canvas = document.getElementById("signaturePad");
const ctx = canvas.getContext("2d");
const penColor = document.getElementById("penColor");
const penSize = document.getElementById("penSize");
const rotateLeft = document.getElementById("rotateLeft");
const rotateRight = document.getElementById("rotateRight");
const orientationStatus = document.getElementById("orientationStatus");
const clearBtn = document.getElementById("clearBtn");
const downloadBtn = document.getElementById("downloadBtn");
const shareBtn = document.getElementById("shareBtn");
const padHint = document.getElementById("padHint");
const strokeStatus = document.getElementById("strokeStatus");

let isDrawing = false;
let lastPoint = null;
let rotation = 0;

function resizeCanvas(restoreDrawing = false) {
  const ratio = window.devicePixelRatio || 1;
  const { width, height } = canvas.getBoundingClientRect();
  let snapshot = null;
  if (restoreDrawing && canvas.width && canvas.height) {
    snapshot = document.createElement("canvas");
    snapshot.width = canvas.width;
    snapshot.height = canvas.height;
    snapshot.getContext("2d").drawImage(canvas, 0, 0);
  }
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (snapshot) {
    ctx.drawImage(snapshot, 0, 0, canvas.width, canvas.height);
  }
  ctx.scale(ratio, ratio);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
}

function drawLine(from, to) {
  ctx.strokeStyle = penColor.value;
  ctx.lineWidth = Number(penSize.value);
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
}

function getPoint(event) {
  const rect = canvas.getBoundingClientRect();
  const touch = event.touches ? event.touches[0] : event;
  return {
    x: touch.clientX - rect.left,
    y: touch.clientY - rect.top,
  };
}

function startDrawing(event) {
  event.preventDefault();
  isDrawing = true;
  lastPoint = getPoint(event);
  if (event.pointerId !== undefined && canvas.setPointerCapture) {
    canvas.setPointerCapture(event.pointerId);
  }
  padHint.style.opacity = 0;
  strokeStatus.textContent = "Drawing...";
}

function draw(event) {
  if (!isDrawing) return;
  event.preventDefault();
  const point = getPoint(event);
  drawLine(lastPoint, point);
  lastPoint = point;
}

function stopDrawing(event) {
  if (!isDrawing) return;
  isDrawing = false;
  lastPoint = null;
  if (event?.pointerId !== undefined && canvas.releasePointerCapture) {
    canvas.releasePointerCapture(event.pointerId);
  }
  strokeStatus.textContent = "Ready to draw";
}

function clearPad() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  padHint.style.opacity = 1;
  strokeStatus.textContent = "Cleared";
}

function rotateCanvas(delta) {
  rotation = (rotation + delta + 360) % 360;
  orientationStatus.textContent = `${rotation}°`;
}

function buildRotatedCanvas() {
  const offscreen = document.createElement("canvas");
  const ctxOut = offscreen.getContext("2d");

  const width = canvas.width;
  const height = canvas.height;
  const rotateRadians = (rotation * Math.PI) / 180;
  const isSideways = rotation % 180 !== 0;

  offscreen.width = isSideways ? height : width;
  offscreen.height = isSideways ? width : height;

  ctxOut.translate(offscreen.width / 2, offscreen.height / 2);
  ctxOut.rotate(rotateRadians);
  ctxOut.drawImage(canvas, -width / 2, -height / 2, width, height);

  return offscreen;
}

function cropToInk(source, padding = 12) {
  const ctxSource = source.getContext("2d");
  const { width, height } = source;
  const pixels = ctxSource.getImageData(0, 0, width, height).data;
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let found = false;

  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] === 0) continue;
    const index = i / 4;
    const x = index % width;
    const y = Math.floor(index / width);
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    found = true;
  }

  if (!found) return source;

  minX = Math.max(minX - padding, 0);
  minY = Math.max(minY - padding, 0);
  maxX = Math.min(maxX + padding, width - 1);
  maxY = Math.min(maxY + padding, height - 1);

  const cropped = document.createElement("canvas");
  cropped.width = maxX - minX + 1;
  cropped.height = maxY - minY + 1;
  cropped.getContext("2d").drawImage(source, -minX, -minY);

  return cropped;
}

function hasInk() {
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] !== 0) return true;
  }
  return false;
}

async function buildPngBlob() {
  if (!hasInk()) {
    strokeStatus.textContent = "Nothing to download";
    return null;
  }
  const source = cropToInk(buildRotatedCanvas());
  return new Promise((resolve) =>
    source.toBlob(resolve, "image/png")
  );
}

async function downloadSignature() {
  const blob = await buildPngBlob();
  if (!blob) {
    strokeStatus.textContent = "Export failed";
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "signature.png";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

async function shareSignature() {
  const blob = await buildPngBlob();
  if (!blob) {
    strokeStatus.textContent = "Export failed";
    return;
  }
  const file = new File([blob], "signature.png", { type: "image/png" });
  try {
    await navigator.share({
      files: [file],
      title: "PureSigner",
    });
  } catch (error) {
    if (error?.name !== "AbortError") {
      strokeStatus.textContent = "Share failed";
    }
  }
}

if (window.PointerEvent) {
  canvas.addEventListener("pointerdown", startDrawing);
  canvas.addEventListener("pointermove", draw);
  canvas.addEventListener("pointerup", stopDrawing);
  canvas.addEventListener("pointerleave", stopDrawing);
  canvas.addEventListener("pointercancel", stopDrawing);
} else {
  canvas.addEventListener("mousedown", startDrawing);
  canvas.addEventListener("mousemove", draw);
  canvas.addEventListener("mouseup", stopDrawing);
  canvas.addEventListener("mouseleave", stopDrawing);
  canvas.addEventListener("touchstart", startDrawing, { passive: false });
  canvas.addEventListener("touchmove", draw, { passive: false });
  canvas.addEventListener("touchend", stopDrawing);
}

window.addEventListener("resize", () => {
  resizeCanvas(true);
});

rotateLeft.addEventListener("click", () => rotateCanvas(-90));
rotateRight.addEventListener("click", () => rotateCanvas(90));
clearBtn.addEventListener("click", clearPad);
downloadBtn.addEventListener("click", downloadSignature);
if (shareBtn && navigator.share && navigator.canShare) {
  const canShareFiles = navigator.canShare({
    files: [new File([], "signature.png", { type: "image/png" })],
  });
  if (canShareFiles) {
    shareBtn.addEventListener("click", shareSignature);
  } else {
    shareBtn.remove();
  }
} else if (shareBtn) {
  shareBtn.remove();
}

resizeCanvas();
