/* ============================================================
   EVVO — MÓDULO PARCEIROS EXTERNOS (painel da academia)
   Cadastro de profissionais parceiros (avaliador físico, nutricionista,
   etc.) que recebem via cobrança avulsa — sem vínculo mensal fixo com
   o aluno, diferente de Personais. O lançamento de cobrança avulsa
   em si (e o repasse) é uma fase futura; aqui é só o cadastro do
   parceiro.
   ============================================================ */
let AC_PARC_LIST = [];
let acParcEditId = null;
let AC_COB_LIST = [];

/* ---------------- CARREGAR ---------------- */
async function carregarParceirosAc() {
  const grid = document.getElementById('ac-parc-grid');
  grid.innerHTML = '<div class="carregando" style="grid-column:1/-1">Carregando…</div>';

  const [{ data: parceiros, error }, { data: cobrancasTodas }, { data: cobrancasHistorico }] = await Promise.all([
    db.from('parceiros_externos').select('*').order('nome'),
    db.from('cobrancas_avulsas').select('parceiro_externo_id, status, status_repasse, valor_parceiro'),
    db.from('cobrancas_avulsas')
      .select('*, alunos(nome), parceiros_externos(nome)')
      .order('data_cobranca', { ascending: false })
      .limit(50),
  ]);
  if (error) { grid.innerHTML = `<div class="vazio" style="grid-column:1/-1">Erro: ${esc(error.message)}</div>`; return; }
  AC_PARC_LIST = parceiros || [];

  if (!AC_PARC_LIST.length) {
    grid.innerHTML = '<div class="vazio" style="grid-column:1/-1">Nenhum parceiro externo cadastrado. Use "+ Novo parceiro externo".</div>';
  } else {
    const todasCobrancas = cobrancasTodas || [];
    grid.innerHTML = AC_PARC_LIST.map((p, i) => {
      const dessePercero = todasCobrancas.filter(c => c.parceiro_externo_id === p.id);
      const devido = dessePercero
        .filter(c => c.status === 'pago' && c.status_repasse !== 'pago')
        .reduce((s, c) => s + Number(c.valor_parceiro || 0), 0);
      const jaPago = dessePercero
        .filter(c => c.status_repasse === 'pago')
        .reduce((s, c) => s + Number(c.valor_parceiro || 0), 0);
      return `
      <div class="pers-card">
        <div class="pers-acts">
          <button class="icon-btn" title="Editar" onclick="abrirParceiroAc(${p.id})">✎</button>
          <button class="icon-btn del" title="Excluir" onclick="excluirParceiroAc(${p.id})">🗑</button>
        </div>
        <div class="pers-top">
          <div class="av" style="background:${corDe(i)}">${ini(p.nome)}</div>
          <div><div class="nm">${esc(p.nome)}</div>
            <div class="cref">${p.tipo ? esc(p.tipo) : ''}${p.chave_pix ? ' · PIX: ' + esc(p.chave_pix) : ''}</div></div>
        </div>
        <div class="pers-stats">
          <div><div class="l">Cobranças lançadas</div><div class="v">${dessePercero.length}</div></div>
          <div><div class="l">Saldo a pagar</div><div class="v" style="color:var(--info)">${brl(devido)}</div></div>
        </div>
        ${jaPago > 0 ? `<div class="loc" style="margin-top:8px;font-size:12px;color:var(--muted)">Já repassado: ${brl(jaPago)}</div>` : ''}
        <div class="pers-foot">
          <button class="btn btn-primary btn-sm" style="flex:1;justify-content:center"
            ${devido <= 0 ? 'disabled style="flex:1;justify-content:center;opacity:.5;cursor:not-allowed"' : ''}
            onclick="pagarTodosRepassesParceiroAc(${p.id}, ${devido})">💸 Pagar repasse ${devido > 0 ? '(' + brl(devido) + ')' : ''}</button>
        </div>
        ${p.whatsapp ? `<div class="loc" style="margin-top:8px;font-size:12px;color:var(--muted)">WhatsApp: ${esc(p.whatsapp)}</div>` : ''}
        ${p.ativo === false ? '<div style="margin-top:10px"><span class="badge b-off">Inativo</span></div>' : ''}
      </div>`;
    }).join('');
  }

  /* ---------- Histórico de cobranças avulsas ---------- */
  const tb = document.getElementById('ac-cobav-rows');
  const linhas = cobrancasHistorico || [];
  AC_COB_LIST = linhas;
  if (!linhas.length) {
    tb.innerHTML = '<tr><td colspan="10" class="vazio">Nenhuma cobrança avulsa lançada ainda.</td></tr>';
  } else {
    tb.innerHTML = linhas.map(c => {
      const statusBadge = c.status === 'pago' ? '<span class="badge b-ok">Pago</span>'
        : c.status === 'atrasado' ? '<span class="badge b-late">Atrasado</span>'
        : c.status === 'cancelado' ? '<span class="badge b-off">Cancelado</span>'
        : '<span class="badge b-warn">Pendente</span>';
      const repasseBadge = c.status !== 'pago' ? '<span class="badge b-off">—</span>'
        : c.status_repasse === 'pago'
          ? '<span class="badge b-ok">Repassado</span>' : '<span class="badge b-off">Repasse pendente</span>';
      const link = c.origem === 'asaas' && (c.url_fatura || c.url_boleto)
        ? ` <a href="${c.url_fatura || c.url_boleto}" target="_blank" title="Abrir fatura no Asaas">🔗</a>` : '';
      const acoes = (c.status === 'pendente' || c.status === 'atrasado')
        ? `<button class="icon-btn" title="Dar baixa manual" onclick="abrirBaixaCobrancaAc(${c.id})">💰</button>
           <button class="icon-btn del" title="Cancelar cobrança" onclick="cancelarCobrancaAc(${c.id})">✕</button>`
        : c.status === 'pago'
          ? (c.status_repasse === 'pago'
              ? `<button class="icon-btn" title="Desfazer repasse (marcar como pendente de novo)" onclick="desfazerRepasseAc(${c.id})">↩</button>`
              : `<button class="icon-btn" title="Marcar repasse ao parceiro como pago" onclick="abrirRepasseAc(${c.id})">💸</button>`
                + (c.origem === 'manual'
                    ? ` <button class="icon-btn del" title="Estornar lançamento (duplicado/errado)" onclick="abrirEstornoAc(${c.id})">⤺</button>`
                    : ''))
          : '';
      return `<tr>
        <td>${fmt(c.data_cobranca)}</td>
        <td>${esc(c.alunos?.nome || '—')}</td>
        <td>${esc(c.parceiros_externos?.nome || '—')}</td>
        <td>${esc(c.descricao)}${link}</td>
        <td><b>${brl(c.valor_total)}</b></td>
        <td>${brl(c.valor_parceiro)}</td>
        <td>${brl(c.valor_liquido_academia)}</td>
        <td>${statusBadge}</td>
        <td>${repasseBadge}</td>
        <td style="white-space:nowrap">${acoes}</td>
      </tr>`;
    }).join('');
  }
}

