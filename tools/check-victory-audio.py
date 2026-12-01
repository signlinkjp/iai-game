"""Exercise the production page with real audio decoding and Web Audio playback.
Run from the source root: python tools/check-victory-audio.py [chromium|webkit]
CHROMIUM may point at an installed Chromium binary. Requires Playwright.
"""
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import sys
import threading
from playwright.sync_api import sync_playwright

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

hook = """
  window.checkAudio = {
    cue() { T.clear(); cue(); },
    voice() { return Voice1.active?.buffer?.duration || 0; },
    async decoded() {
      return Promise.all(fighterIds.map(async id => {
        const b=await Voice1.load(id);
        const samples=b.getChannelData(0);
        return [id, b.duration, samples.some(s=>Math.abs(s)>.15)];
      }));
    },
    goTitle, startMatch, startRound, startVictoryDance, finishVictoryDance,
    pose(fighter) { G.profile={fighter,armor:'blue',username:''};renderPlayerSprite(); },
    seed(fighter) {
      T.clear(); G.phase='finished';G.p1=3;G.p2=0;G.mode='2p';
      G.celebrating=true;G.resultRecorded=false;G.last={winner:'p1',p1Rt:120,p2Rt:220};
      G.profile={fighter,armor:'blue',username:''};G.winnerName=profileName(G.profile);
      startVictoryDance('p1');
    },
    async lateSkip() {
      let release;const old=Voice1.clips.get('samurai');
      Voice1.clips.set('samurai',new Promise(r=>release=r));
      this.seed('samurai');finishVictoryDance();
      release(await old);Voice1.clips.set('samurai',old);
    },
    scene() { return lastScene; },
    gate() { return [cpuAllowed('easy'),cpuAllowed('normal'),cpuAllowed('master')]; },
    ctx() { return Audio1.ctx.state; }
  };
  // Count only long decoded clips. Oscillators, the noise buffer and activation clicks are shorter.
  window.voiceStarts = 0;
  const originalStart=AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start=function(...args){
    if(this.buffer?.duration>.9) {
      window.voiceStarts++;
      window.voiceMeter=Audio1.ctx.createAnalyser();
      this.connect(window.voiceMeter);
      window.voiceMeter.fftSize=2048;
    }
    return originalStart.apply(this,args);
  };
  window.voiceLevel=()=>{
    if(!window.voiceMeter)return 0;
    const a=new Float32Array(window.voiceMeter.fftSize);
    window.voiceMeter.getFloatTimeDomainData(a);
    return Math.max(...a.map(Math.abs));
  };
"""

