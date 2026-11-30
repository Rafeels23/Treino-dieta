/* Folhas e ações da área Treino. Contrato usado por outras telas:
   openWorkout(id), startWorkout(id), openSession(id), openPlanSettings(). */
import { useEffect, useRef, useState } from 'react';
import {
  state, save, uid, todayKey, fmtDayLong, cap, num, LEVEL_LABEL, generatePlan, estMinutes, nextWorkout,
} from '../lib/core.js';
import { go, openSheet, closeSheet } from '../lib/ui.js';
import { stopTimer, keepAwake } from '../lib/timer.js';
import { Icon, Seg, SheetActions, Pensando } from '../components/ui.jsx';
import Comemoracao from '../components/Comemoracao.jsx';
import { demoDe, SUGESTOES } from '../lib/exercicios.js';
import { soInteiro, soFaixa, repsTexto } from '../lib/campos.js';

/* ----- folha de um treino do plano (A.workout) ----- */
function WorkoutSheet({ id }) {
  const w = state.plan.workouts.find((x) => x.id === id);
  if (!w) return null;
  return (
    <>
      <h2>{w.letter} · {w.name}</h2>
      <p className="lead">{w.exercises.length} {w.exercises.length === 1 ? 'exercício' : 'exercícios'} · ~{estMinutes(w)} min</p>
      <div className="group" style={{ background: 'var(--surface-2)' }}>
        {w.exercises.map((e, i) => (
          <div key={e.id || i} className="row plain" style={{ minHeight: 52 }}>
            <span className="body"><div className="t" style={{ fontWeight: 500 }}>{e.name}</div></span>
            <span className="end num">{e.sets} × {repsTexto(e)}</span>
          </div>
        ))}
      </div>
      <div className="sheet-actions">
        <button className="btn soft" type="button" onClick={() => editWorkout(w.id)}>Editar</button>
        <button className="btn" type="button" onClick={() => startWorkout(w.id)} disabled={!!state.active}><Icon n="play" /> Começar</button>
      </div>
    </>
  );
}
export function openWorkout(id) {
  if (!state.plan.workouts.find((x) => x.id === id)) return;
  openSheet(() => <WorkoutSheet id={id} />);
}

/* ----- sair sem concluir / continuar depois ----- */
export function sairDoTreino() { if (!state.active) return; state.ui.treinoMin = true; save(); }
export function continuarTreino() { if (!state.active) return; state.ui.treinoMin = false; save(); go('treino'); }

/* ----- começar (A.start) ----- */
export function startWorkout(id) {
  const w = state.plan.workouts.find((x) => x.id === id);
  if (!w || state.active) return;
  closeSheet();
  state.active = {
    id: uid(), workoutId: w.id, workoutLetter: w.letter, workoutName: w.name, start: Date.now(),
    exercises: w.exercises.map((e) => ({ name: e.name, tipo: e.tipo, reps: e.reps, rest: e.rest, notes: e.notes, demo: e.demo,
      sets: Array.from({ length: e.sets }, () => ({ kg: '', reps: '', done: false })) })),
    foco: 0,
  };
  state.ui.treinoLista = false; // abre na tela de um exercício por vez
  state.ui.treinoMin = false;
  save(); keepAwake(true); go('treino');
}

