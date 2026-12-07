/* ================= participant runner ================= */
const Runner = {
  s: null,          // current session
  active: false,
  wasFull: false,
  trial: null,      // live trial controller
  paused: false,
};

function buildSession(pid) {
  const asg = assignmentFor(pid);
  const blocks = asg.blocks.map((b, i) => {
    let order = CFG.screens.map(s => s.screen_id);
    if (CFG.settings.shuffle_within_block) order = shuffle(order, rng(`${pid}|${i + 1}|${b.version}|${b.set}`));
    return { block_index: i + 1, version: b.version, set: b.set, order };
  });
  const steps = [{ t: 'consent' }, { t: 'demo' }, { t: 'intro' }];
  CFG.practice.forEach((p, i) => steps.push({ t: 'practice', i }));
  blocks.forEach((b, bi) => {
    steps.push({ t: 'blockIntro', b: bi });
    b.order.forEach((sid, j) => steps.push({ t: 'trial', b: bi, j, sid }));
    steps.push({ t: 'tlx', b: bi }, { t: 'sus', b: bi });
    if (bi < blocks.length - 1) steps.push({ t: 'rest' });
  });
  steps.push({ t: 'pref' }, { t: 'done' });
  return {
    session_id: uuid(), participant_id: pid, status: 'in_progress', created_at: isoLocal(),
    started_at: null, started_ms: null, finished_at: null, finished_ms: null,
    blocks, steps, step: 0, demo: {}, tlx: {}, sus: {}, pref: null, inTrial: null,
    settings: clone(CFG.settings), app_version: 1,
  };
}
const saveSession = () => DB.put('sessions', Runner.s);

async function enterFullscreen() {
  try { if (!document.fullscreenElement && document.documentElement.requestFullscreen) { await document.documentElement.requestFullscreen(); } } catch (e) { }
  Runner.wasFull = !!document.fullscreenElement;
}

async function startRunner(session) {
  Runner.s = session; Runner.active = true; Runner.paused = false;
  document.body.className = 'run';
  // a trial that was running when the page was closed counts as interrupted and is redone
  if (session.inTrial && session.inTrial.step === session.step) {
    const st = session.steps[session.step];
    if (st.t === 'trial') await saveTrialRecord(st, { success: 0, completion_ms: null, first_click_ms: null, first_click_correct: 0, error_clicks: 0, timeout: 0, interrupted: 1, mouse_path_px: 0, display_w: null, display_h: null, events: [{ event_type: 'resume', t_ms: null, x_norm: null, y_norm: null, hit: null, detail: 'page reloaded during trial' }] });
    session.inTrial = null; await saveSession();
  }
  await enterFullscreen();
  renderStep();
}

function exitRunner() {
  Runner.active = false; Runner.s = null; Runner.trial = null;
  try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) { }
  document.body.className = '';
  Admin.render();
}

async function nextStep() { Runner.s.step++; await saveSession(); renderStep(); }

function page(html) { const app = $('#app'); app.innerHTML = `<div class="page"><div class="panel">${html}</div></div>`; return app; }

