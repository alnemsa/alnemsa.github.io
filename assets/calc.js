/* Österreich Brutto-Netto 2027 – Berechnungslogik
   Quellen: §33 EStG 1988 idF Inflationsanpassungsverordnung 2027 (BGBl. II Nr. 260/2026),
   §67 EStG 1988, WKO Beitragswesen Dienstnehmer 2027, BMF Brutto-Netto-Rechner 2027. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ATCalc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const P = {
    year: 2027,
    tariff: [[13846, 0], [22491, 0.20], [37285, 0.30], [71960, 0.40], [107236, 0.48], [1000000, 0.50], [Infinity, 0.55]],
    vab: 508,          // Verkehrsabsetzbetrag
    wkp: 132,          // Werbungskostenpauschale
    szFree: 620,       // Freibetrag für sonstige Bezüge (§67 Abs 1)
    szRate: 0.06,      // begünstigter Steuersatz auf Sonderzahlungen
    hbgMonthly: 7410,  // monatliche Höchstbeitragsgrundlage
    hbgSZ: 14820,      // Höchstbeitragsgrundlage Sonderzahlungen (jährlich)
    kv: 3.87, pv: 10.25, ak: 0.5,
    wbf: 0.5, wbfWien: 0.75,
    avBrackets: [2327, 2539, 2751],
    avExisting: [0.5, 1.5, 2.5, 2.95],
    avNew2027: [1.0, 2.0, 2.95, 2.95],
    fbU18: 2000.16, fb18: 700.08,
    avab: [0, 626, 847], avabEach: 280,
    geringfuegig: 551.10,
    // Werte für die Anzeige / Info-Seiten
    fbMonthly: 166.68, fb18Monthly: 58.34
  };

  function avRate(gross, isNew) {
    const b = P.avBrackets;
    const table = isNew ? P.avNew2027 : P.avExisting;
    if (gross <= b[0]) return table[0];
    if (gross <= b[1]) return table[1];
    if (gross <= b[2]) return table[2];
    return table[3];
  }

  function tariffTax(x) {
    let tax = 0, prev = 0;
    for (const [limit, rate] of P.tariff) {
      if (x <= limit) { tax += (x - prev) * rate; break; }
      tax += (limit - prev) * rate;
      prev = limit;
    }
    return Math.max(0, tax);
  }

  function marginalRate(x) {
    let prev = 0;
    for (const [limit, rate] of P.tariff) {
      if (x <= limit) return rate;
      prev = limit;
    }
    return 0.55;
  }

  function avabAmount(children) {
    if (children <= 0) return 0;
    if (children <= 2) return P.avab[children];
    return P.avab[2] + (children - 2) * P.avabEach;
  }

  /* opts: {gross, state ('Wien'|...), newEmployment (bool), childrenU18, children18,
            fbShare (1|0.75|0.5|0.25), singleEarner (bool), payments (12|14)} */
  function calc(opts) {
    const o = Object.assign({gross: 0, state: 'Wien', newEmployment: false, childrenU18: 0,
      children18: 0, fbShare: 1, singleEarner: false, payments: 14}, opts);
    const gross = Math.max(0, Number(o.gross) || 0);
    const payments = o.payments === 12 ? 12 : 14;
    const szCount = payments - 12;                    // 0 oder 2 Sonderzahlungen
    const wbf = o.state === 'Wien' ? P.wbfWien : P.wbf;

    const res = {gross, state: o.state, payments, wbf, year: P.year};

    if (gross <= P.geringfuegig) {
      Object.assign(res, {
        geringfuegig: true, svMonthly: 0, svRate: 0, szSv: 0, taxMonthly: 0,
        taxAnnual: 0, szTax: 0, szNet: gross, netMonthly: gross,
        netAnnual: gross * payments, marginal: 0, svAnnual: 0
      });
      return res;
    }

    const av = avRate(gross, o.newEmployment);
    const svRate = P.kv + P.pv + P.ak + wbf + av;
    const szRate = P.kv + P.pv + av;
    const svMonthly = Math.min(gross, P.hbgMonthly) * svRate / 100;
    const szSv = Math.min(szCount * gross, P.hbgSZ) * szRate / 100;

    const progBase = 12 * (gross - svMonthly) - P.wkp;
    const taxGross = tariffTax(progBase);

    const children = (o.childrenU18 || 0) + (o.children18 || 0);
    const fb = (o.childrenU18 || 0) * P.fbU18 * o.fbShare + (o.children18 || 0) * P.fb18 * o.fbShare;
    const avab = o.singleEarner ? avabAmount(children) : 0;
    const taxAfter = Math.max(0, taxGross - P.vab - avab - fb);

    const szNetTotal = szCount * gross - szSv;
    const szTax = (taxGross > 0 && szCount > 0) ? P.szRate * Math.max(0, szNetTotal - P.szFree) : 0;

    // Aufteilung der Sonderzahlungen: der Freibetrag wirkt auf die erste Sonderzahlung
    let szTaxFirst = 0, szTaxSecond = 0;
    if (szCount === 2) {
      const half = szNetTotal / 2;
      szTaxFirst = P.szRate * Math.max(0, half - P.szFree);
      szTaxSecond = szTax - szTaxFirst;
    }

    const taxMonthly = taxAfter / 12;
    const netMonthly = gross - svMonthly - taxMonthly;
    const szNet = szCount ? (szNetTotal - szTax) / szCount : 0;
    const netAnnual = 12 * netMonthly + szCount * szNet;
    const svAnnual = 12 * svMonthly + szSv;

    Object.assign(res, {
      geringfuegig: false, av, svRate, svMonthly, svAnnual, szRate, szSv,
      progBase, taxGross, vab: P.vab, avab, familienbonus: fb,
      taxMonthly, taxAnnual: taxAfter + szTax, szTax, szTaxFirst, szTaxSecond,
      szNet, szNetTotal, netMonthly, netAnnual,
      marginal: marginalRate(progBase),
      effectiveRate: gross * payments > 0 ? 1 - netAnnual / (gross * payments) : 0
    });
    return res;
  }

  return {P, calc, tariffTax, avRate, avabAmount};
});
