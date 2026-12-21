async function handleAnswerKeyFile(file) {
  if (!file) return;
  const statusEl = $('keyScanStatus');
  showStatus(statusEl, '⏳ Đang phân tích ảnh đáp án gốc bằng AI...', 'info');
  try {
    const dataUrl = await readFileAsDataUrl(file);
    const processedUrl = await preprocessImage(dataUrl, config.enhanceImage, null);
    const qCount = config.questionCount;
    const prompt = `Đọc bảng đáp án trắc nghiệm từ câu 1 đến câu ${qCount} trong ảnh.
Trả về ĐÚNG định dạng JSON sau (không thêm giải thích):
{"answers":[{"q":1,"a":"D"},{"q":2,"a":"C"}]}`;

    const rawText = await callGeminiVision(processedUrl, prompt);
    const { answers } = parsePairsFromRaw(rawText, qCount);
    const keyStr = answers.map(x => (['A', 'B', 'C', 'D'].includes(x) ? x : '')).join('');

    if (keyStr.length === 0) {
      showStatus(statusEl, '❌ Không đọc được đáp án nào từ ảnh. Hãy chụp rõ hơn hoặc nhập tay.', 'error');
      return;
    }
    $('answerKeyInput').value = keyStr;
    config.answerKey = keyStr;
    localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(config));
    updateConfigUI();
    renderAnswerGrid();
    showStatus(statusEl, `✅ Đã đọc được ${keyStr.length}/${qCount} đáp án gốc! Hãy kiểm tra lại.`, 'success');
  } catch (err) {
    showStatus(statusEl, `❌ Lỗi: ${err.message}`, 'error');
  }
}