/* ---------------- NOVO / EDITAR ---------------- */
function abrirParceiroAc(id) {
  acParcEditId = id;
  const p = id ? AC_PARC_LIST.find(x => x.id === id) : null;
  document.getElementById('ac-mpe-title').textContent = p ? 'Editar parceiro externo' : 'Novo parceiro externo';
  document.getElementById('ac-mpe-nome').value = p?.nome || '';
  document.getElementById('ac-mpe-tipo').value = p?.tipo || '';
  document.getElementById('ac-mpe-zap').value = p?.whatsapp || '';
  document.getElementById('ac-mpe-pix').value = p?.chave_pix || '';
  document.getElementById('ac-mpe-ativo').checked = p ? p.ativo !== false : true;

  // Sugestões de tipo, baseadas nos parceiros já cadastrados (evita grafias diferentes)
  const tipos = [...new Set(AC_PARC_LIST.map(x => x.tipo).filter(Boolean))];
  document.getElementById('ac-mpe-tipo-sugestoes').innerHTML = tipos.map(t => `<option value="${esc(t)}">`).join('');

  openModal('m-parceiro-ac');
}

async function salvarParceiroAc() {
  const nome = normalizarNomeProprio(document.getElementById('ac-mpe-nome').value.trim());
  if (!nome) { toast('Informe o nome do parceiro.'); return; }
  const registro = {
    nome,
    tipo: document.getElementById('ac-mpe-tipo').value.trim() || null,
    whatsapp: document.getElementById('ac-mpe-zap').value.trim() || null,
    chave_pix: document.getElementById('ac-mpe-pix').value.trim() || null,
    ativo: document.getElementById('ac-mpe-ativo').checked,
  };
  let error;
  if (acParcEditId) {
    ({ error } = await db.from('parceiros_externos').update(registro).eq('id', acParcEditId));
  } else {
    registro.academia_id = MEU_ACADEMIA_ID;
    ({ error } = await db.from('parceiros_externos').insert(registro));
  }
  if (error) { toast('Erro ao salvar: ' + error.message); return; }
  closeModal('m-parceiro-ac');
  toast(acParcEditId ? 'Parceiro atualizado ✓' : 'Parceiro cadastrado ✓');
  carregarParceirosAc();
}

