from pathlib import Path

import pymupdf
from PIL import Image, ImageDraw, ImageFont, ImageOps
from pptx import Presentation
from pptx.util import Inches


OUT = Path(__file__).resolve().parent
ASSETS = OUT / "assets"
FRAMES = OUT / "video_frames"
FRAMES.mkdir(exist_ok=True)

BG = "#101b18"
GREEN = "#1a9c74"
GOLD = "#e7c479"
WHITE = "#faf7ef"
MUTED = "#c8d3c9"
SANS = "/System/Library/Fonts/Supplemental/Arial.ttf"
BOLD = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
SERIF = "/System/Library/Fonts/Supplemental/Georgia Bold.ttf"


def font(size, face=SANS):
    return ImageFont.truetype(face, size)


def canvas(size=(1920, 1080)):
    image = Image.new("RGB", size, BG)
    draw = ImageDraw.Draw(image)
    w, h = size
    draw.rectangle((0, 0, 20, h), fill=GREEN)
    draw.ellipse((w - 580, -430, w + 230, 380), fill="#1a3028")
    draw.rectangle((90, 85, 180, 95), fill=GOLD)
    return image, draw


def text(draw, xy, content, size, color=WHITE, face=SANS, spacing=14):
    draw.multiline_text(xy, content, font=font(size, face), fill=color, spacing=spacing)


def contain(image, width, height):
    return ImageOps.contain(image.convert("RGB"), (width, height), Image.Resampling.LANCZOS)


