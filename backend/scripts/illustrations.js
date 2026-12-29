// Desenha as ilustrações da loja (SVG) em frontend/assets/images/ilustracoes.
// Uso: npm run illustrations. Os arquivos gerados são versionados; rode de novo só ao mudar um desenho.
// Produtos: demo-001.svg a demo-023.svg (mesma ordem do seed) e demo-0XX-detalhe.svg (aproximação).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../frontend/assets/images/ilustracoes');

// ───────────── Cores e formas básicas ─────────────
const C = {
  white: '#FFFFFF', cream: '#FBF7F2', sand: '#F5EFE8', sand2: '#E9DDD0', sand3: '#D9C6B2', espresso: '#30231D', walnut: '#765039',
  gold: '#D5A66A', wood: '#B98556', woodL: '#D3A878', woodD: '#8E6142', green: '#3F5B4B', sage: '#A3A48C', clay: '#A65A3A',
  rose: '#D8B9AC', mustard: '#D9A21B', teal: '#4E7F80', gray: '#A19C97', grayD: '#77716C', graphite: '#46423F', metal: '#5B524C',
};
const r = (x, y, w, h, fill, rx = 0, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" ${extra}/>`;
const c = (x, y, rad, fill, extra = '') => `<circle cx="${x}" cy="${y}" r="${rad}" fill="${fill}" ${extra}/>`;
const e = (x, y, rx, ry, fill, extra = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" ${extra}/>`;
const p = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const l = (d, stroke, w = 6, extra = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const g = (x, y, s, body) => `<g transform="translate(${x} ${y}) scale(${s})">${body}</g>`;
const shade = (x, y, w, h, rx = 0, o = 0.12) => r(x, y, w, h, C.espresso, rx, `opacity="${o}"`);
const shadow = (x, w, y = 822) => e(x, y, w, 16, C.espresso, 'opacity=".16"');
const times = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
/** Veios de madeira dentro de um retângulo. */
const grain = (x, y, w, h, n = 4, color = C.woodD) => times(n, (i) => { const yy = y + (h * (i + 1)) / (n + 1); return l(`M${x + 14} ${yy}q${w * 0.25} ${i % 2 ? 7 : -7} ${w * 0.5} 0t${w * 0.5 - 28} 0`, color, 2.5, 'opacity=".35"'); });
const leg = (x, y, h, color, w = 22, tilt = 0) => p(`M${x} ${y}h${w}l${tilt - w * 0.22} ${h}h${-w * 0.56}z`, color);

// ───────────── Objetos de apoio ─────────────
const plant = (x, y, s = 1) => g(x, y, s, [
  p('M0-95C-10-190-70-230-105-235C-100-170-60-115 0-95z', C.green), p('M0-95C5-200 60-260 95-275C105-190 60-120 0-95z', '#55745F'),
  p('M0-95C-20-220-10-300 5-330C35-270 30-170 0-95z', '#6B8A73'), p('M0-95C40-160 100-170 135-160C110-110 55-90 0-95z', C.green),
  p('M-52-100h104l-14 100h-76z', C.clay), r(-58, -112, 116, 24, '#B9694A', 6)].join(''));
const vase = (x, y, color = C.white) => g(x, y, 1, [l('M0-80q-6-60-34-100M0-80q2-70 8-120M0-80q12-50 40-84', C.walnut, 4), e(-36, -186, 11, 20, C.gold), e(9, -206, 11, 22, C.gold), e(43, -170, 11, 20, C.gold), p('M-14-84h28c0 22 22 30 22 54s-14 30-36 30s-36-6-36-30s22-32 22-54z', color)].join(''));
const books = (x, y) => [r(x, y - 18, 104, 18, C.teal, 3), r(x + 8, y - 34, 90, 16, C.gold, 3), r(x + 2, y - 52, 84, 18, C.clay, 3)].join('');
const frame = (x, y, w, h, a = C.gold, b = C.clay) => [r(x, y, w, h, C.walnut, 4), r(x + 10, y + 10, w - 20, h - 20, C.cream, 2), c(x + w * 0.6, y + h * 0.36, w * 0.14, a), p(`M${x + 10} ${y + h * 0.72}q${w * 0.25}${-h * 0.24} ${w * 0.5}${-h * 0.05}t${w * 0.5 - 20}${-h * 0.05}V${y + h - 10}H${x + 10}z`, b)].join('');
const pendant = (x, len, color = C.gold, s = 1) => g(x, 0, 1, [l(`M0 0V${len}`, C.espresso, 5), g(0, len, s, [r(-16, 0, 32, 30, C.espresso, 6), p('M-34 28h68q62 34 70 112h-208q8-78 70-112z', color), p('M-34 28h22q-46 44-56 112h-36q8-78 70-112z', C.white, 'opacity=".22"'), e(0, 140, 104, 12, C.espresso, 'opacity=".45"'), e(0, 146, 32, 18, '#FFF1CF')].join(''))].join(''));

// ───────────── Móveis (apoiados em y = 820, centrados em x = 600) ─────────────
function sofa({ body, dark, light, seats = 3, arm = 110, legs = C.woodD, tufted = false, stitched = false, pillows = [] }) {
  const x0 = 170; const w = 860; const inner = w - arm * 2; const sw = inner / seats;
  return [shadow(600, 450), leg(215, 770, 52, legs, 26, -8), leg(960, 770, 52, legs, 26, 14),
    tufted ? p('M215 700V470q0-66 70-66h100q60-34 215-34t215 34h100q70 0 70 66v230z', body) : r(x0 + 40, 420, w - 80, 290, body, 44),
    tufted ? times(3, (row) => times(9 - (row % 2), (i) => { const x = 280 + (row % 2) * 40 + i * 80; const y = 440 + row * 62; return l(`M${x - 40} ${y - 31}L${x} ${y}L${x + 40} ${y - 31}M${x - 40} ${y + 31}L${x} ${y}L${x + 40} ${y + 31}`, dark, 3, 'opacity=".5"') + c(x, y, 7, dark); }))
      : times(seats, (i) => r(x0 + arm + i * sw + 5, 450, sw - 10, 190, light, 28)),
    pillows.map(([x, color, rot]) => `<g transform="translate(${x} 555) rotate(${rot})">${r(-68, -68, 136, 136, color, 24)}${l('M-40-40L40 40M40-40L-40 40', C.white, 4, 'opacity=".35"')}</g>`).join(''),
    r(x0 + 30, 690, w - 60, 88, dark, 18), times(seats, (i) => r(x0 + arm + i * sw + 3, 618, sw - 6, 98, light, 24) + shade(x0 + arm + i * sw + 20, 700, sw - 40, 6, 3)),
    r(x0, 530, arm, 250, body, arm * 0.42), r(x0 + w - arm, 530, arm, 250, body, arm * 0.42), shade(x0 + arm - 14, 575, 14, 190, 7), shade(x0 + w - arm, 575, 14, 190, 7),
    stitched && [l(`M${x0 + 18} 590v165M${x0 + w - 18} 590v165`, C.sand2, 3, 'stroke-dasharray="10 12"'), times(seats, (i) => l(`M${x0 + arm + i * sw + 32} 474h${sw - 64}M${x0 + arm + i * sw + 28} 640h${sw - 56}`, C.sand2, 3, 'stroke-dasharray="10 12"'))].join('')].filter(Boolean).join('');
}
const armchair = () => [shadow(560, 370), leg(330, 760, 62, C.woodD, 24, -10), leg(610, 760, 62, C.woodD, 24, 14), p('M310 700V420q0-120 175-120t175 120v280z', C.mustard), p('M300 560V400q0-52 36-52q26 0 26 52v160zM670 560V400q0-52-36-52q-26 0-26 52v160z', '#C28F12'),
  r(362, 380, 246, 250, '#E4B53C', 60), r(345, 625, 280, 90, '#E9BF50', 28), r(330, 700, 310, 70, '#B98710', 18), r(275, 550, 92, 220, C.mustard, 40), r(603, 550, 92, 220, C.mustard, 40), l('M485 410v170', '#C28F12', 5, 'opacity=".55"'),
  leg(770, 770, 52, C.woodD, 20, -6), leg(905, 770, 52, C.woodD, 20, 8), r(738, 670, 220, 108, C.mustard, 34), r(738, 668, 220, 48, '#E9BF50', 24)].join('');
const bedSide = () => [shadow(600, 460), r(150, 370, 86, 440, C.sand3, 30), times(4, (i) => l(`M168 ${450 + i * 70}h50`, C.walnut, 4, 'opacity=".35"')), r(200, 690, 850, 84, C.sand3, 18), leg(260, 770, 50, C.woodD, 26), leg(980, 770, 50, C.woodD, 26), r(222, 590, 820, 112, C.white, 36), shade(240, 690, 790, 8, 4),
  r(238, 500, 220, 110, C.cream, 46, 'stroke="#D9C6B2" stroke-width="4"'), r(300, 520, 190, 92, C.rose, 40), p('M480 582h510q58 0 58 58v92q-140 26-284 4t-284 6z', C.sage), p('M480 582h120v154q-60 0-120 6z', C.cream), l('M660 600q24 60 6 128M790 598q18 64 0 140M920 600q22 62 6 138', C.espresso, 4, 'opacity=".16"')].join('');
const bedFront = () => [shadow(600, 390), r(230, 360, 740, 370, C.walnut, 54), times(5, (i) => l(`M${353 + i * 123} 385v170`, C.espresso, 4, 'opacity=".3"')), leg(280, 770, 50, C.espresso, 30), leg(890, 770, 50, C.espresso, 30), r(250, 560, 700, 215, C.white, 40),
  r(290, 490, 280, 130, C.cream, 48, 'stroke="#D9C6B2" stroke-width="4"'), r(630, 490, 280, 130, C.cream, 48, 'stroke="#D9C6B2" stroke-width="4"'), r(490, 535, 220, 100, C.gold, 40), p('M240 660q0-36 36-36h648q36 0 36 36v116q-360 22-720 0z', C.clay), p('M240 660q0-36 36-36h648q36 0 36 36v24H240z', '#C98A6C'), l('M400 700q14 40 2 76M600 700v80M800 700q-14 40-2 76', C.espresso, 4, 'opacity=".18"')].join('');
const nightstand = () => [shadow(600, 220), leg(425, 740, 82, C.woodD, 26, -8), leg(750, 740, 82, C.woodD, 26, 12), r(400, 430, 400, 320, C.woodL, 34), r(432, 462, 336, 130, C.woodD, 18), books(470, 592), r(432, 612, 336, 108, C.wood, 16), grain(432, 612, 336, 108, 2), c(600, 666, 11, C.espresso), g(700, 430, 0.8, [r(-10, -110, 20, 104, C.espresso, 6), e(0, -4, 48, 10, C.espresso), p('M-50-230h100l34 124h-168z', C.gold)].join(''))].join('');
const chairSide = (x, flip, color) => `<g transform="translate(${x} 0) scale(${flip} 1)">${p('M-62 420q-10-6 0-14q16-10 24 4l22 196h-30z', color)}${r(-50, 606, 150, 30, color, 14)}${leg(-46, 632, 188, C.woodD, 18, -14)}${leg(76, 632, 188, C.woodD, 18, 16)}</g>`;
const tableLong = () => [shadow(600, 480), chairSide(290, 1, C.sage), chairSide(910, -1, C.sage), r(180, 520, 840, 48, C.wood, 12), grain(180, 520, 840, 48, 2), p('M330 568h80l-20 252h-50zM790 568h80l-10 252h-50z', C.woodD), r(390, 690, 420, 24, C.woodD, 6), vase(600, 520), e(420, 512, 56, 10, C.white), e(780, 512, 56, 10, C.white)].join('');
const tableRound = () => [shadow(600, 270), leg(450, 540, 282, C.woodL, 28, -70), leg(722, 540, 282, C.woodL, 28, 78), leg(540, 545, 250, C.woodD, 24, -20), leg(636, 545, 250, C.woodD, 24, 26), e(600, 536, 330, 40, C.sand3), e(600, 520, 330, 40, C.white), vase(560, 520, C.clay), e(710, 516, 62, 12, C.sand2), c(700, 502, 20, C.gold), c(728, 504, 18, C.clay)].join('');
const chairPadded = () => [shadow(600, 210), leg(450, 640, 182, C.wood, 30, -26), leg(720, 640, 182, C.wood, 30, 30), leg(510, 640, 160, C.woodD, 22), leg(668, 640, 160, C.woodD, 22), p('M420 590q-30-230 50-262q130-36 260 0q80 32 50 262z', C.gray), p('M470 575q-18-176 30-200q100-22 200 0q48 24 30 200z', '#B8B3AE'), l('M600 372v190', C.grayD, 5, 'opacity=".5"'), r(405, 565, 390, 92, C.grayD, 42), r(405, 555, 390, 72, '#B8B3AE', 36)].join('');
const chairShell = (x = 600, color = C.mustard, s = 1) => g(x - 600 * s, 820 - 820 * s, s, [shadow(600, 190), l('M480 640L440 815M720 640L760 815M540 640L520 800M660 640L680 800', C.metal, 14), p('M430 380q0-70 170-70t170 70q12 120-18 220q-10 60-152 60t-152-60q-30-100-18-220z', color), p('M470 392q0-36 130-36t130 36q8 90-14 176q-116 26-232 0q-22-86-14-176z', C.white, 'opacity=".16"'), p('M432 590q168 50 336 0q-8 78-168 78t-168-78z', C.espresso, 'opacity=".14"'), r(560, 396, 80, 26, C.espresso, 13, 'opacity=".22"')].join(''));
const wardrobe = () => [shadow(600, 260), r(390, 780, 420, 40, C.espresso, 4), r(370, 190, 460, 600, C.woodD, 14), r(386, 206, 210, 568, C.wood, 6), r(604, 206, 210, 568, C.wood, 6), times(5, (i) => l(`M${420 + i * 36} 226q${i % 2 ? 12 : -12} 260 0 530M${638 + i * 36} 226q${i % 2 ? -12 : 12} 260 0 530`, C.woodD, 3, 'opacity=".35"')), r(574, 430, 14, 130, C.espresso, 7), r(612, 430, 14, 130, C.espresso, 7)].join('');
const tower = () => [shadow(600, 190), r(440, 180, 320, 640, C.woodL, 10), r(456, 196, 288, 170, C.wood, 6), r(456, 640, 288, 164, C.wood, 6), grain(456, 196, 288, 170, 4), grain(456, 640, 288, 164, 4), r(456, 382, 138, 116, C.woodD, 4), r(606, 382, 138, 116, C.woodD, 4), r(456, 510, 288, 116, C.woodD, 4), g(640, 498, 0.62, books(0, 0)), g(525, 498, 0.34, plant(0, 0)), g(500, 626, 0.9, books(0, 0)), g(680, 626, 0.42, vase(0, 0)), c(600, 340, 9, C.espresso), c(600, 666, 9, C.espresso)].join('');
const tvPanel = () => [r(170, 250, 860, 400, C.white, 14, 'stroke="#D9C6B2" stroke-width="4"'), r(850, 250, 180, 400, C.wood, 12), times(5, (i) => l(`M${880 + i * 30} 262v376`, C.woodD, 5, 'opacity=".5"')), r(260, 300, 520, 290, C.espresso, 14), r(274, 314, 492, 262, '#4A3A32', 6), p('M274 576L520 314h130L404 576z', C.white, 'opacity=".07"'), r(170, 670, 860, 96, C.woodL, 12), r(182, 682, 270, 72, C.wood, 6), r(748, 682, 270, 72, C.wood, 6), r(464, 682, 272, 72, C.woodD, 6), g(520, 754, 0.7, books(0, 0)), g(940, 670, 0.5, plant(0, 0)), shadow(600, 420, 826)].join('');
const cane = (x) => [r(x, 600, 250, 150, C.woodD, 8), r(x + 16, 616, 218, 118, '#EAD6B4', 4), times(10, (i) => l(`M${x + 24 + i * 22} 618v114`, C.woodD, 2, 'opacity=".4"')), times(5, (i) => l(`M${x + 18} ${632 + i * 22}h214`, C.woodD, 2, 'opacity=".4"')), times(9, (i) => l(`M${x + 24 + i * 22} 622l22 106`, C.woodD, 1.6, 'opacity=".3"'))].join('');
const rack = () => [shadow(600, 440), leg(230, 765, 56, C.woodD, 24, -10), leg(945, 765, 56, C.woodD, 24, 14), r(180, 580, 840, 190, C.woodL, 16), cane(200), cane(750), r(466, 600, 268, 150, C.woodD, 8), g(500, 750, 1, books(0, 0)), r(630, 716, 86, 34, C.espresso, 6), g(300, 580, 0.6, vase(0, 0)), plant(880, 580, 0.62), c(560, 420, 120, C.gold), c(560, 420, 104, C.cream), p('M490 490L630 344', 'none', `stroke="${C.white}" stroke-width="16" stroke-linecap="round"`)].join('');
const monitor = (x, y) => [r(x - 14, y - 60, 28, 56, C.metal), r(x - 60, y - 12, 120, 12, C.metal, 6), r(x - 145, y - 230, 290, 176, C.espresso, 12), r(x - 133, y - 218, 266, 152, '#5C7F7F', 4), c(x + 50, y - 160, 24, C.gold), p(`M${x - 133} ${y - 100}q66-60 133-20t133-16v70h-266z`, C.sand2)].join('');
const deskTrestle = () => [shadow(600, 430), l('M300 580L245 815M300 580L370 815M900 580L830 815M900 580L955 815', C.woodD, 22), l('M268 720h76M856 720h76', C.woodD, 14), r(190, 540, 820, 40, C.woodL, 10), grain(190, 540, 820, 40, 2), monitor(560, 540), g(790, 540, 1, books(0, 0)), g(300, 540, 0.4, plant(0, 0)), r(716, 500, 40, 40, C.white, 8)].join('');
const deskLift = () => [shadow(600, 400), r(330, 520, 44, 280, C.metal, 6), r(826, 520, 44, 280, C.metal, 6), r(338, 460, 28, 100, C.gray, 4), r(834, 460, 28, 100, C.gray, 4), r(270, 794, 164, 26, C.espresso, 12), r(766, 794, 164, 26, C.espresso, 12), r(374, 560, 452, 20, C.metal), r(200, 440, 800, 36, C.sand3, 10), l('M1050 700V420M1025 450l25-30l25 30M1025 670l25 30l25-30', C.gold, 9), monitor(520, 440), l('M740 440v-86l64-54', C.espresso, 10), p('M790 270l52 40l-56 34z', C.gold), r(660, 424, 74, 16, C.clay, 4)].join('');
const chairSwivel = () => [shadow(600, 210), l('M600 650v110', C.metal, 26), l('M600 760L430 800M600 760L770 800M600 760L600 806M600 760L510 812M600 760L690 812', C.metal, 14), times(5, (i) => c([430, 510, 600, 690, 770][i], [808, 816, 816, 816, 808][i], 13, C.espresso)), p('M440 560q-28-210 34-250q126-34 252 0q62 40 34 250z', C.teal), times(6, (i) => l(`M${486 + i * 46} 330v210`, C.white, 3, 'opacity=".28"')), times(5, (i) => l(`M462 ${350 + i * 42}h276`, C.white, 3, 'opacity=".28"')), l('M430 500q-46 0-46 60v50h60M770 500q46 0 46 60v50h-60', C.woodD, 20), r(420, 566, 360, 84, '#3F6A6B', 38), r(420, 558, 360, 62, '#649798', 31)].join('');
const kitchen = () => [r(140, 180, 330, 210, C.graphite, 8), r(730, 180, 330, 210, C.graphite, 8), l('M305 190v190M895 190v190', C.espresso, 5), p('M520 180h160l40 150H480z', C.gray), r(480, 330, 240, 26, C.metal, 4), shadow(600, 480), r(150, 796, 900, 26, C.espresso), r(130, 540, 940, 36, C.sand3, 6), r(140, 576, 920, 222, C.graphite), times(3, (i) => l(`M${370 + i * 230} 580v214`, C.espresso, 6)), r(388, 596, 196, 180, C.espresso, 10), r(404, 636, 164, 112, '#6A5143', 8), l('M420 616h132', C.gray, 7), l('M160 650h190M160 724h190M620 650h190', C.espresso, 5), l('M225 612h64M225 686h64M225 758h64M685 612h64M685 720h64M920 612h64', C.gold, 8), r(420, 528, 140, 12, C.espresso, 5), r(440, 470, 96, 58, C.clay, 10), l('M430 484h-14M546 484h14', C.clay, 10), l('M860 540v-80q0-34 34-34t34 34v14', C.gray, 12), g(230, 540, 0.38, plant(0, 0)), g(700, 540, 0.62, books(0, 0))].join('');
const stoolLow = () => [shadow(600, 190), leg(440, 440, 382, C.woodL, 34, -36), leg(726, 440, 382, C.woodL, 34, 42), leg(520, 440, 350, C.wood, 26, -10), leg(654, 440, 350, C.wood, 26, 16), r(436, 650, 330, 22, C.wood, 8), r(405, 400, 390, 54, C.woodL, 16), grain(405, 400, 390, 54, 2)].join('');
const stoolHigh = () => [shadow(600, 180), leg(480, 480, 342, C.woodL, 28, -50), leg(692, 480, 342, C.woodL, 28, 56), leg(540, 480, 320, C.wood, 22, -16), leg(640, 480, 320, C.wood, 22, 22), l('M470 690h260', C.espresso, 12), p('M440 260q0-54 160-54t160 54q10 90-10 170q-10 66-150 66t-150-66q-20-80-10-170z', C.espresso), p('M476 272q0-30 124-30t124 30q8 64-8 130q-116 24-232 0q-16-66-8-130z', C.white, 'opacity=".1"'), p('M442 426q158 46 316 0q-10 78-158 78t-158-78z', '#1E1512')].join('');
const lampCopper = () => [p('M430 500L250 820h700L770 500z', '#FFE9BE', 'opacity=".6"'), pendant(600, 220, '#C27B4E', 1.75), shadow(600, 250), r(330, 760, 540, 30, C.wood, 8), leg(400, 790, 32, C.woodD, 24), leg(776, 790, 32, C.woodD, 24), g(600, 760, 0.6, vase(0, 0))].join('');
const lampDesk = () => [p('M690 372L560 820h400L812 440z', '#FFE9BE', 'opacity=".7"'), shadow(520, 190), e(480, 804, 130, 20, C.espresso), r(350, 784, 260, 22, C.espresso, 11), l('M480 784L400 540L640 340', C.graphite, 18), c(400, 540, 20, C.gold), c(480, 780, 16, C.gold), c(640, 340, 18, C.gold), '<g transform="translate(700 372) rotate(-32)">', p('M-46-66h60q70 20 84 132h-196q6-100 52-132z', C.clay), p('M-46-66h20q-40 40-44 132h-28q6-100 52-132z', C.white, 'opacity=".22"'), '</g>', g(700, 806, 1.1, books(0, 0))].join('');

// ───────────── Produtos, na ordem do seed: [desenho, parede, piso, foco do detalhe] ─────────────
const leather = { body: '#B4713F', dark: '#8C532B', light: '#C6834E' };
const olive = { body: C.green, dark: '#2F4639', light: '#506F5D' };
const linen = { body: C.gray, dark: C.grayD, light: '#B8B3AE' };
const PRODUCTS = [
  [() => sofa({ ...leather, stitched: true }), C.sand, C.sand2, [330, 590]],
  [() => sofa({ ...olive, arm: 72, legs: C.wood, pillows: [[320, C.gold, -8]] }), '#EFE6D8', '#DCCBB6', [360, 590]],
  [() => sofa({ ...linen, seats: 2, tufted: true, pillows: [[340, C.teal, -10], [860, C.teal, 10]] }), C.sand2, C.sand3, [600, 500]],
  [armchair, '#F3E9DC', C.sand2, [500, 520]],
  [bedSide, C.sand, C.sand2, [360, 560]], [bedFront, C.sand2, C.sand3, [600, 590]], [nightstand, '#EFE6D8', '#DCCBB6', [600, 550]],
  [tableLong, C.sand, C.sand2, [600, 540]], [tableRound, C.sand2, C.sand3, [600, 500]], [chairPadded, '#F3E9DC', C.sand2, [600, 520]],
  [() => chairShell(860, C.sage, 0.82) + chairShell(330, C.rose, 0.82) + chairShell(600, C.mustard), '#EFE6D8', '#DCCBB6', [600, 480]],
  [wardrobe, C.sand, C.sand2, [600, 480]], [tower, C.sand2, C.sand3, [600, 480]], [tvPanel, '#EFE6D8', '#DCCBB6', [820, 560]], [rack, C.sand, C.sand2, [400, 640]],
  [deskTrestle, C.sand2, C.sand3, [560, 480]], [deskLift, '#F3E9DC', C.sand2, [560, 420]], [chairSwivel, C.sand, C.sand2, [600, 470]],
  [kitchen, C.sand, C.sand2, [480, 620]], [stoolLow, C.sand2, C.sand3, [600, 500]], [stoolHigh, '#F3E9DC', C.sand2, [600, 420]],
  [lampCopper, '#EFE6D8', '#DCCBB6', [600, 380]], [lampDesk, C.sand, C.sand2, [600, 460]],
];

const svg = (w, h, body, box = `0 0 ${w} ${h}`) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${box}">${body}</svg>\n`;
const room = (w, h, floor, wall, ground, body) => [r(0, 0, w, h, wall), r(0, floor, w, h - floor, ground), r(0, floor - 12, w, 12, C.white, 0, 'opacity=".55"'), body].join('');
const windowArch = (x, y, s = 1) => g(x, y, s, [p('M0 420V150a150 150 0 0 1 300 0v270z', C.white), p('M16 404V150a134 134 0 0 1 268 0v254z', '#DCE5DF'), c(200, 150, 44, '#F3D9A8'), p('M16 330q70-70 140-30t128-20v124H16z', C.sage), l('M150 16v388M16 230h268', C.white, 10)].join(''));
const rug = (x, y, w) => e(x, y, w, w * 0.1, C.rose, 'opacity=".75"') + e(x, y, w * 0.82, w * 0.078, 'none', `stroke="${C.white}" stroke-width="5" opacity=".7"`);

// Cenas: banners com os elementos principais à direita (o texto fica à esquerda).
const SCENES = {
  'banner-sala': [1900, 800, () => room(1900, 800, 640, '#E6D6C5', '#CDB499', [windowArch(1500, 110, 1), frame(940, 130, 150, 190), frame(1110, 170, 120, 150, C.clay, C.sage), rug(1050, 715, 560), g(480, -30, 0.92, sofa({ ...linen, pillows: [[330, C.gold, -8], [860, C.clay, 9]] })), plant(480, 725, 1.15), g(1300, 225, 0.6, armchair())].join(''))],
  'banner-sofas': [1900, 800, () => room(1900, 800, 640, '#D9C6B2', '#B99C80', [c(1090, 300, 210, C.gold, 'opacity=".45"'), rug(1090, 720, 560), g(470, -70, 1, sofa({ ...olive, arm: 72, legs: C.wood, pillows: [[330, C.gold, -8], [450, C.rose, 6]] })), pendant(1750, 120, C.clay, 1), plant(1590, 740, 1.1)].join(''))],
  'banner-cozinha': [1900, 800, () => room(1900, 800, 660, '#E9DDD0', '#CDB499', [g(620, -130, 1, kitchen()), g(1370, 166, 0.7, stoolHigh())].join(''))],
  'sala-estar': [1500, 1000, () => room(1500, 1000, 790, '#EFE6D8', '#D9C6B2', [windowArch(130, 150, 1.15), frame(760, 190, 170, 210), frame(955, 235, 130, 160, C.clay, C.sage), pendant(1290, 210, C.gold, 1), rug(790, 890, 600), g(180, 60, 1, sofa({ ...linen, pillows: [[330, C.rose, -8], [860, C.gold, 8]] })), g(1020, 440, 0.55, tableRound()), plant(190, 890, 1.2)].join(''))],
  entrada: [1100, 1300, () => room(1100, 1300, 1000, '#D9C6B2', '#B99C80', [windowArch(620, 180, 1.2), frame(160, 330, 190, 240), pendant(420, 230, C.gold, 1.1), rug(550, 1120, 470), g(20, 290, 1, armchair()), plant(130, 1090, 1.35)].join(''))],
  sobre: [1200, 900, () => room(1200, 900, 760, '#EFE6D8', '#D9C6B2', [windowArch(60, 110, 0.9), g(110, 70, 0.92, rack()), g(1000, 0, 1, pendant(0, 190, C.clay, 0.9))].join(''))],
};

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const tidy = (s) => s.replace(/ \/>/g, '/>').replace(/ rx="0"/g, '');
PRODUCTS.forEach(([draw, wall, floor, [fx, fy]], i) => {
  const name = `demo-${String(i + 1).padStart(3, '0')}`;
  const body = room(1200, 1000, 760, wall, floor, draw());
  fs.writeFileSync(path.join(OUT, `${name}.svg`), tidy(svg(1200, 1000, body)));
  const x = Math.min(Math.max(fx - 300, 0), 600); const y = Math.min(Math.max(fy - 250, 0), 500);
  fs.writeFileSync(path.join(OUT, `${name}-detalhe.svg`), tidy(svg(1200, 1000, body, `${x} ${y} 600 500`)));
});
for (const [name, [w, h, draw]] of Object.entries(SCENES)) fs.writeFileSync(path.join(OUT, `${name}.svg`), tidy(svg(w, h, draw())));
console.log(`✔ ${fs.readdirSync(OUT).length} ilustrações em ${path.relative(process.cwd(), OUT)}`);
