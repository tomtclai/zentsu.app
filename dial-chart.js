(() => {
  const dataURL = new URL('assets/dial-chart.json', document.currentScript.src);
  const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
  const amount = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  class SampleChart extends HTMLElement {
    mount({ width, height, plot, nowX, points }) {
      const { left, right, top, bottom } = plot;
      const final = points.length - 1;
      const nearest = (x) => {
        let lo = 0,
          hi = final;
        while (lo < hi) {
          const middle = (lo + hi) >> 1;
          if (points[middle].x < x) lo = middle + 1;
          else hi = middle;
        }
        return lo && x - points[lo - 1].x <= points[lo].x - x ? lo - 1 : lo;
      };
      const current = nearest(nowX);
      const day = Math.max(
        1,
        points.findIndex(
          (point) =>
            point.time.slice(0, 10) !== points[0].time.slice(0, 10) &&
            point.time.slice(11) === points[0].time.slice(11),
        ),
      );
      this.innerHTML = `
        <svg xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none">
          <g class="chart-selection" visibility="hidden" aria-hidden="true">
            <line class="chart-rule"/>
            <circle class="chart-point" r="16"/>
            <g class="chart-box">
              <rect class="chart-glass" width="426" height="219" rx="40"/>
              <text class="chart-date" x="29" y="57"/>
              <text x="29" y="131"><tspan class="chart-number"/><tspan class="chart-unit" dx="13">mg</tspan></text>
              <text class="chart-future" x="29" y="189">Projected</text>
            </g>
          </g>
          <rect role="slider" tabindex="0" aria-label="Sample estimated level by date" aria-orientation="horizontal"
            aria-valuemin="0" fill="transparent" rx="14"/>
        </svg>`;
      const svg = this.querySelector('svg');
      const hit = this.querySelector('[role=slider]');
      const group = this.querySelector('.chart-selection');
      const rule = this.querySelector('.chart-rule');
      const dot = this.querySelector('.chart-point');
      const box = this.querySelector('.chart-box');
      const date = this.querySelector('.chart-date');
      const level = this.querySelector('.chart-number');
      const future = this.querySelector('.chart-future');
      const card = this.querySelector('.chart-glass');
      const set = (node, attributes) => {
        for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
      };
      svg.setAttribute('viewBox', [0, 0, width, height].join(' '));
      set(hit, {
        x: left - 18,
        y: top - 42,
        width: right - left + 36,
        height: bottom - top + 98,
        'aria-valuemax': final,
      });
      set(rule, { y1: top, y2: bottom });
      let selected = current;
      let held = null;
      let keyboard = false;
      let timer;
      const show = (index, visible = true) => {
        clearTimeout(timer);
        selected = clamp(index, 0, final);
        const point = points[selected];
        const projected = point.x > nowX;
        const mg = amount.format(point.mg);
        set(hit, {
          'aria-valuenow': selected,
          'aria-valuetext':
            point.label + ', ' + mg + ' mg' + (projected ? ', projected' : ', estimated'),
        });
        group.setAttribute('visibility', visible ? 'visible' : 'hidden');
        if (!visible) return;
        set(rule, { x1: point.x, x2: point.x });
        set(dot, { cx: point.x, cy: point.y });
        date.textContent = point.label;
        level.textContent = mg;
        future.setAttribute('visibility', projected ? 'inherit' : 'hidden');
        const h = projected ? 219 : 161;
        card.setAttribute('height', h);
        const scale = clamp(
          (width * 0.32) / Math.max(this.clientWidth, 1),
          1,
          (right - left) / 426,
        );
        const x = clamp(point.x - 213 * scale, left, right - 426 * scale);
        const y = Math.max(1618, top - 25 - h * scale);
        box.setAttribute('transform', 'translate(' + x + ' ' + y + ') scale(' + scale + ')');
      };
      const reset = () => {
        keyboard = false;
        held = null;
        show(current, false);
      };
      const scrub = (event) => {
        const matrix = svg.getScreenCTM();
        if (!matrix) return;
        const local = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
        keyboard = false;
        show(nearest(local.x));
      };
      hit.addEventListener('pointerdown', (event) => {
        if (!event.isPrimary || event.button !== 0) return;
        held = event.pointerId;
        hit.setPointerCapture(held);
        scrub(event);
      });
      hit.addEventListener('pointermove', (event) => {
        if (
          held === event.pointerId ||
          (held === null && event.pointerType !== 'touch' && event.isPrimary)
        )
          scrub(event);
      });
      hit.addEventListener('pointerup', (event) => {
        if (held !== event.pointerId) return;
        held = null;
        scrub(event);
        if (event.pointerType !== 'mouse') timer = setTimeout(reset, 2200);
        else if (!hit.matches(':hover')) reset();
      });
      hit.addEventListener('pointercancel', reset);
      hit.addEventListener('pointerleave', (event) => {
        if (held === null && !keyboard && event.pointerType !== 'touch') reset();
      });
      hit.addEventListener('focus', () => {
        if (held === null && hit.matches(':focus-visible')) {
          keyboard = true;
          show(selected);
        }
      });
      hit.addEventListener('blur', reset);
      hit.addEventListener('keydown', (event) => {
        const jump = event.shiftKey ? day : 1;
        const keys = {
          ArrowLeft: selected - jump,
          ArrowDown: selected - jump,
          ArrowRight: selected + jump,
          ArrowUp: selected + jump,
          PageDown: selected - day,
          PageUp: selected + day,
          Home: 0,
          End: final,
        };
        if (event.key === 'Escape') {
          reset();
          return;
        }
        if (!Object.hasOwn(keys, event.key)) return;
        event.preventDefault();
        keyboard = true;
        show(keys[event.key]);
      });
      reset();
    }
  }
  if (!customElements.get('dial-sample-chart'))
    customElements.define('dial-sample-chart', SampleChart);
  const attach = async () => {
    const response = await fetch(dataURL);
    if (!response.ok) return;
    const data = await response.json();
    if (!data.points?.length || !data.plot || data.width !== 1320 || data.height !== 2868) return;
    for (const host of document.querySelectorAll(
      '.dial-phone-hero .glass, .dial-example picture',
    )) {
      if (host.querySelector('dial-sample-chart')) continue;
      const chart = document.createElement('dial-sample-chart');
      host.append(chart);
      chart.mount(data);
    }
  };
  const start = () => attach().catch(() => {});
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
