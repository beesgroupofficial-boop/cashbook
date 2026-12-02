// 会社(組織)ごとの設定。bees は従来どおり(データはルート直下)、他社は orgs/{id}/ 配下に分けて保存する
export const ORGS = {
  // 2026年12月から Lounge Bee は TAO に移動。Bee's の過去の記録（店舗=Lounge Bee）はそのまま残る
  bees: { name: "Bee's", stores: ["本部", "BERO BERO BAR", "BAR MASH"] },
  tao: { name: "TAO", stores: ["本部", "Lounge Bee"] },
  bamboo: {
    name: "Bamboo (BAR CODE)", stores: ["本部", "BAR CODE"],
    // 従来のスプレッドシートの仕分けに合わせる（先頭が入力フォームの初期値）
    cats: [
      { k: "売上金", dir: "in" }, { k: "経費", dir: "in" }, { k: "立替金", dir: "out" }, { k: "社員給料", dir: "out" },
      { k: "支払い", dir: "out" }, { k: "銀行入金", dir: "out" }, { k: "銀行出金", dir: "in" }, { k: "両替金", dir: "out" },
      { k: "現金過不足", dir: "in" }, { k: "その他", dir: "out" },
    ],
  },
};
export const orgInfo = (org) => {
  const o = ORGS[org] || ORGS.bees;
  return { name: o.name, stores: o.stores, shops: o.stores.slice(1), cats: o.cats || CATS };
};
export const STORES = ORGS.bees.stores;
export const SHOPS = STORES.slice(1);
export const CATS = [
  { k: "売上金", dir: "in" }, { k: "両替金", dir: "out" }, { k: "銀行入金", dir: "out" }, { k: "銀行出金", dir: "in" },
  { k: "小口", dir: "out" }, { k: "女の子給与", dir: "out" }, { k: "社員給与", dir: "out" },
  { k: "立替金", dir: "out" }, { k: "現金過不足", dir: "in" }, { k: "その他", dir: "out" },
];
// 区分ごとの色（styles.css の .cat-番号 と対応。「その他」は色なし）
export const catClass = (cat, cats = CATS) => { const i = cats.findIndex((c) => c.k === cat); return i >= 0 && i < 9 ? `cat-${i}` : ""; };
export const DENOMS = [10000, 5000, 2000, 1000, 500, 100, 50, 10, 5, 1];

export const num = (v) => Number(v) || 0;
export const yen = (n) => (n < 0 ? "−¥" : "¥") + Math.abs(Math.round(n || 0)).toLocaleString("ja-JP");
export const signed = (n) => (n > 0 ? "+" : "") + yen(n);
export const localDate = (ms) => { const d = new Date(ms); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
export const today = () => localDate(Date.now());
export const thisMonth = () => today().slice(0, 7);
export const md = (d) => { if (!d) return ""; const [, m, day] = d.split("-"); return `${Number(m)}/${Number(day)}`; };
export const fmtAt = (at) => { if (!at) return ""; const d = new Date(at); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

// 売上は「入力した日」に金庫へ入金されたものとして扱う
export const inDate = (s) => (s.createdAt ? localDate(s.createdAt) : s.date || "");

// 売上タブの売上は集計表示のみで、帳簿（現金在高）には反映しない
export function allMoves(txns, _sales) {
  return txns;
}

export function withRunning(txns, sales, opening) {
  let b = num(opening);
  return allMoves(txns, sales)
    .sort((x, y) => (x.date === y.date ? (x.createdAt || 0) - (y.createdAt || 0) : x.date < y.date ? -1 : 1))
    .map((t) => { const a = num(t.amount); b += t.dir === "in" ? a : -a; return { ...t, amount: a, bal: b }; });
}

export const lastBal = (run, opening) => (run.length ? run[run.length - 1].bal : num(opening));

export function changeLoans(txns, shops = SHOPS) {
  const m = Object.fromEntries(shops.map((s) => [s, 0]));
  txns.filter((t) => t.cat === "両替金" && t.store !== "本部")
    .forEach((t) => { m[t.store] = (m[t.store] || 0) + (t.dir === "out" ? num(t.amount) : -num(t.amount)); });
  return m;
}

// 金庫チェックした時点の帳簿残高を、今の記録から計算し直す
// （チェック後に記録を削除・修正しても差異に反映される）
export function bookAt(txns, sales, opening, at) {
  return allMoves(txns, sales)
    .filter((t) => (t.createdAt || 0) <= at)
    .reduce((b, t) => b + (t.dir === "in" ? num(t.amount) : -num(t.amount)), num(opening));
}

// 差異と同じ金額になる記録の組み合わせ（最大3件まで）を探す。items: [{ t: 記録, s: 入金は+・出金は−の金額 }]
// tol 円以内のずれも候補にする（ぴったり一致を先に並べ、ずれは g.err に入る）
export function matchSubsets(items, target, maxSize = 3, keep = 2, tol = 100) {
  if (!target) return [];
  const list = items.filter((x) => x.s).slice(0, 24), found = [];
  const rec = (start, chosen, sum) => {
    if (found.length >= 200) return;
    if (chosen.length && Math.abs(sum - target) <= tol) { found.push(Object.assign(chosen.slice(), { err: sum - target })); return; }
    if (chosen.length >= maxSize) return;
    for (let i = start; i < list.length; i++) { chosen.push(list[i]); rec(i + 1, chosen, sum + list[i].s); chosen.pop(); }
  };
  rec(0, [], 0);
  found.sort((a, b) => Math.abs(a.err) - Math.abs(b.err) || a.length - b.length);
  // ぴったり一致があれば、それだけを出す（ずれのある候補は、ぴったりが無いときだけ）
  if (!found.length) return [];
  if (found[0].err !== 0) return found.slice(0, 1);   // ずれのある候補は一番近い1つだけ
  const exact = found.filter((g) => g.err === 0).sort((a, b) => a.length - b.length);
  const kept = [];
  exact.forEach((g) => { if (!kept.some((h) => h.every((x) => g.includes(x)))) kept.push(g); });  // 小さい組み合わせを含むだけの候補は省く
  return kept.slice(0, keep);
}
export const signedAmt = (t) => (t.dir === "in" ? 1 : -1) * (Number(t.amount) || 0);