/* ---------------- EXCLUIR / INATIVAR ---------------- */
async function excluirParceiroAc(id) {
  const p = AC_PARC_LIST.find(x => x.id === id);
  if (!p) return;

  const { count: temCobrancas } = await db.from('cobrancas_avulsas')
    .select('id', { count: 'exact', head: true })
    .eq('parceiro_externo_id', id);

  if (temCobrancas > 0) {
    if (confirm(`${p.nome} tem ${temCobrancas} cobrança(s) avulsa(s) no histórico.\n\nExcluir apagaria esse histórico — por segurança, o sistema INATIVA o parceiro (some das listas, histórico preservado).\n\nOK = Inativar | Cancelar = não fazer nada`)) {
      const { error } = await db.from('parceiros_externos').update({ ativo: false }).eq('id', id);
      toast(error ? 'Erro: ' + error.message : 'Parceiro inativado ✓ — histórico preservado.');
      carregarParceirosAc();
    }
    return;
  }

  if (!confirm(`Excluir o parceiro ${p.nome}?`)) return;
  const { error } = await db.from('parceiros_externos').delete().eq('id', id);
  toast(error ? 'Erro: ' + error.message : 'Parceiro excluído ✓');
  carregarParceirosAc();
}

/* ---------------- NOVA COBRANÇA AVULSA (manual OU via Asaas) ---------------- */
let acCaOrigemAtual = 'manual';
let AC_CA_ALUNOS = [];

function acCaSetOrigem(origem) {
  acCaOrigemAtual = origem;
  document.getElementById('ac-ca-btn-manual').className = 'btn ' + (origem === 'manual' ? 'btn-primary' : 'btn-ghost');
  document.getElementById('ac-ca-btn-asaas').className = 'btn ' + (origem === 'asaas' ? 'btn-primary' : 'btn-ghost');
  document.getElementById('ac-ca-data-label').textContent = origem === 'asaas' ? 'Vencimento do boleto/PIX' : 'Data';
  document.getElementById('ac-ca-forma-wrap').style.display = origem === 'manual' ? '' : 'none';
  document.getElementById('ac-ca-nota').textContent = origem === 'asaas'
    ? 'Vai gerar um boleto/PIX de verdade no Asaas da academia (o aluno precisa ter CPF cadastrado). A cobrança fica "pendente" até o aluno pagar — o webhook dá baixa automática (ou você pode dar baixa manual depois, se o aluno pagar por fora).'
    : 'Lançamento registrado como já recebido, na forma escolhida abaixo. O repasse ao parceiro fica marcado como pendente até você confirmar o pagamento a ele.';
  document.getElementById('ac-ca-btn-salvar').textContent = origem === 'asaas' ? 'Gerar cobrança no Asaas' : 'Salvar';
}

function acCaCalc() {
  const total = parseFloat(document.getElementById('ac-ca-total').value) || 0;
  const parc = parseFloat(document.getElementById('ac-ca-parcval').value) || 0;
  document.getElementById('ac-ca-liquido').value = brl(Math.max(total - parc, 0));
}

