/**
 * Lấy danh sách API Key từ ô nhập liệu (hoặc config)
 */
function getApiKeys() {
  return ($('apiKeyInput').value || config.apiKeysRaw || '')
    .split(/[\n,;]+/)
    .map(k => k.trim())
    .filter(k => k.length > 10);
}

/**
 * Lấy danh sách model ưu tiên và các model dự phòng mới
 * (Đã loại bỏ gemini-2.5-flash khỏi danh sách dự phòng tự động để tránh lỗi 404)
 */
function getActiveModels() {
  const preferred = ($('customModelInput').value.trim() || $('modelSelect').value || 'gemini-3.5-flash-lite').trim();
  const fallbacks = [
    'gemini-3.5-flash-lite',
    'gemini-3.6-flash',
    'gemini-3.8-flash',
    'gemini-3.1-flash-lite'
  ];
  return [...new Set([preferred, ...fallbacks])];
}

/**
 * Kiểm tra trạng thái hoạt động của từng API Key
 */
async function checkAllApiKeys() {
  const keys = getApiKeys();
  const box = $('keyCheckResults');
  const btn = $('checkKeysBtn');
  const removeBtn = $('removeBadKeysBtn');

  if (keys.length === 0) {
    box.classList.remove('hidden');
    box.innerHTML = '<div class="text-amber-400">⚠️ Chưa có API Key nào để kiểm tra.</div>';
    return;
  }

  badKeySet.clear();
  removeBtn.classList.add('hidden');
  box.classList.remove('hidden');
  box.innerHTML = '<div class="text-blue-400">⏳ Đang kiểm tra từng API Key qua danh sách model...</div>';
  btn.disabled = true;

  const modelsToTest = getActiveModels();
  const lines = [];

  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const tail = key.slice(-4);
    let workingModel = null;
    let lastStatus = 0;

    for (const model of modelsToTest) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: 'hi' }] }],
            generationConfig: { maxOutputTokens: 1 }
          })
        });
        clearTimeout(timeoutId);
        lastStatus = res.status;
        if (res.ok) {
          workingModel = model;
          break;
        }
        if (res.status === 429) {
          workingModel = 'RATE_LIMIT';
          break;
        }
        if ([400, 401, 403].includes(res.status)) {
          break;
        }
      } catch (err) {
        clearTimeout(timeoutId);
        lastStatus = err.name === 'AbortError' ? 'TIMEOUT' : -1;
      }
    }

    if (workingModel === 'RATE_LIMIT') {
      lines.push(`<div class="flex items-center justify-between gap-2"><span>Key ${i + 1} (...${tail})</span><span class="text-amber-400 font-bold">🟡 Tạm hết hạn mức (429)</span></div>`);
    } else if (workingModel) {
      lines.push(`<div class="flex items-center justify-between gap-2"><span>Key ${i + 1} (...${tail})</span><span class="text-emerald-400 font-bold">🟢 Hoạt động tốt (${workingModel})</span></div>`);
    } else if ([400, 401, 403].includes(lastStatus)) {
      badKeySet.add(key);
      lines.push(`<div class="flex items-center justify-between gap-2"><span>Key ${i + 1} (...${tail})</span><span class="text-rose-400 font-bold">🔴 Không hợp lệ (${lastStatus})</span></div>`);
    } else {
      lines.push(`<div class="flex items-center justify-between gap-2"><span>Key ${i + 1} (...${tail})</span><span class="text-orange-400 font-bold">🟠 Lỗi model/mạng (${lastStatus})</span></div>`);
    }
  }

  box.innerHTML = lines.join('');
  if (badKeySet.size > 0) removeBtn.classList.remove('hidden');
  btn.disabled = false;
}

/**
 * Xóa các API Key bị lỗi (400/401/403) khỏi danh sách
 */
function removeBadKeys() {
  const remaining = getApiKeys().filter(k => !badKeySet.has(k));
  $('apiKeyInput').value = remaining.join('\n');
  config.apiKeysRaw = $('apiKeyInput').value;
  badKeySet.clear();
  $('removeBadKeysBtn').classList.add('hidden');
  localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(config));
  updateConfigUI();
}

/**
 * Tiền xử lý ảnh trên RAM:
 * - Cắt theo khung chữ nhật tự do {x, y, w, h} (nếu người dùng kéo khung)
 * - Giữ độ phân giải sắc nét 1600px để phân biệt rõ chữ viết tay A/D, B/D, C/G
 * - Chỉ bù sáng nhẹ khi ảnh thực sự tối (< 90)
 */