function renderStep() {
  const s = Runner.s; const st = s.steps[s.step];
  if (!st) return exitRunner();
  const blk = st.b != null ? s.blocks[st.b] : null;
  switch (st.t) {
    case 'consent': {
      page(`<h1>知情同意</h1><p>${esc(CFG.consent_text)}</p>
        <label style="display:flex;gap:10px;align-items:center;font-size:17px;margin-top:18px"><input type="checkbox" id="agree" style="width:20px;height:20px"> 我已阅读以上说明，并同意参加实验</label>
        <div class="actions"><button class="pri" id="go" disabled>下一步</button></div>`);
      $('#agree').onchange = e => $('#go').disabled = !e.target.checked;
      $('#go').onclick = async () => { s.started_at = isoLocal(); s.started_ms = Date.now(); await nextStep(); };
      break;
    }
    case 'demo': {
      page(`<h1>基本信息</h1>
        <p class="muted" style="font-size:15px">不需要填写姓名或学号。</p>
        <label class="f" style="margin:14px 0">年级 / 专业<input type="text" id="gm" placeholder="例如：大三 / 核工程与核技术"></label>
        <div style="font-size:16px;margin:16px 0 8px">是否接触过 DCS 监控界面或核电仿真机？</div>
        <div class="row" style="font-size:16px"><label><input type="radio" name="dcs" value="yes"> 是</label><label style="margin-left:24px"><input type="radio" name="dcs" value="no"> 否</label></div>
        <div class="err" id="er"></div>
        <div class="actions"><button class="pri" id="go">下一步</button></div>`);
      $('#go').onclick = async () => {
        const gm = $('#gm').value.trim(); const dcs = $('input[name=dcs]:checked')?.value;
        if (!gm || !dcs) { $('#er').textContent = '请填写年级/专业并选择是否接触过 DCS。'; return; }
        s.demo = { grade_major: gm, dcs_experience: dcs }; await nextStep();
      };
      break;
    }
    case 'intro': {
      page(`<h1>操作说明</h1>
        <p>每道题会先显示一句提示，例如「点击储罐 T-2 的液位读数」。看清后点击「开始」（或按空格键）。</p>
        <p>随后会出现一张监控界面截图，请<b>尽快且准确地</b>用鼠标点击提示中的目标。点对后会出现绿色对勾并自动进入下一题；点错会出现红色叉，可以继续找。</p>
        <p>每道题最多 ${CFG.settings.timeout_s} 秒，超时会自动跳过。截图不能操作，只需点击目标位置。</p>
        <p>下面先做 ${CFG.practice.length} 道练习题，练习不计入结果。</p>
        <div class="actions"><button class="pri" id="go">开始练习</button></div>`);
      $('#go').onclick = nextStep;
      break;
    }
    case 'practice': {
      const p = CFG.practice[st.i];
      runTrialUI({ imageKey: p.image, prompt: p.prompt, hotspots: p.hotspots, progress: `练习 ${st.i + 1}/${CFG.practice.length}`, practice: true, onDone: () => nextStep() });
      break;
    }
    case 'blockIntro': {
      const keys = blk.order.map(sid => screenById(sid).images[blk.version]);
      page(`<h1>第 ${blk.block_index} 部分</h1>
        <p>${st.b === 0 ? '练习结束。' : ''}本部分共 ${blk.order.length} 道题，操作方式与练习相同。</p>
        <p>请尽快且准确地完成。</p>
        <div class="actions"><button class="pri" id="go" disabled>正在加载…</button></div>`);
      preload(keys).then(() => { const b = $('#go'); if (b) { b.disabled = false; b.textContent = '开始'; } });
      $('#go').onclick = nextStep;
      break;
    }
    case 'trial': {
      const sc = screenById(st.sid); const task = sc.tasks[blk.set];
      const key = sc.images[blk.version];
      runTrialUI({
        imageKey: key, prompt: task.prompt, hotspots: task.hotspots[blk.version], progress: `第 ${blk.block_index} 部分 · ${st.j + 1}/${blk.order.length}`,
        practice: false,
        onStart: async () => { s.inTrial = { step: s.step, at: isoLocal() }; await saveSession(); },
        onDone: async (res) => {
          if (!Runner.active) return;
          await saveTrialRecord(st, res);
          s.inTrial = null;
          if (res.interrupted) { await saveSession(); showPause('实验已暂停', () => renderStep()); }
          else await nextStep();
        },
      });
      break;
    }
    case 'tlx': renderTLX(st, blk); break;
    case 'sus': renderSUS(st, blk); break;
    case 'rest': {
      let left = CFG.settings.rest_s;
      page(`<h1>休息一下</h1><p>第 1 部分已完成。请放松片刻，准备好后进入第 2 部分。</p>
        <p class="bigprompt" id="cd">${left}</p><div class="actions"><button class="pri" id="go">继续</button></div>`);
      const iv = setInterval(() => { left--; const el = $('#cd'); if (!el) return clearInterval(iv); el.textContent = Math.max(0, left); if (left <= 0) { clearInterval(iv); el.textContent = '可以继续了'; } }, 1000);
      $('#go').onclick = () => { clearInterval(iv); nextStep(); };
      break;
    }
    case 'pref': renderPref(); break;
    case 'done': {
      if (s.status !== 'completed') { s.status = 'completed'; s.finished_at = isoLocal(); s.finished_ms = Date.now(); saveSession(); DB.put('kv', s.participant_id, 'just_finished'); }
      page(`<h1>实验完成，谢谢参与！</h1><p>数据已自动保存。请告知主试。</p>
        <div class="actions"><button id="go">主试：返回管理面板</button></div>`);
      $('#go').onclick = askExit;
      break;
    }
  }
}

