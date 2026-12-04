// Generates apps/clicker/public/sample-deck.pdf: a six-slide, on-brand deck about Hallowand,
// so a judge can try Clicker without a PDF of their own.
//
//   npm run deck                 writes the committed file
//   node scripts/make-sample-deck.mjs out.pdf    writes somewhere else
//
// The output is byte-identical on every run (fixed dates and metadata), so the notes hash of
// the sample deck stays stable and the committed file never shows a spurious diff.

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const WIDTH = 960; // 16:9, in points
const HEIGHT = 540;
const MARGIN = 72;
const SLIDE_COUNT = 6;
const DATE = new Date('2026-12-04T00:00:00Z');

// Tokens from .kiro/steering/design.md
const hex = (value) => rgb(...[1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16) / 255));
const INK = hex('#0d0a12');
const INK_2 = hex('#17121f');
const INK_3 = hex('#241b30');
const BONE = hex('#efe6d5');
const BONE_DIM = hex('#a89f92');
const EMBER = hex('#ff7a1a');
const EMBER_DEEP = hex('#b3420a');
const SPECTRAL = hex('#7dffc8');

/** Wrap text to a width. Returns the lines. */
function wrap(text, font, size, maxWidth) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const attempt = line === '' ? word : `${line} ${word}`;
    if (line !== '' && font.widthOfTextAtSize(attempt, size) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = attempt;
    }
  }
  if (line !== '') lines.push(line);
  return lines;
}

/** SVG path for a rounded rectangle whose top-left is the origin. */
function roundedRect(w, h, r) {
  return `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`;
}

/** The planchette: a rounded teardrop, 100 wide and 145 tall, with a circular window. */
const TEARDROP =
  'M 50 0 C 80 40 100 70 100 95 C 100 123 78 145 50 145 C 22 145 0 123 0 95 C 0 70 20 40 50 0 Z';

