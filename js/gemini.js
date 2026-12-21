function getApiKeys() {
  return ($('apiKeyInput').value || config.apiKeysRaw || '')
    .split(/[\n,;]+/)
    .map(k => k.trim())
    .filter(k => k.length > 10);
}
function getApiKeys() {
  return ($('apiKeyInput').value || config.apiKeysRaw || '')
    .split(/[\n,;]+/)
    .map(k => k.trim())
    .filter(k => k.length > 10);
}

function getActiveModels() {
  const preferred = ($('customModelInput').value.trim() || $('modelSelect').value || 'gemini-3.5-flash-lite').trim();
  const fallbacks = [
    'gemini-3.5-flash-lite',
    'gemini-3.6-flash',
    'gemini-3.8-flash',
    'gemini-3.1-flash-lite',
    'gemini-2.5-flash'
  ];
  return [...new Set([preferred, ...fallbacks])];
}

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

function removeBadKeys() {
  const remaining = getApiKeys().filter(k => !badKeySet.has(k));
  $('apiKeyInput').value = remaining.join('\n');
  config.apiKeysRaw = $('apiKeyInput').value;
  badKeySet.clear();
  $('removeBadKeysBtn').classList.add('hidden');
  localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(config));
  updateConfigUI();
  $('keyCheckResults').innerHTML = '<div class="text-emerald-400 font-semibold">✅ Đã xóa các Key lỗi và giữ lại các Key còn dùng được!</div>';
}

function preprocessImage(dataUrl, enhance = true) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      // Khôi phục độ phân giải 1600px để giữ sắc nét chữ viết tay nhỏ (A/D, B/D, C/G)
      const maxDim = 1600;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);

      if (enhance) {
        const imageData = ctx.getImageData(0, 0, width, height);
        const d = imageData.data;

        // 1. Đo độ sáng trung bình của ảnh
        let totalLum = 0;
        const pixelCount = d.length / 4;
        for (let i = 0; i < d.length; i += 4) {
          totalLum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        }
        const avgLum = totalLum / pixelCount;
        // Chỉ bù sáng nhẹ khi ảnh thực sự tối (< 95), tránh làm cháy sáng/mất nét bút mờ
        const brightnessBoost = avgLum < 95 ? Math.min(28, (95 - avgLum) * 0.6) : 0;

        // 2. Chuyển thang xám + bù sáng dịu + tương phản vừa phải (1.22)
        for (let i = 0; i < d.length; i += 4) {
          let gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          gray += brightnessBoost;
          const contrasted = Math.min(255, Math.max(0, (gray - 128) * 1.22 + 128));
          d[i] = d[i + 1] = d[i + 2] = contrasted;
        }
        ctx.putImageData(imageData, 0, 0);
      }
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.src = dataUrl;
  });
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function callGeminiVision(imageDataUrl, promptText) {
  const keys = getApiKeys();
  if (keys.length === 0) {
    throw new Error('Bạn chưa nhập Gemini API Key! Hãy mở mục Cài đặt để dán Key.');
  }
  const models = getActiveModels();
  const base64Data = imageDataUrl.split(',')[1];
  let lastError = null;

  for (let attempt = 0; attempt < keys.length; attempt++) {
    const key = keys[(keyIndexPointer + attempt) % keys.length];
    let skipThisKey = false;

    for (const model of models) {
      if (skipThisKey) break;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 12000); // Tự ngắt sau 12 giây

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
              temperature: 0.1,
              responseMimeType: 'application/json'
            }
          })
        });
        clearTimeout(timeoutId);

        if (!res.ok) {
          const errText = await res.text();
          lastError = new Error(`HTTP ${res.status} (${model}): ${errText.slice(0, 120)}`);
          // Nếu Key hỏng hoặc hết hạn mức thì chuyển ngay sang Key tiếp theo
          if ([400, 401, 403, 429].includes(res.status)) {
            skipThisKey = true;
            break;
          }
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
      }
    }
  }
  throw lastError || new Error('Không thể kết nối tới Gemini API.');
}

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
        if (q >= 1 && q <= totalQ && ['A', 'B', 'C', 'D'].includes(a)) {
          arr[q - 1] = a;
          // Ghi nhận độ chắc chắn của AI (nếu AI báo sure: false thì đánh dấu nghi ngờ)
          sureArr[q - 1] = item.sure !== false;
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
function getActiveModels() {
  const preferred = ($('customModelInput').value.trim() || $('modelSelect').value || 'gemini-3.5-flash-lite').trim();
  const fallbacks = [
    'gemini-3.5-flash-lite',
    'gemini-3.6-flash',
    'gemini-3.8-flash',
    'gemini-3.1-flash-lite',
    'gemini-2.5-flash'
  ];
  return [...new Set([preferred, ...fallbacks])];
}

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

function removeBadKeys() {
  const remaining = getApiKeys().filter(k => !badKeySet.has(k));
  $('apiKeyInput').value = remaining.join('\n');
  config.apiKeysRaw = $('apiKeyInput').value;
  badKeySet.clear();
  $('removeBadKeysBtn').classList.add('hidden');
  localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(config));
  updateConfigUI();
  $('keyCheckResults').innerHTML = '<div class="text-emerald-400 font-semibold">✅ Đã xóa các Key lỗi và giữ lại các Key còn dùng được!</div>';
}