async function askExit() {
  const wasRun = Runner.active; Runner.paused = true;
  const v = await modal({ title: '主试退出', body: '<span class="muted">输入主试口令。实验进度已保存，可在管理面板中「继续」。</span>', input: { type: 'password', placeholder: '口令' }, ok: '退出' });
  Runner.paused = false;
  if (v === null) return false;
  if (v !== CFG.settings.admin_pass) { toast('口令错误'); return false; }
  sessionStorage.setItem('hmi_admin', '1');
  if (wasRun) exitRunner();
  return true;
}

function showPause(msg, onResume) {
  if ($('.pause')) return;
  const d = document.createElement('div'); d.className = 'pause';
  d.innerHTML = `<div>${esc(msg)}</div><div style="font-size:16px;opacity:.8">请保持全屏，点击下方按钮继续</div><button class="pri" id="resume">继续</button><button class="exit" id="pexit">主试退出</button>`;
  document.body.appendChild(d);
  $('#resume', d).onclick = async () => { await enterFullscreen(); d.remove(); onResume && onResume(); };
  $('#pexit', d).onclick = async () => { if (await askExit()) d.remove(); };
}

/* ---------- one trial ---------- */
function runTrialUI({ imageKey, prompt, hotspots, progress, practice, onStart, onDone }) {
  const app = $('#app');
  const promptShownPerf = performance.now();
  app.innerHTML = `<div class="page"><div class="panel" style="max-width:900px">
      <div class="hint">${esc(progress)}</div>
      <div class="bigprompt">${esc(prompt)}</div>
      <div class="hint" style="margin-top:14px">看清题目后点击「开始」或按空格键</div>
      <div class="actions" style="justify-content:center"><button class="pri" id="go" disabled>正在加载…</button></div></div></div>`;
  let started = false;
  const begin = async () => { if (started) return; started = true; document.removeEventListener('keydown', onKey); if (onStart) await onStart(); showImage(); };
  const onKey = e => { if (e.code === 'Space' && !$('#go').disabled) { e.preventDefault(); begin(); } };
  preload([imageKey]).then(() => { const b = $('#go'); if (b) { b.disabled = false; b.textContent = '开始'; b.focus(); } });
  $('#go').onclick = begin;
  document.addEventListener('keydown', onKey);

  function showImage() {
    const im = imgCache[imageKey];
    app.innerHTML = `<div class="topbar"><span>${esc(prompt)}</span><span class="prog">${esc(progress)}</span></div><div class="stage" id="stage"></div>`;
    const stage = $('#stage');
    const aw = stage.clientWidth, ah = stage.clientHeight;
    let bw = aw, bh = aw * 9 / 16; if (bh > ah) { bh = ah; bw = ah * 16 / 9; }
    const sc = Math.min(bw / im.naturalWidth, bh / im.naturalHeight);
    const dw = Math.round(im.naturalWidth * sc), dh = Math.round(im.naturalHeight * sc);
    im.style.width = dw + 'px'; im.style.height = dh + 'px';
    stage.appendChild(im);
    const layer = document.createElement('div'); layer.className = 'hitlayer'; stage.appendChild(layer);

    const tol = CFG.settings.hit_tolerance_px;
    const ev = []; let t0 = null, firstClick = null, firstCorrect = 0, errors = 0, path = 0, last = null, lastSample = null, finished = false;
    ev.push({ type: 'prompt_shown', p: promptShownPerf });
    const norm = (cx, cy) => { const r = im.getBoundingClientRect(); return { x: (cx - r.left) / r.width, y: (cy - r.top) / r.height, r }; };
    const isHit = (x, y, r) => { const tx = tol / r.width, ty = tol / r.height; return hotspots.some(h => x >= h.x - tx && x <= h.x + h.w + tx && y >= h.y - ty && y <= h.y + h.h + ty); };
    const onMove = e => { if (last) path += Math.hypot(e.clientX - last.x, e.clientY - last.y); last = { x: e.clientX, y: e.clientY }; };
    const sampler = setInterval(() => { if (t0 == null || !last) return; if (lastSample && lastSample.x === last.x && lastSample.y === last.y) return; lastSample = { ...last }; const n = norm(last.x, last.y); ev.push({ type: 'mouse_sample', p: performance.now(), x: n.x, y: n.y }); }, 50);
    const onDown = e => {
      if (t0 == null || finished || Runner.paused) return;
      if (e.button !== 0) return;
      const tp = e.timeStamp || performance.now();
      const n = norm(e.clientX, e.clientY); const hit = isHit(n.x, n.y, n.r);
      ev.push({ type: 'click', p: tp, x: n.x, y: n.y, hit: hit ? 1 : 0 });
      if (firstClick == null) { firstClick = tp - t0; firstCorrect = hit ? 1 : 0; }
      if (hit) { flash('ok', e.clientX, e.clientY); finish({ success: 1, completion_ms: tp - t0, timeout: 0, interrupted: 0 }); }
      else { errors++; flash('bad', e.clientX, e.clientY); }
    };
    layer.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    const to = setTimeout(() => { ev.push({ type: 'timeout', p: performance.now() }); finish({ success: 0, completion_ms: null, timeout: 1, interrupted: 0 }); }, CFG.settings.timeout_s * 1000);
    requestAnimationFrame(() => { t0 = performance.now(); ev.push({ type: 'image_shown', p: t0 }); });

    function finish(r) {
      if (finished) return; finished = true;
      clearTimeout(to); clearInterval(sampler); window.removeEventListener('pointermove', onMove); layer.removeEventListener('pointerdown', onDown);
      Runner.trial = null;
      const base = t0 ?? performance.now();
      const res = {
        ...r, first_click_ms: firstClick == null ? null : round1(firstClick), first_click_correct: firstCorrect, error_clicks: errors,
        completion_ms: r.completion_ms == null ? null : round1(r.completion_ms), mouse_path_px: Math.round(path), display_w: dw, display_h: dh,
        events: ev.map(e => ({ event_type: e.type, t_ms: round1(e.p - base), x_norm: e.x == null ? null : Math.round(e.x * 10000) / 10000, y_norm: e.y == null ? null : Math.round(e.y * 10000) / 10000, hit: e.hit ?? null, detail: e.detail ?? null })),
      };
      const delay = r.interrupted ? 0 : (r.success ? CFG.settings.feedback_ms : 0);
      setTimeout(() => {
        if (practice && r.interrupted) { showPause('实验已暂停', () => renderStep()); return; }
        onDone(res);
      }, delay);
    }
    Runner.trial = { abort: why => { ev.push({ type: why === 'exit' ? 'visibility_hidden' : why, p: performance.now(), detail: why }); finish({ success: 0, completion_ms: null, timeout: 0, interrupted: 1 }); } };
  }
}