async function abrirCobrancaAvulsaAc() {
  const parceirosAtivos = AC_PARC_LIST.filter(p => p.ativo !== false);
  if (!parceirosAtivos.length) { toast('Cadastre um parceiro externo antes de lançar uma cobrança.'); return; }

  const { data: alunos } = await db.from('alunos').select('id, nome, cpf, whatsapp').eq('ativo', true).order('nome');
  AC_CA_ALUNOS = alunos || [];

  document.getElementById('ac-ca-aluno').innerHTML = AC_CA_ALUNOS
    .map(a => `<option value="${a.id}">${esc(a.nome)}</option>`).join('');
  document.getElementById('ac-ca-parceiro').innerHTML = parceirosAtivos
    .map(p => `<option value="${p.id}">${esc(p.nome)}${p.tipo ? ' — ' + esc(p.tipo) : ''}</option>`).join('');

  document.getElementById('ac-ca-desc').value = '';
  document.getElementById('ac-ca-data').value = new Date().toISOString().slice(0, 10);
  document.getElementById('ac-ca-total').value = '';
  document.getElementById('ac-ca-parcval').value = '0';
  acCaCalc();
  acCaSetOrigem('manual');
  openModal('m-cobranca-avulsa');
}

/* V5.97: trava contra duplo clique — impede dois lançamentos iguais ao clicar 2x em "Salvar" */
let acCaSalvando = false;
async function salvarCobrancaAvulsaAc() {
  if (acCaSalvando) return;
  acCaSalvando = true;
  const btn = document.getElementById('ac-ca-btn-salvar');
  if (btn) btn.disabled = true;
  try {
    await salvarCobrancaAvulsaAcInterno();
  } finally {
    acCaSalvando = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = acCaOrigemAtual === 'asaas' ? 'Gerar cobrança no Asaas' : 'Salvar';
    }
  }
}

async function salvarCobrancaAvulsaAcInterno() {
  const aluno_id = Number(document.getElementById('ac-ca-aluno').value);
  const parceiro_externo_id = Number(document.getElementById('ac-ca-parceiro').value);
  const descricao = document.getElementById('ac-ca-desc').value.trim();
  const data_cobranca = document.getElementById('ac-ca-data').value;
  const valor_total = parseFloat(document.getElementById('ac-ca-total').value) || 0;
  const valor_parceiro = parseFloat(document.getElementById('ac-ca-parcval').value) || 0;

  if (!aluno_id) { toast('Selecione o aluno.'); return; }
  if (!parceiro_externo_id) { toast('Selecione o parceiro externo.'); return; }
  if (!descricao) { toast('Informe a descrição.'); return; }
  if (!data_cobranca) { toast('Informe a data.'); return; }
  if (valor_total <= 0) { toast('Informe um valor total válido.'); return; }
  if (valor_parceiro > valor_total) { toast('O valor do parceiro não pode ser maior que o valor total.'); return; }

  /* ---------- Origem: registro manual (já recebido) ---------- */
  if (acCaOrigemAtual === 'manual') {
    /* V5.97: aviso se já existe lançamento idêntico feito há poucos minutos */
    try {
      const desde = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const { data: recentes } = await db.from('cobrancas_avulsas')
        .select('id')
        .eq('aluno_id', aluno_id)
        .eq('parceiro_externo_id', parceiro_externo_id)
        .eq('valor_total', valor_total)
        .eq('data_cobranca', data_cobranca)
        .neq('status', 'cancelado')
        .gte('created_at', desde)
        .limit(1);
      if (recentes && recentes.length &&
          !confirm('Já existe um lançamento idêntico (mesmo aluno, parceiro, valor e data) feito há poucos minutos.\n\nSalvar mesmo assim?')) {
        return;
      }
    } catch (_) { /* se a checagem falhar, segue o fluxo normal */ }

    const { error } = await db.from('cobrancas_avulsas').insert({
      academia_id: MEU_ACADEMIA_ID,
      aluno_id,
      parceiro_externo_id,
      descricao,
      data_cobranca,
      valor_total,
      valor_parceiro,
      origem: 'manual',
      status: 'pago',
      pago_em: new Date().toISOString(),
      forma_pagamento: document.getElementById('ac-ca-forma').value,
      status_repasse: 'pendente',
    });
    if (error) { toast('Erro ao salvar: ' + error.message); return; }
    closeModal('m-cobranca-avulsa');
    toast('Cobrança avulsa registrada ✓');
    carregarParceirosAc();
    return;
  }

  /* ---------- Origem: gerar boleto/PIX via Asaas ---------- */
  const aluno = AC_CA_ALUNOS.find(a => a.id === aluno_id);
  if (!aluno?.cpf) { toast('Este aluno não tem CPF cadastrado — necessário para gerar cobrança no Asaas.'); return; }

  const btn = document.getElementById('ac-ca-btn-salvar');
  btn.disabled = true; btn.textContent = 'Gerando…';

  const { data, error } = await db.functions.invoke('criar-cobranca-avulsa-parceiro', {
    body: { aluno_id, parceiro_externo_id, descricao, valor_total, valor_parceiro, data_cobranca },
  });

  btn.disabled = false; btn.textContent = 'Gerar cobrança no Asaas';

  if (error) {
    let msg = error.message;
    try { const body = await error.context?.json?.(); if (body?.erro) msg = body.erro; } catch (_) {}
    toast('Não gerou: ' + msg);
    return;
  }
  if (data?.erro) { toast('Não gerou: ' + data.erro); return; }

  closeModal('m-cobranca-avulsa');
  mostrarCobrancaAvulsaGerada(aluno, data.cobranca);
  carregarParceirosAc();
}

