"""Chromium smoke test. Test fixtures are injected into a local page response only."""
import os, sys, asyncio, json
from pathlib import Path
from playwright.async_api import async_playwright
from PIL import Image, ImageDraw
from io import BytesIO
async def main():
 async with async_playwright() as pw:
  browser=await pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox','--disable-dev-shm-usage'])
  errors=[]
  async def check(name,color):
   page=await browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,record_video_dir='/tmp/iai-scenes',record_video_size={'width':390,'height':844})
   page.on('pageerror',lambda e: errors.append(str(e)))
   async def fixture(route):
    html=Path('index.html').read_text()
    hook="""window.checkDuel=async()=>{
     endOpening(); startMatch('2p');const pause=ms=>new Promise(r=>setTimeout(r,ms));
     for(let i=0;i<3;i++){T.clear();G.phase='ready';G.signalAt=performance.now()-90;G.p1Rt=null;G.p2Rt=null;
      $('p1SlashBtn').dispatchEvent(new PointerEvent('pointerdown'));if(G.phase!=='grace')throw Error('grace');
      await pause(i===0?1650:28);$('p2SlashBtn').dispatchEvent(new PointerEvent('pointerdown'));
      if(G.p1!==i+1||G.p2!==0||G.last.p2Rt<G.last.p1Rt)throw Error('round');
     }
     if(G.phase!=='finished')throw Error('third point');T.clear();goTitle();};
    window.testScene=(fighter,armor)=>{T.clear();endOpening(); $('opening').style.display='none';$('titleScreen').classList.remove('active');G.mode='2p';G.profile={fighter,armor,username:'Test'};G.phase='finished';G.p1=3;G.p2=1;G.p1Times=[210];G.celebrating=true;G.resultRecorded=false;G.last={winner:'p1',p1Rt:210,p2Rt:330};G.winnerName=profileName(G.profile);startVictoryDance('p1');};window.checkWardrobe=async()=>{
      const before=JSON.stringify(S);openWardrobe();
      for(const fighter of fighterIds){for(const armor of colorIds){
        $('wardrobeCharacter').value=fighter;$('wardrobeColor').value=armor;previewWardrobe();
        await Promise.resolve();await $('wardrobeImage').decode();if(!$('wardrobeImage').src.endsWith('/'+fighter+'/'+armor+'-0.webp'))throw Error('preview');
      }}
      $('wardrobeSave').dispatchEvent(new Event('click'));if(JSON.stringify(S)!==before||!$('wardrobeSave').disabled)throw Error('locked save');
      if($('languageSelect').options.length!==12)throw Error('language menu');
      closeModal('wardrobeModal');};window.testLimits=()=>[cpuAllowed('easy'),cpuAllowed('normal'),cpuAllowed('master'),fmtTime(Infinity),equippedProfile(),Object.keys(danceTitles).length];"""
    await route.fulfill(body=html.replace('  const DANCE_MS=',hook+'  const DANCE_MS='),content_type='text/html')
   async def asset(route):
    path=Path('assets')/route.request.url.split('/assets/',1)[1]
    await route.fulfill(path=str(path))
   await page.route('**/assets/**',asset)
   await page.route('**/index.html',fixture)
   await page.goto('http://127.0.0.1:8186/index.html')
   limits=await page.evaluate('testLimits()');assert limits[:3]==[True,False,False] and 'Infinity' not in limits[3] and limits[4:]==[None,12]
   if name=='samurai':
    await page.evaluate('checkWardrobe()');await page.evaluate('checkDuel()')
   await page.evaluate('([f,c])=>testScene(f,c)',[name,color])
   await page.evaluate('''()=>{window.gaps=[];let last=performance.now();function tick(t){if(t>last)gaps.push(t-last);last=t;if(document.querySelector('#victoryDance.show'))requestAnimationFrame(tick)}requestAnimationFrame(tick)}''')
   frames=[]
   for i in range(6):
    await page.wait_for_function("i=>{let a=document.querySelector('#danceSprite');return a.src.endsWith('-'+i+'.webp')&&a.complete&&a.naturalWidth>0}",arg=i,timeout=6500)
    if i==0:await page.wait_for_timeout(360)
    frames.append(Image.open(BytesIO(await page.screenshot())).convert('RGB').resize((195,422)))
   if name!='samurai':await page.locator('#danceSkip').click()
   await page.locator('#victoryOverlay.show').wait_for(timeout=7000)
   await page.evaluate("document.querySelector('#danceSkip').click()")
   assert await page.evaluate("JSON.parse(localStorage.getItem('setsuna_stats_v1')).matches")==1
   sheet=Image.new('RGB',(195*6,422))
   for i,im in enumerate(frames):sheet.paste(im,(195*i,0))
   sheet.save('handoff/'+name+'.jpg',quality=90)
   gaps=sorted(await page.evaluate('window.gaps'));print(name,'p95 frame interval (ms)',round(gaps[int(len(gaps)*.95)],1),flush=True)
   video=page.video
   await page.close()
   await video.save_as('handoff/'+name+'.webm')
  for n,c in zip(['samurai','ninja','kunoichi','warlord','lord','jester'],['blue','black','red','green','purple','gold']):await check(n,c)
  assert not errors, errors
  print('6 scenes, 36 rendered poses, auto/skip, result idempotence, free CPU, entitlement, Infinity and language count passed')
  await browser.close()
asyncio.run(main())
