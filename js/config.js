const STORAGE_KEY_CONFIG = 'chamthi_ai_config_v2';
const STORAGE_KEY_RESULTS = 'chamthi_ai_results_v2';

const $ = id => document.getElementById(id);

let config = {
  apiKeysRaw: '',
  model: 'gemini-3.5-flash-lite',
  customModel: '',
  questionCount: 28,
  pointPerQuestion: 0.25,
  examName: 'Kiểm tra cuối kỳ 1',
  className: '9A1',
  answerKey: '',
  enhanceImage: true,
  scanMode: 'regular',
  theme: 'dark'
};

let results = [];
let currentAnswers = [];
let currentWarnings = [];
let currentSbd = '';
let currentName = '';
let currentImageDataUrl = null;
let cameraStream = null;
let keyIndexPointer = 0;
let badKeySet = new Set();
let isScanning = false;
let editingResultId = null;

function sanitizeAnswerKey(str) {
  return (str || '').toUpperCase().replace(/[^ABCD]/g, '');
}

function showStatus(el, msg, type = 'info') {
  el.classList.remove('hidden');
  el.textContent = msg;
  const styles = {
    info: 'bg-blue-500/15 border-blue-500/40 text-blue-500',
    success: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-500',
    error: 'bg-rose-500/15 border-rose-500/40 text-rose-500',
    warning: 'bg-amber-500/15 border-amber-500/40 text-amber-500'
  };
  el.className = `text-xs font-medium px-3 py-2.5 rounded-xl border ${styles[type] || styles.info}`;
}

function applyTheme(theme) {
  const valid = ['light', 'dark', 'emerald'].includes(theme) ? theme : 'dark';
  document.documentElement.setAttribute('data-theme', valid);
  config.theme = valid;
  document.querySelectorAll('.theme-btn').forEach(btn => {
    const active = btn.getAttribute('data-set-theme') === valid;
    btn.className = active
      ? 'theme-btn w-7 h-7 rounded-lg text-xs flex items-center justify-center bg-white text-slate-900 shadow transition'
      : 'theme-btn w-7 h-7 rounded-lg text-xs flex items-center justify-center hover:bg-white/20 transition';
  });
  localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(config));
}

function loadState() {
  try {
    const savedCfg = localStorage.getItem(STORAGE_KEY_CONFIG);
    if (savedCfg) config = { ...config, ...JSON.parse(savedCfg) };
    const savedRes = localStorage.getItem(STORAGE_KEY_RESULTS);
    if (savedRes) results = JSON.parse(savedRes);
  } catch (e) {}

  if (!config.model || config.model === 'gemini-1.5-flash' || config.model === 'gemini-2.0-flash') {
    config.model = 'gemini-3.5-flash-lite';
  }

  applyTheme(config.theme || 'dark');
  $('apiKeyInput').value = config.apiKeysRaw || '';
  $('modelSelect').value = config.model || 'gemini-3.5-flash-lite';
  $('customModelInput').value = config.customModel || '';
  $('questionCountInput').value = config.questionCount || 28;
  $('pointPerQuestionInput').value = config.pointPerQuestion || 0.25;
  $('examNameInput').value = config.examName || 'Kiểm tra cuối kỳ 1';
  $('classNameInput').value = config.className || '9A1';
  $('answerKeyInput').value = config.answerKey || '';
  $('enhanceImageCheckbox').checked = config.enhanceImage !== false;

  resetCurrentAnswers();
  updateConfigUI();
  setScanMode(config.scanMode || 'regular');
  renderAnswerGrid();
  renderResultsTable();
}

function saveConfig() {
  config.apiKeysRaw = $('apiKeyInput').value.trim();
  config.model = $('modelSelect').value;
  config.customModel = $('customModelInput').value.trim();
  config.questionCount = Math.max(1, Math.min(100, parseInt($('questionCountInput').value, 10) || 28));
  config.pointPerQuestion = Math.max(0.05, parseFloat($('pointPerQuestionInput').value) || 0.25);
  config.examName = $('examNameInput').value.trim() || 'Kiểm tra';
  config.className = $('classNameInput').value.trim() || '';
  config.answerKey = sanitizeAnswerKey($('answerKeyInput').value);
  config.enhanceImage = $('enhanceImageCheckbox').checked;

  $('answerKeyInput').value = config.answerKey;
  localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(config));

  if (currentAnswers.length !== config.questionCount) {
    resetCurrentAnswers();
  }
  updateConfigUI();
  renderAnswerGrid();
  showStatus($('keyScanStatus'), '✅ Đã lưu thiết lập vào máy thành công!', 'success');
}

function saveResults() {
  localStorage.setItem(STORAGE_KEY_RESULTS, JSON.stringify(results));
  renderResultsTable();
}

function updateConfigUI() {
  const qCount = parseInt($('questionCountInput').value, 10) || config.questionCount;
  const pt = parseFloat($('pointPerQuestionInput').value) || config.pointPerQuestion;
  const totalPt = (qCount * pt).toFixed(2);
  const keys = getApiKeys();
  const keyLen = sanitizeAnswerKey($('answerKeyInput').value).length;

  $('keyCountBadge').textContent = `${keys.length} Key`;
  $('headerSubtitle').textContent = `THCS Lê Hữu Lập • Lưới ${qCount} câu (${pt}đ/câu)`;
  $('totalScoreHint').innerHTML = `Tổng điểm tối đa: <strong class="text-emerald-500">${totalPt}đ</strong> (${pt}đ/câu)`;
  $('answerKeyLabel').textContent = `Đáp án gốc ${qCount} câu (chuỗi viết liền A/B/C/D)`;
  $('answerKeyCountBadge').textContent = `${keyLen} / ${qCount} câu`;
  $('answerKeyCountBadge').className = keyLen === qCount
    ? 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-500 shrink-0'
    : 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-500 shrink-0';
  $('scanSectionTitle').innerHTML = `<span>📷</span> Quét bài làm (${qCount} câu)`;
  $('liveTotalScoreEl').textContent = totalPt;
}

function toggleConfigPanel() {
  const body = $('configBody');
  const hidden = body.classList.toggle('hidden');
  $('configToggleText').textContent = hidden ? 'Mở rộng ▼' : 'Thu gọn ▲';
}

function setScanMode(mode) {
  config.scanMode = mode === 'exam' ? 'exam' : 'regular';
  const isExam = config.scanMode === 'exam';

  $('modeRegularBtn').className = !isExam
    ? 'py-2.5 px-2 rounded-xl text-xs font-bold bg-indigo-600 text-white shadow transition'
    : 'py-2.5 px-2 rounded-xl text-xs font-bold text-muted transition';
  $('modeExamBtn').className = isExam
    ? 'py-2.5 px-2 rounded-xl text-xs font-bold bg-indigo-600 text-white shadow transition'
    : 'py-2.5 px-2 rounded-xl text-xs font-bold text-muted transition';

  $('scanSbdLabel').textContent = isExam ? 'Quét Số phách' : 'Quét Tên/SBD';
  $('sbdBadgeLabel').textContent = isExam ? 'Số phách:' : 'Tên/SBD:';
  $('studentInfoInput').placeholder = isExam
    ? 'Số phách học sinh (VD: 107)'
    : 'Họ tên / SBD học sinh (VD: Nguyễn Văn A - 05)';
  localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(config));
}