/* Montar a alimentação na mão: refeição › opções › alimentos › substituições.
   Mexe direto em state.diet.groups, então convive com o plano importado por texto. */
import { useState } from 'react';
import {
  state, save, uid, eqNorm, splitFood, parsePlan, MEAL_PRESETS, findGroup, newOption, sortGroups,
} from '../lib/core.js';
import { openSheet, closeSheet, quandoFecharJanela } from '../lib/ui.js';
import { Icon, SheetActions } from '../components/ui.jsx';

/* ----- plano em texto ----- */
export function saveDietText(rawText) {
  const raw = String(rawText || '').trim();
  if (!raw) return alert('Cole o texto do plano primeiro.');
  const groups = parsePlan(raw);
  state.diet = { raw, groups }; save();
  openSheet(() => <PlanSaved groups={groups} />);
}
function PlanSaved({ groups }) {
  return (
    <>
      <h2>Plano salvo</h2><p className="lead">Encontrei {groups.length} refeições:</p>
      <div className="group" style={{ background: 'var(--surface-2)' }}>{groups.map((g) => (
        <div key={g.id} className="row plain" style={{ minHeight: 48 }}>
          <span className="body"><div className="t" style={{ fontWeight: 500 }}>
            {g.time ? <span className="num" style={{ color: 'var(--ink-3)', marginRight: 8 }}>{g.time}</span> : null}{g.name}</div></span>
          <span className="end">{g.options.length > 1 ? `${g.options.length} opções` : `${g.options[0].foods.length} itens`}</span>
        </div>
      ))}</div>
      <p className="hint" style={{ marginTop: 12 }}>Se algo ficou errado, toque no lápis e ajuste o texto.</p>
      <div className="stack-btns"><button type="button" className="btn block" onClick={closeSheet}>Ok</button></div>
    </>
  );
}

function EditDietSheet() {
  const [raw, setRaw] = useState(state.diet.raw || '');
  const ok = () => {
    const r = raw.trim(), old = state.diet.groups, groups = parsePlan(r);
    groups.forEach((g) => { const o = old.find((x) => x.name === g.name && x.time === g.time); if (o) g.id = o.id; });
    state.diet = { raw: r, groups }; save(); closeSheet();
  };
  return (
    <>
      <h2>Editar plano</h2><p className="lead">Cada refeição numa linha com o horário. Alimento e quantidade separados por “-”.</p>
      <textarea name="raw" style={{ minHeight: '50vh' }} value={raw} onChange={(e) => setRaw(e.target.value)} />
      <SheetActions onCancel={closeSheet} onOk={ok} />
    </>
  );
}
export function openEditDiet() { openSheet(() => <EditDietSheet />); }

/* ----- lista de refeições do plano, com adicionar e editar ----- */
function DietEditor() {
  const gs = state.diet.groups;
  const presets = MEAL_PRESETS.filter((m) => !gs.some((g) => eqNorm(g.name) === eqNorm(m.name)));
  return (
    <>
      <h2>Alimentação</h2>
      <p className="lead">Monte as refeições do seu dia. Cada uma pode ter várias opções.</p>
      {gs.length ? (
        <div className="group">{gs.map((g) => (
          <button key={g.id} type="button" className="row plain" onClick={() => openGrpEditor(g.id)}>
            <span className="body"><div className="t">{g.time ? <span className="num" style={{ color: 'var(--ink-3)', marginRight: 8 }}>{g.time}</span> : null}{g.name}</div>
              <div className="s">{g.options.length} {g.options.length === 1 ? 'opção' : 'opções'} · {g.options.reduce((t, o) => t + o.foods.length, 0)} alimentos</div></span>
            <span className="end"><Icon n="right" /></span></button>
        ))}</div>
      ) : <p className="hint">Nenhuma refeição ainda. Comece pelas sugestões abaixo.</p>}
      <div className="sub-head">Adicionar refeição</div>
      <div className="chips">{presets.length
        ? presets.map((m) => <button key={m.name} type="button" className="chip" onClick={() => grpAdd(m.name, m.time)}>+ {m.name}</button>)
        : <span className="hint">Todas as refeições sugeridas já estão no plano.</span>}</div>
      <button type="button" className="btn soft block" style={{ marginTop: 12 }} onClick={() => grpAdd('', '')}>+ Outra refeição</button>
      <button type="button" className="text-btn" style={{ marginTop: 14 }} onClick={openEditDiet}><Icon n="pencil" /> Colar ou editar o plano em texto</button>
    </>
  );
}
/* refeição sem nenhum alimento não fica no plano: some ao voltar para a lista ou ao fechar a janela */
function podarVazias() {
  state.diet.groups.forEach((g) => g.options.forEach((o) => {
    o.foods = o.foods.filter((f) => (f.name || '').trim());
    o.foods.forEach((f) => { if (f.subs) f.subs = f.subs.filter((x) => (x.name || '').trim()); });
  }));
  const antes = state.diet.groups.length;
  /* só as criadas agora pelo "+" (marcadas como nova); refeição do plano com só observação continua */
  state.diet.groups = state.diet.groups.filter((g) => !g.nova || g.options.some((o) => o.foods.length || (o.notes || '').trim()));
  if (state.diet.groups.length !== antes) save();
}
quandoFecharJanela(podarVazias);
export function openDietEditor() { podarVazias(); openSheet(() => <DietEditor />, 1); }
function grpAdd(name, time) {
  const g = { id: uid(), name: name || 'Nova refeição', time, options: [newOption()], nova: true };
  state.diet.groups.push(g); sortGroups(); save();
  openMealEditor(g.id, 0);
}

