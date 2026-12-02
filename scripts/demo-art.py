"""Original abstract artwork for local fictional portfolios."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
i,v,dest=int(sys.argv[1]),int(sys.argv[2]),Path(sys.argv[3])
pal=[("#282139","#c9b8ff","#faf2e7"),("#153d39","#b9e0ca","#f9e6c6"),("#15314c","#c3dff7","#f0bf91"),("#6b304a","#f6c6d5","#fff0d9"),("#25283a","#d6db9c","#e5e9f4")]
dark,accent,paper=pal[(i+v)%5]
im=Image.new("RGB",(960,640),paper);draw=ImageDraw.Draw(im)
font=lambda size: ImageFont.load_default(size=size)
draw.rounded_rectangle((24,24,936,616),radius=28,fill=dark)
draw.text((58,54),"VIEWLY / DEMO",font=font(22),fill=accent)
draw.text((900,54),f"{i+1:02d}.{v+1}",font=font(20),fill=accent,anchor="ra")
mode=(i+v)%5
if mode==0:
    draw.rounded_rectangle((430,122,870,510),radius=40,fill=accent)
    for n in range(5): draw.ellipse((465+n*22,150+n*22,835-n*22,480-n*22),outline=dark,width=4)
elif mode==1:
    for n in range(3):
        x=438+n*138
        draw.rounded_rectangle((x,160-n*20,x+125,490+n*10),radius=18,fill=accent if n%2==0 else paper)
        for k in range(3): draw.line((x+15,220+k*30,x+103,220+k*30),fill=dark,width=4)
elif mode==2:
    draw.rounded_rectangle((414,135,880,505),radius=22,fill=paper)
    draw.rectangle((436,160,858,203),fill=accent)
    for n in range(6): draw.rounded_rectangle((440+n*69,470-(n*31+50),483+n*69,470),radius=8,fill=dark)
elif mode==3:
    for n in range(6):
        x=450+(n%3)*137;y=144+(n//3)*179
        draw.rounded_rectangle((x,y,x+118,y+150),radius=15,fill=accent if n%2 else paper)
        draw.ellipse((x+20,y+20,x+98,y+98),outline=dark,width=5)
else:
    for n in range(11):
        x=432+n*40;y=330+int(95*((n%4)-1.5)/1.5)
        draw.rounded_rectangle((x,min(330,y),x+23,max(330,y)+25),radius=9,fill=accent)
titles=["FORM","IDENTITY","DIGITAL","AUTOMATE","LIGHT","MOTION","WORDS","GROWTH","OBJECT","VOICE","LEARN","DATA","SPACE","STYLE","ORGANIZE"]
draw.text((58,190),titles[i%15],font=font(52),fill=paper)
draw.text((58,268),"Concept study",font=font(28),fill=accent)
draw.text((58,308),"Fictional portfolio",font=font(23),fill=paper)
draw.line((58,548,902,548),fill=accent,width=2)
draw.text((58,567),"ORIGINAL DEMO GRAPHIC / NOT A CLIENT PROJECT",font=font(17),fill=paper)
dest.parent.mkdir(parents=True,exist_ok=True)
im.save(dest,format="JPEG",quality=88,optimize=True)