/* ---------------- RESULTADO: link/PIX/boleto da cobrança gerada via Asaas ---------------- */
function mostrarCobrancaAvulsaGerada(aluno, c) {
  document.getElementById('ac-mf-aluno').textContent = aluno.nome;
  document.getElementById('ac-mf-info').textContent = `${brl(c.valor_total)} · vencimento ${fmt(c.data_cobranca)}`;

  const zap = (aluno.whatsapp || '').replace(/\D/g, '');
  const msg = encodeURIComponent(
    `*${document.getElementById('ac-nome-academia').textContent.toUpperCase()} - COBRANÇA*\n\n` +
    `Olá, ${aluno.nome.split(' ')[0]}!\n` +
    `Segue a cobrança referente a: ${c.descricao}\n\n` +
    `Valor: *${brl(c.valor_total)}*\n` +
    `Vencimento: ${fmt(c.data_cobranca)}\n\n` +
    `Pague por boleto ou PIX no link:\n${c.url_fatura || c.url_boleto || ''}\n\n` +
    `Qualquer dúvida é só chamar!`
  );

  const links = document.getElementById('ac-mf-links');
  links.innerHTML = `
    ${c.url_fatura ? `<a class="btn btn-primary" href="${c.url_fatura}" target="_blank">🔗 Abrir fatura no Asaas</a>` : ''}
    ${zap ? `<a class="btn btn-primary" style="background:var(--ok)" href="https://wa.me/55${zap}?text=${msg}" target="_blank">💬 Enviar no WhatsApp do aluno</a>`
          : '<div class="hint">Aluno sem WhatsApp cadastrado.</div>'}
    ${c.url_boleto ? `<a class="btn btn-ghost" href="${c.url_boleto}" target="_blank">📄 PDF do boleto</a>` : ''}
    ${c.pix_copia_cola ? `<div class="hint" style="max-width:none">PIX copia-e-cola (clique para copiar):</div>
      <div class="linha-copiavel" style="font-family:'JetBrains Mono',monospace;font-size:11.5px;background:var(--card2);border:1px dashed var(--line);border-radius:10px;padding:11px 13px;word-break:break-all;cursor:pointer" onclick="navigator.clipboard.writeText(this.textContent).then(()=>toast('PIX copiado ✓'))">${esc(c.pix_copia_cola)}</div>` : ''}
  `;
  openModal('m-fatura-ac');
}

/* ---------------- BAIXA MANUAL (cobrança gerada via Asaas, paga por fora) ---------------- */
let acBcaSelId = null;

