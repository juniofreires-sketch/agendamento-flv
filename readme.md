# Portal de Agendamento FLV

Portal para cadastro de fornecedores, agendamento de entregas, registro de chegada CD, No show, veículos fora da agenda, administração e indicadores com PDF. O frontend de produção usa Supabase Auth, Data API, funções RPC e políticas RLS. O modo local usa SQLite e serve somente para desenvolvimento.

## Entrega corporativa CI/CD e GitOps

A aplicação mantém suas telas, regras e integrações. A adaptação acrescenta empacotamento para a esteira da TI, sem substituir a implantação atual nem transferir dados automaticamente.

- `Jenkinsfile`: somente `@Library('jenkins-shared-library') _` e `pipelineApp()`, sem stages próprios.
- `Dockerfile`: build em duas etapas, Node.js 24, execução com UID/GID 1000 e porta 8080.
- `deployment/server.mjs`: entrega exclusivamente o frontend compilado, com `/healthz`; não inicia o servidor SQLite local.
- `deployment/public-config.mjs`: valida origem HTTPS e chave pública do backend.
- `alteracao.txt`: registro documental exigido pela esteira.
- `docs/gitops/`: referências para copiar e adequar no repositório corporativo de manifestos, sem aplicação automática.
- [Análise de aderência aos dois anexos](docs/adequacao-cicd-gitops.md): decisões, divergências e pendências.
- [Roteiro de implantação corporativa](docs/implantacao-corporativa.md): Gitea, Jenkins, imagem, segredos, GitOps e validação.

**A implantação interna depende da imagem homologada, do template-base corporativo e de um backend Supabase homologado. Colocar apenas o frontend no cluster não transfere os dados hoje hospedados no Supabase externo.** A migração do banco e da autenticação deve ser validada pela TI antes da virada.

## Desenvolvimento local

Dependências: Node.js 24 recomendado (mínimo 22 para o servidor SQLite), pnpm e acesso ao registro de pacotes autorizado. Não há dependência nova de produção nesta adequação.

```powershell
pnpm install --frozen-lockfile
pnpm dev
```

Abra `http://localhost:3100`. O banco fica em `data/flv.db`, ignorado pelo Git. O modo local não deve ser usado como substituto do backend de produção, pois tem implementação própria para desenvolvimento.

## Build atual de produção (Vercel)

Configure no ambiente de build `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` com o destino atual autorizado. Não use chave de serviço.

```powershell
pnpm build
```

Sem `FLV_RUNTIME_CONFIG=1`, a compilação continua incluindo a configuração pública no bundle, gera `dist/` e segue `vercel.json`. O fluxo de publicação existente foi mantido. Nenhuma variável da Vercel ou do Supabase atual foi alterada por esta adequação.

## Contêiner para a esteira corporativa

A TI deve fornecer uma imagem homologada Node.js 24 slim, com usuário UID 1000 e Corepack. Prefira referência imutável por digest. `NODE_IMAGE` é obrigatório: o Dockerfile não assume uma imagem de registro externo.

```powershell
# Variável com a referência homologada fornecida pela TI, sem credencial na URL.
docker build --build-arg NODE_IMAGE=$env:FLV_NODE_IMAGE -t agendamento-flv:validacao .
docker run --rm --read-only --cap-drop ALL --security-opt no-new-privileges -p 8080:8080 --env-file .env.container.local agendamento-flv:validacao
```

No arquivo local ignorado `.env.container.local`, informe somente `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY`. No Kubernetes, forneça essas variáveis pelo Secret cifrado `agendamento-flv-public-config`, conforme o mecanismo aprovado pela TI. A chave pública é enviada ao navegador por projeto; senhas de banco, `JWT_SECRET`, chaves `service_role`/`sb_secret_` e tokens administrativos nunca devem ir nesse arquivo/Secret da aplicação frontend.

O Dockerfile compila com `FLV_RUNTIME_CONFIG=1`; nenhuma configuração de ambiente fica fixada na imagem. Na inicialização, o servidor valida as variáveis e entrega `/runtime-config.js`, carregado antes de `app.js`. O endpoint do Supabase deve ser HTTPS e acessível pelo navegador dos usuários. O namespace, o Ingress e o TLS são definidos pela Infra.

## Dados, autenticação e segredos

A migração deve preservar dados, usuários Auth, UUIDs, vínculos, políticas RLS, funções e histórico de migrações SQL em `supabase/`. Não basta copiar somente tabelas públicas nem reaplicar migrations em um banco já restaurado. O provisionamento/restore do backend é uma atividade controlada pela TI; o contêiner do frontend não executa SQL nem cria contas administrativas.

Arquivos `.env*`, chaves privadas, bancos, kubeconfig, segredos temporários e relatórios locais não entram no Git/contexto Docker. Apenas manifestos realmente cifrados devem ser enviados ao `gitops-repo`. Consulte o roteiro para a divergência KSOPS versus Sealed Secrets encontrada nos anexos.

## Verificação

```powershell
node --test test/*.test.mjs
```

Os testes existentes cobrem regras locais e PDF. `test/deployment.test.mjs` verifica configuração e entrega estática do contêiner usando um build temporário, sem rede com o banco e sem dados reais. As verificações no cluster, no Jenkins e no backend interno precisam ocorrer na homologação da TI.
