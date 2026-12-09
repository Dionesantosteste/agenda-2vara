// Arquivo de processos físicos (/arquivo): menu, busca, ficha, saídas, cadastro, prateleiras,
// secretarias e conferência. O Arquivo é uma página própria, igual nos dois sistemas.
const { test, expect } = require('../apoio/teste');

const CX = { c1320: 'c0000000-0000-4000-8000-000000001320', cri: 'c0000000-0000-4000-8000-000000000155', c1321: 'c0000000-0000-4000-8000-000000001321', sec: 'c0000000-0000-4000-8000-0000000000aa' };
function semear(banco){
  banco.semear('arquivo_caixas', [
    { id: CX.c1320, nome: '1320', locais: [[5, 'B']] },
    { id: CX.cri, nome: '155-CRI', locais: [] },
    { id: CX.c1321, nome: '1321', locais: [[5, 'C'], [7, 'A']] },
    { id: CX.sec, nome: 'Não informada', locais: [], secretaria: true }
  ]);
  banco.semear('arquivo_processos', [
    { codigo: '30208', caixa_id: CX.c1320 }, { codigo: '30208', caixa_id: CX.c1321 },
    { codigo: '1421/1996', caixa_id: CX.cri }, { codigo: '14212', caixa_id: CX.c1320 }, { codigo: '224/87', caixa_id: CX.c1320 },
    { codigo: '81954', caixa_id: CX.c1320, situacao: 2 },
    { codigo: '36324', caixa_id: CX.sec, origem_id: CX.c1320, situacao: 1 }
  ]);
  banco.semear('arquivo_notas', [{ celula: 'R804', texto: 'cp precatória', contexto: 'dentro da caixa 1031' }]);
}
const proc = (banco, cod) => banco.tabelas.arquivo_processos.find(p => p.codigo === cod && !p.excluido);
const abrir = async (page, hash = '') => { await page.goto('/arquivo' + hash); await expect(page.locator('.aq-app')).toBeVisible(); await expect(page.locator('.aq-vazio', { hasText: 'Abrindo o arquivo' })).toHaveCount(0); };

test.beforeEach(async ({ banco }) => semear(banco));