/* ----- concluir (A.finish) ----- */
/* treino concluído: tela de comemoração com duração, séries, volume e recordes */
function recordesDe(s) {
  const kg = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
  const antes = state.sessions.filter((x) => x.id !== s.id && x.start < s.start);
  return s.exercises.filter((e) => (e.tipo || 'carga') === 'carga').filter((e) => {
    const agora = Math.max(0, ...e.sets.map((x) => kg(x.kg)));
    const melhor = Math.max(0, ...antes.flatMap((x) => x.exercises.filter((y) => y.name === e.name).flatMap((y) => y.sets.map((z) => kg(z.kg)))));
    return agora > 0 && melhor > 0 && agora > melhor;
  }).map((e) => e.name);
}
function FinishSheet({ s, done, vol, next }) {
  const pr = recordesDe(s);
  const min = Math.max(1, Math.round((s.end - s.start) / 60000));
  const numeros = [{ valor: min, unidade: ' min', rotulo: 'de treino' }, { valor: done, rotulo: done === 1 ? 'série' : 'séries' }];
  if (vol) numeros.push(vol >= 1000 ? { valor: vol / 1000, casas: 1, unidade: ' t', rotulo: 'levantadas' } : { valor: Math.round(vol), unidade: ' kg', rotulo: 'levantados' });
  return (
    <Comemoracao anim={pr.length ? 'trofeu' : 'festa'} titulo={pr.length ? 'Treino concluído com recorde!' : 'Treino concluído!'}
      texto={s.workoutName} numeros={numeros}
      extra={<>{pr.length ? <div className="cel-pr">🏅 {pr.length === 1 ? `Recorde em ${pr[0]}` : `Recordes em ${pr.join(', ')}`}</div> : null}
        {next ? <p className="cel-prox">Próximo: <b>{next}</b></p> : null}</>} />
  );
}
export function finishWorkout() {
  const s = state.active;
  if (!s) return;
  const done = s.exercises.reduce((n, e) => n + e.sets.filter((x) => x.done).length, 0);
  if (!done && !confirm('Nenhuma série marcada. Concluir mesmo assim?')) return;
  s.end = Date.now();
  s.exercises = s.exercises.filter((e) => e.sets.some((x) => x.done)).map((e) => ({ ...e, sets: e.sets.filter((x) => x.done) }));
  state.sessions.push(s); state.active = null;
  stopTimer(); keepAwake(false); save();
  const vol = s.exercises.reduce((n, e) => n + e.sets.reduce((a, x) => a + (num(x.kg) || 0) * (num(x.reps) || 0), 0), 0);
  const next = nextWorkout()?.name || '';
  openSheet(() => <FinishSheet s={s} done={done} vol={vol} next={next} />);
}

/* ----- descartar (A['cancel-workout']) ----- */
export function cancelWorkout() {
  if (!confirm('Descartar este treino? O que foi preenchido será perdido.')) return;
  state.active = null; stopTimer(); keepAwake(false); save();
}

/* ----- histórico de um treino (A.session / A['del-session']) ----- */
function SessionSheet({ id }) {
  const s = state.sessions.find((x) => x.id === id);
  if (!s) return null;
  return (
    <>
      <h2>{s.workoutName}</h2>
      <p className="lead">{cap(fmtDayLong(todayKey(new Date(s.start))))} · {Math.round((s.end - s.start) / 60000)} min</p>
      <div className="group" style={{ background: 'var(--surface-2)' }}>
        {s.exercises.map((e, i) => (
          <div key={i} className="row plain" style={{ minHeight: 52 }}>
            <span className="body"><div className="t" style={{ fontWeight: 500 }}>{e.name}</div>
              <div className="s num">{e.sets.map((x) => (e.tipo === 'carga' ? `${x.kg || 0} kg × ${x.reps || 0}` : `${x.kg || '—'}`)).join(' · ')}</div></span>
          </div>
        ))}
      </div>
      <div className="sheet-actions">
        <button className="btn danger" type="button" onClick={() => deleteSession(s.id)}>Apagar</button>
        <button className="btn soft" type="button" onClick={closeSheet}>Fechar</button>
      </div>
    </>
  );
}
export function openSession(id) {
  if (!state.sessions.find((x) => x.id === id)) return;
  openSheet(() => <SessionSheet id={id} />);
}
export function deleteSession(id) {
  if (!confirm('Apagar este treino do histórico?')) return;
  state.sessions = state.sessions.filter((s) => s.id !== id);
  closeSheet(); save();
}

/* ----- ajustar plano (A.plan) ----- */
function PlanSheet() {
  const p = state.profile;
  const custom = state.plan.source === 'personalizado';
  const [dias, setDias] = useState(p.dias);
  const [nivel, setNivel] = useState(p.nivel);
  const [regen, setRegen] = useState(!custom);
  const ok = () => {
    p.dias = Number(dias); p.nivel = nivel;
    if (regen) state.plan = generatePlan(p);
    save(); closeSheet();
  };
  return (
    <>
      <h2>Ajustar plano</h2><p className="lead">Objetivo: emagrecimento. Outros objetivos chegam com a IA.</p>
      <div className="field"><label>Dias por semana</label><Seg options={[2, 3, 4, 5, 6].map((d) => [d, d])} value={dias} onChange={setDias} /></div>
      <div className="field"><label>Nível</label><Seg options={Object.entries(LEVEL_LABEL)} value={nivel} onChange={setNivel} /></div>
      <label className="check-line"><input type="checkbox" checked={regen} onChange={(e) => setRegen(e.target.checked)} /> Gerar um plano novo com essas opções</label>
      {custom && <p className="hint">Atenção: gerar um plano novo substitui as suas edições.</p>}
      <SheetActions onCancel={closeSheet} onOk={ok} />
    </>
  );
}
export function openPlanSettings() { openSheet(() => <PlanSheet />); }