function preprocessImage(dataUrl, enhance = true, cropRect = null) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      let sx = 0, sy = 0, srcW = img.width, srcH = img.height;
      if (cropRect && typeof cropRect === 'object' && cropRect.w > 0.05 && cropRect.h > 0.05) {
        sx = Math.max(0, Math.round(cropRect.x * img.width));
        sy = Math.max(0, Math.round(cropRect.y * img.height));
        srcW = Math.min(img.width - sx, Math.round(cropRect.w * img.width));
        srcH = Math.min(img.height - sy, Math.round(cropRect.h * img.height));
      }

      const maxDim = 1600;
      let width = srcW;
      let height = srcH;
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, sx, sy, srcW, srcH, 0, 0, width, height);

      if (enhance) {
        const imageData = ctx.getImageData(0, 0, width, height);
        const d = imageData.data;

        let totalLum = 0;
        const pixelCount = d.length / 4;
        for (let i = 0; i < d.length; i += 4) {
          totalLum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        }
        const avgLum = totalLum / pixelCount;
        const brightnessBoost = avgLum < 90 ? Math.min(24, (90 - avgLum) * 0.5) : 0;

        for (let i = 0; i < d.length; i += 4) {
          let gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          gray += brightnessBoost;
          const contrasted = Math.min(255, Math.max(0, (gray - 128) * 1.25 + 128));
          d[i] = d[i + 1] = d[i + 2] = contrasted;
        }
        ctx.putImageData(imageData, 0, 0);
      }
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.src = dataUrl;
  });
}

/**
 * Đọc File ảnh thành Data URL (Base64)
 */
function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Gọi Gemini Vision API với bộ đếm Timeout 12s, xoay vòng Key & Model
 * và giữ lại lỗi của model ưu tiên đầu tiên (firstError) để báo đúng nguyên nhân.
 */
async function callGeminiVision(imageDataUrl, promptText) {
  const keys = getApiKeys();
  if (keys.length === 0) {
    throw new Error('Bạn chưa nhập Gemini API Key! Hãy mở mục Cài đặt để dán Key.');
  }
  const models = getActiveModels();
  const base64Data = imageDataUrl.split(',')[1];
  let firstError = null;
  let lastError = null;

  for (let attempt = 0; attempt < keys.length; attempt++) {
    const key = keys[(keyIndexPointer + attempt) % keys.length];
    let skipThisKey = false;

    for (const model of models) {
      if (skipThisKey) break;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 12000);

      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{
              parts: [
                { text: promptText },
                { inline_data: { mime_type: 'image/jpeg', data: base64Data } }
              ]
            }],
            generationConfig: {
              temperature: 0,
              responseMimeType: 'application/json'
            }
          })
        });
        clearTimeout(timeoutId);

        if (!res.ok) {
          const errText = await res.text();
          lastError = new Error(`HTTP ${res.status} (${model}): ${errText.slice(0, 120)}`);
          if (!firstError) firstError = lastError;

          // Gặp lỗi Key hoặc hết hạn mức -> bỏ qua ngay sang Key kế tiếp
          if ([400, 401, 403, 429].includes(res.status)) {
            skipThisKey = true;
            break;
          }
          // Gặp lỗi model không tồn tại hoặc server bận -> thử model dự phòng
          if ([404, 500, 503].includes(res.status)) continue;
          throw lastError;
        }

        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        keyIndexPointer = (keyIndexPointer + attempt) % keys.length;
        return text;
      } catch (err) {
        clearTimeout(timeoutId);
        lastError = err.name === 'AbortError'
          ? new Error(`Quá thời gian chờ 12s (${model})`)
          : err;
        if (!firstError) firstError = lastError;
      }
    }
  }
  throw firstError || lastError || new Error('Không thể kết nối tới Gemini API.');
}

/**
 * Phân tích chuỗi JSON trả về từ AI thành mảng đáp án và cờ độ tin cậy (sureFlags)
 * Hễ có trường "alt" (chữ cái thứ 2 có thể nhìn nhầm) hoặc sure: false -> tự động cảnh báo vàng
 */
function parsePairsFromRaw(rawText, totalQ) {
  const arr = Array(totalQ).fill('-');
  const sureArr = Array(totalQ).fill(true);
  const cleaned = rawText.replace(/```json|```/gi, '').trim();

  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && Array.isArray(parsed.answers)) {
      parsed.answers.forEach(item => {
        const q = parseInt(item.q, 10);
        const a = String(item.a || '').toUpperCase().trim().charAt(0);
        const alt = String(item.alt || '').toUpperCase().trim().charAt(0);
        const hasAlt = ['A', 'B', 'C', 'D'].includes(alt) && alt !== a;
        if (q >= 1 && q <= totalQ && ['A', 'B', 'C', 'D'].includes(a)) {
          arr[q - 1] = a;
          sureArr[q - 1] = item.sure !== false && !hasAlt;
        } else if (q >= 1 && q <= totalQ) {
          sureArr[q - 1] = false;
        }
      });
      return { answers: arr, sureFlags: sureArr, rawObj: parsed };
    }
  } catch (e) {}

  const pairRegex = /"?q"?\s*[:=]\s*(\d{1,3})\s*[,}\s]+["']?a["']?\s*[:=]\s*["']?([ABCD])["']?/gi;
  let match;
  let found = 0;
  while ((match = pairRegex.exec(cleaned)) !== null) {
    const q = parseInt(match[1], 10);
    const a = match[2].toUpperCase();
    if (q >= 1 && q <= totalQ) {
      arr[q - 1] = a;
      found++;
    }
  }
  if (found === 0) {
    const keyMatch = cleaned.match(/"key"\s*:\s*"([ABCD\s]{4,})"/i);
    if (keyMatch) {
      const letters = sanitizeAnswerKey(keyMatch[1]);
      for (let i = 0; i < Math.min(totalQ, letters.length); i++) {
        arr[i] = letters[i];
      }
    }
  }
  return { answers: arr, sureFlags: sureArr, rawObj: null };
}