function preprocessImage(dataUrl, enhance = true) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      // Giảm từ 1600px xuống 1024px để ảnh nhẹ hơn ~50%, chấm nhanh hơn khi dùng 4G
      const maxDim = 1024;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);

      if (enhance) {
        const imageData = ctx.getImageData(0, 0, width, height);
        const d = imageData.data;

        // 1. Đo độ sáng trung bình của ảnh để phát hiện ảnh thiếu sáng
        let totalLum = 0;
        const pixelCount = d.length / 4;
        for (let i = 0; i < d.length; i += 4) {
          totalLum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        }
        const avgLum = totalLum / pixelCount;
        // Nếu ảnh tối (< 125) thì tự động bù sáng (auto-brightness) tối đa +45
        const brightnessBoost = avgLum < 125 ? Math.min(45, (125 - avgLum) * 0.85) : 0;

        // 2. Chuyển thang xám + bù sáng tự động + tăng tương phản giúp chữ mờ rõ nét
        for (let i = 0; i < d.length; i += 4) {
          let gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          gray += brightnessBoost;
          const contrasted = Math.min(255, Math.max(0, (gray - 128) * 1.32 + 128));
          d[i] = d[i + 1] = d[i + 2] = contrasted;
        }
        ctx.putImageData(imageData, 0, 0);
      }
      resolve(canvas.toDataURL('image/jpeg', 0.78));
    };
    img.src = dataUrl;
  });
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function callGeminiVision(imageDataUrl, promptText) {
  const keys = getApiKeys();
  if (keys.length === 0) {
    throw new Error('Bạn chưa nhập Gemini API Key! Hãy mở mục Cài đặt để dán Key.');
  }
  const models = getActiveModels();
  const base64Data = imageDataUrl.split(',')[1];
  let lastError = null;

  for (let attempt = 0; attempt < keys.length; attempt++) {
    const key = keys[(keyIndexPointer + attempt) % keys.length];
    let skipThisKey = false;

    for (const model of models) {
      if (skipThisKey) break;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 12000); // Tự ngắt sau 12 giây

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
              temperature: 0.1,
              responseMimeType: 'application/json'
            }
          })
        });
        clearTimeout(timeoutId);

        if (!res.ok) {
          const errText = await res.text();
          lastError = new Error(`HTTP ${res.status} (${model}): ${errText.slice(0, 120)}`);
          // Nếu Key hỏng hoặc hết hạn mức thì chuyển ngay sang Key tiếp theo
          if ([400, 401, 403, 429].includes(res.status)) {
            skipThisKey = true;
            break;
          }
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
      }
    }
  }
  throw lastError || new Error('Không thể kết nối tới Gemini API.');
}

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
        if (q >= 1 && q <= totalQ && ['A', 'B', 'C', 'D'].includes(a)) {
          arr[q - 1] = a;
          // Ghi nhận độ chắc chắn của AI (nếu AI báo sure: false thì đánh dấu nghi ngờ)
          sureArr[q - 1] = item.sure !== false;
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
