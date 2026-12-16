// Assistente do gestor: conversa com a IA (GPT, da OpenAI) sobre a rotina da secretaria.
// - Só o gestor: precisa do login do site E da senha de 6 dígitos da Organização (conferida no banco).
// - A IA consulta as rotinas de secretaria e os modelos de texto pelas ferramentas abaixo.
// - Para salvar, a IA só PROPÕE (rotina ou modelo de texto); quem salva é o gestor, pelo botão na tela.
// A chave OPENAI_API_KEY fica só no servidor (variáveis de ambiente da Vercel; veja o LEIA-ME).
import OpenAI from 'openai';
import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabase';
import { mensagemDoStatus } from '@/lib/organizacao';
import { diaDaVara } from '@/lib/datas';
import {
  buscarModelos, buscarRotinas, lerPropostaModelo, lerPropostaRotina, rotinaEmTexto,
  type ModeloTexto, type Proposta, type Rotina
} from '@/lib/assistente';
import { atosEmTexto, buscarAtos, calcularPrazoIA, type EntradaPrazo } from '@/lib/assistente-prazos';
import { Calendario, configDasLinhas, configPadrao } from '@/lib/prazos/calendario';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

// Modelo padrão: GPT-6.2 Sol (bom em redação jurídica, custo moderado).
// Para gastar menos, defina ASSISTENTE_MODELO=gpt-6-luna na Vercel.
const MODELO = process.env.ASSISTENTE_MODELO || 'gpt-6.2-sol';
const MAX_VOLTAS = 8;              // idas e vindas com ferramentas por pergunta
const MAX_HISTORICO = 600_000;     // tamanho máximo da conversa guardada (caracteres)
// Muda quando as instruções ou as ferramentas mudam: a conversa antiga (guardada na aba) recomeça,
// porque a IA não aceita continuar uma conversa feita com outras instruções.
const VERSAO = '3';

// Fica sempre igual (sem data nem dados que mudam), para o cache automático da OpenAI funcionar
const SISTEMA = `Você é o Assistente da secretaria da 2ª Vara, usado pelo gestor (chefe de secretaria).
Responda sempre em português do Brasil, de forma direta e prática.

O que você faz:
1. Pesquisar a rotina da secretaria: o que fazer em cada fase do processo (ex.: "processo de INSS após a decisão").
   Antes de responder sobre rotina, use a ferramenta buscar_rotinas. Se houver rotina cadastrada, siga-a e diga que veio do cadastro da vara.
   Se não houver, responda com base no CPC e na prática forense, deixe claro que é uma sugestão geral (não é a rotina cadastrada) e ofereça salvá-la.
2. Explicar movimentação processual (atos ordinatórios, intimações, prazos, conclusão, arquivamento etc.), citando o dispositivo legal quando souber.
   Prazos: para saber o prazo de um ato, use buscar_prazo_tabela (a Tabela de prazos da vara). Para dizer a data de vencimento,
   use SEMPRE calcular_prazo, que conta com o calendário da vara (feriados, suspensões e recesso). Nunca conte dias de cabeça.
   Se faltar a data ou a forma da intimação, pergunte antes de calcular. Mostre o passo a passo que a ferramenta devolver.
3. Redigir certidões, atos ordinatórios, despachos-padrão, ofícios e outros textos de secretaria.
   Antes de redigir, use buscar_modelos_texto para ver se a vara já tem um modelo parecido e siga o estilo dele.
   Escreva em linguagem formal de secretaria judicial, sem inventar fatos: o que você não souber (nº do processo, nomes, datas, ID de documentos), deixe como campo entre chaves duplas, por exemplo {{processo}}, {{autor}}, {{reu}}, {{data}}, {{id_documento}}.
   Use a cidade e a data informadas na mensagem do gestor quando o texto pedir local e data.
4. Salvar, quando o gestor pedir (ou aceitar a sua oferta):
   - uma rotina de secretaria: chame propor_rotina com título, assunto, quando se aplica e os passos em ordem;
   - um modelo de texto: chame propor_modelo_texto com nome, categoria e o texto (com os campos {{...}}).
   Essas ferramentas só mostram a proposta na tela; quem confirma é o gestor, no botão Salvar. Depois de chamar, diga em uma linha que a proposta está na tela para conferir e salvar.

Cuidados:
- Nunca invente número de processo, nome de parte, data, valor, artigo de lei ou jurisprudência. Se não tiver certeza de um dispositivo legal, diga que é preciso conferir.
- Evite repetir CPF, endereço ou dados de saúde que não sejam necessários ao texto pedido.
- Os dados pessoais chegam trocados por marcadores como [CPF-1], [CNPJ-1], [NB-1], [EMAIL-1], [TELEFONE-1], [CEP-1] e [NUMERO-1]
  (anonimização da Resolução CNJ 615/2025). Use os marcadores exatamente como vieram, no lugar do dado; a tela do gestor
  troca de volta pelo valor real. Não tente adivinhar o valor nem comente a troca.
- Textos para o processo saem prontos para copiar, sem comentários no meio; observações vão depois do texto, separadas.
- Seja breve nas explicações; use listas numeradas para passo a passo.`;

