// Builds the two Audora decks (advert + after-purchase) as editable PowerPoint files.
// Usage: node build_decks.js <advert-dir> <after-purchase-dir>
// Each dir must contain assets/ with the-missing-king.jpg, audora-qr.png and the screen-*.png files.
const path = require("path");
const fs = require("fs");
const pptxgen = require("pptxgenjs");
const { imageSize } = require("./imgsize");
const { applyTheme } = require(process.env.PPTX_SKILL + "/scripts/apply_theme.js");

const THEME = {
  name: "Audora",
  headFontFace: "Georgia",
  bodyFontFace: "Arial",
  colors: {
    dk1: "101B18", lt1: "FAF7EF", dk2: "1A3028", lt2: "ECF1ED",
    accent1: "1A9C74", accent2: "E7C479", accent3: "C8D3C9", accent4: "ECF1ED",
    accent5: "2E6B57", accent6: "303E37", hlink: "E7C479", folHlink: "C8D3C9",
  },
};
const BG = THEME.colors.dk1;

function framePieces(C) {
  return [
    { rect: { x: 0, y: 0, w: 0.14, h: 7.5, fill: { color: C.accent1 } } },
    { rect: { x: 0.625, y: 0.59, w: 0.625, h: 0.07, fill: { color: C.accent2 } } },
    { text: { text: "AUDORA   /   THE MISSING KING", options: { x: 0.65, y: 6.9, w: 6, h: 0.35, margin: 0, fontSize: 11, bold: true, color: C.accent3, fontFace: THEME.bodyFontFace, valign: "top" } } },
  ];
}

function defineLayouts(pres) {
  const C = pres.SchemeColor;
  const pieces = framePieces(C);
  const objects = pieces;
  const slideNumber = { x: 11.55, y: 6.9, w: 1.1, h: 0.35, fontSize: 11, bold: true, color: C.accent3, align: "right", margin: 0 };
  const eyebrow = { name: "eyebrow", type: "body", x: 0.66, y: 1.0, w: 6.0, h: 0.4, margin: 0, fontSize: 14, bold: true, color: C.accent2, fontFace: THEME.bodyFontFace, valign: "top" };

  pres.defineSlideMaster({
    title: "Audora Cover",
    background: { color: BG },
    objects: [
      ...objects,
      { placeholder: { options: eyebrow, text: "" } },
      { placeholder: { options: { name: "title", type: "title", x: 0.62, y: 1.55, w: 6.9, h: 2.2, margin: 0, fontSize: 42, align: "left", bold: true, color: C.background1, fontFace: THEME.headFontFace, valign: "top", lineSpacingMultiple: 0.95 }, text: "" } },
      { placeholder: { options: { name: "body", type: "body", x: 0.66, y: 3.95, w: 6.2, h: 2.6, margin: 0, fontSize: 18, color: C.accent3, fontFace: THEME.bodyFontFace, valign: "top" }, text: "" } },
    ],
    slideNumber,
  });

  pres.defineSlideMaster({
    title: "Audora Step",
    background: { color: BG },
    objects: [
      ...objects,
      { placeholder: { options: eyebrow, text: "" } },
      { placeholder: { options: { name: "title", type: "title", x: 0.62, y: 1.5, w: 6.6, h: 1.45, margin: 0, fontSize: 36, align: "left", bold: true, color: C.background1, fontFace: THEME.headFontFace, valign: "top", lineSpacingMultiple: 0.95 }, text: "" } },
      { placeholder: { options: { name: "body", type: "body", x: 0.66, y: 3.15, w: 5.0, h: 3.4, margin: 0, fontSize: 17, color: C.accent3, fontFace: THEME.bodyFontFace, valign: "top", align: "left", lineSpacingMultiple: 1.1 }, text: "" } },
    ],
    slideNumber,
  });
}

// pptxgenjs masters cannot hold ellipses via `rect`, so draw the circle per layout through the slide instead.
function decorate(slide, C) {
  slide.addShape("ellipse", { x: 9.31, y: -2.99, w: 5.63, h: 5.63, fill: { color: C.text2 }, line: { type: "none" }, objectName: "Decorative circle" });
}