/* ----- editor de treino (exEditor / openEditor) ----- */
const TIPOS = [['carga', 'Carga'], ['tempo', 'Tempo'], ['cardio', 'Cardio']];
const toDraft = (e) => ({ id: e.id || uid(), name: e.name ?? '', sets: String(e.sets ?? ''), reps: String(e.reps ?? ''),
  rest: String(e.rest ?? ''), tipo: e.tipo || 'carga', notes: e.notes ?? '', demo: e.demo || '', nome0: e.name ?? '' });

/* fotinha do exercício enquanto você digita o nome */
function DemoMini({ nome, demo }) {
  const d = nome.trim() ? demoDe(nome, demo) : null;
  const src = d?.src || d?.frames?.[0];
  return <span className="ed-demo">{src ? <img src={src} alt="" loading="lazy" /> : <Icon n="dumbbell" />}</span>;
}

/* seletor de exercício: busca, grupos musculares e fotos; dá para usar um nome que não está na lista */
const semAcento = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const GRUPOS = [
  ['peito', 'Peito', /supino|crucifixo|crossover|voador(?! inverso)|flexao|peck/],
  ['costas', 'Costas', /remada|puxada|barra fixa|serrote|pulldown|voador inverso|superman/],
  ['ombro', 'Ombro', /desenvolvimento|elevacao (lateral|frontal)/],
  ['bracos', 'Braços', /rosca|triceps|testa|mergulho/],
  ['pernas', 'Pernas', /agachamento|leg press|cadeira|mesa flexora|stiff|passada|afundo|pelvica|panturrilha|gluteo/],
  ['abdomen', 'Abdômen', /abdominal|prancha|mountain/],
  ['cardio', 'Cardio', /esteira|bike|eliptico|corrida|pular corda/],
];
const grupoDe = (n) => (GRUPOS.find(([, , re]) => re.test(semAcento(n))) || ['outros'])[0];

function EscolherExercicio({ atual, onEscolher, onVoltar }) {
  const [q, setQ] = useState('');
  const [grupo, setGrupo] = useState('');
  const busca = useRef(null);
  useEffect(() => { setTimeout(() => busca.current?.focus(), 250); }, []);
  const termo = semAcento(q).trim();
  const lista = SUGESTOES.filter((n) => (!grupo || grupoDe(n) === grupo) && (!termo || termo.split(/\s+/).every((p) => semAcento(n).includes(p))));
  const exato = SUGESTOES.some((n) => semAcento(n) === termo);
  return (
    <div className="esc">
      <div className="sheet-nav">
        <button type="button" className="icon-btn" onClick={onVoltar} aria-label="Voltar"><Icon n="left" /></button>
        <div><div className="kicker">Treino</div><h2 style={{ margin: 0 }}>Escolher exercício</h2></div>
      </div>
      <div className="esc-busca"><Icon n="search" />
        <input ref={busca} value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="Buscar ou digitar o nome" autoComplete="off" enterKeyHint="done"
          onKeyDown={(ev) => { if (ev.key === 'Enter' && q.trim()) onEscolher(lista[0] && termo && !exato && lista.length === 1 ? lista[0] : (exato ? SUGESTOES.find((n) => semAcento(n) === termo) : q.trim())); }} /></div>
      <div className="esc-grupos">
        {[['', 'Todos'], ...GRUPOS.map(([k, l]) => [k, l])].map(([k, l]) => (
          <button key={k || 'todos'} type="button" className={`chip ${grupo === k ? 'on' : ''}`} onClick={() => setGrupo(k)}>{l}</button>
        ))}
      </div>
      <div className="group esc-lista">
        {q.trim() && !exato ? (
          <button type="button" className="esc-item proprio" onClick={() => onEscolher(q.trim())}>
            <span className="ed-demo"><Icon n="plus" /></span><span className="body"><div className="t">Usar “{q.trim()}”</div><div className="s">Exercício que não está na lista</div></span></button>
        ) : null}
        {lista.map((n) => (
          <button key={n} type="button" className={`esc-item ${n === atual ? 'on' : ''}`} onClick={() => onEscolher(n)}>
            <DemoMini nome={n} demo="" /><span className="body"><div className="t">{n}</div>
              <div className="s">{(GRUPOS.find(([k]) => k === grupoDe(n)) || [, 'Outros'])[1]}</div></span>
            {n === atual ? <Icon n="check" /> : null}</button>
        ))}
        {!lista.length && !q.trim() ? <p className="hint" style={{ padding: 16 }}>Nenhum exercício neste grupo.</p> : null}
      </div>
    </div>
  );
}