const FERRAMENTAS: OpenAI.Responses.FunctionTool[] = [
  {
    type: 'function',
    name: 'buscar_rotinas',
    description: 'Busca nas rotinas de secretaria cadastradas pela vara (passo a passo por assunto e fase do processo). Use palavras-chave, ex.: "INSS decisão implantação". Termo vazio lista as primeiras rotinas.',
    strict: true,
    parameters: { type: 'object', properties: { termo: { type: 'string', description: 'Palavras-chave da busca' } }, required: ['termo'], additionalProperties: false }
  },
  {
    type: 'function',
    name: 'buscar_modelos_texto',
    description: 'Busca na biblioteca de modelos de texto da vara (certidões, atos ordinatórios, ofícios...). Devolve id, nome, categoria e o começo do texto.',
    strict: true,
    parameters: { type: 'object', properties: { termo: { type: 'string', description: 'Palavras-chave da busca' } }, required: ['termo'], additionalProperties: false }
  },
  {
    type: 'function',
    name: 'ler_modelo_texto',
    description: 'Lê o texto completo de um modelo da biblioteca, pelo id devolvido em buscar_modelos_texto.',
    strict: true,
    parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false }
  },
  {
    type: 'function',
    name: 'buscar_prazo_tabela',
    description: 'Busca na Tabela de prazos da vara (CPC, ECA...) o prazo de um ato: quantidade, unidade, artigo, de quando conta e o id para calcular_prazo. Ex.: "réplica", "apelação", "embargos de declaração".',
    strict: true,
    parameters: { type: 'object', properties: { termo: { type: 'string', description: 'Nome do ato ou palavras-chave' } }, required: ['termo'], additionalProperties: false }
  },
  {
    type: 'function',
    name: 'calcular_prazo',
    description: 'Calcula o vencimento de um prazo com o calendário da vara (feriados, suspensões e recesso), igual à seção Prazos. Informe ato_id (da Tabela de prazos) OU dias e unidade. Campos que não se aplicam: texto vazio ou 0.',
    strict: true,
    parameters: {
      type: 'object',
      properties: {
        ato_id: { type: 'string', description: 'id do ato devolvido por buscar_prazo_tabela, ou vazio' },
        dias: { type: 'integer', description: 'Quantidade, quando não há ato_id (ex.: prazo fixado pelo juiz); senão 0' },
        unidade: { type: 'string', enum: ['uteis', 'corridos', 'meses', 'anos', ''], description: 'Quando não há ato_id' },
        forma: { type: 'string', enum: ['djen', 'pje', 'dom', 'juntada', 'ciencia'], description: 'djen = publicação no DJEN/Diário; pje = intimação eletrônica no sistema; dom = Domicílio Judicial Eletrônico; juntada = AR ou mandado juntado; ciencia = intimação em audiência, carga ou comparecimento' },
        data: { type: 'string', description: 'AAAA-MM-DD: disponibilização (djen), envio (pje), confirmação (dom), juntada ou ciência. Se o ato conta para trás, a data da audiência' },
        data_leitura: { type: 'string', description: 'AAAA-MM-DD da leitura da intimação no PJe, se lida antes dos 10 dias; senão vazio' },
        dobro: { type: 'string', enum: ['', 'faz', 'mp', 'dp', 'lit'], description: 'Prazo em dobro: faz = Fazenda Pública/INSS, mp = Ministério Público, dp = Defensoria, lit = litisconsortes com advogados diferentes (só processo físico); vazio = não' }
      },
      required: ['ato_id', 'dias', 'unidade', 'forma', 'data', 'data_leitura', 'dobro'],
      additionalProperties: false
    }
  },
  {
    type: 'function',
    name: 'propor_rotina',
    description: 'Mostra ao gestor uma rotina de secretaria pronta para ele conferir e salvar. Não salva sozinha.',
    strict: true,
    parameters: {
      type: 'object',
      properties: {
        titulo: { type: 'string', description: 'Ex.: "Após a decisão que concede o benefício"' },
        assunto: { type: 'string', description: 'Ex.: "INSS", "Execução", "Alvará"' },
        quando: { type: 'string', description: 'O que dispara a rotina' },
        passos: { type: 'array', items: { type: 'string' }, description: 'Passos em ordem, um por item' },
        observacoes: { type: 'string', description: 'Cuidados e observações (pode ser vazio)' }
      },
      required: ['titulo', 'assunto', 'quando', 'passos', 'observacoes'],
      additionalProperties: false
    }
  },
  {
    type: 'function',
    name: 'propor_modelo_texto',
    description: 'Mostra ao gestor um modelo de texto (certidão, ato, ofício...) para ele conferir e salvar na biblioteca. Não salva sozinho.',
    strict: true,
    parameters: {
      type: 'object',
      properties: {
        nome: { type: 'string', description: 'Ex.: "Certidão de decurso de prazo"' },
        categoria: { type: 'string', description: 'Ex.: "Certidões", "Atos ordinatórios", "Ofícios"' },
        texto: { type: 'string', description: 'O texto, com campos entre chaves duplas: {{processo}}, {{autor}}...' }
      },
      required: ['nome', 'categoria', 'texto'],
      additionalProperties: false
    }
  }
];

