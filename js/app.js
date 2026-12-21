document.addEventListener('DOMContentLoaded', () => {
  loadState();

  document.querySelectorAll('.theme-btn').forEach(btn => {
    btn.onclick = () => applyTheme(btn.getAttribute('data-set-theme'));
  });

  $('saveConfigBtn').onclick = saveConfig;
  $('checkKeysBtn').onclick = checkAllApiKeys;
  $('removeBadKeysBtn').onclick = removeBadKeys;
  $('sampleKeyBtn').onclick = () => {
    $('answerKeyInput').value = 'DDCDADDDBCBBCBBCDBADDDCDCBAB';
    updateConfigUI();
  };

  // Thanh trượt cắt bỏ phần đề bài thừa ở phía dưới ảnh
  window.currentCropRatio = 1;
  const cropSlider = $('cropRatioSlider');
  const cropLabel = $('cropRatioValue');
  if (cropSlider && cropLabel) {
    cropSlider.oninput = () => {
      const val = parseInt(cropSlider.value, 10);
      cropLabel.textContent = val === 100 ? '100% (Nguyên ảnh)' : `${val}% (Giữ ${val}% phía trên)`;
      window.currentCropRatio = val / 100;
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
    img.src = currentImageDataUrl;
    img.classList.remove('hidden');
    $('cameraPlaceholder').classList.add('hidden');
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
