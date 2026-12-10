import { useState } from "react";

/** Página pública: como qualquer pessoa pega os dados da própria cidade e põe no Sentinela. Sem chave nenhuma. */

const PORTAIS: [string, string, string, string][] = [
  // cidade, ibge, sistema, portal / observação
  ["Criciúma", "4204608", "Betha", "n4W91vnHptoBkiHKAxioOA== · consulta 34845"],
  ["Nova Veneza", "4211603", "Betha", "9W-1qcRgfIHLV6eWLQzpCQ== · consulta 45687"],
  // consultas de empenhos conferidas em 2026-12-10
  ["Içara", "4207007", "Betha", "h0C3qPTly07TR2VXjKm9fg== · consulta 105377"],
  ["Forquilhinha", "4205456", "Betha", "YFfgynIaJpiC538_iw4kRQ== · consulta 63682"],
  ["Urussanga", "4219002", "Betha", "sbLYyLl4bImD4bM6JRvsjg== (formato antigo: sem “Execução Detalhada”)"],
  ["Siderópolis", "4217600", "Betha", "c4BnkBx8phYUcyBpfTlVxg== · consulta 20052"],
  ["Balneário Rincão", "4220000", "Betha", "RKnJOJYwtLqFoxpLQvqz1w== · consulta 40506"],
  ["Cocal do Sul", "4204251", "Betha", "qtu0z4J_77QAd8cuvwU9yw== · consulta 98262"],
  ["Lauro Müller", "4209607", "Betha", "UJfapwFZe_btE-Ps-7gcKw== · consulta 4815"],
  ["Orleans", "4211702", "Betha", "mJRAZlfGu2RI9KNBWj49aw== · consulta 57140"],
  ["Morro da Fumaça", "4211207", "IPM", "barra robôs: exportação manual ou LAI"],
  ["Treviso", "4218350", "IPM", "barra robôs: SICONFI ou LAI"],
  ["Florianópolis", "4205407", "e-Pública", "entidades 2002 (Prefeitura) e 1018 (Câmara)"],
];

const R2 = "https://pub-bcea159b36044454819fdcb306cf59dc.r2.dev/v1";
const PRONTOS: [string, string][] = [
  ["criciuma", "Criciúma 2024–26"], ["florianopolis", "Florianópolis 2026"], ["icara", "Içara 2025–26"], ["forquilhinha", "Forquilhinha 2025–26"],
  ["cocal-do-sul", "Cocal do Sul 2025–26"], ["orleans", "Orleans 2025–26"], ["lauro-muller", "Lauro Müller 2025–26"], ["balneario-rincao", "Balneário Rincão 2025–26"],
  ["sideropolis", "Siderópolis 2025–26"], ["nova-veneza", "Nova Veneza 2025–26"],
];

