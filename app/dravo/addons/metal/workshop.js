/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Metal's workshop (M5): what making the building takes. The material to order (bars by their stock length, plates by thickness),
 * how every bar is cut, the operations with their amounts and hours, each mark's way through the shop. DOM-free.
 *
 *   NORMS                              minutes for a unit of each operation: a small shop's usual figures, an assumption, not measured
 *   workshopPlan(hall, { crew, price }) → { plan (fab.js cuttingPlan), ops: [{ name, amount, unit, minutes, hours }], hours, days, crew, orderKg, plateKg, cost, route }
 *   workshopReport(hall, opts)         the same as one of the shared core's reports
 */
import { profile, ROLES } from './engine.js';
import { partsOf, cuttingPlan } from './fab.js';

export const NORMS = { saw: 6, hole: 1.5, plateCut: 2.5, weld: 12, blast: 3, paint: 4, mark: 5 };
const r1 = (v) => Math.round(v * 10) / 10;

export function workshopPlan(hall, { crew = 6, price = 0 } = {}) {
  const parts = partsOf(hall), plan = cuttingPlan(hall), rolled = (P) => P.shape === 'C' || P.shape === 'Z';
  const sum = (list, f) => list.reduce((s, p) => s + p.count * f(p), 0), own = parts.members.filter((p) => !rolled(profile(p.profile)));
  const cuts = sum(own, (p) => (p.role === 'brace' ? 4 : 2)), holes = sum(own, (p) => p.holes.length) + sum(parts.plates, (p) => p.holes.length);
  const round = (p) => p.poly.reduce((s, q, i) => { const n = p.poly[(i + 1) % p.poly.length]; return s + Math.hypot(n[0] - q[0], n[1] - q[1]); }, 0) / 1000;
  // a fillet both sides along the plate's long edge: what the plate is welded with, whatever its joint
  const seam = sum(parts.plates.filter((p) => !/calaq lövhəsi|Düyün/.test(p.name)), (p) => 2 * p.l / 1000), painted = plan.paint;
  const ops = [
    ['Mişarla kəsim', cuts, 'kəsik', NORMS.saw], ['Deşmə', holes, 'deşik', NORMS.hole], ['Lövhə kəsimi (plazma, lazer)', sum(parts.plates, round), 'm', NORMS.plateCut],
    ['Yığma və qaynaq', seam, 'm tikiş', NORMS.weld], ['Təmizləmə', painted, 'm²', NORMS.blast], ['Boyama (2 qat)', painted, 'm²', NORMS.paint],
    ['Markalama və yoxlama', plan.pieces, 'ədəd', NORMS.mark],
  ].filter((o) => o[1] > 0).map(([name, amount, unit, minutes]) => ({ name, amount: Math.round(amount), unit, minutes, hours: Math.round(amount * minutes / 60) }));
  const hours = ops.reduce((s, o) => s + o.hours, 0), plateKg = plan.plates.reduce((s, p) => s + p.kg, 0), orderKg = plan.profiles.reduce((s, p) => s + p.kg, 0) + plateKg;
  return { plan, ops, hours, crew, days: Math.ceil(hours / (crew * 8 * 0.85)), orderKg, plateKg, price, cost: price > 0 ? Math.round(orderKg * price) : null, holes, parts };
}

export function workshopReport(hall, opts = {}) {
  const w = workshopPlan(hall, opts), { plan, parts } = w, s = hall.summary, col = (id, label) => ({ id, label });
  // bars cut the same way are one row
  const maps = plan.profiles.flatMap((p) => {
    const by = new Map();
    for (const b of p.bars) {
      const c = new Map(); for (const x of b.parts) { const k = `${x.mark} (${x.length})`; c.set(k, (c.get(k) || 0) + 1); }
      const cut = [...c].map(([k, n]) => (n > 1 ? `${n}×${k}` : k)).join(' + '), key = `${b.special || ''}|${cut}`, g = by.get(key) || { profile: p.profile, stock: b.special ? `${b.special} (xüsusi sifariş)` : p.stock, count: 0, cut, left: Math.round(b.left) };
      g.count++; by.set(key, g);
    }
    return [...by.values()];
  });
  const way = (p) => ['kəsim', p.holes.length ? `${p.holes.length} deşik` : '', p.bent ? 'əymə' : ''].filter(Boolean).join(' → ');
  return {
    title: `İstehsal planı · ${s.title}`, subtitle: `Dravo Metal · ${new Date().toLocaleDateString()}`,
    sections: [
      { title: 'Xülasə', text: [`${plan.pieces} hissə, ${plan.marks} marka · sifariş ${r1(w.orderKg / 1000)} t (lövhə ${r1(w.plateKg / 1000)} t) · boya sahəsi ${plan.paint} m²`,
        `Təxminən ${w.hours} adam-saat; ${w.crew} işçi ilə ${w.days} iş günü (8 saat, 85 % məhsuldarlıq)`, w.cost ? `Material: ${w.cost.toLocaleString('az')} (${w.price} / kq)` : '',
        'Vaxt normaları kiçik sexin adi rəqəmləridir, fərziyyədir: öz sexinizin normaları ilə yoxlayın. Konstruktiv hesab deyil.'].filter(Boolean).join('\n') },
      { title: 'Əməliyyatlar', table: { columns: [col('name', 'Əməliyyat'), col('amount', 'Həcm'), col('unit', 'Vahid'), col('minutes', 'dəq/vahid'), col('hours', 'Adam-saat')], rows: w.ops }, total: `Cəmi ${w.hours} adam-saat` },
      { title: 'Profil sifarişi', table: { columns: [col('profile', 'Profil'), col('stock', 'Zavod uzunluğu, mm'), col('bars', 'Say'), col('metres', 'Metr'), col('waste', 'Tullantı, %'), col('kg', 'kq')],
        rows: plan.profiles.map((p) => ({ profile: p.profile, stock: p.stock || 'ölçü ilə (diyirləmə)', bars: p.stock ? p.bars.length : p.pieces, metres: p.metres, waste: p.stock ? p.waste : 0, kg: p.kg })) } },
      plan.plates.length && { title: 'Lövhə sifarişi', table: { columns: [col('t', 'Qalınlıq, mm'), col('count', 'Hissə'), col('area', 'm² (netto)'), col('kg', 'kq')], rows: plan.plates } },
      maps.length && { title: 'Kəsim xəritəsi', table: { columns: [col('profile', 'Profil'), col('stock', 'Çubuq, mm'), col('count', 'Say'), col('cut', 'Kəsilir'), col('left', 'Qalıq, mm')], rows: maps } },
      { title: 'Markalar', table: { columns: [col('mark', 'Marka'), col('name', 'Element'), col('size', 'Ölçü'), col('count', 'Say'), col('way', 'Yol')],
        rows: [...parts.members.map((p) => ({ mark: p.mark, name: ROLES[p.role], size: `${p.profile}, L ${Math.round(p.length)}`, count: p.count, way: way(p) })), ...parts.plates.map((p) => ({ mark: p.mark, name: p.name, size: `${Math.round(p.l)}×${Math.round(p.w)}×${p.t}`, count: p.count, way: way(p) }))] } },
    ].filter(Boolean),
  };
}