type Dados = { rotinas: Rotina[]; modelos: ModeloTexto[]; cidade: string; cal: Calendario; calAviso: string };

function resposta(msg: string, status: number){ return NextResponse.json({ erro: msg }, { status }); }

function executar(nome: string, entrada: Record<string, unknown>, dados: Dados, propostas: Proposta[]): { texto: string; erro?: boolean } {
  const termo = typeof entrada.termo === 'string' ? entrada.termo : '';
  switch (nome){
    case 'buscar_rotinas': {
      const achadas = buscarRotinas(dados.rotinas, termo);
      if (!achadas.length) return { texto: dados.rotinas.length ? 'Nenhuma rotina cadastrada combina com "' + termo + '".' : 'A vara ainda não cadastrou nenhuma rotina.' };
      return { texto: achadas.map(rotinaEmTexto).join('\n\n---\n\n') };
    }
    case 'buscar_modelos_texto': {
      const achados = buscarModelos(dados.modelos, termo);
      if (!achados.length) return { texto: 'Nenhum modelo de texto combina com "' + termo + '".' };
      return { texto: JSON.stringify(achados.map(m => ({ id: m.id, nome: m.nome, categoria: m.categoria, inicio: m.texto.slice(0, 300) }))) };
    }
    case 'ler_modelo_texto': {
      const m = dados.modelos.find(x => x.id === entrada.id);
      return m ? { texto: m.nome + ' (' + m.categoria + ')\n\n' + m.texto } : { texto: 'Modelo não encontrado.', erro: true };
    }
    case 'buscar_prazo_tabela':
      return { texto: atosEmTexto(buscarAtos(termo)) };
    case 'calcular_prazo':
      return { texto: calcularPrazoIA(entrada as unknown as EntradaPrazo, dados.cal) + dados.calAviso };
    case 'propor_rotina': {
      const p = lerPropostaRotina(entrada);
      if (!p) return { texto: 'Faltou o título ou os passos da rotina.', erro: true };
      propostas.push(p);
      return { texto: 'A proposta de rotina está na tela; o gestor confere e decide se salva. Ainda não foi salva.' };
    }
    case 'propor_modelo_texto': {
      const p = lerPropostaModelo(entrada);
      if (!p) return { texto: 'Faltou o nome ou o texto do modelo.', erro: true };
      propostas.push(p);
      return { texto: 'A proposta de modelo está na tela; o gestor confere e decide se salva. Ainda não foi salva.' };
    }
    default:
      return { texto: 'Ferramenta desconhecida: ' + nome, erro: true };
  }
}