test('o menu dos dois sistemas leva ao Arquivo, que tem "Voltar ao portal"', async ({ page }) => {
  await page.goto('/#agenda');
  await expect(page.locator('#navArquivo')).toHaveAttribute('href', '/arquivo');
  await page.click('#navArquivo');
  await expect(page).toHaveURL(/\/arquivo/);
  await expect(page.locator('.aq-lateral .aq-plaqueta')).toContainText('2ª VARA');
  await expect(page.locator('#voltarPortal')).toHaveAttribute('href', /^\/(#.*)?$/);
  await page.goto('/novo/agenda');
  await expect(page.locator('#navArquivo')).toHaveAttribute('href', '/arquivo');
});

test('busca: número igual primeiro (1421 acha 1421/1996), com a pendência da caixa sem prateleira', async ({ page }) => {
  await abrir(page);
  await page.fill('#aq-q', '1421');
  const grupos = page.locator('#aq-resultados .aq-grupo-busca');
  await expect(grupos.first()).toContainText('Igual a');
  const primeira = page.locator('#aq-resultados .aq-res').first();
  await expect(primeira.locator('.aq-cod')).toHaveText('1421/1996');
  await expect(primeira.locator('.aq-aviso-ficha')).toContainText('caixa sem prateleira');
  await expect(page.locator('#aq-resultados .aq-res').nth(1).locator('.aq-cod')).toHaveText('14212');
  await page.fill('#aq-q', '224/1987');
  await expect(page.locator('#aq-resultados .aq-res').first().locator('.aq-cod')).toHaveText('224/87');
  await page.fill('#aq-q', 'cx 1320');
  await expect(page.locator('#aq-resultados .aq-res').first()).toContainText('Caixa 1320');
});

test('ficha: registrar saída e devolver pelo Livro de saídas grava no banco e no histórico', async ({ page, banco }) => {
  await abrir(page);
  await page.fill('#aq-q', '14212');
  await page.locator('#aq-resultados .aq-res').first().click();
  await expect(page.locator('.aq-gaveta .aq-cod')).toHaveText('14212');
  await expect(page.locator('.aq-gaveta .aq-dados')).toContainText('5');
  await page.click('text=Registrar saída (desarquivar)');
  await page.fill('#aq-g-quem', 'Maria');
  await page.locator('.aq-sub-form button[type=submit]').click();
  await expect(page.locator('.aq-toast')).toContainText('Saída do 14212 registrada');
  await expect.poll(() => proc(banco, '14212').situacao).toBe(3);
  expect(proc(banco, '14212').com_quem).toBe('Maria');
  await expect.poll(() => banco.tabelas.arquivo_movimentos.map(m => m.texto)).toContain('Saiu do arquivo com Maria (Secretaria da vara)');
  await page.locator('.aq-fechar').click();
  await page.fill('#aq-q', '');
  const livro = page.locator('#aq-livro');
  await expect(livro).toContainText('14212');
  await livro.locator('.aq-saida-item', { hasText: '14212' }).locator('text=Devolver à caixa 1320').click();
  await expect.poll(() => proc(banco, '14212').situacao).toBe(0);
  // desfazer volta para desarquivado
  await page.locator('.aq-toast button', { hasText: 'Desfazer' }).click();
  await expect.poll(() => proc(banco, '14212').situacao).toBe(3);
});

test('os de outra secretaria não aparecem no Livro de saídas; o "para desarquivar" pode voltar à caixa', async ({ page, banco }) => {
  await abrir(page);
  const livro = page.locator('#aq-livro');
  await expect(livro).toContainText('81954');
  await expect(livro).not.toContainText('36324');
  await livro.locator('text=Devolver à caixa 1320').click();
  await expect.poll(() => proc(banco, '81954').situacao).toBe(0);
  await expect(page.locator('#aq-livro')).toHaveCount(0);   // livro vazio some
});

test('cadastro: aviso vermelho de duplicado pede confirmação; caixa nova exige prateleira e fileira', async ({ page, banco }) => {
  await abrir(page, '#cadastrar');
  await page.fill('#aq-c-codigo', '30208');
  await expect(page.locator('#aq-dupl')).toBeVisible();
  await expect(page.locator('#aq-dupl')).toHaveClass(/aq-vermelho/);
  await page.fill('#aq-c-cx', '1320');
  await expect(page.locator('#aq-c-cx-p')).toHaveValue('5');
  await expect(page.locator('#aq-c-cx-f')).toHaveValue('B');
  const salvar = page.locator('#aq-fcad button[type=submit]');
  await salvar.click();
  await expect(salvar).toHaveText('Salvar mesmo assim (outro volume)');
  expect(banco.tabelas.arquivo_processos.filter(p => p.codigo === '30208')).toHaveLength(2);
  await salvar.click();
  await expect(page.locator('.aq-toast')).toContainText('Processo 30208 salvo na caixa 1320');   // espera a tela terminar de salvar
  expect(banco.tabelas.arquivo_processos.filter(p => p.codigo === '30208')).toHaveLength(3);
  // caixa nova: sem lugar não salva; com lugar cria a caixa
  await page.fill('#aq-c-codigo', '777001');
  await page.fill('#aq-c-cx', '9999');
  await page.fill('#aq-c-cx-p', ''); await page.fill('#aq-c-cx-f', '');
  await salvar.click();
  await expect(page.locator('.aq-toast')).toContainText('Caixa nova: preencha a prateleira e a fileira');
  await page.fill('#aq-c-cx-p', '40'); await page.fill('#aq-c-cx-f', 'c');
  await page.fill('#aq-c-obs', 'Volume 2');
  await salvar.click();
  await expect.poll(() => proc(banco, '777001') && proc(banco, '777001').obs).toBe('Volume 2');
  const nova = banco.tabelas.arquivo_caixas.find(c => c.nome === '9999');
  expect(nova.locais).toEqual([[40, 'C']]);
  expect(proc(banco, '777001').caixa_id).toBe(nova.id);
});

test('cadastro por foto sem a chave configurada avisa e deixa preencher à mão', async ({ page }) => {
  await page.route('**/api/arquivo/ler-capa', r => r.fulfill({ status: 503, json: { erro: 'A leitura por foto ainda não foi configurada (falta a chave da Anthropic na Vercel). Preencha os campos.' } }));
  await abrir(page, '#cadastrar');
  await page.setInputFiles('#aq-arqfoto', { name: 'capa.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
  await expect(page.locator('#aq-estado-ia')).toContainText('ainda não foi configurada');
});

test('prateleiras: filtro P5, fileira destacada, Outra Secretaria no fim e caixa em dois lugares', async ({ page }) => {
  await abrir(page, '#prateleiras');
  const titulos = page.locator('#aq-estantes .aq-estante-cab h3');
  await expect(titulos.last()).toContainText('Outra Secretaria');
  await page.fill('#aq-fcx', 'P5 C');
  await expect(titulos).toHaveCount(1);
  await expect(titulos.first()).toContainText('Prateleira 5');
  await expect(page.locator('.aq-fileira.aq-foco')).toHaveAttribute('data-f', 'C');
  await expect(page.locator('.aq-cxb.aq-conf')).toHaveCount(1);
  await page.fill('#aq-fcx', 'os');
  await expect(titulos).toHaveText([/Outra Secretaria/]);
  await page.locator('.aq-filtro-ativo button').click();
  await page.locator('.aq-cxb', { hasText: '1320' }).first().click();
  await expect(page).toHaveURL(/#cx-/);
  await expect(page.locator('h1')).toHaveText('Caixa 1320');
  await expect(page.locator('#aq-cx-fora')).toContainText('81954');
});

test('prateleiras: a caixa procurada fica em destaque (vinda da caixa ou digitada), as outras apagadas', async ({ page }) => {
  await abrir(page, '#cx-' + CX.c1320);
  await page.click('#aq-ver-estante');
  await expect(page).toHaveURL(new RegExp('#prateleiras/' + CX.c1320));
  await expect(page.locator('#aq-estantes .aq-estante-cab h3')).toHaveText([/Prateleira 5/]);
  await expect(page.locator('.aq-cxb.aq-achou')).toHaveText(['1320']);
  await expect(page.locator('.aq-cxb.aq-achou')).toBeInViewport();
  await expect(page.locator('#aq-estantes')).toHaveClass(/aq-com-alvo/);
  await expect(page.locator('#aq-foco-aviso')).toContainText('Caixa 1320 em destaque · Prateleira 5, fileira B');
  await page.screenshot({ path: process.env.PRINT_ARQ || 'test-results/arq-destaque.png' });
  await page.click('#aq-foco-aviso button');
  await expect(page.locator('.aq-cxb.aq-achou')).toHaveCount(0);
  // digitando: o número exato acende só ele; o começo do número acende todas as que começam assim
  await page.fill('#aq-fcx', '1320');
  await expect(page.locator('.aq-cxb.aq-achou')).toHaveText(['1320']);
  await page.fill('#aq-fcx', '132');
  await expect(page.locator('.aq-cxb.aq-achou')).toHaveCount(3);
  // abrir o endereço direto também destaca
  await abrir(page, '#prateleiras/' + CX.c1321);
  await expect(page.locator('.aq-cxb.aq-achou').first()).toHaveText('1321');
});

test('conferir prateleira por foto: fileira A é a de baixo, mostra o que muda e grava com histórico', async ({ page, banco }) => {
  // a IA lê de cima para baixo: 2 níveis -> o de cima é B, o de baixo é A
  await page.route('**/api/arquivo/ler-prateleira', r => r.fulfill({ json: { leitura: { etiqueta_estante: '24', observacao: '', niveis: [
    { caixas: [{ nome: '1320', legivel: 'sim', observacao: '' }, { nome: '9999', legivel: 'duvida', observacao: 'fita sobre a etiqueta' }] },
    { caixas: [{ nome: '1321', legivel: 'sim', observacao: '' }] }
  ] } } }));
  await abrir(page, '#prateleiras');
  await page.click('#aq-porfoto');
  await page.setInputFiles('#aq-fotoprat', { name: 'estante.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
  await expect(page.locator('#aq-fp-estado')).toContainText('Li 3 caixas em 2 fileiras');
  await expect(page.locator('#aq-fp-p')).toHaveValue('24');
  await expect(page.locator('.aq-fp-fileira[data-f]')).toHaveCount(2);
  await expect(page.locator('select.aq-fp-letra')).toHaveCount(2);
  await expect(page.locator('.aq-fp-fileira[data-f="B"] .aq-fp-cx').first()).toContainText('estava em P.5 F.B');
  await expect(page.locator('.aq-fp-fileira[data-f="B"] .aq-fp-nova')).toContainText('caixa nova');
  await expect(page.locator('.aq-fp-fileira[data-f="A"] .aq-fp-mudou')).toContainText('P.5 F.C e P.7 F.A');
  await expect(page.locator('#aq-fp-gravar')).toHaveText('Gravar 3 mudanças');
  await page.click('#aq-fp-gravar');
  await expect(page.locator('.aq-toast')).toContainText('Prateleira 24 conferida');
  await expect.poll(() => banco.tabelas.arquivo_caixas.find(c => c.nome === '1320').locais).toEqual([[24, 'B', 1]]);
  expect(banco.tabelas.arquivo_caixas.find(c => c.nome === '1321').locais).toEqual([[24, 'A', 1]]);
  await expect.poll(() => banco.tabelas.arquivo_caixas.find(c => c.nome === '9999')?.locais).toEqual([[24, 'B', 2]]);
  expect(banco.tabelas.arquivo_movimentos.some(m => m.texto.includes('Caixa 1320 conferida por foto: prateleira 24, fileira B, 1ª (estava em P.5 F.B)'))).toBe(true);
  await expect(page.locator('#aq-estantes .aq-estante-cab h3')).toHaveText([/Prateleira 24/]);
});

const FOTO = { name: 'estante.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') };
const leitura = (niveis, etiqueta = '26') => ({ json: { leitura: { etiqueta_estante: etiqueta, observacao: '', niveis: niveis.map(l => ({ caixas: l.map(n => ({ nome: n, legivel: 'sim', observacao: '' })) })) } } });
const P26 = ['522', '543', '595', '627', '654', '657'];
const semearP26 = (banco, f = 'A') => banco.semear('arquivo_caixas', P26.map((n, i) => ({ id: 'c0000000-0000-4000-8000-0000000026' + String(i).padStart(2, '0'), nome: n, locais: [[26, f]] })));
const ordemNaTela = page => page.locator('.aq-fileira[data-p="26"][data-f="A"] .aq-cxb .aq-jan').allTextContents();

test('foto: grava a sequência da fileira e a tela Prateleiras mostra as caixas nessa ordem', async ({ page, banco }) => {
  semearP26(banco);
  // prateleira vazia em cima também conta: 2 níveis -> o vazio é B e as caixas ficam na A
  await page.route('**/api/arquivo/ler-prateleira', r => r.fulfill(leitura([[], ['522', '595', '654', '627', '657', '543']])));
  await abrir(page, '#prateleiras');
  await expect.poll(() => ordemNaTela(page)).toEqual(P26);
  await page.click('#aq-porfoto');
  await page.setInputFiles('#aq-fotoprat', FOTO);
  await expect(page.locator('#aq-fp-estado')).toContainText('2 fileiras (1 vazia)');
  await expect(page.locator('.aq-fp-fileira[data-f="B"]')).toContainText('fileira vazia');
  await expect(page.locator('.aq-fp-fileira[data-f="A"] .aq-fp-ordem')).toHaveCount(6);
  await expect(page.locator('#aq-fp-resumo')).toContainText('6 só a sequência');
  await page.click('#aq-fp-gravar');
  await expect(page.locator('.aq-toast')).toContainText('6 com a sequência ajustada');
  await expect.poll(() => ordemNaTela(page)).toEqual(['522', '595', '654', '627', '657', '543']);
  expect(banco.tabelas.arquivo_caixas.find(c => c.nome === '543').locais).toEqual([[26, 'A', 6]]);
  // conferindo de novo, tudo no lugar
  await page.click('#aq-porfoto');
  await page.setInputFiles('#aq-fotoprat', FOTO);
  await expect(page.locator('#aq-fp-resumo')).toContainText('6 no lugar');
  await expect(page.locator('#aq-fp-gravar')).toHaveText('Concluir');
});

test('foto: quando a leitura desloca as letras, sugere a letra do sistema para a fileira', async ({ page, banco }) => {
  semearP26(banco);
  await page.route('**/api/arquivo/ler-prateleira', r => r.fulfill(leitura([P26, ['9998']])));   // IA contou uma fileira a mais embaixo
  await abrir(page, '#prateleiras');
  await page.click('#aq-porfoto');
  await page.setInputFiles('#aq-fotoprat', FOTO);
  await expect(page.locator('.aq-fp-fileira[data-f="B"] .aq-fp-cx').first()).toContainText('sistema: F.A → foto: F.B');
  await expect(page.locator('.aq-fp-sugestao')).toContainText('A fileira B da foto parece ser a A do sistema');
  await page.locator('.aq-fp-sugestao button').click();
  await expect(page.locator('.aq-fp-sugestao')).toHaveCount(0);
  await expect(page.locator('.aq-fp-fileira[data-f="A"] .aq-fp-ordem')).toHaveCount(6);
  await page.click('text=Subir todas uma letra');
  await expect(page.locator('.aq-fp-fileira[data-f="B"] .aq-fp-fileira, .aq-fp-fileira[data-f="B"] .aq-fp-cx.aq-fp-fileira')).toHaveCount(6);
});

test('arrastar: a caixa entra onde foi solta e a sequência da fileira é gravada', async ({ page, banco }) => {
  semearP26(banco);
  await abrir(page, '#prateleiras');
  await page.fill('#aq-fcx', 'P26');
  await page.click('#aq-arrastar');
  const caixa = n => page.locator('.aq-fileira[data-f="A"] .aq-cxb', { hasText: n });
  const de = await caixa('657').boundingBox(), para = await caixa('543').boundingBox();
  await page.mouse.move(de.x + de.width / 2, de.y + de.height / 2);
  await page.mouse.down();
  await page.mouse.move(para.x + 4, para.y + para.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('.aq-toast')).toContainText('2ª da fileira');
  await expect.poll(() => ordemNaTela(page)).toEqual(['522', '657', '543', '595', '627', '654']);
  expect(banco.tabelas.arquivo_caixas.find(c => c.nome === '657').locais).toEqual([[26, 'A', 2]]);
  expect(banco.tabelas.arquivo_caixas.find(c => c.nome === '654').locais).toEqual([[26, 'A', 6]]);
});

test('caixa criminal: "155 crime" no cadastro é a 155-CRI; nome fora do padrão se padroniza no Conferir', async ({ page, banco }) => {
  banco.semear('arquivo_caixas', [{ id: 'c0000000-0000-4000-8000-000000000060', nome: '60CRIME', locais: [[3, 'A']] }]);
  await abrir(page, '#cadastrar');
  await page.fill('#aq-c-cx', '155 crime');
  await expect(page.locator('#aq-c-cx-prev')).toContainText('Caixa 155-CRI');
  await page.fill('#aq-c-cx', '61 crim');
  await expect(page.locator('#aq-c-cx-prev')).toContainText('Caixa nova: 61-CRI (criminal)');
  await page.goto('/arquivo#conferir');
  await page.locator('.aq-conf-aba', { hasText: 'nomes fora do padrão' }).click();
  await expect(page.locator('.aq-conf-item')).toContainText('vira 60-CRI');
  await page.locator('.aq-conf-item button', { hasText: 'Padronizar' }).click();
  await expect.poll(() => banco.tabelas.arquivo_caixas.find(c => c.id === 'c0000000-0000-4000-8000-000000000060').nome).toBe('60-CRI');
  await page.goto('/arquivo#prateleiras');
  await expect(page.locator('.aq-cxb.aq-cri')).toHaveCount(2);   // 155-CRI e 60-CRI com a faixa vermelha
});

test('foto: conferir de novo corrige caixas de uma leitura antiga (51 vazia e CX163CR1)', async ({ page, banco }) => {
  banco.semear('arquivo_caixas', [
    { id: 'c0000000-0000-4000-8000-000000002451', nome: '51', locais: [[24, 'B', 1]] },
    { id: 'c0000000-0000-4000-8000-000000002463', nome: 'CX163CR1', locais: [[24, 'A', 1]] }
  ]);
  await page.route('**/api/arquivo/ler-prateleira', r => r.fulfill(leitura([['51-CRI'], ['163-CRI']], '24')));
  await abrir(page, '#prateleiras');
  await page.click('#aq-porfoto');
  await page.setInputFiles('#aq-fotoprat', FOTO);
  await expect(page.locator('.aq-fp-fileira[data-f="A"] .aq-fp-cx')).toContainText('nome CX163CR1 vira 163-CRI');
  await expect(page.locator('.aq-fp-fileira[data-f="B"] .aq-fp-cx')).toContainText('caixa nova');
  await expect(page.locator('label', { has: page.locator('#aq-fp-tirar-vazias') })).toContainText('(51)');
  await page.click('#aq-fp-gravar');
  await expect(page.locator('.aq-toast')).toContainText('nome padronizado');
  await expect.poll(() => banco.tabelas.arquivo_caixas.find(c => c.id === 'c0000000-0000-4000-8000-000000002463').nome).toBe('163-CRI');
  expect(banco.tabelas.arquivo_caixas.find(c => c.id === 'c0000000-0000-4000-8000-000000002451').locais).toEqual([]);
  await expect.poll(() => banco.tabelas.arquivo_caixas.find(c => c.nome === '51-CRI')?.locais).toEqual([[24, 'B', 1]]);
  await expect(page.locator('.aq-fileira[data-p="24"] .aq-cxb .aq-jan')).toHaveText(['163-CRI', '51-CRI']);
});

test('mandar para uma secretaria cria a caixa dela e devolver volta para a caixa de origem', async ({ page, banco }) => {
  await abrir(page);
  await page.fill('#aq-q', '14212');
  await page.locator('#aq-resultados .aq-res').first().click();
  await page.click('text=Mandar para outra secretaria');
  await page.fill('#aq-j-sec', 'Contadoria');
  await page.locator('#aq-jan button[type=submit]').click();
  await expect.poll(() => proc(banco, '14212').situacao).toBe(1);
  const contadoria = banco.tabelas.arquivo_caixas.find(c => c.nome === 'Contadoria');
  expect(contadoria.secretaria).toBe(true);
  expect(proc(banco, '14212').caixa_id).toBe(contadoria.id);
  expect(proc(banco, '14212').origem_id).toBe(CX.c1320);
  await expect(page.locator('.aq-gaveta .aq-dados')).toContainText('Contadoria');
  await page.click('text=Devolver à caixa 1320');
  await expect.poll(() => proc(banco, '14212').caixa_id).toBe(CX.c1320);
  expect(proc(banco, '14212').situacao).toBe(0);
});

test('conferir: anotar a prateleira de uma caixa e escolher a caixa certa de um processo repetido', async ({ page, banco }) => {
  await abrir(page, '#conferir');
  await page.fill('input[aria-label="Prateleira da caixa 155-CRI"]', '12');
  await page.fill('input[aria-label="Fileira da caixa 155-CRI"]', 'c');
  await page.locator('.aq-conf-item', { hasText: '155-CRI' }).locator('text=Anotar').click();
  await expect.poll(() => banco.tabelas.arquivo_caixas.find(c => c.id === CX.cri).locais).toEqual([[12, 'C']]);
  await page.locator('.aq-conf-aba', { hasText: 'processos em mais de uma caixa' }).click();
  await page.locator('.aq-conf-item', { hasText: '30208' }).locator('button', { hasText: '1320' }).click();
  await expect.poll(() => banco.tabelas.arquivo_processos.filter(p => p.codigo === '30208' && !p.excluido).map(p => p.caixa_id)).toEqual([CX.c1320]);
  await page.locator('.aq-conf-aba', { hasText: 'anotações estranhas' }).click();
  await page.locator('.aq-conf-item', { hasText: 'R804' }).locator('text=Resolvido').click();
  await expect.poll(() => banco.tabelas.arquivo_notas[0].resolvida).toBe(true);
});

test('arquivo grande: baixa todas as partes (mais de 1.000 processos) e abre da cópia do aparelho na segunda vez', async ({ page, banco }) => {
  banco.semear('arquivo_processos', Array.from({ length: 2600 }, (_, i) => ({ codigo: String(500000 + i), caixa_id: CX.c1320 })));
  await abrir(page);
  await expect(page.locator('.aq-gaveta-num').first()).toContainText((2600 + 6).toLocaleString('pt-BR'));
  await page.fill('#aq-q', '502599');
  await expect(page.locator('#aq-resultados .aq-res').first().locator('.aq-cod')).toHaveText('502599');
  // segunda visita: aparece já com a cópia, mesmo antes do banco responder
  let liberar; const espera = new Promise(r => { liberar = r; });
  await page.route('**/rest/v1/arquivo_processos*', async route => { await espera; await banco.tratar(route); });
  await page.reload();
  await expect(page.locator('.aq-gaveta-num').first()).toContainText((2600 + 6).toLocaleString('pt-BR'));
  liberar();
});