def place(image, asset, box, crop=None):
    source = Image.open(ASSETS / asset)
    if crop:
        source = source.crop(crop)
    x, y, w, h = box
    source = contain(source, w, h)
    image.paste(source, (x + (w - source.width) // 2, y + (h - source.height) // 2))


def footer(draw, page):
    text(draw, (94, 1005), "AUDORA   /   THE MISSING KING", 22, MUTED, BOLD)
    text(draw, (1740, 1005), f"{page:02d} / 07", 22, MUTED, BOLD)


def step(number, heading, body, asset=None, crop=None):
    image, draw = canvas()
    text(draw, (95, 155), f"STEP {number:02d}", 27, GOLD, BOLD)
    text(draw, (90, 235), heading, 70, WHITE, SERIF, 15)
    text(draw, (95, 455), body, 34, MUTED, SANS, 19)
    if asset:
        draw.rounded_rectangle((1315, 95, 1780, 990), radius=25, fill="#ecf1ed")
        place(image, asset, (1335, 115, 425, 855), crop)
    footer(draw, number + 1)
    return image


slides = []

image, draw = canvas()
text(draw, (95, 165), "TODAY WE DEDICATE", 30, GOLD, BOLD)
text(draw, (90, 265), "THE\nMISSING KING", 94, WHITE, SERIF, 12)
text(draw, (96, 555), "An audiobook by Dr. Ekaete Ukpong", 36, MUTED)
text(draw, (96, 665), "A journey through identity, purpose\nand restoration.", 38, WHITE, spacing=18)
text(draw, (96, 855), "DISCOVER IT ON AUDORA", 27, GOLD, BOLD)
place(image, "the-missing-king.jpg", (1120, 125, 700, 800))
footer(draw, 1)
slides.append(image)

slides.append(step(
    1,
    "OPEN AUDORA",
    "Visit audora-books.vercel.app\non your phone.\n\nFind The Missing King under Featured\nand tap the book.",
    "audora-home.png",
    (0, 0, 275, 900),
))

slides.append(step(
    2,
    "VIEW THE BOOK",
    "Explore the audiobook details.\n\nTap Buy now to begin.\n\nListed price: ₦3,000\nPayment is through Paystack.",
    "audora-book.png",
    (0, 0, 275, 1198),
))

slides.append(step(
    3,
    "SIGN IN OR\nCREATE AN ACCOUNT",
    "Choose Sign in if you have an account,\nor Sign up to create one.\n\nAfter signing up, find The Missing King\nagain and tap Buy now.",
    "audora-signin.png",
))

slides.append(step(
    4,
    "PAY & LISTEN",
    "Follow the Paystack payment steps.\n\nAfter a successful purchase, open\nMy Library and select the audiobook.\n\nListen online or download for offline\nlistening in the app.",
    "the-missing-king.jpg",
))

slides.append(step(
    5,
    "ADD AUDORA TO\nYOUR HOME SCREEN",
    "iPhone: in Safari, tap Share, then\nAdd to Home Screen.\n\nAndroid: in Chrome, open the menu\nand choose Install app or Add to\nHome screen, if available.\n\nYou can also use Audora in your browser.",
))

image, draw = canvas()
text(draw, (95, 155), "TAKE THE STORY WITH YOU", 28, GOLD, BOLD)
text(draw, (90, 250), "THE\nMISSING KING", 83, WHITE, SERIF, 12)
text(draw, (95, 525), "Dr. Ekaete Ukpong", 38, MUTED)
text(draw, (95, 625), "Scan to visit Audora", 45, WHITE, BOLD)
text(draw, (95, 700), "audora-books.vercel.app", 36, GOLD, BOLD)
text(draw, (95, 805), "OPEN  •  BUY  •  LISTEN", 28, WHITE, BOLD)
place(image, "the-missing-king.jpg", (920, 180, 470, 560))
place(image, "audora-qr.png", (1430, 280, 340, 340))
text(draw, (1465, 650), "SCAN TO VISIT", 22, MUTED, BOLD)
footer(draw, 7)
slides.append(image)

for index, image in enumerate(slides, 1):
    image.save(FRAMES / f"slide-{index:02}.png", optimize=True)

presentation = Presentation()
presentation.slide_width = Inches(13.333333)
presentation.slide_height = Inches(7.5)
for index in range(1, len(slides) + 1):
    slide = presentation.slides.add_slide(presentation.slide_layouts[6])
    slide.shapes.add_picture(
        str(FRAMES / f"slide-{index:02}.png"),
        0, 0, width=presentation.slide_width, height=presentation.slide_height,
    )
presentation.save(OUT / "audiobook-dedication-presentation.pptx")

def save_pdf(images, filename, page_size):
    document = pymupdf.open()
    for image_path in images:
        page = document.new_page(width=page_size[0], height=page_size[1])
        page.insert_image(page.rect, filename=str(image_path))
    target = OUT / filename
    if target.exists():
        target.unlink()
    document.save(target, deflate=True, garbage=4)
    document.close()


save_pdf(
    [FRAMES / f"slide-{index:02}.png" for index in range(1, 8)],
    "audiobook-dedication-slides.pdf",
    (960, 540),
)

poster, draw = canvas((1500, 2100))
text(draw, (100, 145), "AUDIOBOOK DEDICATION", 31, GOLD, BOLD)
text(draw, (95, 225), "THE MISSING KING", 75, WHITE, SERIF)
text(draw, (100, 345), "BY DR. EKAETE UKPONG", 32, MUTED, BOLD)
place(poster, "the-missing-king.jpg", (250, 430, 1000, 1000))
text(draw, (105, 1510), "A journey through identity,", 45, WHITE, SERIF)
text(draw, (105, 1580), "purpose and restoration.", 45, WHITE, SERIF)
text(draw, (105, 1740), "SCAN TO VISIT AUDORA", 35, GOLD, BOLD)
text(draw, (105, 1810), "audora-books.vercel.app", 32, WHITE, BOLD)
text(draw, (105, 1900), "OPEN   •   BUY   •   LISTEN", 29, MUTED, BOLD)
place(poster, "audora-qr.png", (1100, 1660, 270, 270))
poster.save(OUT / "audiobook-dedication-poster.png", dpi=(300, 300), optimize=True)
save_pdf([OUT / "audiobook-dedication-poster.png"], "audiobook-dedication-poster.pdf", (360, 504))

video_bg, draw = canvas()
text(draw, (95, 160), "A LIVE LOOK AT AUDORA", 29, GOLD, BOLD)
text(draw, (90, 250), "DISCOVER\nTHE MISSING KING", 67, WHITE, SERIF, 16)
text(draw, (95, 500), "Open Audora and select the book.\n\nExplore the details, then tap Buy now\nto sign in and begin your purchase.", 34, MUTED, spacing=20)
text(draw, (95, 840), "audora-books.vercel.app", 30, GOLD, BOLD)
text(draw, (95, 915), "Live site walkthrough • No purchase shown", 23, MUTED)
draw.rounded_rectangle((1360, 48, 1790, 1032), radius=35, fill="#303e37")
video_bg.save(ASSETS / "video-background.png", optimize=True)
print(f"Created {len(slides)} presentation slides and poster in {OUT}")