function abrirBaixaCobrancaAc(id) {
  const c = AC_COB_LIST.find(x => x.id === id);
  if (!c) return;
  acBcaSelId = id;
  document.getElementById('ac-bca-desc').value = `${c.descricao} — ${c.alunos?.nome || ''}`;
  document.getElementById('ac-bca-valor').value = brl(c.valor_total);
  document.getElementById('ac-bca-forma').value = 'dinheiro';
  document.getElementById('ac-bca-obs').value = '';
  document.getElementById('ac-bca-aviso').style.display = c.origem === 'asaas' ? 'block' : 'none';
  openModal('m-baixa-ca');
}

async function confirmarBaixaCobrancaAc() {
  const c = AC_COB_LIST.find(x => x.id === acBcaSelId);
  if (!c) return;
  if (!confirm(`Confirmar baixa manual de ${brl(c.valor_total)}?${c.origem === 'asaas' ? '\n\nO boleto/PIX será CANCELADO no Asaas.' : ''}`)) return;

  const btn = document.getElementById('ac-bca-salvar');
  btn.disabled = true; toast('Registrando baixa…');

  const { data, error } = await db.functions.invoke('gerenciar-cobranca-avulsa-ts', {
    body: {
      acao: 'baixa',
      cobranca_id: acBcaSelId,
      forma_detalhe: document.getElementById('ac-bca-forma').value,
      observacao: document.getElementById('ac-bca-obs').value.trim(),
    },
  });
  btn.disabled = false;
  if (error || data?.erro) {
    let msg = data?.erro || error.message;
    try { const b = await error?.context?.json?.(); if (b?.erro) msg = b.erro; } catch (_) {}
    toast('Não baixou: ' + msg);
    return;
  }
  closeModal('m-baixa-ca');
  toast(data.msg || 'Baixa registrada ✓');
  carregarParceirosAc();
}

/* ---------------- CANCELAR COBRANÇA (pendente/atrasada) ---------------- */
async function cancelarCobrancaAc(id) {
  const c = AC_COB_LIST.find(x => x.id === id);
  if (!c) return;
  const avisoAsaas = c.origem === 'asaas' ? ' O boleto/PIX será cancelado no Asaas.' : '';
  if (!confirm(`Cancelar a cobrança "${c.descricao}" (${brl(c.valor_total)})?${avisoAsaas}`)) return;

  toast('Cancelando…');
  const { data, error } = await db.functions.invoke('gerenciar-cobranca-avulsa-ts', {
    body: { acao: 'cancelar', cobranca_id: id },
  });
  if (error || data?.erro) {
    let msg = data?.erro || error.message;
    try { const b = await error?.context?.json?.(); if (b?.erro) msg = b.erro; } catch (_) {}
    toast('Não cancelou: ' + msg);
    return;
  }
  toast(data.msg || 'Cobrança cancelada ✓');
  carregarParceirosAc();
}

/* ---------------- ESTORNAR LANÇAMENTO MANUAL (V5.97) ---------------- */
let acEsSelId = null;
function abrirEstornoAc(id) {
  const c = AC_COB_LIST.find(x => x.id === id);
  if (!c) return;
  if (c.origem !== 'manual' || c.status !== 'pago') { toast('Só é possível estornar lançamentos manuais já pagos.'); return; }
  if (c.status_repasse === 'pago') { toast('Este lançamento já tem repasse pago. Desfaça o repasse (↩) antes de estornar.'); return; }
  acEsSelId = id;
  document.getElementById('ac-es-resumo').textContent =
    `${c.alunos?.nome || '—'} · ${c.descricao} · ${brl(c.valor_total)} · Parceiro: ${c.parceiros_externos?.nome || '—'} (${brl(c.valor_parceiro)})`;
  document.getElementById('ac-es-motivo').value = 'Lançamento duplicado';
  openModal('m-estorno-ca');
}

