function resetCurrentAnswers() {
  currentAnswers = Array(config.questionCount).fill('-');
  currentWarnings = Array(config.questionCount).fill(true);
  currentSbd = '';
  currentName = '';
  $('sbdDisplayBadge').textContent = 'Chưa có';
  $('studentInfoInput').value = '';
  clearEditMode();
}

function clearEditMode() {
  editingResultId = null;
  $('editingBanner').classList.add('hidden');
  $('cancelEditBtn').classList.add('hidden');
  $('saveResultBtn').textContent = '✓ Xác nhận & Lưu vào bảng điểm';
  $('saveResultBtn').className = 'flex-1 py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm shadow transition';
}

window.editResult = function(id) {
  const idx = results.findIndex(r => r.id === id);
  if (idx === -1) return;
  const item = results[idx];

  editingResultId = item.id;
  const ansStr = (item.studentAnswers || '').toUpperCase();
  currentAnswers = Array.from({ length: config.questionCount }, (_, i) => {
    const ch = ansStr[i];
    return ['A', 'B', 'C', 'D'].includes(ch) ? ch : '-';
  });
  currentWarnings = currentAnswers.map(a => a === '-');
  currentSbd = item.sbd || '';
  currentName = item.name || '';

  const displayId = [currentName, currentSbd].filter(Boolean).join(' - ') || `Bài ${idx + 1}`;
  $('sbdDisplayBadge').textContent = displayId;
  $('studentInfoInput').value = displayId;

  $('editingBannerText').textContent = `✏️ Đang sửa STT ${idx + 1}: ${displayId}`;
  $('editingBanner').classList.remove('hidden');
  $('cancelEditBtn').classList.remove('hidden');
  $('saveResultBtn').textContent = `💾 Cập nhật lại bài ${displayId}`;
  $('saveResultBtn').className = 'flex-1 py-3.5 rounded-2xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-sm shadow transition';

  renderAnswerGrid();
  $('secReview').scrollIntoView({ behavior: 'smooth', block: 'start' });
};

function computeScore() {
  const keyStr = sanitizeAnswerKey(config.answerKey);
  let correctCount = 0;
  const correctList = [];
  const wrongList = [];

  for (let i = 0; i < config.questionCount; i++) {
    const studentAns = currentAnswers[i] || '-';
    const keyAns = keyStr[i] || '';
    if (keyAns && studentAns === keyAns) {
      correctCount++;
      correctList.push(i + 1);
    } else {
      wrongList.push(i + 1);
    }
  }
  const score = correctCount * config.pointPerQuestion;
  return {
    correctCount,
    score,
    scoreStr: score.toFixed(2),
    correctList: correctList.join(', '),
    wrongList: wrongList.join(', ')
  };
}