async function handleStudentScan() {
  if (!currentImageDataUrl || isScanning) return;
  isScanning = true;
  clearEditMode();
  const statusEl = $('scanStatusBox');
  showStatus(statusEl, '⏳ Đang chấm bài làm bằng AI...', 'info');

  try {
    const cropRect = window.getCurrentImageCropRect ? window.getCurrentImageCropRect() : null;
    const processedUrl = await preprocessImage(currentImageDataUrl, config.enhanceImage, cropRect);
    const qCount = config.questionCount;
    const scanSbd = $('scanSbdCheckbox').checked;
    const isExam = config.scanMode === 'exam';

    const idPrompt = !scanSbd
      ? ''
      : isExam
        ? 'Đọc Số phách (mã phách ghi tay) và điền vào "sbd".'
        : 'Đọc Họ tên học sinh vào "name" và Số báo danh (nếu có) vào "sbd".';
    const prompt = `Đọc bảng đáp án trắc nghiệm gồm ${qCount} câu (A, B, C hoặc D) ở phần đầu tờ giấy. ${idPrompt}
Lưu ý đọc chữ viết tay: chú ý phân biệt kỹ chữ B (có 2 bụng/nét thắt ngang ở giữa dù nhỏ hoặc viết hẹp) với chữ D (chỉ 1 nét cong trơn), và chữ A với D.
QUY TẮC CẢNH BÁO BẮT BUỘC: Với mỗi câu, ngoài "a" (chữ giống nhất), hãy kiểm tra "alt" (chữ cái thứ 2 có thể nhìn nhầm nếu nét chữ nguệch ngoạc, hẹp, mờ, gạch xóa, viết đè). Nếu có bất kỳ nghi ngờ nào (như B/D, A/D, C/G) thì điền chữ đó vào "alt" và đặt "sure": false. Nếu rõ ràng tuyệt đối thì để "alt":"" và "sure": true. Nếu bỏ trống ghi "a":"-", "alt":"", "sure":false.
Trả về ĐÚNG JSON:
{"sbd":"","name":"","answers":[{"q":1,"a":"A","alt":"","sure":true},{"q":4,"a":"D","alt":"B","sure":false}]}`;

    const rawText = await callGeminiVision(processedUrl, prompt);
    const { answers, sureFlags, rawObj } = parsePairsFromRaw(rawText, qCount);

    currentAnswers = answers;
    currentWarnings = answers.map((a, idx) => !['A', 'B', 'C', 'D'].includes(a) || sureFlags[idx] === false);

    if (rawObj) {
      currentSbd = String(rawObj.sbd || '').trim();
      currentName = String(rawObj.name || '').trim();
    }

    const displayId = isExam
      ? (currentSbd || 'Chưa có')
      : ([currentName, currentSbd].filter(Boolean).join(' - ') || 'Chưa có');
    $('sbdDisplayBadge').textContent = displayId;
    if (displayId !== 'Chưa có') $('studentInfoInput').value = displayId;

    renderAnswerGrid();

    const scoreInfo = computeScore();
    showStatus(statusEl, `✅ Đã quét xong! Đúng ${scoreInfo.correctCount}/${qCount} câu (${scoreInfo.scoreStr}đ).`, 'success');

    // Tự động cuộn mượt xuống khu vực Duyệt nhanh 2 giây
    setTimeout(() => {
      $('secReview').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 200);
  } catch (err) {
    showStatus(statusEl, `❌ Lỗi quét bài: ${err.message}`, 'error');
  } finally {
    isScanning = false;
  }
}

async function rescanSbdOnly() {
  if (!currentImageDataUrl) {
    showStatus($('scanStatusBox'), 'Chưa có ảnh bài làm để quét lại!', 'warning');
    return;
  }
  const btn = $('rescanSbdBtn');
  const oldText = btn.textContent;
  btn.textContent = 'Đang quét...';
  btn.disabled = true;

  try {
    const processedUrl = await preprocessImage(currentImageDataUrl, config.enhanceImage, null);
    const isExam = config.scanMode === 'exam';
    const prompt = isExam
      ? 'Chỉ đọc Số phách (mã phách) trên đầu bài thi. Trả về JSON: {"sbd":"...","name":""}'
      : 'Chỉ đọc Họ tên học sinh và SBD (nếu có) trên đầu bài thi. Trả về JSON: {"sbd":"...","name":"..."}';

    const rawText = await callGeminiVision(processedUrl, prompt);
    const cleaned = rawText.replace(/```json|```/gi, '').trim();
    const parsed = JSON.parse(cleaned);
    currentSbd = String(parsed.sbd || '').trim();
    currentName = String(parsed.name || '').trim();

    const displayId = isExam
      ? (currentSbd || 'Chưa có')
      : ([currentName, currentSbd].filter(Boolean).join(' - ') || 'Chưa có');
    $('sbdDisplayBadge').textContent = displayId;
    if (displayId !== 'Chưa có') $('studentInfoInput').value = displayId;
    showStatus($('scanStatusBox'), `✅ Đã cập nhật thông tin: ${displayId}`, 'success');
  } catch (err) {
    showStatus($('scanStatusBox'), `❌ Lỗi quét lại: ${err.message}`, 'error');
  } finally {
    btn.textContent = oldText;
    btn.disabled = false;
  }
}

async function toggleCamera() {
  if (cameraStream) {
    stopCamera();
    return;
  }
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false
    });
    const video = $('cameraVideo');
    video.srcObject = cameraStream;
    video.classList.remove('hidden');
    $('previewImage').classList.add('hidden');
    $('cameraPlaceholder').classList.add('hidden');
    $('toggleCameraBtn').textContent = 'Tắt Camera';
  } catch (err) {
    showStatus($('scanStatusBox'), '❌ Không mở được camera trực tiếp. Hãy cấp quyền hoặc dùng nút Chụp bằng Camera gốc.', 'error');
  }
}

function stopCamera() {
  if (cameraStream) {
    cameraStream.getTracks().forEach(t => t.stop());
    cameraStream = null;
  }
  $('cameraVideo').classList.add('hidden');
  if (!currentImageDataUrl) $('cameraPlaceholder').classList.remove('hidden');
  $('toggleCameraBtn').textContent = 'Bật Camera trực tiếp';
}

function captureFrameFromVideo() {
  const video = $('cameraVideo');
  if (!video.videoWidth || !video.videoHeight) return null;
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d').drawImage(video, 0, 0);
  return canvas.toDataURL('image/jpeg', 0.85);
}