async function confirmarEstornoAc() {
  const c = AC_COB_LIST.find(x => x.id === acEsSelId);
  if (!c) return;
  const btn = document.getElementById('ac-es-btn');
  if (btn.disabled) return;
  btn.disabled = true;
  try {
    /* travas no próprio UPDATE: só estorna se continuar manual, pago e sem repasse pago */
    const { data, error } = await db.from('cobrancas_avulsas').update({
      status: 'cancelado',
      motivo_cancelamento: document.getElementById('ac-es-motivo').value,
      cancelado_em: new Date().toISOString(),
    }).eq('id', acEsSelId)
      .eq('origem', 'manual')
      .eq('status', 'pago')
      .eq('status_repasse', 'pendente')
      .select('id');

    if (error) { toast('Não estornou: ' + error.message); return; }
    if (!data || !data.length) { toast('Nada foi alterado: o lançamento mudou de situação. Atualize a tela.'); carregarParceirosAc(); closeModal('m-estorno-ca'); return; }
    closeModal('m-estorno-ca');
    toast('Lançamento estornado ✓');
    carregarParceirosAc();
  } finally {
    btn.disabled = false;
  }
}

/* ---------------- REPASSE AO PARCEIRO (Fase 5) ---------------- */
let acRpSelId = null;

function abrirRepasseAc(id) {
  const c = AC_COB_LIST.find(x => x.id === id);
  if (!c) return;
  acRpSelId = id;
  document.getElementById('ac-rp-desc').value = `${c.descricao} — ${c.alunos?.nome || ''}`;
  document.getElementById('ac-rp-parceiro').value = c.parceiros_externos?.nome || '';
  document.getElementById('ac-rp-valor').value = brl(c.valor_parceiro);
  document.getElementById('ac-rp-data').value = new Date().toISOString().slice(0, 10);
  document.getElementById('ac-rp-forma').value = 'pix';
  document.getElementById('ac-rp-obs').value = '';
  openModal('m-repasse-ca');
}

async function salvarRepasseAc() {
  const c = AC_COB_LIST.find(x => x.id === acRpSelId);
  if (!c) return;
  const data_pagamento = document.getElementById('ac-rp-data').value;
  if (!data_pagamento) { toast('Informe a data do repasse.'); return; }

  const { error } = await db.from('cobrancas_avulsas').update({
    status_repasse: 'pago',
    data_pagamento_repasse: new Date(`${data_pagamento}T12:00:00`).toISOString(),
    forma_pagamento_repasse: document.getElementById('ac-rp-forma').value,
    observacao_repasse: document.getElementById('ac-rp-obs').value.trim() || null,
  }).eq('id', acRpSelId);

  if (error) { toast('Erro ao registrar repasse: ' + error.message); return; }
  closeModal('m-repasse-ca');
  toast(`Repasse de ${brl(c.valor_parceiro)} ao parceiro registrado ✓`);
  carregarParceirosAc();
}

async function pagarTodosRepassesParceiroAc(parceiroId, valor) {
  const p = AC_PARC_LIST.find(x => x.id === parceiroId);
  if (!p) return;
  const chave = p.chave_pix ? `\nChave PIX: ${p.chave_pix}` : '';
  if (!confirm(`Registrar repasse de ${brl(valor)} para ${p.nome}, quitando TODAS as cobranças pendentes dele de uma vez?${chave}\n\nFaça a transferência no seu banco e confirme aqui para registrar.`)) return;

  const { error } = await db.from('cobrancas_avulsas').update({
    status_repasse: 'pago',
    data_pagamento_repasse: new Date().toISOString(),
    forma_pagamento_repasse: 'pix',
  }).eq('parceiro_externo_id', parceiroId).eq('status', 'pago').eq('status_repasse', 'pendente');

  if (error) { toast('Erro ao registrar repasse: ' + error.message); return; }
  toast(`Repasse de ${brl(valor)} registrado para ${p.nome} ✓`);
  carregarParceirosAc();
}

async function desfazerRepasseAc(id) {
  const c = AC_COB_LIST.find(x => x.id === id);
  if (!c) return;
  if (!confirm(`Desfazer o repasse já registrado para "${c.descricao}"?\n\nIsso volta o status para "Repasse pendente" (não desfaz nenhum pagamento real — use só se marcou por engano).`)) return;

  const { error } = await db.from('cobrancas_avulsas').update({
    status_repasse: 'pendente',
    data_pagamento_repasse: null,
    forma_pagamento_repasse: null,
    observacao_repasse: null,
  }).eq('id', id);

  if (error) { toast('Erro: ' + error.message); return; }
  toast('Repasse voltou para pendente ✓');
  carregarParceirosAc();
}