/* ----- uma refeição numa tela só -----
   Nome e horário em cima; os alimentos numa lista (nome + quantidade direto na linha);
   ⇄ em cada alimento abre as substituições; + embaixo para mais um alimento.
   Tudo salva enquanto digita. Linhas deixadas em branco somem ao sair. */
const chave = (x) => (x._k ||= uid());
function MealEditor({ gid, oi = 0 }) {
  const g = findGroup(gid);
  const [, setV] = useState(0); const atualiza = () => setV((v) => v + 1);
  if (!g) return null;
  const opc = Math.min(oi, g.options.length - 1);
  const o = g.options[opc];
  const muda = (fn) => { fn(); save(); };
  const addFood = () => {
    o.foods.push({ name: '', qty: '', subs: [], _k: uid() }); save(); atualiza();
    setTimeout(() => { const l = document.querySelectorAll('.me-food .me-nome'); l[l.length - 1]?.focus(); }, 60);
  };
  const delFood = (fi) => { o.foods.splice(fi, 1); save(); atualiza(); };
  const addOpt = () => { g.options.push(newOption()); save(); openMealEditor(gid, g.options.length - 1); };
  const delOpt = () => {
    if (g.options.length < 2 || !confirm(`Excluir a Opção ${opc + 1}?`)) return;
    g.options.splice(opc, 1);
    Object.values(state.dietLog).forEach((l) => { if (l.checked?.[gid] != null) delete l.checked[gid]; });
    save(); openMealEditor(gid, 0);
  };
  const delGrp = () => {
    if (!confirm(`Excluir "${g.name}"?`)) return;
    state.diet.groups = state.diet.groups.filter((x) => x.id !== gid);
    save(); openDietEditor();
  };
  return (
    <>
      <div className="sheet-nav">
        <button type="button" className="icon-btn" onClick={openDietEditor} aria-label="Voltar para as refeições"><Icon n="left" /></button>
        <div><div className="kicker">Refeição do plano</div><h2 style={{ margin: 0 }}>{g.name || 'Nova refeição'}</h2></div>
      </div>
      <div className="me-topo">
        <div className="field"><label htmlFor="me-nome">Nome</label>
          <input id="me-nome" defaultValue={g.nova && g.name === 'Nova refeição' ? '' : g.name} placeholder="ex.: Almoço"
            onChange={(e) => muda(() => { g.name = e.target.value.trim() || 'Nova refeição'; })} onBlur={() => { sortGroups(); save(); atualiza(); }} /></div>
        <div className="field"><label htmlFor="me-hora">Horário</label>
          <input id="me-hora" type="time" defaultValue={g.time} onChange={(e) => muda(() => { g.time = e.target.value; sortGroups(); })} /></div>
      </div>

      {g.options.length > 1 ? (
        <div className="chips me-opcoes">{g.options.map((x, i) => (
          <button key={x.id || i} type="button" className={`chip ${i === opc ? 'on' : ''}`} onClick={() => openMealEditor(gid, i)}>Opção {i + 1}</button>
        ))}</div>
      ) : null}

      <div className="sub-head">Alimentos</div>
      <div className="group me-lista">
        {o.foods.map((f, fi) => (
          <div key={chave(f)} className="me-food">
            <div className="me-campos">
              <input className="me-nome" defaultValue={f.name} placeholder={`Alimento ${String(fi + 1).padStart(2, '0')}`} aria-label={`Alimento ${fi + 1}`}
                onChange={(e) => muda(() => { f.name = e.target.value; })} />
              <input className="me-qtd" defaultValue={f.qty} placeholder="Quantidade (ex.: 150 g)" aria-label={`Quantidade do alimento ${fi + 1}`}
                onChange={(e) => muda(() => { f.qty = e.target.value; })} />
            </div>
            <button type="button" className={`me-subs ${f.subs?.length ? 'tem' : ''}`} onClick={() => openSubsEditor(gid, opc, fi)}
              aria-label={`Substituições de ${f.name || `alimento ${fi + 1}`}${f.subs?.length ? ` (${f.subs.length})` : ''}`}>
              <Icon n="swap" />{f.subs?.length ? <b className="num">{f.subs.length}</b> : null}</button>
            <button type="button" className="me-del" onClick={() => delFood(fi)} aria-label={`Remover ${f.name || `alimento ${fi + 1}`}`}><Icon n="x" /></button>
          </div>
        ))}
        <button type="button" className="me-add" onClick={addFood}><Icon n="plus" /> Adicionar alimento</button>
      </div>

      <div className="field" style={{ marginTop: 16 }}><label htmlFor="me-obs">Observação (opcional)</label>
        <textarea id="me-obs" style={{ minHeight: 80 }} defaultValue={o.notes} key={`obs-${opc}`}
          placeholder="ex.: duas variedades de legumes, consumo livre" onChange={(e) => muda(() => { o.notes = e.target.value; })} /></div>

      <button type="button" className="btn gordo block" style={{ marginTop: 8 }} onClick={openDietEditor}>Pronto</button>
      <div className="me-rodape">
        <button type="button" className="text-btn" onClick={addOpt}><Icon n="plus" /> Outra opção para esta refeição</button>
        {g.options.length > 1 ? <button type="button" className="text-btn perigo" onClick={delOpt}>Excluir a Opção {opc + 1}</button> : null}
        <button type="button" className="text-btn perigo" onClick={delGrp}>Excluir refeição</button>
      </div>
    </>
  );
}
export function openMealEditor(gid, oi = 0) {
  if (!findGroup(gid)) return openDietEditor();
  openSheet(() => <MealEditor gid={gid} oi={oi} />, 2);
}
export const openGrpEditor = (gid) => openMealEditor(gid, 0);

