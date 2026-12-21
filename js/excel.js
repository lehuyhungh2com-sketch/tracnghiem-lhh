function buildExcelWorkbook() {
  if (!results || results.length === 0) {
    alert('Chưa có bài chấm nào để xuất Excel!');
    return null;
  }
  const keyStr = sanitizeAnswerKey(config.answerKey);
  const rows = results.map((item, idx) => {
    const studentAns = (item.studentAnswers || '').toUpperCase();
    let correctList = item.correctList;
    let wrongList = item.wrongList;

    if ((!correctList && !wrongList) && keyStr.length > 0 && studentAns.length > 0) {
      const cArr = [];
      const wArr = [];
      const totalQ = Math.min(keyStr.length, studentAns.length);
      for (let i = 0; i < totalQ; i++) {
        if (studentAns[i] === keyStr[i]) cArr.push(i + 1);
        else wArr.push(i + 1);
      }
      correctList = cArr.join(', ');
      wrongList = wArr.join(', ');
    }

    return {
      'STT': idx + 1,
      'SBD / Phách': item.sbd || '',
      'Họ tên': item.name || '',
      'Lớp': item.className || config.className || '',
      'Số câu đúng': item.correctCount ?? '',
      'Số điểm': item.score ?? '',
      'Chi tiết bài làm': studentAns,
      'Câu đúng': correctList || '',
      'Câu sai': wrongList || '',
      'Thời gian chấm': item.time || ''
    };
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'KetQuaChamThi');

  const safeName = (config.examName || 'KetQua').replace(/[^a-zA-Z0-9_\u00C0-\u024F\u1E00-\u1EFF-]+/g, '_');
  const fileName = `KetQua_${safeName}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  return { wb, fileName };
}

function exportToExcel() {
  const built = buildExcelWorkbook();
  if (!built) return;
  XLSX.writeFile(built.wb, built.fileName);
}

async function shareExcelFile() {
  const built = buildExcelWorkbook();
  if (!built) return;
  try {
    const wbArray = XLSX.write(built.wb, { bookType: 'xlsx', type: 'array' });
    const file = new File([wbArray], built.fileName, {
      type: 'application/octet-stream'
    });

    if (navigator.share) {
      await navigator.share({
        title: built.fileName,
        files: [file]
      });
    } else {
      XLSX.writeFile(built.wb, built.fileName);
    }
  } catch (err) {
    if (err && err.name !== 'AbortError') {
      XLSX.writeFile(built.wb, built.fileName);
      alert('Trình duyệt hiện tại không cho phép chia sẻ trực tiếp file Excel, phần mềm đã tải file vào thư mục Tải xuống (Downloads).');
    }
  }
}