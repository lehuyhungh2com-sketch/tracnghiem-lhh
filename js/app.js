// Khung chữ nhật kéo thả tự do để cắt đúng vùng bài làm trên ảnh
  const cropBox = $('cropBox');
  const cropHandle = $('cropResizeHandle');
  const previewImg = $('previewImage');
  const resetCropBtn = $('resetCropBtn');
  const cropInfoLabel = $('cropInfoLabel');

  // Tính vùng hiển thị thực tế của ảnh bên trong khung object-contain
  function getDisplayedImageRect() {
    if (!previewImg || !previewImg.naturalWidth || !previewImg.naturalHeight) return null;
    const box = previewImg.getBoundingClientRect();
    const imgRatio = previewImg.naturalWidth / previewImg.naturalHeight;
    const boxRatio = box.width / box.height;
    let width = box.width, height = box.height, left = 0, top = 0;
    if (imgRatio > boxRatio) {
      height = box.width / imgRatio;
      top = (box.height - height) / 2;
    } else {
      width = box.height * imgRatio;
      left = (box.width - width) / 2;
    }
    return { left, top, width, height, boxWidth: box.width, boxHeight: box.height };
  }

  function showDefaultCropBox() {
    const r = getDisplayedImageRect();
    if (!r || !cropBox) return;
    cropBox.style.left = `${r.left + r.width * 0.05}px`;
    cropBox.style.top = `${r.top + r.height * 0.05}px`;
    cropBox.style.width = `${r.width * 0.9}px`;
    cropBox.style.height = `${r.height * 0.45}px`;
    cropBox.classList.remove('hidden');
  }

  window.getCurrentImageCropRect = () => {
    if (!cropBox || cropBox.classList.contains('hidden')) return null;
    const r = getDisplayedImageRect();
    if (!r || r.width === 0 || r.height === 0) return null;
    const x = (cropBox.offsetLeft - r.left) / r.width;
    const y = (cropBox.offsetTop - r.top) / r.height;
    const w = cropBox.offsetWidth / r.width;
    const h = cropBox.offsetHeight / r.height;
    return {
      x: Math.max(0, Math.min(1, x)),
      y: Math.max(0, Math.min(1, y)),
      w: Math.max(0.05, Math.min(1, w)),
      h: Math.max(0.05, Math.min(1, h))
    };
  };

  let dragMode = null; // 'move' | 'resize'
  let startX = 0, startY = 0, origL = 0, origT = 0, origW = 0, origH = 0;

  if (cropBox && cropHandle) {
    const onPointerDown = (mode) => (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragMode = mode;
      const pt = e.touches ? e.touches[0] : e;
      startX = pt.clientX;
      startY = pt.clientY;
      origL = cropBox.offsetLeft;
      origT = cropBox.offsetTop;
      origW = cropBox.offsetWidth;
      origH = cropBox.offsetHeight;
    };

    cropBox.addEventListener('mousedown', onPointerDown('move'));
    cropBox.addEventListener('touchstart', onPointerDown('move'), { passive: false });
    cropHandle.addEventListener('mousedown', onPointerDown('resize'));
    cropHandle.addEventListener('touchstart', onPointerDown('resize'), { passive: false });

    const onPointerMove = (e) => {
      if (!dragMode) return;
      const r = getDisplayedImageRect();
      if (!r) return;
      const pt = e.touches ? e.touches[0] : e;
      const dx = pt.clientX - startX;
      const dy = pt.clientY - startY;

      if (dragMode === 'move') {
        const nextL = Math.max(r.left, Math.min(r.left + r.width - origW, origL + dx));
        const nextT = Math.max(r.top, Math.min(r.top + r.height - origH, origT + dy));
        cropBox.style.left = `${nextL}px`;
        cropBox.style.top = `${nextT}px`;
      } else if (dragMode === 'resize') {
        const maxW = r.left + r.width - origL;
        const maxH = r.top + r.height - origT;
        const nextW = Math.max(50, Math.min(maxW, origW + dx));
        const nextH = Math.max(40, Math.min(maxH, origH + dy));
        cropBox.style.width = `${nextW}px`;
        cropBox.style.height = `${nextH}px`;
      }
      if (cropInfoLabel) cropInfoLabel.textContent = '✂️ Đã chọn vùng cắt • Bấm "Quét & Chấm ngay"';
    };

    const onPointerUp = () => { dragMode = null; };
    window.addEventListener('mousemove', onPointerMove);
    window.addEventListener('touchmove', onPointerMove, { passive: false });
    window.addEventListener('mouseup', onPointerUp);
    window.addEventListener('touchend', onPointerUp);
  }

  if (resetCropBtn) {
    resetCropBtn.onclick = () => {
      if (cropBox) cropBox.classList.add('hidden');
      if (cropInfoLabel) cropInfoLabel.textContent = 'Đang dùng nguyên ảnh gốc';
    };
  }

  $('apiKeyInput').oninput = updateConfigUI;
  $('questionCountInput').oninput = updateConfigUI;
  $('pointPerQuestionInput').oninput = updateConfigUI;
  $('answerKeyInput').oninput = updateConfigUI;

  $('keyCameraInput').onchange = e => handleAnswerKeyFile(e.target.files[0]);
  $('keyFileInput').onchange = e => handleAnswerKeyFile(e.target.files[0]);

  const handleStudentImageSelect = async e => {
    const file = e.target.files[0];
    if (!file) return;
    stopCamera();
    currentImageDataUrl = await readFileAsDataUrl(file);
    const img = $('previewImage');
    img.onload = () => {
      showDefaultCropBox();
      if (cropInfoLabel) cropInfoLabel.textContent = '✂️ Kéo khung vàng bao đúng vùng đáp án rồi bấm Quét';
    };
    img.src = currentImageDataUrl;
    img.classList.remove('hidden');
    $('cameraPlaceholder').classList.add('hidden');
  };

  // Thanh trượt cắt bỏ phần đề bài thừa ở phía dưới ảnh
  window.currentCropRatio = 1;
  const cropSlider = $('cropRatioSlider');
  const cropLabel = $('cropRatioValue');
  const cropMask = $('cropOverlayMask');
  const updateCropPreview = () => {
    if (!cropSlider || !cropLabel) return;
    const val = parseInt(cropSlider.value, 10);
    cropLabel.textContent = val === 100 ? '100% (Nguyên ảnh)' : `${val}% (Giữ ${val}% phía trên)`;
    window.currentCropRatio = val / 100;
    if (cropMask) {
      const cutPercent = 100 - val;
      if (cutPercent > 0 && currentImageDataUrl) {
        cropMask.style.height = `${cutPercent}%`;
        cropMask.classList.remove('hidden');
      } else {
        cropMask.style.height = '0%';
        cropMask.classList.add('hidden');
      }
    }
  };
  if (cropSlider && cropLabel) {
    cropSlider.oninput = updateCropPreview;
  }

  $('apiKeyInput').oninput = updateConfigUI;
  $('questionCountInput').oninput = updateConfigUI;
  $('pointPerQuestionInput').oninput = updateConfigUI;
  $('answerKeyInput').oninput = updateConfigUI;

  $('keyCameraInput').onchange = e => handleAnswerKeyFile(e.target.files[0]);
  $('keyFileInput').onchange = e => handleAnswerKeyFile(e.target.files[0]);

  const handleStudentImageSelect = async e => {
    const file = e.target.files[0];
    if (!file) return;
    stopCamera();
    currentImageDataUrl = await readFileAsDataUrl(file);
    const img = $('previewImage');
    img.src = currentImageDataUrl;
    img.classList.remove('hidden');
    $('cameraPlaceholder').classList.add('hidden');
    updateCropPreview();
    handleStudentScan();
  };

  $('nativeCameraInput').onchange = handleStudentImageSelect;
  $('fileUploadInput').onchange = handleStudentImageSelect;
  $('toggleCameraBtn').onclick = toggleCamera;

  $('scanNowBtn').onclick = () => {
    if (cameraStream) {
      currentImageDataUrl = captureFrameFromVideo();
    }
    if (!currentImageDataUrl) {
      showStatus($('scanStatusBox'), 'Chưa có ảnh bài làm! Hãy chụp hoặc bật camera trước.', 'warning');
      return;
    }
    handleStudentScan();
  };

  $('modeRegularBtn').onclick = () => setScanMode('regular');
  $('modeExamBtn').onclick = () => setScanMode('exam');
  $('rescanSbdBtn').onclick = rescanSbdOnly;
  $('saveResultBtn').onclick = () => {
    const msg = saveCurrentToResults();
    showStatus($('scanStatusBox'), msg, 'success');
    // Tự động cuộn mượt lên khu vực Quét bài để chụp bài tiếp theo
    setTimeout(() => {
      $('secScan').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 250);
  };

  const cancelEditHandler = () => {
    resetCurrentAnswers();
    renderAnswerGrid();
    renderResultsTable();
  };
  $('cancelEditBtn').onclick = cancelEditHandler;
  $('cancelEditBannerBtn').onclick = cancelEditHandler;

  $('clearResultsBtn').onclick = () => {
    if (confirm('Bạn có chắc muốn xóa toàn bộ danh sách bài đã chấm?')) {
      results = [];
      resetCurrentAnswers();
      saveResults();
      renderAnswerGrid();
    }
  };

  $('exportExcelBtn').onclick = exportToExcel;
  $('shareExcelBtn').onclick = shareExcelFile;
});