export async function buildSampleDeck() {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.setTitle('Hallowand: turn any phone into a motion controller');
  pdf.setAuthor('Hallowand');
  pdf.setSubject('Sample deck for Clicker');
  pdf.setKeywords(['planchette', 'clicker', 'kiroween']);
  pdf.setCreator('scripts/make-sample-deck.mjs');
  pdf.setProducer('pdf-lib');
  pdf.setCreationDate(DATE);
  pdf.setModificationDate(DATE);

  const display = await pdf.embedFont(StandardFonts.TimesRoman);
  const displayItalic = await pdf.embedFont(StandardFonts.TimesRomanItalic);
  const body = await pdf.embedFont(StandardFonts.Helvetica);
  const mono = await pdf.embedFont(StandardFonts.Courier);

  const total = SLIDE_COUNT;
  let number = 0;

  function slide() {
    number += 1;
    const page = pdf.addPage([WIDTH, HEIGHT]);
    page.drawRectangle({ x: 0, y: 0, width: WIDTH, height: HEIGHT, color: INK });
    // a faint vignette: darker bands at the edges
    for (let i = 0; i < 6; i++) {
      page.drawRectangle({ x: 0, y: 0, width: WIDTH, height: 6 - i, color: rgb(0, 0, 0), opacity: 0.06 });
      page.drawRectangle({ x: 0, y: HEIGHT - (6 - i), width: WIDTH, height: 6 - i, color: rgb(0, 0, 0), opacity: 0.06 });
    }
    page.drawText('PLANCHETTE', { x: MARGIN, y: 30, size: 11, font: mono, color: BONE_DIM });
    const count = `${String(number).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
    page.drawText(count, { x: WIDTH - MARGIN - mono.widthOfTextAtSize(count, 11), y: 30, size: 11, font: mono, color: BONE_DIM });
    return page;
  }

  /** y is measured from the top of the slide, as on screen. */
  const text = (page, str, { x = MARGIN, y, size, font = body, color = BONE, maxWidth = WIDTH - 2 * MARGIN, leading = 1.3 }) => {
    const lines = wrap(str, font, size, maxWidth);
    lines.forEach((line, i) => {
      page.drawText(line, { x, y: HEIGHT - y - size - i * size * leading, size, font, color });
    });
    return y + lines.length * size * leading; // the next free y
  };

  const kicker = (page, label, color = EMBER) => text(page, label.toUpperCase(), { y: 64, size: 14, font: mono, color });

  const glow = (page, cx, cyTop, radius, color) => {
    for (let i = 14; i >= 1; i--) {
      page.drawCircle({ x: cx, y: HEIGHT - cyTop, size: (radius * i) / 14, color, opacity: 0.035 });
    }
  };

  const card = (page, x, yTop, w, h, accent) => {
    page.drawSvgPath(roundedRect(w, h, 14), { x, y: HEIGHT - yTop, color: INK_2, borderColor: INK_3, borderWidth: 1.5 });
    page.drawRectangle({ x: x + 22, y: HEIGHT - yTop - 4, width: 36, height: 3, color: accent });
  };

  // 1. Title
  {
    const page = slide();
    glow(page, 760, 250, 230, EMBER);
    page.drawSvgPath(TEARDROP, { x: 710, y: HEIGHT - 175, color: EMBER_DEEP, borderColor: EMBER, borderWidth: 3 });
    page.drawCircle({ x: 760, y: HEIGHT - 270, size: 25, color: INK, borderColor: SPECTRAL, borderWidth: 3 });
    kicker(page, 'Kiroween 2026');
    let y = text(page, 'Hallowand', { y: 150, size: 96, font: display, maxWidth: 600 });
    y = text(page, 'Turn any phone into a motion controller for any web page.', { y: y + 10, size: 26, maxWidth: 520 });
    text(page, 'Scan, tilt, done.', { y: y + 14, size: 26, font: displayItalic, color: EMBER });
  }

  // 2. The problem
  {
    const page = slide();
    kicker(page, 'The problem');
    const y = text(page, 'A projector, a laptop, and no clicker.', { y: 120, size: 60, font: display, maxWidth: 760 });
    // Two lines by hand, so the last line is never one word on its own.
    const next = text(page, 'You walk into the room. The slides are ready.', { y: y + 24, size: 24, color: BONE_DIM, maxWidth: 640 });
    text(page, 'The remote is not.', { y: next, size: 24, color: BONE_DIM, maxWidth: 640 });
  }

  // 3. How it works
  {
    const page = slide();
    kicker(page, 'How it works');
    text(page, 'One scan, one tap.', { y: 100, size: 52, font: display });
    const steps = [
      ['1', 'Scan', "Point your phone's camera at the code on this screen."],
      ['2', 'Tap', 'Tap to let the spirits feel your hand. This lets the page read motion.'],
      ['3', 'Move', 'Aim at the screen. The dot follows your hand.'],
    ];
    const w = 245;
    const gap = (WIDTH - 2 * MARGIN - 3 * w) / 2;
    steps.forEach(([n, title, copy], i) => {
      const x = MARGIN + i * (w + gap);
      card(page, x, 210, w, 230, EMBER);
      text(page, n, { x: x + 22, y: 235, size: 18, font: mono, color: EMBER });
      text(page, title, { x: x + 22, y: 270, size: 38, font: display, maxWidth: w - 44 });
      text(page, copy, { x: x + 22, y: 330, size: 18, color: BONE_DIM, maxWidth: w - 44 });
    });
  }

  // 4. What the phone does
  {
    const page = slide();
    kicker(page, 'What the phone does', SPECTRAL);
    text(page, 'Your phone does the rest.', { y: 100, size: 52, font: display });
    const features = [
      ['Laser pointer', 'Tilt to aim. The dot has a dark outline, so it shows on white slides too.'],
      ['Slide clicker', 'Tap the right half to go forward and the left half to go back.'],
      ['Spotlight and ink', 'Hold a button to dim the room, or to draw on the slide.'],
      ['Speaker notes', 'Your notes and a small picture of the next slide, on the phone only.'],
    ];
    const w = 390;
    const h = 120;
    features.forEach(([title, copy], i) => {
      const x = MARGIN + (i % 2) * (w + 36);
      const y = 190 + Math.floor(i / 2) * (h + 24);
      card(page, x, y, w, h, SPECTRAL);
      text(page, title, { x: x + 22, y: y + 20, size: 24, font: display, maxWidth: w - 44 });
      text(page, copy, { x: x + 22, y: y + 54, size: 15, color: BONE_DIM, maxWidth: w - 44, leading: 1.35 });
    });
  }

  // 5. Nothing leaves the room
  {
    const page = slide();
    kicker(page, 'Privacy', SPECTRAL);
    text(page, 'Nothing leaves the room.', { y: 100, size: 52, font: display });
    const lines = [
      'Motion goes from your phone straight to this screen.',
      'This PDF is drawn in your browser. It is never uploaded.',
      'No accounts. No analytics. No server of ours.',
      'A public broker introduces the two devices. It never sees your slides.',
    ];
    let y = 205;
    for (const line of lines) {
      page.drawCircle({ x: MARGIN + 5, y: HEIGHT - y - 14, size: 5, color: SPECTRAL });
      y = text(page, line, { x: MARGIN + 28, y, size: 24, maxWidth: 780 }) + 14;
    }
  }

  // 6. Close
  {
    const page = slide();
    glow(page, 480, 200, 260, EMBER);
    const title = 'It moves.';
    const size = 110;
    page.drawText(title, { x: (WIDTH - display.widthOfTextAtSize(title, size)) / 2, y: HEIGHT - 250, size, font: display, color: BONE });
    const sub = 'One kit. Two apps.';
    page.drawText(sub, { x: (WIDTH - displayItalic.widthOfTextAtSize(sub, 30)) / 2, y: HEIGHT - 305, size: 30, font: displayItalic, color: EMBER });
    const copy = 'Last Ride races a coffin kart. Clicker runs your slides.';
    page.drawText(copy, { x: (WIDTH - body.widthOfTextAtSize(copy, 20)) / 2, y: HEIGHT - 355, size: 20, font: body, color: BONE_DIM });
    const credit = 'Built with Kiro for Kiroween 2026';
    page.drawText(credit, { x: (WIDTH - mono.widthOfTextAtSize(credit, 14)) / 2, y: HEIGHT - 410, size: 14, font: mono, color: SPECTRAL });
  }

  if (number !== SLIDE_COUNT) throw new Error(`Expected ${SLIDE_COUNT} slides, built ${number}.`);
  return pdf.save({ useObjectStreams: false });
}

const defaultOut = join(import.meta.dirname, '..', 'apps', 'clicker', 'public', 'sample-deck.pdf');
const out = resolve(process.argv[2] ?? defaultOut);
const bytes = await buildSampleDeck();
await mkdir(dirname(out), { recursive: true });
await writeFile(out, bytes);
process.stdout.write(`[planchette] wrote ${out} (${bytes.length} bytes, ${SLIDE_COUNT} slides)\n`);
