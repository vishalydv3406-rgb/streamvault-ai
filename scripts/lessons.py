"""Generate the narrated Linux demo from the original checked-in captions."""
from pathlib import Path
import math, subprocess, tempfile, textwrap
from PIL import Image, ImageDraw, ImageFont

def font(n):
    return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', n)

def run(*args):
    subprocess.run(args, check=True)

for idx, vtt in enumerate(sorted(Path('example').glob('*.vtt'))):
    lines = [x for x in vtt.read_text(encoding='utf-8-sig').splitlines() if x and x!='WEBVTT' and '-->' not in x]
    assert len(lines)==3
    with tempfile.TemporaryDirectory() as tmp:
        d = Path(tmp)
        for j,line in enumerate(lines):
            img=Image.new('RGB',(1920,1080),'#0b1026')
            draw=ImageDraw.Draw(img)
            for n in range(150):
                rgb=[(230,90+n,80),(10,100+n,205),(102+n,90,248)][idx]
                draw.line([(x,820+int(120*math.sin(x/230+n/62+j)+n*.9+150*math.cos(x/590))) for x in range(0,1924,3)],fill=rgb,width=2)
            draw.text((100,90),'STREAMVAULT    /    LESSON 0'+str(idx+1),font=font(38),fill='#c8c2ff')
            draw.text((96,170),vtt.stem,font=font(120),fill='white')
            draw.multiline_text((100,390),textwrap.fill(line,width=60),font=font(48),spacing=16,fill='#e2e8ff')
            img.save(d/'frame.png')
            run('espeak','-s','148','-w',d/'voice.wav',line)
            run('ffmpeg','-loglevel','error','-loop','1','-framerate','24','-i',d/'frame.png','-i',d/'voice.wav','-af','apad','-t','12','-c:v','libx264','-threads','2','-preset','veryfast','-pix_fmt','yuv420p','-c:a','aac',d/f'{j}.mp4')
        (d/'list.txt').write_text('file 0.mp4\nfile 1.mp4\nfile 2.mp4\n')
        run('ffmpeg','-loglevel','error','-y','-f','concat','-i',d/'list.txt','-c','copy',vtt.with_suffix('.mp4'))