def run(browser_name):
    root=Path.cwd()
    page_html=(root/'index.html').read_text()
    http=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(QuietHandler,directory=str(root)))
    threading.Thread(target=http.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{http.server_port}/'
    errors=[]
    with sync_playwright() as pw:
        options={}
        if browser_name=='chromium' and os.getenv('CHROMIUM'):
            options['executable_path']=os.environ['CHROMIUM']
        browser=getattr(pw,browser_name).launch(**options)
        page=browser.new_page(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.route(url,lambda r:r.fulfill(body=page_html.replace('  // デバッグ用',hook+'  // デバッグ用',1),content_type='text/html'))
        page.goto(url)
        page.locator('#startLocal2pBtn').click()
        clips=page.evaluate('checkAudio.decoded()')
        assert len(clips)==6 and all(.9<seconds<3 and audible for _,seconds,audible in clips),clips
        assert page.evaluate('checkAudio.gate()')==[True,False,False]
        # Win three actual rounds from the right. Only skip the randomized wait for the cue.
        for i in range(3):
            page.wait_for_function("__iaido.G.phase==='waiting'")
            page.evaluate('checkAudio.cue()')
            page.locator('#p2SlashBtn').tap()
            page.wait_for_timeout(70)
            page.locator('#p1SlashBtn').tap()
            assert page.evaluate('__iaido.G.p2')==i+1
        page.wait_for_function("checkAudio.voice()>0 && voiceStarts===1")
        page.wait_for_function('voiceLevel()>.02')
        assert '/samurai/red-' in page.locator('#danceSprite').get_attribute('src')
        page.evaluate("checkAudio.startVictoryDance('p2')")
        assert page.evaluate('voiceStarts')==1
        page.locator('#danceSkip').tap()
        page.wait_for_function('checkAudio.voice()===0 && voiceLevel()<.002')
        page.wait_for_timeout(450)
        assert page.evaluate('voiceStarts')==1
        assert page.evaluate("JSON.parse(localStorage.setsuna_stats_v1).matches")==1
        page.locator('#vicVoiceBtn').tap()
        page.wait_for_function('voiceStarts===2 && voiceLevel()>.02')
        page.locator('#vicHomeBtn').tap()
        page.wait_for_function('checkAudio.voice()===0')
        # Prove that repeated matches rotate scenes, while new rounds keep the same one.
        seen=page.evaluate("""()=>{
          const result=[];for(let i=0;i<60;i++){checkAudio.startMatch('2p');
          const scene=checkAudio.scene();checkAudio.startRound();
          if(checkAudio.scene()!==scene)throw Error('round scene changed');
          result.push(scene);}return result;}""")
        assert len(set(seen))==4 and all(a!=b for a,b in zip(seen,seen[1:]))
        for scene in set(seen):
            assert page.evaluate("async src=>{const i=new Image();i.src=src;await i.decode();return i.naturalWidth>300;}",scene)
        # Check every costume family, both sides' orientation and centered final composition.
        for fighter,_,_ in clips:
            facing=page.evaluate("""f=>{checkAudio.pose(f);return ['samuraiLeft','samuraiRight'].map(id=>{
              const e=document.getElementById(id);return +getComputedStyle(e).getPropertyValue('--battle-facing');
            })}""",fighter)
            assert facing==([-1,-1] if fighter in ('lord','ninja','jester','warlord') else [1,-1]),(fighter,facing)
        page.evaluate("checkAudio.goTitle()")
        page.locator('#wardrobeBtn').click()
        langs=page.locator('#languageSelect option').evaluate_all('(xs)=>xs.map(x=>x.value)')
        assert len(langs)==12
        for i,lang in enumerate(langs):
            fighter,duration,_=clips[i%6]
            page.evaluate("""lang=>{const s=document.querySelector('#languageSelect');s.value=lang;
              s.dispatchEvent(new Event('change'));}""",lang)
            page.select_option('#wardrobeCharacter',fighter)
            starts=page.evaluate('voiceStarts')
            page.locator('#voiceTestBtn').tap()
            page.wait_for_function("n=>voiceStarts===n+1",arg=starts)
            assert abs(page.evaluate('checkAudio.voice()')-duration)<.005
            assert page.locator('#wardrobeVoiceStatus').text_content().startswith('🔊')
        page.locator('#wardrobeModal [data-close]').first.tap()
        assert page.evaluate('checkAudio.voice()')==0
        page.evaluate("checkAudio.startMatch('2p')")
        for fighter,duration,_ in clips:
            before=page.evaluate('voiceStarts')
            page.evaluate("f=>checkAudio.seed(f)",fighter)
            page.wait_for_function('n=>voiceStarts===n+1',arg=before)
            assert abs(page.evaluate('checkAudio.voice()')-duration)<.005
            assert page.locator('#victoryDance').get_attribute('data-fighter')==fighter
            page.wait_for_function('voiceLevel()>.015')
            page.evaluate('checkAudio.finishVictoryDance()')
            assert page.evaluate('checkAudio.voice()')==0
        before=page.evaluate('voiceStarts')
        page.evaluate('checkAudio.lateSkip()')
        page.wait_for_timeout(700)
        assert page.evaluate('voiceStarts')==before
        page.evaluate("""()=>{__iaido.S.se=false;checkAudio.seed('ninja')}""")
        page.wait_for_timeout(250)
        assert page.evaluate('voiceStarts')==before
        page.evaluate("""()=>{checkAudio.finishVictoryDance();__iaido.S.se=true;checkAudio.seed('lord')}""")
        page.wait_for_function('checkAudio.voice()>0')
        page.evaluate("dispatchEvent(new Event('pagehide'))")
        assert page.evaluate('checkAudio.voice()')==0
        page.wait_for_timeout(120)
        assert page.evaluate('voiceStarts')==before+1
        # Verify the separate preview also plays from its own normal entry point.
        page.goto(url+'final-preview/index.html')
        page.locator('#wardrobeBtn').click();page.select_option('#wardrobeCharacter','kunoichi')
        page.locator('#voiceTestBtn').tap()
        page.wait_for_function("document.querySelector('#wardrobeVoiceStatus').textContent.includes('華麗')")
        assert page.locator('#trialNotice').is_visible()
        # Directly opening an extracted source also loads the same six WAV bytes.
        page.goto((root/'index.html').resolve().as_uri())
        page.locator('#wardrobeBtn').click()
        page.select_option('#wardrobeCharacter','lord')
        page.locator('#voiceTestBtn').tap()
        page.wait_for_function("document.querySelector('#wardrobeVoiceStatus').textContent.includes('見事')")
        assert not page.locator('#trialNotice').is_visible()
        assert not errors,errors
        print(browser_name,browser.version,'PASS: 6 actual clips, audible signal, 12 languages, 3-point P2 win, cancel/replay, no late/duplicate voice, SE off, 4 scenes, six stances and trial entry.',flush=True)
        browser.close()
    http.shutdown()

if __name__=='__main__':
    run(sys.argv[1] if len(sys.argv)>1 else 'chromium')