function contain(file, box) {
  const { width, height } = imageSize(file);
  const scale = Math.min(box.w / width, box.h / height);
  const w = width * scale, h = height * scale;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

function screenPanel(slide, C, file, panel, pad, alt) {
  slide.addShape("roundRect", { ...panel, rectRadius: 0.17, fill: { color: C.accent4 }, line: { type: "none" }, objectName: "Screenshot panel" });
  const inner = { x: panel.x + pad, y: panel.y + pad, w: panel.w - 2 * pad, h: panel.h - 2 * pad };
  slide.addImage({ path: file, ...contain(file, inner), altText: alt, objectName: "Screenshot" });
}

function paras(lines) {
  return lines.map((t, i) => ({ text: t, options: { breakLine: i < lines.length - 1, paraSpaceAfter: 16, bullet: false } }));
}

const PORTRAIT = { x: 9.13, y: 0.66, w: 3.23, h: 6.0 };
const LANDSCAPE = { x: 6.94, y: 1.77, w: 5.76, h: 3.92 };

function step(pres, deckDir, { num, title, body, screen, alt, panel = PORTRAIT, pad = 0.14, section }) {
  const C = pres.SchemeColor;
  const s = pres.addSlide({ masterName: "Audora Step", sectionTitle: section });
  decorate(s, C);
  s.addText(`STEP ${String(num).padStart(2, "0")}`, { placeholder: "eyebrow" });
  s.addText(title, { placeholder: "title" });
  s.addText(paras(body), { placeholder: "body" });
  if (screen) screenPanel(s, C, path.join(deckDir, "assets", screen), panel, pad, alt);
  return s;
}

function cover(pres, deckDir, { eyebrow, title, body, section, notes }) {
  const C = pres.SchemeColor;
  const s = pres.addSlide({ masterName: "Audora Cover", sectionTitle: section });
  decorate(s, C);
  s.addText(eyebrow, { placeholder: "eyebrow" });
  s.addText(title, { placeholder: "title" });
  s.addText(body, { placeholder: "body" });
  const img = path.join(deckDir, "assets", "the-missing-king.jpg");
  s.addImage({ path: img, x: 7.78, y: 1.0, w: 4.86, h: 4.86, altText: "The Missing King audiobook cover with phone player", objectName: "Book cover" });
  if (notes) s.addNotes(notes);
  return s;
}

function closing(pres, deckDir, { eyebrow, title, body, section, notes }) {
  const C = pres.SchemeColor;
  const s = pres.addSlide({ masterName: "Audora Cover", sectionTitle: section });
  decorate(s, C);
  s.addText(eyebrow, { placeholder: "eyebrow" });
  s.addText(title, { placeholder: "title" });
  s.addText(body, { placeholder: "body" });
  s.addImage({ path: path.join(deckDir, "assets", "the-missing-king.jpg"), x: 6.6, y: 1.6, w: 3.26, h: 3.26, altText: "The Missing King audiobook cover", objectName: "Book cover" });
  s.addShape("rect", { x: 10.2, y: 1.85, w: 2.36, h: 2.36, fill: { color: "FFFFFF" }, line: { type: "none" }, objectName: "QR backing" });
  s.addImage({ path: path.join(deckDir, "assets", "audora-qr.png"), x: 10.3, y: 1.95, w: 2.16, h: 2.16, altText: "QR code linking to audora-books.vercel.app", objectName: "QR code" });
  s.addText("SCAN TO VISIT", { x: 10.2, y: 4.35, w: 2.36, h: 0.35, margin: 0, align: "center", fontSize: 11, bold: true, color: C.accent3, isTextBox: true, objectName: "QR caption" });
  if (notes) s.addNotes(notes);
  return s;
}

const run = (text, o = {}) => ({ text, options: { bullet: false, ...o } });

async function buildAdvert(dir) {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE";
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
  pres.title = "The Missing King on Audora: how to buy";
  pres.author = "Audora";
  defineLayouts(pres);
  const C = pres.SchemeColor;

  pres.addSection({ title: "Introduction" });
  cover(pres, dir, {
    section: "Introduction",
    eyebrow: "TODAY WE DEDICATE",
    title: "THE\nMISSING KING",
    body: [
      run("An audiobook by Dr. Ekaete Ukpong", { breakLine: true, paraSpaceAfter: 22 }),
      run("A journey through identity, purpose and restoration.", { color: C.background1, fontSize: 19, breakLine: true, paraSpaceAfter: 28 }),
      run("DISCOVER IT ON AUDORA", { color: C.accent2, bold: true, fontSize: 14 }),
    ],
  });

  pres.addSection({ title: "How to buy" });
  const S = "How to buy";
  step(pres, dir, { section: S, num: 1, title: "OPEN AUDORA", screen: "screen-home.png", alt: "Audora home page on a phone, showing The Missing King under Featured at ₦2,000",
    body: ["Visit audora-books.vercel.app on your phone.", "Find The Missing King under Featured and tap the book."] });
  step(pres, dir, { section: S, num: 2, title: "VIEW THE BOOK", screen: "screen-book.png", alt: "The Missing King book page with description, ₦2,000 price and Buy now button",
    body: ["Explore the audiobook details: 11 chapters, about 2\u00a0hr\u00a03\u00a0min.", "Tap Buy now to begin.", "Price: ₦2,000, paid securely through Paystack."] });
  step(pres, dir, { section: S, num: 3, title: "SIGN IN OR\nCREATE AN ACCOUNT", screen: "screen-signin.png", alt: "Audora sign-in screen with Sign in and Sign up tabs",
    body: ["Choose Sign in if you have an account; Audora takes you straight back to the book.", "New here? Choose Sign up, then find The Missing King again and tap Buy now."] });
  step(pres, dir, { section: S, num: 4, title: "PAY & LISTEN", screen: "screen-library.png", alt: "My Library showing The Missing King marked Owned", panel: { x: 7.9, y: 0.66, w: 4.4, h: 5.9 }, pad: 0.25,
    body: ["Follow the Paystack payment steps.", "Once payment is confirmed, Audora adds the book to My Library and takes you there.", "Select the audiobook to listen online, or download a chapter for offline listening."] });
  step(pres, dir, { section: S, num: 5, title: "ADD AUDORA TO\nYOUR HOME SCREEN", screen: "screen-install.png", alt: "Install Audora card on iPhone: tap Share, then Add to Home Screen",
    body: ["Look for the Install Audora card at the bottom of the screen.", "iPhone: in Safari, tap Share, then Add to Home Screen.", "Android: in Chrome, tap Install app on the card, or use the Chrome menu.", "Or keep using Audora in your browser."] });

  pres.addSection({ title: "Close" });
  closing(pres, dir, {
    section: "Close",
    eyebrow: "TAKE THE STORY WITH YOU",
    title: "THE\nMISSING KING",
    body: [
      run("Dr. Ekaete Ukpong", { breakLine: true, paraSpaceAfter: 26 }),
      run("Scan to visit Audora", { color: C.background1, bold: true, fontSize: 22, breakLine: true, paraSpaceAfter: 4 }),
      run("audora-books.vercel.app", { color: C.accent2, bold: true, fontSize: 18, breakLine: true, paraSpaceAfter: 24 }),
      run("OPEN  •  BUY  •  LISTEN", { color: C.background1, bold: true, fontSize: 14 }),
    ],
  });

  const out = path.join(dir, "audiobook-dedication-presentation.pptx");
  await pres.writeFile({ fileName: out });
  await applyTheme(out, THEME);
  return out;
}

async function buildAfterPurchase(dir) {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE";
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
  pres.title = "The Missing King on Audora: listening guide";
  pres.author = "Audora";
  defineLayouts(pres);
  const C = pres.SchemeColor;

  pres.addSection({ title: "Introduction" });
  cover(pres, dir, {
    section: "Introduction",
    eyebrow: "AFTER YOUR PURCHASE",
    title: "YOUR BOOK.\nYOUR LISTENING.",
    body: [
      run("The Missing King", { color: C.background1, fontSize: 20, breakLine: true, paraSpaceAfter: 4 }),
      run("Dr. Ekaete Ukpong", { breakLine: true, paraSpaceAfter: 30 }),
      run("STREAM  •  CHOOSE A CHAPTER  •  SAVE", { color: C.accent2, bold: true, fontSize: 14 }),
    ],
  });

  pres.addSection({ title: "Listening" });
  const S = "Listening";
  step(pres, dir, { section: S, num: 1, title: "OPEN YOUR\nLIBRARY", screen: "screen-library.png", alt: "My Library showing The Missing King marked Owned", panel: { x: 7.9, y: 0.66, w: 4.4, h: 5.9 }, pad: 0.25,
    body: ["Sign in with the account you used to buy the audiobook.", "Open Library and select The Missing King. The player is on the book page."] });
  step(pres, dir, { section: S, num: 2, title: "STREAM & CHOOSE\nA CHAPTER", screen: "screen-player.png", alt: "Audora player streaming Chapter 1 with chapter buttons", panel: LANDSCAPE, pad: 0.25,
    body: ["With internet, open the player.", "When Stream is shown, tap a chapter name, such as Chapter 1.", "Playback may start automatically; otherwise, tap play."] });
  step(pres, dir, { section: S, num: 3, title: "CONTROL YOUR\nLISTENING", screen: "screen-controls.png", alt: "Player progress bar, chapter and skip buttons, play button and speed options", panel: { x: 6.94, y: 2.45, w: 5.76, h: 2.25 }, pad: 0.25,
    body: ["Use the progress bar to seek.", "Use the arrows for previous or next chapter, back 15s, or forward 30s.", "Choose a playback speed from 0.75x to 2x. Audora remembers where you stopped."] });
  step(pres, dir, { section: S, num: 4, title: "SAVE A CHAPTER", screen: "screen-saved.png", alt: "Player showing Saved and Available offline", panel: LANDSCAPE, pad: 0.25,
    body: ["While online, choose the chapter you want, then tap Download.", "Wait until Saved appears.", "The saved audio is stored in this browser on this device."] });
  step(pres, dir, { section: S, num: 5, title: "SWITCHING AFTER\nA DOWNLOAD", screen: "screen-offline.png", alt: "Downloaded for Offline panel in My Library with a Remove button", panel: { x: 6.94, y: 2.55, w: 5.76, h: 1.95 }, pad: 0.2,
    body: ["A download saves the selected chapter, not the whole book.", "In Offline mode, another chapter may replay the saved audio.", "To stream a different chapter, open My Library, tap Remove on the saved copy, and reopen the book while online."] });

  pres.addSection({ title: "Close" });
  closing(pres, dir, {
    section: "Close",
    eyebrow: "YOUR NEXT CHAPTER AWAITS",
    title: "LISTEN ON\nAUDORA",
    body: [
      run("The Missing King", { color: C.background1, fontSize: 20, breakLine: true, paraSpaceAfter: 4 }),
      run("Dr. Ekaete Ukpong", { breakLine: true, paraSpaceAfter: 26 }),
      run("audora-books.vercel.app", { color: C.accent2, bold: true, fontSize: 18, breakLine: true, paraSpaceAfter: 18 }),
      run("LIBRARY  •  PLAY  •  LISTEN", { color: C.background1, bold: true, fontSize: 14 }),
    ],
  });

  const out = path.join(dir, "listening-guide.pptx");
  await pres.writeFile({ fileName: out });
  await applyTheme(out, THEME);
  return out;
}

(async () => {
  const [adv, ap] = process.argv.slice(2);
  console.log(await buildAdvert(adv));
  console.log(await buildAfterPurchase(ap));
})().catch((e) => { console.error(e); process.exit(1); });
