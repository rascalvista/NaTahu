/* Each guide is built from independent, poseable shapes. */
const guides = ['Liška', 'Sova', 'Medvěd', 'Zajíc'];
const colors = ['#d3ff14', '#dda0ff', '#62efda', '#ff9378'];
const ink = '#27033f';
const marks = {
  sound: 'M3 9h4l5-4v14l-5-4H3z M16 8q4 4 0 8 M19 5q7 7 0 14',
  silent: 'M3 9h4l5-4v14l-5-4H3z M16 9l6 6m0-6-6 6',
  full: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  exit: 'M9 3v6H3m12-6v6h6M3 15h6v6m12-6h-6v6',
  back: 'M11 5l-7 7 7 7M4 12h16',
  next: 'M13 5l7 7-7 7M20 12H4',
  play: 'M7 4v16l13-8z',
  pause: 'M8 5v14m8-14v14',
  tick: 'M4 12l5 5L20 6',
  cross: 'M5 5l14 14m0-14L5 19',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  pen: 'M3 21l5-1L21 7l-4-4L4 16z M14 6l4 4',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  help: 'M8 8a4 4 0 1 1 6 3.5q-2 1-2 3M12 18v.2M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  clock: 'M12 7v5l3 2 M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  star: 'M12 2l3 6.5 7 .9-5 5 1.2 7-6.2-3.5-6.2 3.5 1.2-7-5-5 7-.9z',
};
function icon(k) {
  return '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="' + marks[k] + '"/></svg>';
}
function face(i, mood = '', extra = '') {
  const win = mood === 'yay',
    sad = mood === 'oops';
  const dark = ink,
    white = '#fff',
    c = colors[i],
    g = (d, f = c) => '<path fill="' + f + '" d="' + d + '"/>',
    line = (d, w = 4) =>
      '<path fill="none" stroke="' +
      dark +
      '" stroke-width="' +
      w +
      '" stroke-linecap="round" d="' +
      d +
      '"/>';
  function eye(x, y, r, offset = 0) {
    return (
      '<g transform="translate(' +
      x +
      ' ' +
      y +
      ')">' +
      (win
        ? line('M-' + r + ' 3Q0 -17 ' + r + ' 3', 5)
        : '<g class="blink"><ellipse fill="white" rx="' +
          r +
          '" ry="' +
          r * 1.12 +
          '"/><circle class="pupil" cx="' +
          offset +
          '" cy="' +
          (sad ? 5 : 1) +
          '" r="' +
          r * 0.58 +
          '" fill="' +
          dark +
          '"/></g>') +
      '</g>'
    );
  }
  let s = '';
  if (i === 0) {
    s =
      g(
        'M49 103Q19 50 61 5L113 55Q134 48 154 58Q174 45 191 13Q211 71 186 94Q197 135 221 112Q229 110 226 122Q213 166 157 177Q122 184 75 165Q53 157 30 166L43 151Q20 151 12 158Q14 142 30 134Q6 128 3 107Q16 118 36 115Q22 110 20 90Q32 102 49 103Z'
      ) +
      g('M49 88Q39 57 62 20L93 59Q68 63 49 88 M163 62Q185 55 191 35Q197 64 184 80Z', dark) +
      g(
        'M44 145Q64 137 70 140L48 137Q72 114 116 130Q161 149 219 119Q205 170 151 177Q117 182 84 167Q62 156 44 156L53 148Z',
        white
      ) +
      g('M200 119Q212 113 223 116Q224 124 215 132Q205 131 200 119', dark) +
      g(
        sad
          ? 'M85 88Q99 85 128 63Q128 82 85 88M161 67Q182 82 189 83Q173 89 161 67'
          : 'M86 90Q104 49 138 79Q110 69 86 90 M158 79Q175 56 189 83Q175 72 158 79',
        dark
      ) +
      (win
        ? line('M98 116Q116 92 134 115M165 109Q175 90 186 103', 5)
        : '<g transform="translate(0 111)"><g class="blink">' +
          g('M87 -5Q127 -23 150 1Q137 39 87 -5M166 5Q160 -19 187 -17L197 -1Q178 16 166 5', white) +
          g('M87 -5Q112 -24 143 -6Q115 -12 87 -5M165 -5Q171 -22 187 -17L190 -12Q176 -17 165 -5', dark) +
          '<ellipse class="pupil" cx="133" cy="' +
          (sad ? 9 : 5) +
          '" rx="12" ry="12" fill="' +
          dark +
          '"/><ellipse class="pupil" cx="186" cy="-6" rx="8" ry="10" fill="' +
          dark +
          '"/></g></g>') +
      (win
        ? g('M129 143Q161 156 198 139Q172 183 129 143', dark)
        : line(sad ? 'M150 161Q166 146 184 153' : 'M137 145Q162 165 205 140', 3.6));
  } else if (i === 1) {
    s =
      g(
        'M38 61Q25 57 23 34Q33 41 45 40Q31 26 44 5Q42 35 89 34Q124 20 151 31Q184 30 196 3Q204 33 185 54Q196 102 227 103Q220 111 207 111Q212 120 225 120Q218 135 196 136L204 148L177 147Q168 163 163 171L155 160Q140 178 107 185L113 174Q96 181 76 170L65 177L65 163Q43 160 31 142Q12 145 6 132L22 123Q11 124 3 114Q23 113 38 61'
      ) +
      g(
        sad
          ? 'M49 59Q63 59 83 44Q80 66 49 59 M119 44Q142 62 156 59Q133 69 119 44'
          : 'M39 66Q62 37 77 63Q59 51 39 66 M112 61Q134 28 160 60Q136 47 112 61',
        dark
      ) +
      eye(64, 96, 23, -8) +
      eye(134, 102, 29, -10) +
      g(win ? 'M79 129L94 111L109 129L93 157Z' : 'M79 126L94 109L109 126L93 149Z', dark) +
      (win ? line('M86 128h15', 2).replace(dark, c) : '');
  } else if (i === 2) {
    s =
      g('M36 88C-14 40 56 -12 87 39Q117 29 142 39C178 -13 244 52 192 88Q219 168 120 178Q18 177 36 88') +
      g('M48 71Q25 49 54 37L74 50Z M158 49Q186 25 197 55L184 72Z', dark) +
      eye(91, 94, 19, 6) +
      eye(156, 91, 16, 5) +
      g('M95 144Q86 111 134 111Q176 111 181 139Q182 163 138 167Q99 164 95 144', white) +
      g('M119 125Q139 112 160 125Q142 153 119 125', dark) +
      line(sad ? 'M127 155q12-12 25 0' : 'M122 146q18 17 36-2') +
      line('M69 68l24-4M143 63l22 4', 6);
  } else {
    s =
      g(
        'M68 85C25 -10 89 -34 104 73Q114 72 126 78C146 -38 222 -1 161 91Q205 153 160 166Q99 193 41 160Q14 142 52 98Z'
      ) +
      g('M81 79Q51 2 76 21Q87 37 93 76M139 82Q160 7 177 19Q187 32 150 87', white) +
      eye(78, 116, 17, -6) +
      eye(134, 115, 19, -7) +
      g('M85 136Q94 128 109 136L97 146Z', dark) +
      line(sad ? 'M85 157q10-11 25-2' : 'M75 143Q92 162 98 144Q105 159 120 144') +
      line('M46 131l-28-6m28 15-31 6m132-12 53-10m-48 18 42 5', 3);
  }
  return (
    '<svg aria-hidden="true" class="face f' +
    i +
    ' ' +
    mood +
    ' ' +
    extra +
    '" viewBox="0 0 230 190"><g>' +
    s +
    '</g></svg>'
  );
}