function flash(kind, x, y) {
  const d = document.createElement('div'); d.className = 'fb ' + kind; d.textContent = kind === 'ok' ? '✓' : '✕';
  d.style.left = x + 'px'; d.style.top = y + 'px'; document.body.appendChild(d);
  setTimeout(() => d.remove(), CFG.settings.feedback_ms);
}

async function saveTrialRecord(st, res) {
  const s = Runner.s, blk = s.blocks[st.b], sc = screenById(st.sid), task = sc.tasks[blk.set];
  const rec = {
    trial_uid: `${s.session_id}|${blk.block_index}|${st.j + 1}|${Date.now()}|${Math.random().toString(36).slice(2, 7)}`, created_ms: Date.now(),
    participant_id: s.participant_id, session_id: s.session_id, block_index: blk.block_index, version: blk.version, task_set: blk.set,
    trial_index: st.j + 1, screen_id: sc.screen_id, screen_category: sc.category, task_type: task.type, prompt: task.prompt,
    success: res.success, completion_ms: res.completion_ms, first_click_ms: res.first_click_ms, first_click_correct: res.first_click_correct,
    error_clicks: res.error_clicks, timeout: res.timeout, interrupted: res.interrupted, mouse_path_px: res.mouse_path_px,
    display_w: res.display_w, display_h: res.display_h, timestamp: isoLocal(), events: res.events || [],
  };
  await DB.put('trials', rec);
}

