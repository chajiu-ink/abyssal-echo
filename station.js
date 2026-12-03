(() => {
  'use strict';

  const glyphs = {
    brand: '<path d="M2 11v2m4-6v10m4-15v20m4-17v14m4-11v8m4-6v4" stroke-width="2.3"/>',
    radar: '<circle cx="12" cy="12" r="9"/><path d="M12 12l7-7m-3 7a4 4 0 1 1-4-4"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
    volume: '<path d="M3 9h4l5-4v14l-5-4H3zM15 8.5a5 5 0 0 1 0 7M17.7 5.8a8.5 8.5 0 0 1 0 12.4"/>',
    mute: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9l5 6m0-6l-5 6"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9a2.5 2.5 0 1 1 4.1 1.9c-1.3.8-1.7 1.1-1.7 2.8m0 2.8v.1"/>',
    crosshair: '<circle cx="12" cy="12" r="6"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/>',
    wave: '<path d="M1 12h4l2-7 3 15 3-17 3 13 2-6 2 2h3"/>',
    depth: '<path d="M7 3v14m-3-3 3 3 3-3m2-10h7m-7 5h4m-4 5h7m-7 5h4"/>',
    collection: '<path d="M3 9v6m4-9v12m5-15v18m5-15v12m4-9v6"/>',
    archive: '<rect x="3" y="5" width="17" height="13" rx="2"/><path d="M6 21h14a3 3 0 0 0 3-3V9M6 12h2l1.5-3 2.3 6.3 1.7-4.4L15 12h2"/>',
    log: '<path d="M6 3h12a2 2 0 0 1 2 2v16H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 3v18m3-13h6m-6 4h4"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
    detail: '<path d="M6 18 18 6M7 6h11v11"/>',
    close: '<path d="m5 5 14 14M19 5 5 19"/>',
    play: '<path d="m8 5 11 7-11 7z" fill="currentColor" stroke="none"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="1" fill="currentColor" stroke="none"/>',
    retry: '<path d="M4 11a8 8 0 1 1 1.5 6M4 4v7h7"/>',
    target: '<path d="M3 9V4h5m8 0h5v5m0 7v5h-5M8 21H3v-5"/><circle cx="12" cy="12" r="3"/>'
  };
  const icon = (name) => '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">' + glyphs[name] + '</svg>';
  const $ = (selector) => document.querySelector(selector);
  document.querySelectorAll('[data-icon]').forEach(el => { el.outerHTML = icon(el.dataset.icon); });

  const specimens = [
    { id:'jelly', name:'灯笼水母', en:'LANTERN JELLY', depth:'840', scene:'drift', water:'海雪漂流带', tone:'三声上行钟音', note:'听到三枚由低到高的钟音时，寻找那顶发亮的小伞。它会在水中稍作停留。', entry:'它收拢伞缘，三声钟音依次亮起。' },
    { id:'ray', name:'幽翼蝠鲼', en:'PHANTOM RAY', depth:'1,240', scene:'rift', water:'青黛裂谷', tone:'柔和上扬的滑音', note:'它舒展双翼，从波纹之间滑过。瞄准最亮的那道翼影，后面的浅色轮廓是它游过的痕迹。', entry:'宽阔的双翼掠过峡谷，留下一道向上弯曲的滑音。' },
    { id:'whale', name:'远歌抹香鲸', en:'FARSONG WHALE', depth:'1,860', scene:'trench', water:'暮色海沟', tone:'绵长低频鲸歌', note:'鲸歌在岩壁间折返，形成几圈相似的回声。只有真正的声源会显出鲸的轮廓。', entry:'最后一圈回声散去，低沉的鲸歌留在水听器里。' }
  ];
  const audio = window.EchoAudio;
  let muted = false;
  try { muted = localStorage.getItem('hadal.sound') === 'off'; } catch {}
  let game, state, lastFocus, playbackTimer = 0, burstTime = -10000, burstStrength = 0;
  let disposeScore, returnToConsole = false;
  const screen = $('.viewport'), canvas = $('#ocean'), dialog = $('#dialog'), modalBody = $('#modal-body');
  const pad = (n, width = 2) => String(n).padStart(width,'0');
  const coarse = window.matchMedia('(pointer: coarse)');

  function setSound(value) {
    muted = value;
    audio.setMuted(muted);
    const toggle = $('#audio-toggle');
    toggle.innerHTML = icon(muted ? 'mute' : 'volume') + '<span>' + (muted ? '声音关闭' : '声音开启') + '</span>';
    toggle.setAttribute('aria-label', muted ? '开启声音' : '关闭声音');
    toggle.setAttribute('aria-pressed', String(!muted));
    try { localStorage.setItem('hadal.sound', muted ? 'off' : 'on'); } catch {}
  }
  setSound(muted);
  $('#audio-toggle').addEventListener('click', () => { setSound(!muted); audio.unlock(); });
  document.addEventListener('pointerdown', () => audio.unlock(), { capture:true, once:true });
  document.addEventListener('keydown', () => audio.unlock(), { capture:true, once:true });

  $('#cards').innerHTML = specimens.map((s, i) => '<button type="button" class="specimen" data-index="'+i+'"><div class="plate"><img src="assets/'+s.id+'.jpg" alt=""><span class="archive-code">AE–'+pad(i+1,3)+'</span><span class="capture"></span></div><div class="spec-desc"><div><strong>'+s.name+'</strong><small lang="en">'+s.en+'</small></div><span class="detail-arrow">'+icon('detail')+'</span></div></button>').join('');
  const cards = [...document.querySelectorAll('.specimen')];
  cards.forEach((card, index) => card.addEventListener('click', () => openSpecimen(index)));

  function display(next) {
    state = next;
    const {phase,found,session,message} = state;
    const playing = phase === 'search' || phase === 'echo';
    const captured = phase === 'found';
    const complete = phase === 'complete';
    const stage = captured || complete ? found-1 : found;
    const animal = specimens[Math.min(stage,2)];
    screen.dataset.mode = phase;
    screen.classList.toggle('playing',playing);
    $('#dive-id').textContent = pad(session,3);
    $('#collection-value').textContent = pad(found);
    $('#depth-value').textContent = animal.depth;
    const picture = playing ? animal.scene : captured ? animal.id : 'abyss';
    $('.seascape').style.backgroundImage = 'url("assets/'+picture+'.jpg")';
    $('#hero-en').textContent = complete ? 'DIVE COMPLETE' : captured ? 'SIGNAL '+pad(found)+'  /  RECORDED' : 'ABYSSAL ECHO';
    $('#hero-title').textContent = complete ? '回声已归档' : captured ? animal.name : '深海回声';
    $('#hero-desc').textContent = complete ? '三道声纹已收齐，把它们编成你的八拍深海合奏。' : captured ? animal.entry : '发射声呐，寻找藏在深海里的生命。';
    const button = $('#ping');
    const buttonText = complete ? '打开合奏台' : captured ? '继续下潜' : playing ? '再发脉冲' : '启动声呐';
    button.innerHTML = icon(complete ? 'play' : captured ? 'depth' : 'radar')+'<span id="ping-text">'+buttonText+'</span><kbd aria-hidden="true">SPACE</kbd>';
    const hint = coarse.matches && phase === 'echo' && stage === 0 ? '发现回波！轻触发光的水母，收录它的声纹。' : message;
    $('#field-hint').textContent = hint;
    $('.camera-name').textContent = playing ? animal.water+'  /  CH '+pad(stage+1) : 'CAM 01  /  HYDROPHONE';
    $('#announcer').textContent = message;
    cards.forEach((card,i) => {
      const collected = i < found;
      card.classList.toggle('collected',collected);
      card.querySelector('.capture').innerHTML = icon(collected ? 'check':'lock')+(collected ? '已采集':'待采集');
      card.setAttribute('aria-label',specimens[i].name+'，'+(collected ? '已采集，查看声纹档案':'待采集，查看追踪线索'));
    });
  }

  function cue(kind,index,pan) {
    if (kind === 'ping') {
      const frame = screen.getBoundingClientRect();
      if (frame.top < 0 || frame.top > innerHeight * .25) screen.scrollIntoView({block:'start',behavior:'instant'});
    }
    audio.cue(kind,index,pan);
    burstTime = performance.now();
    burstStrength = {ping:.95,echo:.65,miss:.35,found:1,complete:1.3}[kind] || .5;
  }
  game = window.SonarGame.create({canvas,onState:display,onCue:cue});
  display(game.getState());

  function trigger() {
    audio.unlock();
    if (state.phase === 'complete') openScore();
    else game.ping();
  }
  $('#ping').addEventListener('click',trigger);
  document.addEventListener('keydown',event => {
    if (dialog.open || event.altKey || event.metaKey || event.ctrlKey || event.defaultPrevented) return;
    if (event.code !== 'Space' || event.target.closest('button,a,input,textarea,select')) return;
    event.preventDefault();
    if (!event.repeat) trigger();
  });
  // The canvas consumes Space during exploration. At the ending it opens the voyage recording.
  canvas.addEventListener('keydown',event => {
    if (state.phase === 'complete' && (event.code === 'Space' || event.key === 'Enter')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      trigger();
    }
  },true);

  function setNav(target) {
    for (const id of ['console','archive']) {
      const link = $('#nav-'+id);
      link.classList.toggle('active',id===target);
      if (id === target) link.setAttribute('aria-current','location');
      else link.removeAttribute('aria-current');
    }
  }
  function updateNav() { setNav(location.hash === '#archive' ? 'archive':'console'); }
  window.addEventListener('hashchange',updateNav);
  updateNav();

  function stopPlayback() {
    clearTimeout(playbackTimer);
    playbackTimer = 0;
    audio.stop();
  }
  function openModal(html) {
    if (!dialog.open) lastFocus = document.activeElement;
    if (disposeScore) {disposeScore();disposeScore=null;}
    stopPlayback();
    game.setPaused(true);
    modalBody.innerHTML = html;
    const title = modalBody.querySelector('h2');
    if (title) { title.id='modal-title';dialog.setAttribute('aria-labelledby','modal-title'); }
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    dialog.querySelector('.close').focus({preventScroll:true});
  }
  function closeModal() { dialog.close(); }
  function backToConsole() {
    returnToConsole = true;
    lastFocus = $('#ping');
    closeModal();
  }
  dialog.querySelector('.close').addEventListener('click',closeModal);
  dialog.addEventListener('click',e => {
    if (e.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) closeModal();
  });
  dialog.addEventListener('close',() => {
    if (disposeScore) {disposeScore();disposeScore=null;}
    stopPlayback();
    game.setPaused(false);
    if (lastFocus?.isConnected) lastFocus.focus({preventScroll:true});
    if (returnToConsole) {
      returnToConsole=false;
      $('#console').scrollIntoView({block:'start',behavior:'instant'});
      setNav('console');
    }
  });

  function audioControl(button,start,label,idleLabel) {
    function restore() { playbackTimer=0;button.innerHTML=icon('play')+idleLabel;button.setAttribute('aria-pressed','false'); }
    button.addEventListener('click',() => {
      if (playbackTimer) {stopPlayback();restore();return;}
      if (muted) setSound(false);
      audio.unlock();
      const length = start();
      if (!length) {button.textContent='此设备无法播放声音';return;}
      button.innerHTML = icon('stop')+label;
      button.setAttribute('aria-pressed','true');
      burstTime = performance.now();burstStrength=1.1;
      playbackTimer = setTimeout(restore,length*1000);
    });
  }
  function openSpecimen(i) {
    const s=specimens[i], caught=state.found>i;
    const listenLabel=muted ? '开启声音并试听':'试听声纹';
    const action=caught ? '<button class="accent-btn" id="listen">'+icon('play')+listenLabel+'</button>' : '<button class="accent-btn" id="resume">'+icon('radar')+'返回探测台</button>';
    openModal('<img class="modal-img" src="assets/'+s.id+'.jpg" alt="'+s.name+'"><div class="modal-content"><div class="modal-kicker">AE–'+pad(i+1,3)+' &nbsp;/&nbsp; '+s.en+'</div><h2>'+s.name+'</h2><p>'+(caught?s.entry:s.note)+'</p><div class="data-grid"><div><small>探测水域</small><b>'+s.water+'</b></div><div><small>声纹特征</small><b>'+s.tone+'</b></div></div><p class="note">'+(caught?'本航次以 '+state.history[i].pings+' 次脉冲采集。':'在第 '+(i+1)+' 层水域采集后，可在这里回听声纹。')+'</p><div class="modal-actions">'+action+'</div></div>');
    if (caught) audioControl($('#listen'),()=>audio.sample(i),'停止试听','试听声纹');
    else $('#resume').onclick=backToConsole;
  }

  function openScore() {
    openModal('<div class="modal-content"><div class="modal-kicker">ECHO SEQUENCER &nbsp;/&nbsp; 08</div><h2>回声合奏台</h2><p>点亮格子，为三种生命各写一行节奏。每走一拍，同列亮起的声纹会一起响。</p><div id="score"></div><button class="score-back" id="score-log">查看航行日志</button></div>');
    disposeScore=window.EchoSequencer.mount($('#score'),{
      strike:audio.strike,stopAudio:audio.stop,isMuted:()=>muted,
      unlock:()=>{if(muted)setSound(false);audio.unlock();}
    });
    $('#score-log').onclick=openJournal;
  }

  function openJournal() {
    const finished=state.phase==='complete';
    const rows = state.history.map((item,i)=>'<li class="log-row"><span class="log-number">'+pad(i+1)+'</span><div><strong>'+specimens[i].name+'</strong><span>'+specimens[i].water+' · '+specimens[i].depth+' m</span></div><span class="log-result">'+item.pings+' 次脉冲</span></li>').join('');
    const description=finished?'从第一道钟音到最后一声鲸歌，这片海留下了三种回应。':state.found?'每收录一道声纹，就为本次潜航留下一条记录。':'发出第一束声呐，找到的生命会记在这里。';
    const soundLabel=muted?'开启声音并回听合奏':'回听深海合奏';
    openModal('<div class="modal-content"><div class="modal-kicker">DIVE LOG &nbsp;/&nbsp; '+pad(state.session,3)+'</div><h2>航行日志</h2><p>'+description+'</p><div class="data-grid"><div><small>采集声纹</small><b>'+state.found+' / 3</b></div><div><small>发射脉冲</small><b>'+state.pings+' 次</b></div></div>'+(rows?'<ul class="log-list">'+rows+'</ul>':'')+'<div class="modal-actions">'+(finished?'<button class="accent-btn" id="mix">'+icon('play')+soundLabel+'</button><button class="secondary-btn" id="new-dive">'+icon('retry')+'再次下潜</button>':'<button class="secondary-btn" id="back-to-dive">返回探测台</button>')+'</div></div>');
    if (finished) {
      audioControl($('#mix'),()=>audio.replay([0,1,2]),'停止合奏','回听深海合奏');
      $('#new-dive').onclick=()=>{game.reset();backToConsole();};
    } else $('#back-to-dive').onclick=backToConsole;
  }
  $('#journal').addEventListener('click',()=>openJournal());
  $('#help').addEventListener('click',()=>{
    openModal('<div class="modal-content"><div class="modal-kicker">OPERATOR GUIDE</div><h2>操作指南</h2><ul class="guide-list"><li>'+icon('radar')+'<div><strong>发射一束声呐</strong><span>点「启动声呐」或按空格，观察声波扫过海水。</span></div></li><li>'+icon('target')+'<div><strong>点中回应的生物</strong><span>轻触发光的生物轮廓，或用方向键移动准星、按回车定位。错过回波可以再发一次。</span></div></li><li>'+icon('collection')+'<div><strong>收齐深海合奏</strong><span>依次下潜三层，在档案里回听声纹。航行日志会记下你用了几次脉冲。</span></div></li></ul><p class="note">声纹由合成器演绎。关闭声音也能凭波纹完成采集。</p><div class="modal-actions"><button class="accent-btn" id="got-it">回到探测台</button></div></div>');
    $('#got-it').onclick=closeModal;
  });

  // Bar heights trace the hydrophone's idle noise and the transient response of a sonar return.
  const wave=$('#waveform'), ctx=wave.getContext('2d');
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  let width=0,height=0,ratio=1,lastFrame=-1000;
  function sizeWave() {
    const r=wave.getBoundingClientRect();
    width=r.width;height=r.height;ratio=Math.min(2,window.devicePixelRatio||1);
    wave.width=Math.round(width*ratio);wave.height=Math.round(height*ratio);
  }
  if (window.ResizeObserver) new ResizeObserver(sizeWave).observe(wave);
  else window.addEventListener('resize',sizeWave);
  sizeWave();
  function drawWave(t) {
    requestAnimationFrame(drawWave);
    if (!ctx||document.hidden||t-lastFrame<(reduced.matches?180:48)||!width) return;
    lastFrame=t;
    const time=reduced.matches?0:t/1000, response=burstStrength*Math.exp(-Math.max(0,t-burstTime)/900);
    ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,width,height);
    const mid=height/2, n=Math.max(6,Math.floor(width/3.3));
    ctx.strokeStyle='#4a7c813d';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,mid);ctx.lineTo(width,mid);ctx.stroke();
    for (let i=0;i<n;i++) {
      const x=i/n, group=Math.pow(Math.abs(Math.sin(x*11.8+time*.26)*Math.cos(x*5.2-time*.21)),1.4);
      const rhythm=Math.abs(Math.sin(i*12.32+time*2.1)*.68+Math.cos(i*2.62-time*2.7)*.32);
      const a=Math.min(mid-1,1+mid*(.12+group*.62+response*.8)*(.25+.75*rhythm));
      ctx.fillStyle=response>.48?'#a4e4d4':'#6bb8af';
      ctx.fillRect(i*width/n,mid-a,Math.min(1.6,width/n*.58),a*2);
    }
  }
  requestAnimationFrame(drawWave);
})();
