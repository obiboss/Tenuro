import sys
from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor, Color
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.pagesizes import A4
from PIL import Image,ImageDraw,ImageFont
import pymupdf as fitz
r=Path(__file__).resolve().parents[2]
out=r/'public/downloads';out.mkdir(parents=True,exist_ok=True)
art=r/'artifacts/receipt-generator-review';art.mkdir(parents=True,exist_ok=True)
font=r'C:\Windows\Fonts\segoeui.ttf';bold=r'C:\Windows\Fonts\segoeuib.ttf'
pdfmetrics.registerFont(TTFont('Bopa',font));pdfmetrics.registerFont(TTFont('BopaBold',bold))
ink='#16243B';blue='#1B4FD8';muted='#657389';line='#DCE2EA'
for kind in ['sample','template']:
 sample=kind=='sample';p=out/f'bopa-house-rent-receipt-{kind}.pdf';c=canvas.Canvas(str(p),pagesize=A4)
 c.setTitle('BOPA House Rent Receipt - '+('Fictional Sample' if sample else 'Blank Printable Template'))
 c.setAuthor('BOPA | Boldverse Property');w,h=A4
 def text(x,y,t,size=10,color=ink,weight=False):
  c.setFillColor(HexColor(color));c.setFont('BopaBold' if weight else 'Bopa',size);c.drawString(x,y,t)
 def rule(y):c.setStrokeColor(HexColor(line));c.setLineWidth(.7);c.line(42,y,w-42,y)
 text(42,782,'BOPA',27,weight=True);text(139,788,'PROPERTY RECORDS',8,muted)
 text(421,791,'SAMPLE' if sample else 'BLANK TEMPLATE',10,blue,True)
 c.setStrokeColor(HexColor(blue));c.setLineWidth(2);c.line(42,766,w-42,766)
 text(42,730,'House rent receipt',24,weight=True);text(42,707,'PAYMENT RECORD',8,muted,True)
 text(360,730,'Receipt no.',8,muted);text(360,711,'SAMPLE-0001' if sample else '____________________',11,weight=True)
 c.setFillColor(HexColor('#F1F5FC'));c.roundRect(42,596,w-84,85,7,fill=1,stroke=0)
 text(58,659,'AMOUNT RECEIVED',8,blue,True)
 text(58,626,'₦400,000.00' if sample else '₦ __________________________',26,weight=True)
 text(58,608,'Four hundred thousand naira only' if sample else 'Amount in words: ______________________________________________',9,muted)
 text(42,564,'RECEIVED FROM · TENANT',8,muted,True);text(306,564,'RECEIVED BY · LANDLORD',8,muted,True)
 text(42,543,'Amara Cole' if sample else 'Name: __________________________',12,weight=True)
 text(306,543,'Chuka Bello' if sample else 'Name: _________________________',12,weight=True)
 text(42,524,'Flat 2, 14 Sample Crescent, Lagos' if sample else 'Address: ________________________',9)
 text(306,524,'8 Example Close, Lagos' if sample else 'Address: _______________________',9)
 text(42,507,'Fictional address' if sample else '________________________________',8,muted)
 text(306,507,'Fictional address' if sample else '_______________________________',8,muted)
 rows=[('Property / unit','Flat 2, 14 Sample Crescent, Lagos'),('Date payment received','5 January 2026'),('Rent period covered','1 January 2026 to 31 December 2026'),('Payment method / reference','Bank transfer / SAMPLE-REF'),('Total rent due','₦600,000.00'),('Balance outstanding','₦200,000.00')]
 y=474
 for label,value in rows:
  rule(y+12);text(42,y-4,label,9,muted);text(215,y-4,value if sample else '________________________________________________',9,weight=label=='Balance outstanding');y-=36
 rule(y+12)
 text(42,216,'Landlord / authorised representative',9,muted)
 if sample:text(42,184,'C. Bello (sample signature)',16,weight=True)
 else:text(42,184,'_________________________________',12)
 c.setStrokeColor(HexColor(line));c.line(42,174,268,174);text(42,158,'Signature',8,muted)
 text(340,184,'Date: '+('5 January 2026' if sample else '_________________'),10)
 rule(124)
 text(42,106,'SAMPLE — FICTIONAL DETAILS. NOT EVIDENCE OF PAYMENT.' if sample else 'Complete only for money actually received. Keep a copy for both parties.',8,blue,True)
 text(42,88,'Prepared using BOPA · boldverseproperty.com',8,muted)
 text(42,74,'BOPA does not hold or confirm payments. Check the law applicable to your premises.',8,muted)
 c.showPage();c.save()
 doc=fitz.open(p);assert len(doc)==1;txt=doc[0].get_text();assert 'Balance outstanding' in txt
 doc[0].get_pixmap(matrix=fitz.Matrix(1.5,1.5)).save(str(art/f'{kind}-pdf.png'))
 if sample:assert '400,000' in txt and '200,000' in txt and 'SAMPLE' in txt
 else:assert '400,000' not in txt and 'Amara' not in txt
 print(p.name, len(p.read_bytes()),'bytes; one A4 page; text verified')

# Original social artwork, no external assets or real receipt data.
im=Image.new('RGB',(1200,630),'#F8F7F4');d=ImageDraw.Draw(im)
def f(s,b=False):return ImageFont.truetype(bold if b else font,s)
d.rectangle((0,0,1200,12),fill=blue);d.rounded_rectangle((65,58,121,114),radius=13,fill=blue);d.text((80,60),'B',font=f(39,True),fill='white');d.text((137,69),'BOPA',font=f(30,True),fill=ink)
d.text((65,168),'Free House Rent',font=f(56,True),fill=ink);d.text((65,236),'Receipt Generator',font=f(56,True),fill=ink);d.text((65,316),'Nigeria',font=f(42,True),fill=blue)
d.text((65,399),'Your first PDF free. No sign-up.',font=f(25),fill=muted);d.rounded_rectangle((65,470,388,530),radius=10,fill=blue);d.text((90,482),'boldverseproperty.com',font=f(23,True),fill='white')
d.rounded_rectangle((760,50,1142,582),radius=12,fill='#E4E8EF');d.rectangle((746,42,1128,566),fill='white',outline='#DCE2EA',width=2)
d.text((774,66),'BOPA',font=f(27,True),fill=ink);d.text((1003,74),'SAMPLE',font=f(14,True),fill=blue);d.line((774,112,1100,112),fill=blue,width=3)
d.text((774,139),'Rent receipt',font=f(32,True),fill=ink);d.text((774,183),'SAMPLE-0001 · FICTIONAL DETAILS',font=f(13),fill=muted)
d.rectangle((774,220,1100,311),fill='#F1F5FC');d.text((790,231),'AMOUNT RECEIVED',font=f(12,True),fill=blue);d.text((790,256),'₦400,000.00',font=f(34,True),fill=ink)
for y,label,value in [(337,'Tenant','Amara Cole'),(381,'Rent period','Jan – Dec 2026'),(425,'Balance outstanding','₦200,000.00')]:
 d.text((774,y),label,font=f(12),fill=muted);d.text((774,y+17),value,font=f(18,True),fill=ink)
d.text((774,511),'SAMPLE · Not proof of payment',font=f(13,True),fill=blue)
image=r/'public/images/receipt-generator-og.png';image.parent.mkdir(parents=True,exist_ok=True);im.save(image,optimize=True)
print('OG image: 1200 x 630 PNG')