function ExEditor({ e, onChange, onDelete, onEscolher }) {
  const f = (k, limpa) => ({ value: e[k], onChange: (ev) => onChange({ ...e, [k]: limpa ? limpa(ev.target.value) : ev.target.value }) });
  /* repetições: carga aceita faixa (8-12) ou série a série (15-12-10); tempo em segundos e cardio em minutos, só números */
  const limpaReps = e.tipo === 'carga' ? soFaixa : (v) => soInteiro(v, 3);
  const rotuloReps = e.tipo === 'tempo' ? 'Tempo (s)' : e.tipo === 'cardio' ? 'Duração (min)' : 'Repetições';
  const mudaTipo = (t) => onChange({ ...e, tipo: t, reps: t === 'carga' ? soFaixa(e.reps) : (String(e.reps).match(/\d+/)?.[0] || '').slice(0, 3) });
  return (
    <div className="ed-ex">
      <div className="top">
        <button type="button" className="ed-escolher" onClick={onEscolher} aria-label={e.name ? `Trocar exercício: ${e.name}` : 'Escolher exercício'}>
          <DemoMini nome={e.name} demo={e.name.trim() === e.nome0 ? e.demo : ''} />
          <span className={`ed-nome ${e.name ? '' : 'vazio'}`}>{e.name || 'Escolher exercício'}</span>
          <Icon n="right" /></button>
        <button type="button" className="ed-del" onClick={onDelete} aria-label={`Remover ${e.name || 'exercício'}`}><Icon n="x" /></button></div>
      <div className="three">
        <div><small>Séries</small><input inputMode="numeric" {...f('sets', (v) => soInteiro(v, 2))} /></div>
        <div><small>{rotuloReps}</small><input inputMode={e.tipo === 'carga' ? 'text' : 'numeric'} {...f('reps', limpaReps)}
          placeholder={e.tipo === 'carga' ? '8-12' : e.tipo === 'tempo' ? '30' : '15'} /></div>
        <div><small>Descanso (s)</small><input inputMode="numeric" {...f('rest', (v) => soInteiro(v, 3))} /></div>
      </div>
      <div className="ed-linha"><small>Tipo</small><Seg options={TIPOS} value={e.tipo} onChange={mudaTipo} /></div>
      <div className="ed-linha"><small>Observação</small><input {...f('notes')} placeholder="ex.: banco no 4" /></div>
    </div>
  );
}

