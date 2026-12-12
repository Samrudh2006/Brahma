/**
 * Contract test for the PowerPoint export path.
 *
 * documentExport.js loads pptxgenjs lazily and drives it with a specific set of
 * primitives: a 16:9 layout, a background colour per slide, a shape, and text
 * boxes. This test exercises exactly those primitives at the installed version
 * and checks that the produced file is a real .pptx package, so a dependency
 * bump or downgrade that breaks the export path fails here instead of in the UI.
 */
const assert = require('assert');

(async () => {
  const mod = await import('pptxgenjs');
  const PptxGenJS = mod.default || mod;
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';

  const slide = pptx.addSlide();
  slide.background = { color: '0B0F19' };
  slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.25, h: '100%', fill: { color: 'F59E0B' } });
  slide.addText('Brahma AI Presentation', { x: 1.0, y: 2.2, w: 11.0, h: 1.5, fontSize: 38, bold: true, color: 'F8FAFC', fontFace: 'Arial' });
  slide.addText('Executive Briefing', { x: 1.0, y: 3.8, w: 10.0, h: 0.6, fontSize: 18, color: 'F59E0B', fontFace: 'Arial' });

  const body = pptx.addSlide();
  body.background = { color: '0B0F19' };
  body.addText('Slide two body', { x: 0.8, y: 0.8, w: 11.0, h: 1.0, fontSize: 24, color: 'F8FAFC' });

  const buf = await pptx.write({ outputType: 'nodebuffer' });
  const bytes = Buffer.from(buf);

  assert.ok(bytes.length > 5000, `pptx too small: ${bytes.length} bytes`);
  assert.strictEqual(bytes.slice(0, 2).toString('latin1'), 'PK', 'not a zip package');
  const asText = bytes.toString('latin1');
  assert.ok(asText.includes('ppt/slides/slide1.xml'), 'slide1.xml missing from package');
  assert.ok(asText.includes('ppt/slides/slide2.xml'), 'slide2.xml missing from package');
  assert.ok(asText.includes('ppt/presentation.xml'), 'presentation.xml missing from package');

  console.log(`PASS pptx export contract: ${bytes.length} bytes, 2 slides, valid package`);
})().catch((err) => {
  console.error('FAIL pptx export contract:', err.message);
  process.exit(1);
});