/* ---------- questionnaires ---------- */
function renderTLX(st, blk) {
  const s = Runner.s;
  page(`<h1>第 ${blk.block_index} 部分 · 工作负荷评价</h1>
    <p class="muted" style="font-size:15px">请根据<b>刚才这一部分</b>的感受，拖动或点击每条刻度。</p>
    ${TLX_DIMS.map(([k, name, q, l, r]) => `<div class="tlx-item"><div class="q"><b>${name}</b>${q}</div>
      <input type="range" class="tlx untouched" min="0" max="100" step="5" value="50" data-k="${k}">
      <div class="tlx-ends"><span>${l}</span><span>${r}</span></div></div>`).join('')}
    <div class="err" id="er"></div>
    <div class="actions"><button class="pri" id="go">提交</button></div>`);
  $$('input.tlx').forEach(el => { const touch = () => el.classList.remove('untouched'); el.addEventListener('input', touch); el.addEventListener('pointerdown', touch); });
  $('#go').onclick = async () => {
    const els = $$('input.tlx');
    if (els.some(e => e.classList.contains('untouched'))) { $('#er').textContent = '每一条都需要拖动或点击作答。'; return; }
    const values = {}; els.forEach(e => values[e.dataset.k] = Number(e.value));
    s.tlx[blk.block_index] = { values, submitted_at: isoLocal() }; await nextStep();
  };
}
function renderSUS(st, blk) {
  const s = Runner.s;
  page(`<h1>第 ${blk.block_index} 部分 · 界面可用性评价</h1>
    <p class="muted" style="font-size:15px">请根据刚才查看和查找信息的体验作答。1 = 非常不同意，5 = 非常同意。</p>
    <table class="sus"><thead><tr><th></th><th>1<br><small>非常不同意</small></th><th>2</th><th>3</th><th>4</th><th>5<br><small>非常同意</small></th></tr></thead><tbody>
    ${SUS_Q.map((q, i) => `<tr><td class="q">${i + 1}. ${q}</td>${[1, 2, 3, 4, 5].map(v => `<td><input type="radio" name="q${i}" value="${v}"></td>`).join('')}</tr>`).join('')}
    </tbody></table><div class="err" id="er"></div>
    <div class="actions"><button class="pri" id="go">提交</button></div>`);
  $('#go').onclick = async () => {
    const vals = SUS_Q.map((_, i) => Number($(`input[name=q${i}]:checked`)?.value || 0));
    if (vals.some(v => !v)) { $('#er').textContent = '还有题目没有作答。'; return; }
    s.sus[blk.block_index] = { values: vals, submitted_at: isoLocal() }; await nextStep();
  };
}
function renderPref() {
  const s = Runner.s; const sc = screenById(CFG.preference_screen) || CFG.screens[0];
  const labels = ['明显更喜欢\n第 1 部分', '', '', '无差别', '', '', '明显更喜欢\n第 2 部分'];
  page(`<h1>最后两个问题</h1>
    <p>下面是两部分界面的示例。总体而言，你更喜欢哪一部分的界面？</p>
    <div class="prefimgs">${s.blocks.map(b => `<figure><img src="${IMG(sc.images[b.version])}"><figcaption>第 ${b.block_index} 部分</figcaption></figure>`).join('')}</div>
    <div class="likert">${labels.map((l, i) => `<label><input type="radio" name="pf" value="${i + 1}">${i + 1}<br><span style="white-space:pre-line;font-size:12px">${l}</span></label>`).join('')}</div>
    <p style="margin-top:20px">对新旧界面有什么意见或建议？（选填）</p>
    <textarea id="cm"></textarea><div class="err" id="er"></div>
    <div class="actions"><button class="pri" id="go">提交</button></div>`);
  $('#go').onclick = async () => {
    const v = Number($('input[name=pf]:checked')?.value || 0);
    if (!v) { $('#er').textContent = '请选择一个偏好分值。'; return; }
    s.pref = { raw: v, comment: $('#cm').value.trim() }; await nextStep();
  };
}

/* ---------- global guards ---------- */
document.addEventListener('contextmenu', e => { if (Runner.active) e.preventDefault(); });
document.addEventListener('dragstart', e => { if (Runner.active) e.preventDefault(); });
document.addEventListener('visibilitychange', () => { if (Runner.active && document.hidden && Runner.trial) Runner.trial.abort('visibility_hidden'); });
window.addEventListener('blur', () => { if (Runner.active && Runner.trial && !Runner.paused) Runner.trial.abort('visibility_hidden'); });
document.addEventListener('fullscreenchange', () => {
  if (!Runner.active || document.fullscreenElement || !Runner.wasFull) return;
  if (Runner.trial) Runner.trial.abort('fullscreen_exit');
  else if (!Runner.paused) showPause('已退出全屏', null);
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !Runner.active || document.fullscreenElement || $('.modal-bg')) return;
  if (Runner.trial) Runner.trial.abort('fullscreen_exit'); else if (!$('.pause')) askExit();
});
try { history.pushState(null, '', location.href); } catch (e) { }
window.addEventListener('popstate', () => { if (Runner.active) document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !Runner.active || document.fullscreenElement || $('.modal-bg')) return;
  if (Runner.trial) Runner.trial.abort('fullscreen_exit'); else if (!$('.pause')) askExit();
});
try { history.pushState(null, '', location.href); } catch (e) { } });
window.addEventListener('beforeunload', e => { if (Runner.active) { e.preventDefault(); e.returnValue = ''; } });
