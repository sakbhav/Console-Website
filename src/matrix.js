// Matrix rain effect, drawn on a full-viewport <canvas> layered above the
// terminal (pointer-events: none so keyboard/touch input keeps flowing to
// xterm). Columns of katakana glyphs rain down on a requestAnimationFrame
// loop. Each column has its own falling speed and a slightly-jittered font
// size; the leading (head) glyph of every drop is drawn white for the bright
// head look. y is a row index (px = y * rowHeight) so consecutive glyphs in
// a drop never overlap.
//
// Exported: createMatrixRain() -> { start, stop, isActive }

const GLYPHS = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789';
const randGlyph = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)];

// Base (fastest) falling rate, in frames-per-row. stepFrames for each column
// is randomized between STEP_MIN and STEP_MAX, so on average the rain falls
// a bit slower than the previous 1–4 range.
const STEP_MIN = 3;
const STEP_MAX = 7;

export function createMatrixRain() {
  let canvas = null;
  let ctx = null;
  let raf = 0;
  let drops = [];
  let baseSize = 16;

  function makeDrop(i, size) {
    // Slightly vary the font size per column (±25% of base, clamped). Use a
    // per-column row height = fontSize so glyphs are spaced to their own size
    // even when larger/smaller than the base grid.
    const fontSize = Math.max(10, Math.round(size * (0.75 + Math.random() * 0.5)));
    // stepFrames: how many RAF ticks pass before the drop advances a whole
    // row. Higher = slower. STEP_MIN keeps the fastest columns from being
    // overwhelming; STEP_MAX gives variety.
    const stepFrames = STEP_MIN + Math.floor(Math.random() * (STEP_MAX - STEP_MIN + 1));
    const rowsAbove = canvas ? Math.floor(canvas.height / fontSize) : 1;
    return {
      x: i * size,
      fontSize,
      rowHeight: fontSize,
      stepFrames,
      acc: Math.random() * stepFrames, // stagger so columns don't lockstep
      // y is a row index; px = y * rowHeight. Start above the viewport.
      y: -Math.floor(Math.random() * rowsAbove),
      prevY: null,
      glyph: randGlyph()
    };
  }

  function resize() {
    if (!canvas) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    baseSize = Math.max(12, Math.round(canvas.width / 60));
    const cols = Math.floor(canvas.width / baseSize);
    drops = new Array(cols).fill(0).map((_, i) => makeDrop(i, baseSize));
  }

  function draw() {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.textBaseline = 'top';
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      ctx.font = d.fontSize + 'px monospace';
      // Overpaint the previous head cell with green so only the very tip of
      // the drop stays white at any moment.
      if (d.prevY !== null) {
        ctx.fillStyle = '#00ff00';
        ctx.fillText(d.glyph, d.x, d.prevY * d.rowHeight);
      }
      // Accumulate; on roll-over advance one whole row and paint a new white
      // head. Keeps glyphs on a row grid (no overlap) while stepFrames gives
      // every column its own falling speed.
      d.acc += 1;
      if (d.acc >= d.stepFrames) {
        d.acc -= d.stepFrames;
        d.y += 1;
        d.glyph = randGlyph();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(d.glyph, d.x, d.y * d.rowHeight);
        d.prevY = d.y;
      }
      // Wrap a drop back to the top when it clears the bottom, reseeding.
      if (d.y * d.rowHeight > canvas.height && Math.random() > 0.975) {
        drops[i] = makeDrop(i, baseSize);
      }
    }
    raf = requestAnimationFrame(draw);
  }

  function start() {
    if (canvas) return; // already running
    canvas = document.createElement('canvas');
    canvas.style.position = 'fixed';
    canvas.style.top = '0';
    canvas.style.left = '0';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.zIndex = '1000';
    canvas.style.pointerEvents = 'none';
    document.body.appendChild(canvas);
    ctx = canvas.getContext('2d');

    resize();
    const onResize = () => resize();
    window.addEventListener('resize', onResize);
    canvas._resizeHandler = onResize;

    draw();
  }

  function stop() {
    if (!canvas) return;
    cancelAnimationFrame(raf);
    raf = 0;
    if (canvas._resizeHandler) {
      window.removeEventListener('resize', canvas._resizeHandler);
    }
    canvas.remove();
    canvas = null;
    ctx = null;
    drops = [];
  }

  function isActive() {
    return canvas !== null;
  }

  return { start, stop, isActive };
}