const SUPER_PROMPT = 'Quero rodar o Sentinela no meu computador, com os dados da minha cidade. O Sentinela é um programa de código aberto de fiscalização de gastos públicos: https://github.com/jairofortunato/sentinela\n\nFaça tudo por mim, passo a passo, explicando em português simples o que está fazendo. Antes de começar, me pergunte o nome da minha cidade e o estado.\n\n1. PREPARAR O COMPUTADOR\n- Confira se tenho git, Node.js 24 ou mais novo e pnpm. Se faltar algo, me diga o que vai instalar e peça minha autorização antes.\n- Clone o repositório numa pasta chamada sentinela, rode "pnpm install" e "pnpm --dir web build".\n- Leia AGENTS.md, docs/fontes-municipais.md e docs/agnostico.md antes de mexer em qualquer coisa.\n\n2. DADOS DA MINHA CIDADE\n- Primeiro veja se ela já tem dados prontos em https://pub-bcea159b36044454819fdcb306cf59dc.r2.dev/v1/index.json. Se tiver: baixe o arquivo, confira o SHA-256, descompacte (gunzip) e carregue com "node servidor/src/main.ts --semear <arquivo.sql>".\n- Se não tiver: descubra o código IBGE da cidade e o portal de transparência da prefeitura (site oficial). Pelo endereço do portal, identifique o sistema:\n  • Betha (transparencia.betha.cloud/#/<hash>): em SC rode "node scripts/descobrir-betha.ts --cidade <nome>" para achar TODOS os portais da cidade (prefeitura, Câmara, previdência). Para cada um, "node scripts/descobrir-betha.ts --portal <hash>" sugere as consultas. Despesas: "node scripts/coleta-betha.ts --portal <hash> --ibge <código> --consulta <nº> --anos <ano passado>,<ano atual>" (só siga se cada ano disser OK). Folha, contratos, licitações, dispensas, diárias e obras: acrescente o portal em scripts/portais-betha.json e rode "node scripts/coleta-registros.ts --portal <hash>". Carregue cada arquivo .sql gerado com --semear.\n  • IPM (atende.net): o portal bloqueia programas. NÃO tente contornar. Me ensine a baixar os CSV pelo botão "Dados Abertos" e junte com "python3 -I scripts/ipm_csv_para_db.py".\n  • e-Pública: use scripts/coleta-epublica.ts (só o ano corrente).\n  • Outro sistema: me explique o que existe e use SICONFI (Tesouro) e PNCP para o que der; o resto vira pedido de acesso à informação.\n- Se a cidade ainda não estiver cadastrada, acrescente em migrations/ (copie o modelo de 0011_amrec.sql), em packages/api/src/municipios.ts e em web/src/cidades.ts (com as cores da bandeira), e rode o build de novo.\n\n3. LIGAR\n- Se você for o Claude Code: inicie com "SENTINELA_IA_PROVEDOR=claude-code node servidor/src/main.ts". Outra IA: veja docs/agnostico.md (Ollama, compatível com OpenAI ou sem IA).\n- Abra http://127.0.0.1:8787, entre na página da minha cidade e faça uma pergunta de teste ("Quanto a prefeitura gastou com shows este ano?"). Me mostre o resultado.\n\nREGRAS (não negociáveis)\n- Só dados públicos, com pausa entre chamadas. Captcha, bloqueio ou robots.txt proibindo: pare e me avise.\n- CPF sempre mascarado. Nunca publique dado pessoal, endereço ou extrato de ninguém.\n- Gasto = valor PAGO. Achado é "a explicar", nunca acusação. Nada de número inventado: tudo vem das ferramentas, com fonte.\n- Nunca envie pedido de acesso à informação, mensagem ou cobrança sem eu revisar e aprovar. CPF, captcha e o clique em Enviar são meus.\n- Não faça commit de bancos de dados, da pasta data/ nem de arquivos .env.\n\nNo fim, me diga em 5 linhas: o que foi instalado, quantos registros de cada tipo (despesas, folha, contratos...) e de quais anos foram carregados, como ligar de novo amanhã e o que ficou faltando.';

function CopiarPrompt() {
  const [ok, setOk] = useState(false);
  return (
    <div className="prompt">
      <button onClick={() => navigator.clipboard.writeText(SUPER_PROMPT).then(() => { setOk(true); setTimeout(() => setOk(false), 2000); })}>{ok ? "Copiado ✓" : "Copiar o prompt"}</button>
      <details><summary className="nota">Ver o prompt</summary><pre>{SUPER_PROMPT}</pre></details>
    </div>
  );
}

function Cmd({ c }: { c: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="cmd">
      <pre>{c}</pre>
      <button className="link" onClick={() => navigator.clipboard.writeText(c).then(() => { setOk(true); setTimeout(() => setOk(false), 1200); })}>{ok ? "copiado" : "copiar"}</button>
    </div>
  );
}

