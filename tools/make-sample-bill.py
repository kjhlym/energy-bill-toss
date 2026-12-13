from PIL import Image, ImageDraw, ImageFont, ImageFilter
import random, sys

FONT = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"
BOLD = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"

def make(path, skew=True):
    W, H = 1000, 1350
    img = Image.new("RGB", (W, H), (250, 250, 246))
    d = ImageDraw.Draw(img)
    f_title = ImageFont.truetype(FONT, 40)
    f_sub = ImageFont.truetype(FONT, 22)
    f = ImageFont.truetype(FONT, 28)
    f_small = ImageFont.truetype(FONT, 22)
    d.rectangle([0,0,W,110], fill=(240, 244, 250))
    d.text((50, 30), "서울도시가스", font=f_title, fill=(20, 40, 90))
    d.text((50, 130), "2026년 11월분 도시가스 요금 청구서", font=f_sub, fill=(60,60,60))
    d.text((50, 170), "고객번호 1234-5678   사용기간 2026.10.15 ~ 2026.11.14", font=f_small, fill=(90,90,90))
    d.line([50, 215, 950, 215], fill=(150,150,150), width=2)
    rows = [
        ("사용량", "80.000 ㎥"),
        ("열량", "3,414.480 MJ"),
        ("열량단가", "22.5268 원/MJ"),
        ("기본요금", "1,250 원"),
        ("사용료", "76,906 원"),
        ("부가가치세", "7,816 원"),
        ("청구금액", "85,970 원"),
    ]
    y = 260
    for k, v in rows:
        d.text((60, y), k, font=f, fill=(30,30,30))
        d.text((480, y), v, font=f, fill=(20,20,20))
        y += 62
    d.line([50, y+10, 950, y+10], fill=(150,150,150), width=2)
    d.text((60, y+40), "※ 열량단가는 부가세 별도입니다.", font=f_small, fill=(100,100,100))
    d.text((60, y+80), "※ 문의 1544-0000", font=f_small, fill=(100,100,100))
    if skew:
        img = img.rotate(-2.2, expand=False, fillcolor=(245,245,240))
        img = img.filter(ImageFilter.GaussianBlur(0.6))
        # crude shading
        px = img.load()
        for yy in range(H):
            k = 1.0 - 0.18 * (yy / H)
            for xx in range(0, W, 3):
                r,g,b = px[xx,yy]; px[xx,yy] = (int(r*k), int(g*k), int(b*k))
    img.save(path, quality=85)

make(sys.argv[1] if len(sys.argv)>1 else "testdata/bill-sample.jpg")
print("ok")
