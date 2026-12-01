#!/usr/bin/env python3
"""Generate the six Japanese victory WAV files using a locally running official VOICEVOX Engine.
No remote upload, API key, or fallback model. Run from project root after checking the
individual character terms: python tools/generate-voicevox.py --terms-reviewed
"""
import argparse, base64, hashlib, io, json, math, re, tempfile, urllib.request, urllib.parse, wave
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
ENGINE='http://127.0.0.1:50021'
# Voice choices and styles are candidates: the generated output must be auditioned before release.
# (character name, preferred style, exact Japanese victory line, speed, pitch, intonation)
VOICES={
 'samurai':('玄野武宏','ツンツン','我が剣、見切った！',1.03,-.02,1.25),
 'ninja':('雀松朱司','ノーマル','任務、完了。',.98,-.04,1.10),
 'kunoichi':('四国めたん','ノーマル','華麗に、決まりました！',1.08,.02,1.30),
 'warlord':('剣崎雌雄','ノーマル','我が勝利だ！',.94,-.05,1.35),
 'lord':('麒ヶ島宗麟','ノーマル','見事じゃ。',.92,-.02,1.20),
 'jester':('白上虎太郎','わーい','わっはっは！ わしの勝ちじゃ！',1.12,.04,1.40),
}

def request(path, params=None, data=None, post=False):
    url=ENGINE+path+('?' + urllib.parse.urlencode(params) if params else '')
    req=urllib.request.Request(url,data=(json.dumps(data,ensure_ascii=False).encode() if data is not None else b'' if post else None),headers={'Content-Type':'application/json'},method='POST' if post else 'GET')
    with urllib.request.urlopen(req,timeout=120) as r: return r.read()

def check_wav(blob):
    with wave.open(io.BytesIO(blob),'rb') as w:
        assert w.getnchannels()==1 and w.getsampwidth()==2 and w.getframerate()==24000, 'Unexpected WAV format'
        duration=w.getnframes()/w.getframerate(); frames=w.readframes(w.getnframes())
    import array
    samples=array.array('h',frames)
    import sys
    if sys.byteorder!='little':samples.byteswap()
    peak=max(abs(x) for x in samples); rms=math.sqrt(sum(x*x for x in samples)/len(samples))
    if not .9<duration<4.8 or peak<2000 or rms<100 or peak>=32767:raise ValueError(f'Audio validation failed: {duration=}, {peak=}, {rms=}')
    return duration,peak,rms

def main():
    p=argparse.ArgumentParser();p.add_argument('--terms-reviewed',action='store_true',help='Confirm individual character commercial-game terms have been reviewed');a=p.parse_args()
    if not a.terms_reviewed:p.error('Review each character’s current usage terms before generating. See handoff/VOICEVOX.md.')
    version=json.loads(request('/version')); speakers=json.loads(request('/speakers')); print('VOICEVOX engine',version)
    generated={}; manifest={}
    for fighter,(name,preferred,line,speed,pitch,intonation) in VOICES.items():
        speaker=next((x for x in speakers if x['name']==name),None)
        if speaker is None:raise RuntimeError('Missing official voice: '+name)
        style=next((x for x in speaker['styles'] if x['name']==preferred and x.get('type','talk')=='talk'),None)
        if style is None:raise RuntimeError(f'Missing requested style {name}/{preferred}; choose a supported style explicitly, do not silently substitute.')
        sid=style['id']; q=json.loads(request('/audio_query',{'text':line,'speaker':sid},post=True))
        q.update(speedScale=speed,pitchScale=pitch,intonationScale=intonation,volumeScale=.85,prePhonemeLength=.07,postPhonemeLength=.12,outputSamplingRate=24000,outputStereo=False)
        blob=request('/synthesis',{'speaker':sid},q,post=True); duration,peak,rms=check_wav(blob)
        generated[fighter]=blob;manifest[fighter]={'speaker':name,'style':preferred,'style_id':sid,'line':line,'query':q,'duration':duration,'peak':peak,'rms':rms,'sha256':hashlib.sha256(blob).hexdigest()};print(fighter,name,preferred,round(duration,2),'s')
    # All six must be present and validated before changing any existing file.
    assert len(generated)==6 and len({m['sha256'] for m in manifest.values()})==6
    dest=ROOT/'assets/voices/ja'; html=ROOT/'index.html'; src=html.read_text()
    credit=' / '.join('VOICEVOX:'+v[0] for v in VOICES.values())
    node='<div id="voicevoxCredits" class="note" style="margin-top:10px;overflow-wrap:anywhere">'+credit+'</div>'
    src=re.sub(r'<div id="voicevoxCredits"[^>]*>.*?</div>','',src,count=1,flags=re.S)
    marker='<div class="group-t" data-i18n="gSound">サウンド</div>'
    assert src.count(marker)==1; src=src.replace(marker,marker+node)
    # Stage all writes before replacing; preserve original WAVs in caller's backup ZIP.
    with tempfile.TemporaryDirectory(dir=ROOT) as td:
        stage=Path(td)
        for k,b in generated.items():(stage/(k+'.wav')).write_bytes(b)
        (stage/'local-files.js').write_text('window.iaiLocalVoices = '+json.dumps({k:base64.b64encode(b).decode() for k,b in generated.items()})+';\n')
        (stage/'voicevox-manifest.json').write_text(json.dumps({'engine':'VOICEVOX','version':version,'credits':credit,'voices':manifest,'release_audio_review':'pending'},ensure_ascii=False,indent=2))
        (stage/'index.html').write_text(src)
        for f in stage.iterdir():f.replace(html if f.name=='index.html' else dest/f.name)
    print('Generated six genuine VOICEVOX clips and updated embedded voice bank and visible credits. Audition on device before release.')
if __name__=='__main__':main()