export async function POST(req: Request){
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return resposta('Entre no sistema para continuar.', 401);
  if (!process.env.OPENAI_API_KEY) return resposta('O servidor ainda não tem a chave da IA (OPENAI_API_KEY). Veja o LEIA-ME, passo "Assistente".', 500);

  const corpo = await req.json().catch(() => null) as { pin?: unknown; historico?: unknown; mensagem?: unknown; versao?: unknown } | null;
  const pin = typeof corpo?.pin === 'string' ? corpo.pin : '';
  const mensagem = typeof corpo?.mensagem === 'string' ? corpo.mensagem.trim().slice(0, 20000) : '';
  // conversa de outra versão das instruções recomeça (veja VERSAO)
  const historico = Array.isArray(corpo?.historico) && corpo?.versao === VERSAO ? corpo.historico as OpenAI.Responses.ResponseInputItem[] : [];
  if (!mensagem) return resposta('Escreva a sua pergunta.', 400);
  if (JSON.stringify(historico).length > MAX_HISTORICO) return resposta('A conversa ficou muito longa. Clique em "Nova conversa" para continuar.', 413);

  // Confere o login e a senha do gestor, e já traz as rotinas e os modelos
  const banco = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: 'Bearer ' + token } }
  });
  const res = await banco.rpc('ast_dados', { p_pin: pin || null });
  if (res.error){
    return /PGRST202|ast_dados|function/i.test((res.error.code || '') + ' ' + res.error.message)
      ? resposta('Falta instalar o Assistente no Supabase: rode o arquivo sql/assistente.sql (veja o LEIA-ME).', 500)
      : /JWT|token/i.test(res.error.message) ? resposta('Sua sessão venceu. Entre de novo.', 401)
      : resposta('Erro no banco de dados: ' + res.error.message, 500);
  }
  const r = res.data as { status: string; rotinas?: Rotina[]; modelos?: ModeloTexto[]; cidade?: string };
  if (r.status !== 'ok') return NextResponse.json({ erro: mensagemDoStatus(r.status, false) || 'Entre de novo como gestor.', senha: true }, { status: 403 });
  // calendário da vara, o mesmo da seção Prazos; sem a tabela, usa o padrão e avisa
  const linhasCal = await banco.from('prazos_config').select('chave, valor');
  const dados: Dados = {
    rotinas: r.rotinas || [], modelos: r.modelos || [], cidade: r.cidade || '',
    cal: new Calendario(linhasCal.error ? configPadrao() : configDasLinhas(linhasCal.data || [])),
    calAviso: linhasCal.error ? '\nAtenção: não consegui ler o calendário da vara; usei só os feriados nacionais. Confira na seção Prazos.' : ''
  };

  // A data e a cidade vão na mensagem (não nas instruções), para não quebrar o cache
  const contexto = '[Hoje: ' + diaDaVara().split('-').reverse().join('/') + (dados.cidade ? '. Cidade dos documentos: ' + dados.cidade : '') + ']\n\n';
  const mensagens: OpenAI.Responses.ResponseInputItem[] = [...historico, { role: 'user', content: contexto + mensagem }];
  const inicio = mensagens.length;
  const propostas: Proposta[] = [];
  const cliente = new OpenAI({ maxRetries: 2 });
  let parou = false;

  try {
    for (let volta = 0; volta < MAX_VOLTAS; volta++){
      // store: false = a OpenAI não guarda a conversa; o raciocínio volta cifrado para a próxima ida
      const r = await cliente.responses.create({
        model: MODELO,
        instructions: SISTEMA,
        tools: FERRAMENTAS,
        input: mensagens,
        max_output_tokens: 16000,
        reasoning: { effort: 'medium' },
        store: false,
        include: ['reasoning.encrypted_content']
      });

      const recusou = r.output.some(o => o.type === 'message' && o.content.some(c => c.type === 'refusal'));
      if (recusou){
        // a conversa recusada não é guardada: o gestor reformula e segue
        return NextResponse.json({ versao: VERSAO, historico, resposta: 'Não consegui atender a este pedido. Tente reformular, sem dados pessoais desnecessários.', propostas: [] });
      }
      mensagens.push(...(r.output as OpenAI.Responses.ResponseInputItem[]));

      const chamadas = r.output.filter((o): o is OpenAI.Responses.ResponseFunctionToolCall => o.type === 'function_call');
      if (!chamadas.length){ parou = false; break; }
      for (const c of chamadas){
        let entrada: Record<string, unknown> = {};
        try { entrada = JSON.parse(c.arguments || '{}'); } catch { /* argumentos inválidos: a ferramenta avisa */ }
        const saida = executar(c.name, entrada, dados, propostas);
        mensagens.push({ type: 'function_call_output', call_id: c.call_id, output: saida.erro ? 'ERRO: ' + saida.texto : saida.texto });
      }
      parou = true;
    }
  } catch (e){
    if (e instanceof OpenAI.AuthenticationError) return resposta('A chave da IA (OPENAI_API_KEY) não foi aceita. Confira na Vercel.', 500);
    if (e instanceof OpenAI.RateLimitError) return resposta('A IA está com muitos pedidos agora (ou acabaram os créditos). Espere um minuto e tente de novo.', 429);
    if (e instanceof OpenAI.BadRequestError) return resposta('A IA não aceitou a conversa (' + e.message + '). Clique em "Nova conversa" e tente de novo.', 400);
    if (e instanceof OpenAI.APIError) return resposta('A IA não respondeu (erro ' + e.status + '). Tente de novo em instantes.', 502);
    return resposta('Não consegui falar com a IA. Confira a internet e tente de novo.', 502);
  }

  // Termina sempre com a resposta da IA; se parou no meio das ferramentas, avisa
  if (parou){
    mensagens.push({ role: 'assistant', content: 'Parei aqui para não demorar demais. Peça para eu continuar, se precisar.' });
  }
  const texto = mensagens.slice(inicio).flatMap(m => {
    if (!('role' in m) || m.role !== 'assistant') return [];
    if (typeof m.content === 'string') return [m.content];
    return m.content.flatMap(b => (b.type === 'output_text' && b.text.trim() ? [b.text.trim()] : []));
  }).join('\n\n');

  return NextResponse.json({ versao: VERSAO, historico: mensagens, resposta: texto || 'Pronto.', propostas });
}
