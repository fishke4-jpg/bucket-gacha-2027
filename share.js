'use strict';
/* 영수증 한 장을 그림으로 만든다. 좌표는 화면과 같은 902 x 2290 원본 기준. 복구 코드는 넣지 않는다. */
const Shot = (() => {
  const W = 902, H = 2290, PAD = 89, FONT = 'D2, D2Full, monospace';
  const image = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

  // keep: 띄어쓰기에서만 줄을 나눈다. 한 단어가 칸보다 길 때만 글자 단위로 자른다
  function wrap(c, text, width, keep) {
    const out = [];
    for (const para of text.split('\n')) {
      let line = '';
      for (const part of keep ? para.split(/(?<= )/) : Array.from(para)) {
        if (c.measureText((line + part).trimEnd()).width <= width) { line += part; continue; }
        if (line) { out.push(line.trimEnd()); line = ''; }
        for (const ch of part) { if (line && c.measureText(line + ch).width > width) { out.push(line); line = ''; } line += ch; }
      }
      out.push(line.trimEnd());
    }
    return out;
  }
  function block(c, text, { width, height, size, min, lead, keep }) {
    let lines, fs = size;
    for (; ; fs -= 2) {
      c.font = `${fs}px ${FONT}`; lines = wrap(c, text, width, keep);
      if (lines.length * fs * lead <= height + 1 || fs <= min) break;
    }
    const max = Math.max(1, Math.floor((height + 1) / (fs * lead)));
    if (lines.length > max) { lines = lines.slice(0, max); lines[max - 1] = lines[max - 1].slice(0, -1) + '…'; }
    return { lines, fs, step: fs * lead };
  }

  async function draw(r) {
    const words = [r.title, r.memo, '0123456789.NO미정'].join('');
    const [paper, cell] = await Promise.all([image(`img/paper-${r.status}.webp`), image(`img/tier-${r.tier}.webp`),
      document.fonts?.load(`36px D2`, words).catch(() => {}), document.fonts?.load(`36px D2Full`, words).catch(() => {})]);
    const cv = el('canvas', { width: W + PAD * 2, height: H + PAD * 2 }), c = cv.getContext('2d');
    c.fillStyle = '#c9cfc5'; c.fillRect(0, 0, cv.width, cv.height);
    c.translate(PAD, PAD);
    // 종이의 투명한 구멍으로 배경색이 그대로 비친다
    c.save(); c.shadowColor = '#35392d59'; c.shadowBlur = 22; c.shadowOffsetX = 5; c.shadowOffsetY = 12; c.drawImage(paper, 0, 0, W, H); c.restore();
    c.drawImage(cell, 65, 418, 772, 719);
    c.fillStyle = c.strokeStyle = '#222'; c.lineJoin = 'round'; c.textBaseline = 'middle';
    c.font = `36px ${FONT}`;
    c.textAlign = 'left'; c.fillText(dots(r.drawnAt), 90, 355);
    c.textAlign = 'right'; c.fillText(serial(r.serial), 812, 355); c.fillText(r.dueDate ? dots(r.dueDate) : CONFIG.undatedLabel, 812, 1397);
    const g = block(c, r.title, { width: 742, height: 151, size: 62, min: 34, lead: 1.2, keep: true });
    c.textAlign = 'center'; c.lineWidth = 1.6;
    g.lines.forEach((t, i) => { const y = 1166 + 151 / 2 + (i - (g.lines.length - 1) / 2) * g.step; c.fillText(t, 451, y); c.strokeText(t, 451, y); });
    if (r.memo.trim()) {
      const m = block(c, r.memo.trimEnd(), { width: 722, height: 305, size: 34, min: 16, lead: 1.45, keep: false });
      c.textAlign = 'left'; m.lines.forEach((t, i) => c.fillText(t, 90, 1809 + m.step * (i + .5)));
    }
    return new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error('toBlob')), 'image/png'));
  }

  // 앱 안에 든 브라우저는 다운로드와 공유가 막힌 경우가 많다
  const inApp = /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|\bLine\/|Threads|Twitter|; wv\)/i.test(navigator.userAgent);
  const dlg = $('shot'), msg = $('shot-msg'), pic = $('shot-img'), share = $('shot-share'), down = $('shot-down');
  let url = '', file = null, turn = 0;
  const free = () => { if (url) URL.revokeObjectURL(url); url = ''; file = null; pic.removeAttribute('src'); down.removeAttribute('href'); };

  async function open(r) {
    const me = ++turn; free();
    pic.hidden = share.hidden = down.hidden = true; msg.textContent = '이미지를 만들고 있어요.';
    dlg.showModal(); dlg.scrollTop = 0;
    let blob; try { blob = await draw(r); } catch { if (me === turn) msg.textContent = '이미지를 만들지 못했어요. 닫고 다시 해 주세요.'; return; }
    if (me !== turn || !dlg.open) return;
    const name = `bucket-gacha-2027-${serial(r.serial).replace('.', '')}.png`;
    file = new File([blob], name, { type: 'image/png' }); url = URL.createObjectURL(blob);
    // 앱 안 브라우저에서는 길게 눌러 저장할 때 blob 주소를 못 읽는 경우가 있어 그림을 직접 담는다
    pic.src = inApp ? await new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(blob); }) : url;
    if (me !== turn || !dlg.open) return;
    pic.alt = `${serial(r.serial)} ${r.title} 영수증 이미지`; pic.hidden = false;
    let can = false; try { can = !!navigator.canShare?.({ files: [file] }); } catch {}
    const touch = matchMedia('(pointer: coarse)').matches;
    share.hidden = !(can && touch);
    down.hidden = inApp; down.href = url; down.download = name;
    msg.textContent = inApp ? '이미지를 길게 눌러 저장해 주세요. 메뉴가 안 나오면 화면을 캡처하거나, 사파리나 크롬에서 이 사이트를 열고 복구 코드로 목록을 불러온 뒤 저장해 주세요.'
      : !share.hidden ? "'사진 저장 · 공유'를 누른 뒤 이미지 저장을 고르면 사진첩에 들어가요. 이미지를 길게 눌러도 돼요."
      : touch ? '이미지를 길게 누르면 사진첩에 저장할 수 있어요.' : '';
  }
  share.onclick = async () => {
    if (!file) return;
    try { await navigator.share({ files: [file] }); }
    catch (e) { if (e.name !== 'AbortError') { down.hidden = inApp; msg.textContent = '공유 창을 열지 못했어요. 이미지를 길게 눌러 저장해 주세요.'; } }
  };
  $('shot-close').onclick = () => dlg.close();
  dlg.onclose = () => { turn++; free(); $('save-img').focus({ preventScroll: true }); };
  $('save-img').onclick = () => { const r = receiptOf(detailId); if (r) open(r); };
  return { draw, open };
})();
