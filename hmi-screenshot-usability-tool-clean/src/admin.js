/* ================= admin ================= */
const Admin = {
  tab: 'people', ed: { sid: null, set: 'A', sel: null, test: false },
  async render() {
    document.body.className = '';
    const app = $('#app');
    if (sessionStorage.getItem('hmi_admin') !== '1') return this.gate();
    const tabs = [['people', '被试'], ['stimuli', '刺激材料'], ['tasks', '任务与热区'], ['settings', '实验设置'], ['results', '结果与导出']];
    app.innerHTML = `<div class="admin"><header><h1>界面新旧对比实验 · 主试面板</h1><span class="spacer"></span>
      ${DB.ok ? '' : '<span class="tag" style="background:#fde2e2;color:#991b1b">浏览器存储不可用：数据只在内存中，请勿刷新并及时导出</span>'}
      <button class="sm" id="lock">锁定</button></header>
      <div class="tabs">${tabs.map(([k, l]) => `<button data-t="${k}" class="${this.tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div id="tabbody"></div></div>`;
    $$('.tabs button').forEach(b => b.onclick = () => { this.tab = b.dataset.t; this.render(); });
    $('#lock').onclick = () => { sessionStorage.removeItem('hmi_admin'); this.render(); };
    await this['tab_' + this.tab]($('#tabbody'));
  },
  gate() {
    $('#app').innerHTML = `<div class="gate"><h1>主试登录</h1><p class="muted">界面新旧对比实验 · 数据收集系统</p>
      <input type="password" id="pw" placeholder="主试口令（默认 1234）" style="width:100%;margin:12px 0"><div class="err" id="er"></div>
      <button class="pri" id="go" style="width:100%">进入</button></div>`;
    const go = () => { if ($('#pw').value === CFG.settings.admin_pass) { sessionStorage.setItem('hmi_admin', '1'); this.render(); } else $('#er').textContent = '口令错误'; };
    $('#go').onclick = go; $('#pw').onkeydown = e => { if (e.key === 'Enter') go(); }; $('#pw').focus();
  },

  /* ---------- participants ---------- */
  async tab_people(el) {
    const sessions = await DB.all('sessions');
    const trials = await DB.all('trials');
    const just = await DB.get('kv', 'just_finished'); const lastExp = await DB.get('kv', 'last_export');
    const ids = [...new Set([...CFG.assignment.map(a => a.participant_id), ...sessions.map(s => s.participant_id)])].sort();
    const latest = pid => sessions.filter(s => s.participant_id === pid && s.status !== 'reset').sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    const rows = ids.map(pid => {
      const a = assignmentFor(pid), s = latest(pid);
      const n = s ? trials.filter(t => t.session_id === s.session_id && !t.interrupted).length : 0;
      const status = !s ? '<span class="tag none">未开始</span>' : s.status === 'completed' ? '<span class="tag ok">已完成</span>' : `<span class="tag run">进行中 · 已做 ${n}/${s.blocks.reduce((k, b) => k + b.order.length, 0)} 题</span>`;
      const act = !s ? `<button class="pri sm" data-start="${pid}">开始实验</button>`
        : s.status === 'completed' ? `<button class="sm danger" data-reset="${s.session_id}">作废并重做</button>`
          : `<button class="pri sm" data-cont="${s.session_id}">继续</button> <button class="sm danger" data-reset="${s.session_id}">作废</button>`;
      return `<tr><td><b>${pid}</b></td><td>${orderLabel(a)}</td><td>${status}</td><td class="muted">${s?.finished_at ? s.finished_at.replace('T', ' ').slice(0, 16) : ''}</td><td>${act}</td></tr>`;
    }).join('');
    el.innerHTML = `${just ? `<div class="banner">${esc(just)} 已完成实验。建议现在到「结果与导出」导出一次备份。${lastExp ? `（上次导出：${esc(lastExp.replace('T', ' ').slice(0, 16))}）` : ''} <button class="sm" id="dismiss">知道了</button></div>` : ''}
      <div class="card"><div class="row"><h2 style="margin:0">被试列表</h2><span class="spacer"></span><input type="text" id="newid" placeholder="新编号，如 P07" style="width:140px"><button class="sm" id="add">添加被试</button></div>
      <p class="muted" style="margin:6px 0 10px;font-size:13px">点击「开始实验」后进入全屏，请把电脑交给被试。被试端不会显示新/旧字样。实验中按 Esc 可暂停，凭口令退出。</p>
      <table><thead><tr><th>编号</th><th>轮次顺序（第 1 轮 → 第 2 轮）</th><th>状态</th><th>完成时间</th><th>操作</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    $('#dismiss')?.addEventListener('click', async () => { await DB.del('kv', 'just_finished'); this.render(); });
    $('#add').onclick = async () => {
      const id = $('#newid').value.trim().toUpperCase(); if (!/^P\d{2,3}$/.test(id)) return toast('编号格式应为 P07 这样');
      if (CFG.assignment.find(a => a.participant_id === id)) return toast('该编号已存在');
      CFG.assignment.push(assignmentFor(id)); await saveConfig(); this.render();
    };
    $$('[data-start]').forEach(b => b.onclick = async () => { const s = buildSession(b.dataset.start); await DB.put('sessions', s); await DB.del('kv', 'just_finished'); startRunner(s); });
    $$('[data-cont]').forEach(b => b.onclick = async () => { const s = await DB.get('sessions', b.dataset.cont); startRunner(s); });
    $$('[data-reset]').forEach(b => b.onclick = async () => {
      if (!await modal({ title: '作废这次实验记录？', body: '该次记录会标记为「作废」，不进入导出的 CSV（仍保留在 JSON 备份中），之后可重新开始。', ok: '作废', danger: true })) return;
      const s = await DB.get('sessions', b.dataset.reset); s.status = 'reset'; await DB.put('sessions', s); this.render();
    });
  },

  /* ---------- stimuli ---------- */
  async tab_stimuli(el) {
    el.innerHTML = `<div class="card"><h2>刺激材料（${CFG.screens.length} 个屏幕 × 新旧 2 版）</h2><p class="muted" style="font-size:13px;margin:0">可以替换任何一张图（例如修正了新界面后）。替换后请到「任务与热区」检查热区位置。热区按图片相对坐标保存，同比例的图替换后无需重画。</p></div>
      <div class="thumbs">${CFG.screens.map(sc => `<div class="card" style="margin:0"><div class="row"><b>${sc.screen_id}</b><span class="muted">${esc(sc.category)} · ${esc(sc.name)}</span></div>
        <div class="thumbpair" style="margin-top:8px">${['old', 'new'].map(v => { const k = sc.images[v]; return `<figure><img src="${IMG(k)}"><figcaption>${VLABEL[v]} <span class="muted">${k}</span><span class="spacer"></span>
          <label class="sm" style="cursor:pointer;color:var(--pri)">替换<input type="file" accept="image/*" data-k="${k}" hidden></label>${IMG_OVR[k] ? ` · <a href="#" data-rk="${k}">恢复默认</a>` : ''}</figcaption></figure>`; }).join('')}</div></div>`).join('')}</div>`;
    $$('input[type=file][data-k]', el).forEach(inp => inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      const url = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
      IMG_OVR[inp.dataset.k] = url; await DB.put('kv', url, 'img:' + inp.dataset.k); toast('已替换'); this.render();
    });
    $$('[data-rk]', el).forEach(a => a.onclick = async e => { e.preventDefault(); delete IMG_OVR[a.dataset.rk]; await DB.del('kv', 'img:' + a.dataset.rk); this.render(); });
  },

  /* ---------- tasks & hotspot editor ---------- */
  async tab_tasks(el) {
    const E = this.ed; if (!screenById(E.sid)) E.sid = CFG.screens[0].screen_id; const sc = screenById(E.sid); const task = sc.tasks[E.set];
    el.innerHTML = `<div class="editor-wrap"><div class="screenlist">${CFG.screens.map(s => `<button data-sid="${s.screen_id}" class="${s.screen_id === E.sid ? 'on' : ''}"><b>${s.screen_id}</b> ${esc(s.name.slice(0, 18))}</button>`).join('')}
        <div style="margin-top:14px" class="row"><button class="sm" id="expcfg">导出配置</button><label style="cursor:pointer;border:1px solid var(--line);border-radius:8px;padding:3px 10px;background:#fff;font-size:13px">导入配置<input type="file" id="impcfg" accept=".json" hidden></label></div>
        <div style="margin-top:6px"><button class="sm danger" id="rstcfg">恢复全部默认配置</button></div></div>
      <div><div class="card"><div class="row"><h2 style="margin:0">${sc.screen_id} · ${esc(sc.name)}</h2><span class="spacer"></span>
        <div class="row" style="gap:4px">${['A', 'B'].map(s => `<button class="sm ${E.set === s ? 'pri' : ''}" data-set="${s}">${s} 套</button>`).join('')}</div></div>
        <div class="row" style="margin-top:10px"><label class="f" style="flex:1">任务提示（被试看到的文字）<input type="text" id="prompt" value="${esc(task.prompt)}"></label>
          <label class="f">任务类型<select id="ttype">${[['navigation', '导航'], ['reading', '读数定位'], ['device', '设备定位'], ['state', '状态识别']].map(([v, l]) => `<option value="${v}" ${task.type === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
        <div class="row" style="margin-top:12px"><span class="muted" style="font-size:13px">在图上空白处拖拽画框；拖动框可移动，拖右下角蓝点可缩放；选中后按 Delete 删除。同一张图可有多个正确热区。</span><span class="spacer"></span>
          <button class="sm ${E.test ? 'pri' : ''}" id="test">${E.test ? '测试模式：开（点击图片看是否命中）' : '测试点击'}</button><button class="sm danger" id="delsel" ${E.sel ? '' : 'disabled'}>删除选中热区</button><span class="muted" id="saved" style="font-size:13px"></span></div></div>
        <div class="hseds">${['old', 'new'].map(v => `<div><div class="row" style="margin-bottom:4px"><b>${VLABEL[v]}</b><span class="muted" style="font-size:13px">${task.hotspots[v].length} 个热区</span></div>
          <div class="hsed ${E.test ? 'test' : ''}" data-v="${v}"><img src="${IMG(sc.images[v])}"></div></div>`).join('')}</div>
        <p class="muted" style="font-size:13px">红框 = 当前任务（${E.set} 套）正确区域。判定时另加 ${CFG.settings.hit_tolerance_px} 像素容差（实验设置中可改）。</p></div></div>`;
    $$('[data-sid]', el).forEach(b => b.onclick = () => { E.sid = b.dataset.sid; E.sel = null; this.render(); });
    $$('[data-set]', el).forEach(b => b.onclick = () => { E.set = b.dataset.set; E.sel = null; this.render(); });
    let st; const autosave = () => { clearTimeout(st); $('#saved').textContent = '保存中…'; st = setTimeout(async () => { await saveConfig(); const s = $('#saved'); if (s) s.textContent = '已自动保存'; }, 300); };
    $('#prompt').oninput = e => { task.prompt = e.target.value; autosave(); };
    $('#ttype').onchange = e => { task.type = e.target.value; autosave(); };
    $('#test').onclick = () => { E.test = !E.test; E.sel = null; this.render(); };
    const delSel = () => { if (!E.sel) return; task.hotspots[E.sel.v].splice(E.sel.i, 1); E.sel = null; autosave(); this.render(); };
    $('#delsel').onclick = delSel;
    if (this._keyH) document.removeEventListener('keydown', this._keyH);
    this._keyH = e => { if (this.tab === 'tasks' && (e.key === 'Delete' || e.key === 'Backspace') && E.sel && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); delSel(); } };
    document.addEventListener('keydown', this._keyH);
    $('#expcfg').onclick = () => download(new Blob([JSON.stringify(CFG, null, 1)], { type: 'application/json' }), `tasks_config_${stamp()}.json`);
    $('#impcfg').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const c = JSON.parse(await f.text()); if (!c.screens || !c.settings) throw 0; CFG = c; await saveConfig(); toast('配置已导入'); this.render(); } catch (_) { toast('文件格式不对'); } };
    $('#rstcfg').onclick = async () => { if (!await modal({ title: '恢复默认配置？', body: '所有任务文字、热区、设置和被试分配表都会恢复为出厂值（已收集的数据不受影响）。', ok: '恢复', danger: true })) return; CFG = clone(DEFAULT_CONFIG); await saveConfig(); this.render(); };

    $$('.hsed', el).forEach(box => {
      const v = box.dataset.v; const list = task.hotspots[v]; const img = $('img', box);
      const draw = () => {
        $$('.hs,.dot', box).forEach(n => n.remove());
        list.forEach((h, i) => {
          const d = document.createElement('div'); d.className = 'hs' + (E.sel && E.sel.v === v && E.sel.i === i ? ' sel' : '');
          Object.assign(d.style, { left: h.x * 100 + '%', top: h.y * 100 + '%', width: h.w * 100 + '%', height: h.h * 100 + '%' });
          d.dataset.i = i; if (!E.test) d.innerHTML = '<div class="hd"></div>'; box.appendChild(d);
        });
      };
      draw();
      let drag = null;
      const pos = e => { const r = box.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)), r }; };
      box.addEventListener('pointerdown', e => {
        const p = pos(e);
        if (E.test) {
          const tx = CFG.settings.hit_tolerance_px / p.r.width, ty = CFG.settings.hit_tolerance_px / p.r.height;
          const hit = list.some(h => p.x >= h.x - tx && p.x <= h.x + h.w + tx && p.y >= h.y - ty && p.y <= h.y + h.h + ty);
          const dot = document.createElement('div'); dot.className = 'dot'; dot.style.left = p.x * 100 + '%'; dot.style.top = p.y * 100 + '%'; dot.style.background = hit ? '#16a34a' : '#dc2626'; box.appendChild(dot);
          return;
        }
        box.setPointerCapture(e.pointerId);
        const t = e.target;
        if (t.classList.contains('hd')) { const i = +t.parentNode.dataset.i; E.sel = { v, i }; drag = { mode: 'resize', i, p0: p, h0: { ...list[i] } }; }
        else if (t.classList.contains('hs')) { const i = +t.dataset.i; E.sel = { v, i }; drag = { mode: 'move', i, p0: p, h0: { ...list[i] } }; }
        else { list.push({ x: p.x, y: p.y, w: 0, h: 0 }); const i = list.length - 1; E.sel = { v, i }; drag = { mode: 'new', i, p0: p }; }
        $('#delsel').disabled = false; draw();
      });
      box.addEventListener('pointermove', e => {
        if (!drag) return; const p = pos(e); const h = list[drag.i];
        if (drag.mode === 'new') { h.x = Math.min(p.x, drag.p0.x); h.y = Math.min(p.y, drag.p0.y); h.w = Math.abs(p.x - drag.p0.x); h.h = Math.abs(p.y - drag.p0.y); }
        if (drag.mode === 'move') { h.x = Math.min(1 - h.w, Math.max(0, drag.h0.x + p.x - drag.p0.x)); h.y = Math.min(1 - h.h, Math.max(0, drag.h0.y + p.y - drag.p0.y)); }
        if (drag.mode === 'resize') { h.w = Math.max(0.004, drag.h0.w + p.x - drag.p0.x); h.h = Math.max(0.004, drag.h0.h + p.y - drag.p0.y); }
        draw();
      });
      box.addEventListener('pointerup', () => {
        if (!drag) return; const h = list[drag.i];
        if (drag.mode === 'new' && (h.w < 0.004 || h.h < 0.004)) { list.splice(drag.i, 1); E.sel = null; }
        else ['x', 'y', 'w', 'h'].forEach(k => h[k] = Math.round(h[k] * 10000) / 10000);
        drag = null; autosave(); this.render();
      });
    });
  },

  /* ---------- settings ---------- */
  async tab_settings(el) {
    const S = CFG.settings;
    el.innerHTML = `<div class="grid2"><div class="card"><h2>参数</h2>
        <div class="grid2"><label class="f">单题超时（秒）<input type="number" id="timeout_s" value="${S.timeout_s}" min="10"></label>
        <label class="f">热区容差（显示像素）<input type="number" id="hit_tolerance_px" value="${S.hit_tolerance_px}" min="0"></label>
        <label class="f">休息时长（秒）<input type="number" id="rest_s" value="${S.rest_s}" min="0"></label>
        <label class="f">反馈显示（毫秒）<input type="number" id="feedback_ms" value="${S.feedback_ms}" min="0"></label>
        <label class="f">轮内题目顺序<select id="shuffle_within_block"><option value="1" ${S.shuffle_within_block ? 'selected' : ''}>按被试编号随机（固定种子）</option><option value="0" ${S.shuffle_within_block ? '' : 'selected'}>固定顺序（按配置）</option></select></label>
        <label class="f">主试口令<input type="text" id="admin_pass" value="${esc(S.admin_pass)}"></label></div>
        <label class="f" style="margin-top:12px">知情同意文字<textarea id="consent" style="min-height:160px">${esc(CFG.consent_text)}</textarea></label>
        <div class="row" style="margin-top:12px"><button class="pri" id="save">保存设置</button><span class="muted" style="font-size:13px">已开始的被试沿用开始时的题目顺序。</span></div></div>
      <div class="card"><h2>被试分配表</h2><p class="muted" style="font-size:13px;margin-top:0">新编号默认按 P01–P04 的模式循环。</p>
        <table><thead><tr><th>编号</th><th>第 1 轮</th><th>第 2 轮</th></tr></thead><tbody>
        ${CFG.assignment.map((a, i) => `<tr><td>${a.participant_id}</td>${a.blocks.map((b, j) => `<td><select data-a="${i}" data-b="${j}">${[['old', 'A'], ['old', 'B'], ['new', 'A'], ['new', 'B']].map(([v, s]) => `<option value="${v}|${s}" ${b.version === v && b.set === s ? 'selected' : ''}>${VLABEL[v]} · ${s} 套</option>`).join('')}</select></td>`).join('')}</tr>`).join('')}
        </tbody></table><div class="err" id="aer"></div></div></div>`;
    $$('select[data-a]', el).forEach(s => s.onchange = async () => {
      const [v, set] = s.value.split('|'); const a = CFG.assignment[+s.dataset.a]; a.blocks[+s.dataset.b] = { version: v, set };
      const ok = a.blocks[0].version !== a.blocks[1].version && a.blocks[0].set !== a.blocks[1].set;
      $('#aer').textContent = ok ? '' : `${a.participant_id}：两轮必须一新一旧、一 A 一 B，否则会有学习效应。`;
      if (ok) { await saveConfig(); toast('分配表已保存'); }
    });
    $('#save').onclick = async () => {
      for (const k of ['timeout_s', 'hit_tolerance_px', 'rest_s', 'feedback_ms']) S[k] = Number($('#' + k).value);
      S.shuffle_within_block = $('#shuffle_within_block').value === '1'; S.admin_pass = $('#admin_pass').value || '1234';
      CFG.consent_text = $('#consent').value; await saveConfig(); toast('设置已保存');
    };
  },

  /* ---------- results & export ---------- */
  async tab_results(el) {
    const data = await gatherData(false); const T = buildTables(data);
    const tr = T.trials.filter(t => !t.interrupted);
    const by = (rows, f) => rows.filter(f);
    const stat = v => {
      const r = tr.filter(t => t.version === v), ok = r.filter(t => t.success);
      const tl = T.tlx.filter(t => t.version === v), su = T.sus.filter(t => t.version === v);
      return { n: r.length, succ: r.length ? ok.length / r.length * 100 : null, mean: mean(ok.map(t => t.completion_ms)), med: median(ok.map(t => t.completion_ms)), err: mean(r.map(t => t.error_clicks)), fcc: r.length ? mean(r.map(t => t.first_click_correct)) * 100 : null, rtlx: mean(tl.map(t => t.rtlx)), sus: mean(su.map(t => t.sus_score)) };
    };
    const O = stat('old'), N = stat('new');
    const f = (v, d = 0, u = '') => { if (v == null || isNaN(v)) return '—'; let r = Math.round(v * 10 ** d) / 10 ** d; if (Object.is(r, -0) || r === 0) r = 0; return r.toLocaleString() + u; };
    const perScreen = CFG.screens.map(sc => {
      const m = v => mean(tr.filter(t => t.screen_id === sc.screen_id && t.version === v && t.success).map(t => t.completion_ms));
      return { sc, o: m('old'), n: m('new') };
    });
    const maxT = Math.max(1, ...perScreen.flatMap(p => [p.o || 0, p.n || 0]));
    const perP = T.participants.map(p => {
      const g = (v, k) => mean(tr.filter(t => t.session_id === p.session_id && t.version === v && t.success).map(t => t.completion_ms));
      const tl = v => T.tlx.find(t => t.session_id === p.session_id && t.version === v)?.rtlx; const su = v => T.sus.find(t => t.session_id === p.session_id && t.version === v)?.sus_score;
      return { p, to: g('old'), tn: g('new'), lo: tl('old'), ln: tl('new'), so: su('old'), sn: su('new') };
    });
    el.innerHTML = `<div class="card"><div class="row"><h2 style="margin:0">导出数据</h2><span class="spacer"></span>
        <button class="pri" id="zip">导出全部（ZIP：5 个 CSV + JSON 备份）</button>
        <label style="cursor:pointer;border:1px solid var(--line);border-radius:8px;padding:7px 14px;background:#fff">导入 JSON 备份<input type="file" id="imp" accept=".json,.zip" hidden></label>
        <button class="danger" id="wipe">清空全部数据</button></div>
        <p class="muted" style="font-size:13px;margin:8px 0 0">CSV 为 UTF-8（带 BOM），Excel 可直接打开。trials.csv 中 interrupted=1 的行是被中断后重做的记录，分析时请筛掉。作废的记录不进入 CSV，但保留在 backup.json。</p></div>
      <div class="card"><h2>总体对比（已完成 ${T.participants.filter(p => p.completed).length} 人 / 共 ${T.participants.length} 条记录，${tr.length} 个有效试次）</h2>
        <table><thead><tr><th>指标</th><th class="num">旧界面</th><th class="num">新界面</th><th class="num">差值（新 − 旧）</th></tr></thead><tbody>
        ${[['有效试次', 'n', 0, ''], ['成功率', 'succ', 1, '%'], ['平均完成时间（成功试次）', 'mean', 0, ' ms'], ['中位完成时间', 'med', 0, ' ms'], ['平均误点击', 'err', 2, ''], ['首次点击正确率', 'fcc', 1, '%'], ['RTLX 负荷（0–100，越低越好）', 'rtlx', 1, ''], ['SUS 可用性（0–100，越高越好）', 'sus', 1, '']].map(([l, k, d, u]) => `<tr><td>${l}</td><td class="num">${f(O[k], d, u)}</td><td class="num">${f(N[k], d, u)}</td><td class="num">${O[k] != null && N[k] != null ? f(N[k] - O[k], d, u) : '—'}</td></tr>`).join('')}
        </tbody></table><p class="muted" style="font-size:13px;margin:8px 0 0">这里只做描述统计。显著性检验（建议 Wilcoxon 符号秩检验或混合模型）请用导出的 CSV 在 SPSS / R / Python 中完成。</p></div>
      <div class="card"><h2>各屏幕平均完成时间</h2><table><thead><tr><th>屏幕</th><th></th><th class="num">旧界面</th><th class="num">新界面</th><th style="width:40%"></th></tr></thead><tbody>
        ${perScreen.map(({ sc, o, n }) => `<tr><td><b>${sc.screen_id}</b></td><td class="muted" style="font-size:13px">${esc(sc.name)}</td><td class="num">${f(o, 0, ' ms')}</td><td class="num">${f(n, 0, ' ms')}</td>
          <td><div><span class="bar" style="width:${(o || 0) / maxT * 100}%;background:#9aa3b2"></span></div><div><span class="bar" style="width:${(n || 0) / maxT * 100}%;background:#1f6feb"></span></div></td></tr>`).join('')}
        </tbody></table><p class="muted" style="font-size:13px;margin:6px 0 0"><span class="bar" style="width:14px;background:#9aa3b2"></span> 旧界面 <span class="bar" style="width:14px;background:#1f6feb;margin-left:10px"></span> 新界面</p></div>
      <div class="card"><h2>每位被试</h2><table><thead><tr><th>编号</th><th>顺序</th><th class="num">旧·平均时间</th><th class="num">新·平均时间</th><th class="num">旧·RTLX</th><th class="num">新·RTLX</th><th class="num">旧·SUS</th><th class="num">新·SUS</th><th class="num">偏好新版(1–7)</th><th class="num">总时长</th></tr></thead><tbody>
        ${perP.map(r => `<tr><td><b>${r.p.participant_id}</b>${r.p.completed ? '' : ' <span class="tag run">未完成</span>'}</td><td>${r.p.order === 'old_first' ? '先旧后新' : '先新后旧'}</td><td class="num">${f(r.to, 0)}</td><td class="num">${f(r.tn, 0)}</td><td class="num">${f(r.lo, 1)}</td><td class="num">${f(r.ln, 1)}</td><td class="num">${f(r.so, 1)}</td><td class="num">${f(r.sn, 1)}</td><td class="num">${r.p.preference_new ?? '—'}</td><td class="num">${r.p.total_duration_s ? Math.floor(r.p.total_duration_s / 60) + '分' + (r.p.total_duration_s % 60) + '秒' : '—'}</td></tr>`).join('') || '<tr><td colspan="10" class="muted">还没有数据</td></tr>'}
        </tbody></table></div>`;
    $('#zip').onclick = async () => { await exportZip(); toast('已导出'); };
    $('#imp').onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      try {
        let txt;
        if (file.name.endsWith('.zip')) { txt = await readBackupFromZip(file); } else txt = await file.text();
        const b = JSON.parse(txt); if (b.type !== 'hmi_experiment_backup') throw 0;
        let ns = 0, nt = 0;
        for (const s of b.sessions) { if (!await DB.get('sessions', s.session_id)) { await DB.put('sessions', s); ns++; } }
        for (const t of b.trials) { if (!await DB.get('trials', t.trial_uid)) { await DB.put('trials', t); nt++; } }
        toast(`已合并：新增 ${ns} 条被试记录、${nt} 个试次`); this.render();
      } catch (_) { toast('不是本系统导出的备份文件'); }
    };
    $('#wipe').onclick = async () => {
      const v = await modal({ title: '清空全部实验数据？', body: '此操作不可恢复。请先导出备份。确认请输入「删除」。', input: { placeholder: '删除' }, ok: '清空', danger: true });
      if (v !== '删除') return; await DB.clear('sessions'); await DB.clear('trials'); await DB.del('kv', 'just_finished'); toast('已清空'); this.render();
    };
  },
};

async function readBackupFromZip(file) { // reads stored (uncompressed) zip written by makeZip
  const buf = new Uint8Array(await file.arrayBuffer()); const dv = new DataView(buf.buffer); let p = 0; const dec = new TextDecoder();
  while (p + 30 < buf.length && dv.getUint32(p, true) === 0x04034b50) {
    const size = dv.getUint32(p + 18, true), nl = dv.getUint16(p + 26, true), xl = dv.getUint16(p + 28, true);
    const name = dec.decode(buf.subarray(p + 30, p + 30 + nl)); const start = p + 30 + nl + xl;
    if (name === 'backup.json') return dec.decode(buf.subarray(start, start + size));
    p = start + size;
  }
  throw new Error('no backup');
}

/* ================= boot ================= */
(async function boot() {
  await DB.open();
  await loadConfig();
  Admin.render();
})();
