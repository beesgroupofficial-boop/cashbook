import { useMemo, useState } from "react";
import { orgInfo, catClass, num, signed, yen, md, today, thisMonth, withRunning, lastBal } from "../lib";
import { addRow, updateRow, removeRow } from "../useData";
import { TwoStep, errMsg } from "../ui";

const blankForm = (STORES, CATS) => ({ date: today(), cat: CATS[0].k, store: STORES[0], dir: CATS[0].dir, amount: "", memo: "" });

export default function Ledger({ data, toast }) {
  const { txns, sales, settings } = data;
  const { stores: STORES, cats: CATS } = orgInfo(data.org);
  const [f, setF] = useState(() => blankForm(STORES, CATS));
  const [editId, setEditId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [mo, setMo] = useState(thisMonth());
  const [filter, setFilter] = useState("");
  const [sel, setSel] = useState(() => new Set());   // 合計を出すために選んだ行
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));

  const run = useMemo(() => withRunning(txns, sales, settings.opening), [txns, sales, settings.opening]);
  const bal = lastBal(run, settings.opening);
  const rows = run.filter((t) => !t.sale && (!mo || (t.date || "").startsWith(mo)) && (!filter || t.cat === filter)).reverse();
  const amt = parseInt(f.amount) || 0;

  // 選んだ行の合計（入金・出金・差し引き と 店舗ごとの差し引き）
  const picked = run.filter((t) => !t.sale && sel.has(t.id));
  const pin = picked.filter((t) => t.dir === "in").reduce((a, t) => a + num(t.amount), 0);
  const pout = picked.filter((t) => t.dir === "out").reduce((a, t) => a + num(t.amount), 0);
  const byStore = {};
  picked.forEach((t) => { const k = t.store || "—"; byStore[k] = (byStore[k] || 0) + (t.dir === "in" ? num(t.amount) : -num(t.amount)); });
  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allOn = rows.length > 0 && rows.every((t) => sel.has(t.id));
  const toggleAll = () => setSel((s) => { const n = new Set(s); rows.forEach((t) => (allOn ? n.delete(t.id) : n.add(t.id))); return n; });

  // 編集中は元の金額の影響を差し引いてから新しい金額を足す
  const editing = editId ? txns.find((t) => t.id === editId) : null;
  const before = editing ? bal - (editing.dir === "in" ? Number(editing.amount) || 0 : -(Number(editing.amount) || 0)) : bal;
  const after = before + (f.dir === "in" ? amt : -amt);

  const startEdit = (t) => {
    setEditId(t.id);
    setF({ date: t.date || today(), cat: t.cat, store: t.store || STORES[0], dir: t.dir, amount: String(t.amount ?? ""), memo: t.memo || "" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const cancelEdit = () => { setEditId(null); setF(blankForm(STORES, CATS)); };

  const submit = async () => {
    if (!amt || amt <= 0) { toast("金額を入力してください"); return; }
    if (!f.date) { toast("日付を入力してください"); return; }
    const body = { date: f.date, cat: f.cat, store: f.store, dir: f.dir, amount: amt, memo: f.memo.trim() };
    setBusy(true);
    try {
      if (editId) { await updateRow("txns", editId, body); cancelEdit(); toast("変更を保存しました"); }
      else { await addRow("txns", body); setF((s) => ({ ...s, amount: "", memo: "" }));
      const m = f.date.slice(0, 7);
      if (mo && m !== mo) setMo(m);
      if (filter && filter !== f.cat) setFilter("");
      toast(m !== thisMonth() ? "記録しました（" + Number(m.slice(5)) + "月の一覧に表示しています）" : "記録しました"); }
    } catch (e) { toast(errMsg(e)); } finally { setBusy(false); }
  };

  const csv = () => {
    const q = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;
    const lines = ["日付,区分,店舗,出金,入金,現金在高,メモ,入力者",
      ...run.map((t) => [t.date, t.cat, q(t.store), t.dir === "out" ? t.amount : "", t.dir === "in" ? t.amount : "", t.bal, q(t.memo), q(t.by)].join(","))];
    const url = URL.createObjectURL(new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `現金出納帳_${today()}.csv` });
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const catOptions = CATS.some((c) => c.k === f.cat) ? CATS : [...CATS, { k: f.cat, dir: f.dir }];

  return (
    <section>
      <div className="panel" style={editId ? { borderColor: "var(--in)", borderWidth: 2 } : undefined}>
        {editId && <p style={{ margin: "0 0 10px", fontWeight: 700, color: "var(--in)" }}>{md(editing?.date)} の記録を編集中</p>}
        <div className="row">
          <label className="f">日付<input type="date" value={f.date} onChange={(e) => set("date", e.target.value)} /></label>
          <label className="f">区分<select value={f.cat} onChange={(e) => {
            const c = catOptions.find((x) => x.k === e.target.value);
            if (!c) return;
            setF((s) => ({ ...s, cat: c.k, dir: c.dir, store: c.k === "小口" || c.k === "銀行入金" ? "本部" : s.store }));
          }}>{catOptions.map((c) => <option key={c.k}>{c.k}</option>)}</select></label>
          <label className="f">店舗<select value={f.store} onChange={(e) => set("store", e.target.value)}>
            {(STORES.includes(f.store) ? STORES : [...STORES, f.store]).map((s) => <option key={s}>{s}</option>)}</select></label>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <div className="f" style={{ flex: "0 0 150px" }}><span>入金 / 出金</span>
            <div className="seg" role="group" aria-label="入金か出金か">
              <button type="button" className="in" aria-pressed={f.dir === "in"} onClick={() => set("dir", "in")}>入金</button>
              <button type="button" className="out" aria-pressed={f.dir === "out"} onClick={() => set("dir", "out")}>出金</button>
            </div></div>
          <label className="f">金額<input type="number" inputMode="numeric" min="0" placeholder="0" value={f.amount} onChange={(e) => set("amount", e.target.value)} /></label>
          <label className="f" style={{ flex: "2 1 200px" }}>メモ<input placeholder="例：ダーツ両替金返却" value={f.memo} onChange={(e) => set("memo", e.target.value)} /></label>
        </div>
        <div className="row" style={{ marginTop: 12, justifyContent: "space-between" }}>
          <span className="hint">{amt ? `${editId ? "変更後" : "記録後"}の現金在高 ${yen(after)}` : ""}</span>
          <div className="row">
            {editId && <button type="button" onClick={cancelEdit}>キャンセル</button>}
            <button className="primary" onClick={submit} disabled={busy}>{editId ? "変更を保存" : "記録する"}</button>
          </div>
        </div>
      </div>

      <div className="row" style={{ margin: "24px 0 10px", justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={{ margin: 0 }}>入出金の記録</h2>
        <div className="row" style={{ alignItems: "center" }}>
          <input type="month" style={{ width: "auto" }} value={mo} onChange={(e) => setMo(e.target.value)} />
          <select style={{ width: "auto" }} value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">すべての区分</option>{CATS.map((c) => <option key={c.k}>{c.k}</option>)}</select>
          <button className="small" onClick={csv}>CSV</button>
        </div>
      </div>
      <div className="tbl-wrap"><table>
        <thead><tr><th style={{ width: 28 }}><input type="checkbox" aria-label="表示中をすべて選択" checked={allOn} onChange={toggleAll} /></th><th>日付</th><th>区分</th><th>店舗</th><th className="r">出金</th><th className="r">入金</th><th className="r">現金在高</th><th>メモ</th><th></th></tr></thead>
        <tbody>
          {rows.length ? rows.map((t) => (
            <tr key={t.id} style={t.id === editId ? { background: "var(--sunk)" } : sel.has(t.id) ? { background: "#FFF6D6", color: "#222" } : undefined}
              onClick={(e) => { if (!e.target.closest("button, a, input, select")) toggle(t.id); }}>
              <td><input type="checkbox" aria-label="合計に入れる" checked={sel.has(t.id)} onChange={() => toggle(t.id)} /></td>
              <td className="num">{md(t.date)}</td><td><span className={"tag " + catClass(t.cat, CATS)}>{t.cat}</span></td><td>{t.store}</td>
              <td className="r num out-t">{t.dir === "out" ? yen(t.amount) : ""}</td>
              <td className="r num in-t">{t.dir === "in" ? yen(t.amount) : ""}</td>
              <td className="r num">{yen(t.bal)}</td>
              <td className="memo">{t.memo}</td>
              <td className="act">
                <button className="small ghost" onClick={() => startEdit(t)} aria-label="この記録を編集">編集</button>
                <TwoStep aria-label="この記録を削除" onConfirm={() => removeRow("txns", t.id).then(() => { if (t.id === editId) cancelEdit(); }).catch((e) => toast(errMsg(e)))} />
              </td>
            </tr>
          )) : <tr><td colSpan="9" className="empty">この月の記録はまだありません。上のフォームから最初の入出金を記録してください。</td></tr>}
        </tbody>
      </table></div>
      {picked.length > 0 && (
        <div className="selbar" role="status" aria-label="選択した記録の合計">
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <strong>{picked.length}件を選択</strong>
            <button className="small" onClick={() => setSel(new Set())}>選択を解除</button>
          </div>
          <div className="num selsum">
            <span>入金 <b className="in-t">{yen(pin)}</b></span>
            <span>出金 <b className="out-t">{yen(pout)}</b></span>
            <span>差し引き <b>{signed(pin - pout)}</b></span>
          </div>
          {Object.keys(byStore).length > 1 && (
            <div className="num selstore">{Object.entries(byStore).map(([k, v]) => <span key={k}>{k} <b>{signed(v)}</b></span>)}</div>
          )}
        </div>
      )}
      {picked.length > 0 && <div style={{ height: 130 }} />}
    </section>
  );
}