function renderAnswerGrid() {
  const grid = $('answerGrid');
  const keyStr = sanitizeAnswerKey(config.answerKey);
  grid.innerHTML = '';

  let warnCount = 0;
  for (let i = 0; i < config.questionCount; i++) {
    const ans = currentAnswers[i] || '-';
    const keyAns = keyStr[i] || '?';
    const isValid = ['A', 'B', 'C', 'D'].includes(ans);
    const isCorrect = isValid && keyAns !== '?' && ans === keyAns;
    const isWarn = !isValid || currentWarnings[i];
    if (isWarn) warnCount++;

    let colorClass = 'ans-warn border-amber-500/80 bg-amber-500/15 text-amber-200';
    if (isValid && keyAns !== '?') {
      colorClass = isCorrect
        ? 'ans-ok border-emerald-500/80 bg-emerald-500/15 text-emerald-200'
        : 'ans-bad border-rose-500/80 bg-rose-500/15 text-rose-200';
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ans-cell rounded-xl border p-1.5 flex flex-col items-center justify-center ${colorClass}`;
    btn.innerHTML = `
      <span class="text-[10px] opacity-80">C${i + 1}</span>
      <span class="text-sm font-extrabold leading-tight">${ans}</span>
      <span class="text-[9px] opacity-75">ĐA:${keyAns}</span>
    `;
    btn.onclick = () => {
      const cycle = ['A', 'B', 'C', 'D', '-'];
      const nextIdx = (cycle.indexOf(ans) + 1) % cycle.length;
      currentAnswers[i] = cycle[nextIdx];
      currentWarnings[i] = currentAnswers[i] === '-';
      renderAnswerGrid();
    };
    grid.appendChild(btn);
  }

  const info = computeScore();
  $('liveScoreEl').textContent = info.scoreStr;
  $('liveCorrectCountEl').textContent = `${info.correctCount}/${config.questionCount}`;
  $('liveWarningCountEl').textContent = warnCount;
}

function normalizeId(str) {
  return (str || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function saveCurrentToResults() {
  const info = computeScore();
  const rawInput = $('studentInfoInput').value.trim();
  const isExam = config.scanMode === 'exam';

  let sbd = currentSbd;
  let name = currentName;
  if (rawInput) {
    if (isExam) {
      sbd = rawInput;
      name = '';
    } else {
      const parts = rawInput.split(/\s*-\s*/);
      name = parts[0] || rawInput;
      sbd = parts[1] || '';
    }
  }

  const entryData = {
    sbd: sbd || '',
    name: name || (isExam ? '' : `HS ${results.length + 1}`),
    className: config.className || '',
    correctCount: info.correctCount,
    score: info.score.toFixed(2),
    studentAnswers: currentAnswers.join(''),
    correctList: info.correctList,
    wrongList: info.wrongList,
    time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  };

  if (editingResultId !== null) {
    const idx = results.findIndex(r => r.id === editingResultId);
    if (idx !== -1) {
      results[idx] = { ...results[idx], ...entryData };
      saveResults();
      resetCurrentAnswers();
      renderAnswerGrid();
      return `✅ Đã cập nhật đè bài STT ${idx + 1} (${entryData.score}đ)!`;
    }
  }

  const normSbd = normalizeId(entryData.sbd);
  const normName = normalizeId(entryData.name);
  const dupIdx = results.findIndex(r => {
    if (isExam) {
      return normSbd && normalizeId(r.sbd) === normSbd;
    }
    return (normSbd && normalizeId(r.sbd) === normSbd) ||
           (normName && normalizeId(r.name) === normName && normalizeId(r.sbd) === normSbd);
  });

  if (dupIdx !== -1) {
    const old = results[dupIdx];
    const oldLabel = [old.name, old.sbd].filter(Boolean).join(' - ') || `STT ${dupIdx + 1}`;
    const overwrite = confirm(
      `Đã có thí sinh [${oldLabel}] trong danh sách (STT ${dupIdx + 1}, điểm cũ: ${old.score}đ).\n\n` +
      `• Bấm OK để GHI ĐÈ kết quả mới (${entryData.score}đ) lên dòng cũ.\n` +
      `• Bấm Cancel (Hủy) để LƯU THÊM thành dòng mới.`
    );
    if (overwrite) {
      results[dupIdx] = { ...results[dupIdx], ...entryData };
      saveResults();
      resetCurrentAnswers();
      renderAnswerGrid();
      return `✅ Đã ghi đè kết quả mới cho [${oldLabel}] (${entryData.score}đ)!`;
    }
  }

  results.push({ id: Date.now(), ...entryData });
  saveResults();
  resetCurrentAnswers();
  renderAnswerGrid();
  return '✅ Đã lưu bài vào bảng điểm!';
}

function renderResultsTable() {
  $('resultsCountEl').textContent = results.length;
  $('navResultsBadge').textContent = results.length;
  const tbody = $('resultsTableBody');
  if (results.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="text-center py-5 text-muted">Chưa có bài chấm nào.</td></tr>';
    return;
  }

  tbody.innerHTML = results.map((item, idx) => {
    const label = [item.name, item.sbd].filter(Boolean).join(' - ') || `Bài ${idx + 1}`;
    const isEditing = item.id === editingResultId;
    return `
      <tr class="table-row ${isEditing ? 'bg-amber-500/10' : ''}">
        <td class="px-2 py-2.5 text-center text-muted font-medium">${idx + 1}</td>
        <td class="px-2 py-2.5 font-semibold leading-snug break-words">${label}</td>
        <td class="px-1.5 py-2.5 text-center text-emerald-500 font-bold">${item.correctCount}</td>
        <td class="px-1.5 py-2.5 text-center text-amber-500 font-extrabold">${item.score}</td>
        <td class="px-2 py-2.5 text-right whitespace-nowrap">
          <button type="button" onclick="editResult(${item.id})" class="text-amber-500 hover:text-amber-400 font-bold px-1.5 py-0.5" title="Sửa bài này">✏️</button>
          <button type="button" onclick="deleteResult(${item.id})" class="text-rose-500 hover:text-rose-400 font-bold px-1 py-0.5" title="Xóa bài này">✕</button>
        </td>
      </tr>
    `;
  }).join('');
}

window.deleteResult = function(id) {
  if (editingResultId === id) resetCurrentAnswers();
  results = results.filter(r => r.id !== id);
  saveResults();
  renderAnswerGrid();
};
