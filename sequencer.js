(() => {
  'use strict';

  const names = ['水母','蝠鲼','鲸歌'];
  const demo = [0b01010001,0b10000100,0b00010001];
  const key = 'hadal.score.v1';

  function mount(root,{strike,unlock,stopAudio,isMuted}) {
    let tracks = [...demo], bpm = 92;
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (saved && Array.isArray(saved.tracks) && saved.tracks.length===3 &&
          saved.tracks.every(n=>Number.isInteger(n)&&n>=0&&n<256) &&
          Number.isInteger(saved.bpm) && saved.bpm>=60 && saved.bpm<=144) {
        tracks = saved.tracks;
        bpm = saved.bpm;
      }
    } catch {}
    let timer, playing=false, step=-1, nextBeat=0;
    const listener = new AbortController();
    function save() {
      try { localStorage.setItem(key,JSON.stringify({tracks,bpm})); } catch {}
    }
    const beats = Array.from({length:8},(_,i)=>i);
    const ticks = beats.map(i=>'<span data-col="'+i+'">'+(i+1)+'</span>').join('');
    const rows = names.map((name,row)=>{
      const cells = beats.map(i=>'<button type="button" class="note-cell" data-row="'+row+'" data-col="'+i+'" aria-label="'+name+'，第 '+(i+1)+' 拍"></button>').join('');
      return '<div class="score-row track-'+row+'"><button type="button" class="voice" data-voice="'+row+'" aria-label="试听'+name+'">'+name+'</button>'+cells+'</div>';
    }).join('');
    root.innerHTML='<div class="score-grid"><div class="score-row beat-numbers"><span>拍位</span>'+ticks+'</div>'+rows+'</div>'+
      '<label class="tempo">速度<input type="range" aria-label="合奏速度" min="60" max="144" value="'+bpm+'"><output>'+bpm+' BPM</output></label>'+
      '<div class="score-actions"><button type="button" class="accent-btn loop-toggle" aria-pressed="false"></button><button type="button" class="secondary-btn example">恢复示例</button></div>';
    const cells = [...root.querySelectorAll('.note-cell')];
    const columns = [...root.querySelectorAll('[data-col]')];
    const toggle = root.querySelector('.loop-toggle');
    function sync() {
      for (const cell of cells) {
        const active=Boolean(tracks[Number(cell.dataset.row)] & (1 << Number(cell.dataset.col)));
        cell.setAttribute('aria-pressed',String(active));
      }
      toggle.textContent = playing ? '停止循环' : isMuted() ? '开启声音并循环' : '循环播放';
      toggle.setAttribute('aria-pressed',String(playing));
    }
    function highlight() { for(const el of columns) el.classList.toggle('current',Number(el.dataset.col)===step); }
    function stop() {
      clearTimeout(timer);
      playing=false;
      step=-1;
      stopAudio();
      highlight();
      sync();
    }
    function tick() {
      if (!playing) return;
      step = (step+1)%8;
      for (let t=0;t<3;t++) if(tracks[t] & (1<<step)) strike(t,step);
      highlight();
      const duration = 60000/bpm;
      nextBeat = Math.max(nextBeat+duration,performance.now()+duration*.5);
      timer = setTimeout(tick,Math.max(1,nextBeat-performance.now()));
    }
    toggle.onclick=()=>{
      if(playing) { stop(); return; }
      unlock();
      stopAudio();
      playing=true;
      step=-1;
      nextBeat=performance.now();
      sync();
      tick();
    };
    root.querySelector('.score-grid').addEventListener('click',e=>{
      const voice=e.target.closest('[data-voice]');
      if(voice) { unlock(); strike(Number(voice.dataset.voice),Math.max(0,step)); sync();return; }
      const cell=e.target.closest('.note-cell');
      if(!cell) return;
      const row=Number(cell.dataset.row), col=Number(cell.dataset.col);
      tracks[row]^=1<<col;
      if(!playing&&!isMuted()&&(tracks[row] & (1<<col))) { unlock();strike(row,col); }
      sync(); save();
    });
    root.querySelector('.score-grid').addEventListener('keydown',e=>{
      const cell=e.target.closest('.note-cell');
      if(!cell||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      const row=(Number(cell.dataset.row)+Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp')+3)%3;
      const col=(Number(cell.dataset.col)+Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft')+8)%8;
      cells[row*8+col].focus();
    });
    root.querySelector('input').oninput=e=>{
      bpm=Number(e.target.value);
      root.querySelector('output').textContent=bpm+' BPM';
      save();
    };
    root.querySelector('.example').onclick=()=>{tracks=[...demo];sync();save();};
    document.addEventListener('visibilitychange',()=>{if(document.hidden) stop();},{signal:listener.signal});
    sync();
    return ()=>{listener.abort();stop();};
  }
  window.EchoSequencer={mount};
})();