function EditorSheet({ w, isNew }) {
  const [name, setName] = useState(w.name);
  const [list, setList] = useState(() => w.exercises.map(toDraft));
  const [escolhendo, setEscolhendo] = useState(null);   // id do exercício cujo nome está sendo escolhido
  const nameInput = useRef(null);
  const rolagem = useRef(0);
  const abrirSeletor = (id) => { rolagem.current = document.querySelector('.sheet-body')?.scrollTop || 0; setEscolhendo(id); };
  const fecharSeletor = () => { setEscolhendo(null); setTimeout(() => { const b = document.querySelector('.sheet-body'); if (b) b.scrollTop = rolagem.current; }, 30); };

  const addEx = () => {
    const e = toDraft({ id: uid(), name: '', sets: 3, reps: '12', rest: 90, tipo: 'carga', notes: '' });
    setList((l) => [...l, e]); abrirSeletor(e.id);
  };
  const ok = () => {
    if (isNew && !name.trim()) { nameInput.current?.reportValidity(); return; }
    const sem = list.find((e) => e.name.trim() && (!(parseInt(e.sets, 10) >= 1) || !String(e.reps).replace(/-/g, '')));
    if (sem) { alert(`Preencha séries e ${sem.tipo === 'carga' ? 'repetições' : 'tempo'} de "${sem.name.trim()}".`); return; }
    if (list.some((e) => parseInt(e.sets, 10) > 20)) { alert('Use no máximo 20 séries por exercício.'); return; }
    w.name = name.trim() || w.name;
    w.exercises = list.map((e) => ({
      id: e.id,
      name: e.name.trim(),
      sets: Math.max(1, Math.min(20, parseInt(e.sets, 10) || 1)),
      reps: String(e.reps).replace(/-+$/, '') || '10',
      rest: Math.max(0, parseInt(e.rest, 10) || 0),
      tipo: e.tipo,
      notes: e.notes.trim(),
      /* a demonstração escolhida pela IA só vale enquanto o nome não muda */
      ...(e.demo && e.name.trim() === e.nome0 ? { demo: e.demo } : {}),
    })).filter((e) => e.name);
    if (isNew) state.plan.workouts.push(w);
    state.plan.source = 'personalizado';
    save(); closeSheet();
  };
  if (escolhendo) {
    const ex = list.find((x) => x.id === escolhendo);
    return (
      <EscolherExercicio atual={ex?.name}
        onEscolher={(nome) => { setList((l) => l.map((x) => (x.id === escolhendo ? { ...x, name: nome } : x))); fecharSeletor(); }}
        onVoltar={() => { setList((l) => l.filter((x) => x.id !== escolhendo || x.name.trim())); fecharSeletor(); }} />
    );
  }
  return (
    <>
      <h2>{isNew ? 'Novo treino' : 'Editar treino'}</h2>
      <div className="field"><label>Nome</label><input ref={nameInput} value={name} onChange={(e) => setName(e.target.value)} required={isNew} /></div>
      <div id="ed-list">
        {list.map((e) => (
          <ExEditor key={e.id} e={e} onEscolher={() => abrirSeletor(e.id)}
            onChange={(n) => setList((l) => l.map((x) => (x.id === e.id ? n : x)))}
            onDelete={() => setList((l) => l.filter((x) => x.id !== e.id))} />
        ))}
      </div>
      <button type="button" className="btn soft block" onClick={addEx}><Icon n="plus" /> Exercício</button>
      {!isNew && <button type="button" className="btn danger block" style={{ marginTop: 10 }} onClick={() => deleteWorkout(w.id)}>Excluir treino</button>}
      <SheetActions onCancel={closeSheet} onOk={ok} />
    </>
  );
}
function openEditor(w, isNew) { openSheet(() => <EditorSheet w={w} isNew={isNew} />); }
export function editWorkout(id) { const w = state.plan.workouts.find((x) => x.id === id); if (w) openEditor(w, false); }
function addManual() {
  openEditor({ id: uid(), letter: String.fromCharCode(65 + state.plan.workouts.length), name: '', exercises: [] }, true);
}

/* "+ Novo": montar com IA ou sozinho */
/* as duas formas de montar: usadas na folha do + e na tela vazia do Treino */
export function OpcoesNovoTreino() {
  return (
    <div className="novo-treino">
      <button type="button" className="nt-card ia" onClick={() => openSheet(() => <TreinoIASheet />, 1)}>
        <span className="nt-ic" aria-hidden="true">✦</span>
        <span className="nt-t">Montar com IA</span>
        <span className="nt-s">Descreva o treino ou cole o que seu personal passou</span></button>
      <button type="button" className="nt-card" onClick={addManual}>
        <span className="nt-ic" aria-hidden="true"><Icon n="pencil" /></span>
        <span className="nt-t">Montar sozinho</span>
        <span className="nt-s">Escolha os exercícios, séries e descanso</span></button>
    </div>
  );
}
function NovoTreinoSheet() {
  return (
    <>
      <h2>Novo treino</h2>
      <p className="lead">Como você quer montar?</p>
      <OpcoesNovoTreino />
    </>
  );
}
export function addWorkout() { openSheet(() => <NovoTreinoSheet />); }