/* ----- substituições de um alimento (as que a nutricionista indicou) ----- */
function SubsEditor({ gid, oi, fi }) {
  const g = findGroup(gid), f = g?.options[oi]?.foods[fi];
  const [, setV] = useState(0); const atualiza = () => setV((v) => v + 1);
  if (!f) return null;
  f.subs = f.subs || [];
  const add = () => {
    f.subs.push({ name: '', qty: '', _k: uid() }); save(); atualiza();
    setTimeout(() => { const l = document.querySelectorAll('.me-food .me-nome'); l[l.length - 1]?.focus(); }, 60);
  };
  const del = (i) => { f.subs.splice(i, 1); save(); atualiza(); };
  const voltar = () => { f.subs = f.subs.filter((x) => (x.name || '').trim()); save(); openMealEditor(gid, oi); };
  return (
    <>
      <div className="sheet-nav">
        <button type="button" className="icon-btn" onClick={voltar} aria-label="Voltar para a refeição"><Icon n="left" /></button>
        <div><div className="kicker">Substituições</div><h2 style={{ margin: 0 }}>{f.name || `Alimento ${fi + 1}`}</h2></div>
      </div>
      <p className="lead" style={{ marginTop: 10 }}>O que pode entrar no lugar{f.qty ? ` de ${f.qty}` : ''}, como a nutricionista indicou.</p>
      <div className="group me-lista">
        {f.subs.map((x, i) => (
          <div key={chave(x)} className="me-food">
            <div className="me-campos">
              <input className="me-nome" defaultValue={x.name} placeholder={`Substituição ${String(i + 1).padStart(2, '0')}`} aria-label={`Substituição ${i + 1}`}
                onChange={(e) => { x.name = e.target.value; save(); }} />
              <input className="me-qtd" defaultValue={x.qty} placeholder="Quantidade (ex.: 100 g)" aria-label={`Quantidade da substituição ${i + 1}`}
                onChange={(e) => { x.qty = e.target.value; save(); }} />
            </div>
            <button type="button" className="me-del" onClick={() => del(i)} aria-label={`Remover ${x.name || `substituição ${i + 1}`}`}><Icon n="x" /></button>
          </div>
        ))}
        <button type="button" className="me-add" onClick={add}><Icon n="plus" /> Adicionar substituição</button>
      </div>
      <button type="button" className="btn gordo block" style={{ marginTop: 16 }} onClick={voltar}>Pronto</button>
    </>
  );
}
export function openSubsEditor(gid, oi, fi) {
  if (!findGroup(gid)?.options[oi]?.foods[fi]) return openMealEditor(gid, oi);
  openSheet(() => <SubsEditor gid={gid} oi={oi} fi={fi} />, 3);
}