export function Dados() {
  return (
    <div className="dados">
      <p className="mono">código aberto · sem chave</p>
      <h1>Pegue os dados da sua cidade</h1>
      <p className="lead">Tudo aqui sai dos portais de transparência, com o mesmo acesso de qualquer visitante. Você roda no seu computador, com a IA que quiser.</p>

      <section className="jeito-facil">
        <h2><span>★</span> Jeito mais fácil: peça para a sua IA fazer tudo</h2>
        <p><strong>Cole numa IA que programa, instalada no seu computador</strong>: Claude Code (Claude) ou Codex (ChatGPT), por exemplo.
          O chat do site (claude.ai, chatgpt.com) não serve, porque não consegue instalar nem rodar programas na sua máquina.</p>
        <CopiarPrompt />
        <p className="nota">Ela instala, baixa os dados da sua cidade e liga o Sentinela. Antes de instalar algo ou enviar qualquer pedido, ela pergunta a você.
          Prefere fazer à mão? Siga os passos abaixo.</p>
      </section>

      <section>
        <h2><span>01</span> Rode o Sentinela</h2>
        <p>Precisa de Node 24+ e pnpm.</p>
        <Cmd c={`git clone https://github.com/jairofortunato/sentinela.git\ncd sentinela && pnpm install && pnpm --dir web build\nnode servidor/src/main.ts`} />
        <p>Abre em <code>http://127.0.0.1:8787</code>. Para a IA: <code>SENTINELA_IA_PROVEDOR=claude-code</code> usa o seu Claude Code;
          ou conecte qualquer agente pelo MCP (página <a href="#/agente">Agente</a>).</p>
      </section>

      <section>
        <h2><span>↓</span> Ou baixe os dados prontos</h2>
        <p>Empenhos já coletados e conferidos com o total de cada portal, com CPF mascarado. Sem chave, sem cadastro.</p>
        <ul className="baixar">{PRONTOS.map(([a, n]) => <li key={a}><a href={`${R2}/${a}.sql.gz`}>{n}</a></li>)}</ul>
        <Cmd c={`curl -sO ${R2}/criciuma.sql.gz && gunzip criciuma.sql.gz\nnode servidor/src/main.ts --semear criciuma.sql`} />
        <p className="nota">Lista com tamanho e SHA-256 de cada arquivo: <a href={`${R2}/index.json`}>index.json</a>.</p>
      </section>

      <section>
        <h2><span>02</span> Descubra o sistema do portal</h2>
        <p>Abra o portal de transparência da prefeitura e olhe o endereço:</p>
        <table><tbody>
          <tr><td><code>transparencia.betha.cloud/#/<b>hash</b>/…</code></td><td>Betha</td><td>passo 03</td></tr>
          <tr><td><code>&lt;cidade&gt;.atende.net/transparencia</code></td><td>IPM</td><td>passo 04</td></tr>
          <tr><td><code>transparencia.e-publica.net/…/&lt;cidade&gt;</code></td><td>e-Pública</td><td>passo 05</td></tr>
          <tr><td>outro</td><td>—</td><td>passo 06</td></tr>
        </tbody></table>
      </section>

      <section>
        <h2><span>03</span> Betha</h2>
        <p>Em SC, a lista de todos os portais Betha (prefeituras, Câmaras, previdência, consórcios, SAMAEs) já está no projeto. Ache os da sua cidade:</p>
        <Cmd c={`node scripts/descobrir-betha.ts --cidade "Nova Veneza"`} />
        <p>Para cada portal, o mesmo programa sugere as consultas de despesas, folha, contratos, licitações, dispensas, diárias e obras:</p>
        <Cmd c={`node scripts/descobrir-betha.ts --portal "9W-1qcRgfIHLV6eWLQzpCQ=="`} />
        <p>Despesas (empenhos): cada ano só entra se o número de linhas bater com o total que o portal informa.</p>
        <Cmd c={`node scripts/coleta-betha.ts --portal "9W-1qcRgfIHLV6eWLQzpCQ==" --ibge 4211603 --consulta 45687 --anos 2025,2026\nnode servidor/src/main.ts --semear data/seed_4211603_9W1qcRgf_betha.sql`} />
        <p>Folha, contratos, licitações, dispensas, inexigibilidades, diárias e obras: acrescente o portal em <code>scripts/portais-betha.json</code> (o comando acima mostra a linha pronta) e rode:</p>
        <Cmd c={`node scripts/coleta-registros.ts --portal "9W-1qcRgfIHLV6eWLQzpCQ=="\nfor f in data/registros/*.sql; do node servidor/src/main.ts --semear "$f"; done`} />
        <p className="nota">A folha traz nome, cargo, lotação e salário bruto e líquido, que são públicos. CPF e matrícula nunca são guardados. Nova Veneza: 8.602 empenhos em 18 segundos; a folha mensal leva alguns minutos por cidade. O código IBGE está em <a href="https://www.ibge.gov.br/explica/codigos-dos-municipios.php" target="_blank" rel="noreferrer noopener">ibge.gov.br</a>.</p>
      </section>

      <section>
        <h2><span>04</span> IPM (atende.net)</h2>
        <p>O portal bloqueia programas com captcha. <strong>Não contorne.</strong> Em cada tela (pagamentos, diárias, folha), escolha o período e clique em
          “Dados Abertos”. Junte os CSV com:</p>
        <Cmd c={`python3 -I scripts/ipm_csv_para_db.py <pasta-dos-csv> <cidade>.db`} />
        <p className="nota">Poucos arquivos por dia: exportação em massa dispara o bloqueio. O que não tem botão (empenhos, comissionados) vai por pedido LAI.</p>
      </section>

      <section>
        <h2><span>05</span> e-Pública</h2>
        <Cmd c={`node scripts/coleta-epublica.ts --ano 2026 --entidades 2002,1018 --saida data/seed_florianopolis.sql`} />
        <p className="nota">Fora do navegador a API só entrega o ano corrente. Anos anteriores: passo 06.</p>
      </section>

      <section>
        <h2><span>06</span> Qualquer cidade do Brasil</h2>
        <ul>
          <li><b>SICONFI</b> (Tesouro): despesa e receita por função, todo ano, todas as cidades. <code>apidatalake.tesouro.gov.br/ords/siconfi/tt/</code></li>
          <li><b>PNCP</b>: contratos e licitações pelo CNPJ da prefeitura. <code>pncp.gov.br/api/consulta</code></li>
          <li><b>Pedido LAI</b>: o que não está publicado, a prefeitura tem 20 dias para entregar.</li>
        </ul>
      </section>

      <section>
        <h2><span>07</span> Ponha sua cidade no site</h2>
        <ol>
          <li>Cadastre município e órgãos em <code>migrations/</code> (copie <code>0011_amrec.sql</code>).</li>
          <li>Acrescente a cidade em <code>packages/api/src/municipios.ts</code> e em <code>web/src/cidades.ts</code> (cores e bandeira).</li>
          <li>Rode a coleta, confira os totais com o portal e mande um pull request <b>só com o código</b>. Os bancos não vão para o git.</li>
        </ol>
      </section>

      <section>
        <h2><span>—</span> Regras</h2>
        <ul>
          <li>Só dados públicos, com pausa entre chamadas. Bloqueio, captcha ou <code>robots.txt</code> proibindo: pare.</li>
          <li>CPF aparece também no texto do histórico (decisão judicial, acolhimento), não só no campo de documento. O coletor mascara os dois; confira antes de publicar. Nada de endereço ou dado pessoal.</li>
          <li>Achado é “a explicar”, nunca acusação. Confira a fonte antes de publicar.</li>
        </ul>
      </section>

      <section>
        <h2><span>—</span> Portais já mapeados</h2>
        <table>
          <thead><tr><th>Cidade</th><th>IBGE</th><th>Sistema</th><th>Portal</th></tr></thead>
          <tbody>{PORTAIS.map(([c, i, s, p]) => <tr key={i}><td>{c}</td><td><code>{i}</code></td><td>{s}</td><td><code>{p}</code></td></tr>)}</tbody>
        </table>
      </section>
    </div>
  );
}