const EXEMPLOS = [
  'Treino ABC para hipertrofia, 4x por semana, foco em pernas e glúteos',
  'Treino de 40 minutos para emagrecer, corpo todo, com cardio no final',
  'Peito e tríceps: supino reto 4x10, crucifixo 3x12, tríceps corda 3x15',
];
function TreinoIASheet() {
  const [texto, setTexto] = useState('');
  const [estado, setEstado] = useState('');        // '' | 'busy' | mensagem de erro
  const [res, setRes] = useState(null);
  const montar = async () => {
    if (texto.trim().length < 5) { setEstado('Descreva o treino que você quer montar.'); return; }
    setEstado('busy'); setRes(null);
    try { setRes(await montarTreinoIA(texto)); setEstado(''); } catch (e) { setEstado(e.message || 'Não consegui montar agora. Tente de novo.'); }
  };
  const salvar = (substituir) => {
    if (substituir && !confirm('Trocar todos os treinos do plano por estes?')) return;
    const novos = res.treinos.filter((t) => t.exercicios?.length).map((t) => ({
      id: uid(), letter: '', name: t.nome || 'Treino',
      exercises: t.exercicios.map((e) => ({
        id: uid(), name: e.nome, sets: Math.max(1, e.series || 3), reps: String(e.reps || '12'),
        rest: Math.max(0, e.descanso ?? 90), tipo: ['carga', 'tempo', 'cardio'].includes(e.tipo) ? e.tipo : 'carga',
        notes: e.obs || '', ...(e.demo ? { demo: e.demo } : {}),
      })),
    }));
    state.plan.workouts = substituir ? novos : state.plan.workouts.concat(novos);
    state.plan.workouts.forEach((w, k) => { w.letter = String.fromCharCode(65 + k); });
    state.plan.source = 'personalizado';
    save(); closeSheet();
  };
  return (
    <>
      <h2>Montar com IA</h2>
      <p className="lead">Conte o treino que você quer, ou cole o treino que você já tem. A IA organiza com séries, repetições, descanso e a demonstração de cada exercício.</p>
      <div className="field"><textarea value={texto} onChange={(e) => setTexto(e.target.value)} style={{ minHeight: 120 }}
        placeholder="ex.: treino ABC, 4x por semana, foco em pernas" /></div>
      {!texto ? <div className="chips">{EXEMPLOS.map((x) => <button key={x} type="button" className="chip" onClick={() => setTexto(x)}>{x}</button>)}</div> : null}
      <button type="button" className="btn block" style={{ marginTop: 12 }} disabled={estado === 'busy'} onClick={montar}>
        {estado === 'busy' ? <><Pensando />Montando…</> : res ? 'Montar de novo' : 'Montar treino'}</button>
      {estado && estado !== 'busy' ? <p className="hint" style={{ color: 'var(--danger)', marginTop: 10 }}>{estado}</p> : null}
      {res?.treinos?.length ? (
        <>
          {res.treinos.map((t, ti) => (
            <div key={ti}>
              <div className="sub-head">{String.fromCharCode(65 + (state.plan.workouts.length + ti) % 26)} · {t.nome}</div>
              <div className="group" style={{ background: 'var(--surface-2)' }}>{(t.exercicios || []).map((e, i) => (
                <div key={i} className="row plain" style={{ minHeight: 50 }}>
                  <span className="body"><div className="t" style={{ fontWeight: 500 }}>{e.nome}</div>
                    {e.obs ? <div className="s">{e.obs}</div> : null}</span>
                  <span className="end num">{e.tipo === 'cardio' ? e.reps : `${e.series} × ${e.reps}`}</span>
                </div>
              ))}</div>
            </div>
          ))}
          <div className="stack-btns">
            <button type="button" className="btn block" onClick={() => salvar(false)}>Adicionar ao meu plano</button>
            {state.plan.workouts.length ? <button type="button" className="btn soft block" onClick={() => salvar(true)}>Trocar meu plano por estes</button> : null}
          </div>
        </>
      ) : null}
    </>
  );
}
async function montarTreinoIA(texto) {
  const { supabase } = await import('../lib/cloud.js');
  const { data, error } = await supabase.functions.invoke('pilar-ia', { body: { tipo: 'treino', texto } });
  if (error) {
    let corpo = null;
    try { corpo = await error.context?.json?.(); } catch { /* sem corpo */ }
    throw new Error(corpo?.erro || (navigator.onLine ? 'Não consegui montar agora. Tente de novo.' : 'Sem internet. A IA precisa de conexão.'));
  }
  if (!data?.resultado?.treinos?.length) throw new Error('A IA não montou nenhum treino. Tente descrever de outro jeito.');
  return data.resultado;
}
export function deleteWorkout(id) {
  if (!confirm('Excluir este treino do plano?')) return;
  state.plan.workouts = state.plan.workouts.filter((w) => w.id !== id);
  state.plan.workouts.forEach((w, k) => { w.letter = String.fromCharCode(65 + k); });
  state.plan.source = 'personalizado';
  closeSheet(); save();
}
