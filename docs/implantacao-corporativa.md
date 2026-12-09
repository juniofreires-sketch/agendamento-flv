# Roteiro de implantação corporativa

Este roteiro prepara a entrada no ambiente da TI. Os exemplos de manifesto não constituem uma implantação já homologada.

## 1. Confirmar os dados com a TI

Solicitar acesso à organização `AREA-NEGOCIOS` e à equipe `leitura-biblioteca-cicd`. Solicitar também:

- Template `AREA-NEGOCIOS/template-base`, CA pública `certs/ca.crt` e configuração real da biblioteca Jenkins.
- Imagem homologada Node.js 24 slim, com Corepack e usuário UID/GID 1000, preferencialmente por digest; acesso ao mirror/registro de dependências permitido.
- Referência no Harbor, namespace, IngressClass, hostname interno e nome do Secret TLS.
- Destino interno do backend Supabase e chave **pública**; CORS, URLs Auth, SMTP e OAuth homologados.
- Mecanismo vigente de segredos: **SOPS/KSOPS** ou **Sealed Secrets**, e respectiva chave/certificado público.
- Caminho do GitOps e forma homologada de passar `NODE_IMAGE` ao Kaniko. Sem esse argumento o Dockerfile falha intencionalmente antes de baixar imagem externa.

O runtime final precisa apenas de Node.js e dos arquivos estáticos. Não usa banco SQLite, `suppliers.json`, credencial pessoal ou escrita em disco. Se a base homologada não tiver Corepack, a TI deve disponibilizar uma imagem de build equivalente com pnpm 11.25.0; não modificar stages do Jenkinsfile para contornar a biblioteca.

## 2. CA e Gitea

Obtenha a CA do template oficial. Instale no repositório de Autoridades Raiz Confiáveis do Windows, conforme o manual. Registre a confiança Git sem desativar verificação TLS:

```powershell
git config --global http."https://gitea.diaadia/".sslCAInfo "C:/certs/ca.crt"
git config --global http.sslVerify true
```

Crie o repositório privado pelo template `AREA-NEGOCIOS/template-base`, com branch principal `main`. Compare os arquivos do template com os desta entrega e preserve a configuração corporativa que depender da biblioteca. Instale o certificado oficial no novo checkout se exigido; não invente um `ca.crt`.

Mantenha o GitHub como remoto atual. Quando o repositório Gitea estiver criado, adicione o remoto corporativo por HTTPS:

```powershell
git remote add corporativo https://gitea.diaadia/AREA-NEGOCIOS/agendamento-flv.git
git fetch corporativo
```

Como o template cria histórico próprio, **não dê force push e não sobrescreva o `main`**. Abra um checkout do Gitea e uma branch `feature/integracao-flv`; leve os arquivos versionados desta entrega (ex.: exportação `git archive` para arquivo local), compare com o template, faça commit e abra PR para `main`. Não copie `.env`, dados, relatórios, diretório `.git` ou credenciais. O PR exige aprovação do coordenador João Gonçalves conforme a apresentação. Futuras mudanças usam `feature/*` e correções `fix/*`.

## 3. Jenkins, análise e imagem

DevOps cadastra o multibranch pipeline com a conta global `jenkins.ci` / `gitea-svc-account`, nunca credencial pessoal. Configure webhook Gitea para eventos de push:

```text
http://jenkins.jenkins.svc.cluster.local:8080/gitea-webhook/post
```

O fluxo corporativo usa a biblioteca para documentação, autorizações, Sistemas, SonarQube/Segurança, Infra e Gestão TI, seguido de build Kaniko, Harbor e atualização do manifesto GitOps. O projeto não substitui esses gates com pipeline própria.

No argumento de build `NODE_IMAGE`, informe a imagem aprovada. Credenciais do Harbor/npm/mirror pertencem ao mecanismo corporativo de credenciais, não a `ARG`, `ENV` ou URL com senha. Caso o ambiente exija CA/proxy para instalar pacotes, a TI deve incluí-los na imagem/mecanismo homologado. Não usar `strict-ssl=false` ou opções equivalentes.

## 4. Configuração e criptografia

O processo do frontend aceita apenas `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` como configuração pública. Uma chave legada pode ser usada neste último campo somente se o JWT tiver papel `anon`. Não são aceitas chaves `service_role`, `sb_secret_`, senhas ou o segredo de assinatura JWT. A validação verifica o tipo da configuração, não autentica o backend; a conexão e a RLS devem ser verificadas em homologação.

Crie o Secret temporário **fora do Git** com nome `agendamento-flv-public-config`, namespace `area-negocios` e apenas esses dois campos. O conteúdo será público ao navegador, mas deve seguir o processo corporativo de configuração. Nunca colocar dados de acesso administrativo nesse Secret.

**Se KSOPS for confirmado:** receba o destinatário público age da Infra, cifre o arquivo temporário com `sops --encrypt --age <destinatario-publico> app-secrets.yaml` gravando o resultado como `app-secrets.enc.yaml`, e apague o temporário após verificar a cifra. Use os modelos em `docs/gitops/ksops/`, removendo o sufixo `.example`. No `kustomization.yaml`, o arquivo cifrado é lido pelo generator `ksops-generator.yaml`; nunca é declarado diretamente em `resources`. A chave privada age fica somente com Infra/ArgoCD.

**Se Sealed Secrets for confirmado:** obtenha o certificado público do controller homologado e produza `sealed-secret.yaml` via `kubeseal`, preservando nome e namespace. Use o overlay de `docs/gitops/sealed-secrets/`. SealedSecret pertence a `resources`; não usa generator KSOPS. Apague o Secret em texto claro. O manual cita `kubectl` e `kubeseal` via Winget e kubeconfig de leitura fornecido por DevOps; confirme as ferramentas no padrão vigente.

Não há arquivo cifrado nesta entrega: sem chave pública real seria uma cifra fictícia. Não versionar Secret plaintext nem saídas de descriptografia. Arquivos temporários conhecidos estão no `.gitignore`, mas isso não substitui a revisão do conteúdo antes de cada commit.

## 5. Manifestos e rede

Leve as referências de `docs/gitops/base/` para o caminho homologado no `DESENVOLVIMENTO/gitops-repo`. Exemplo organizacional: `apps/agendamento-flv/area-negocios`, com base e overlay conforme o layout já usado pela TI. Ajuste os caminhos relativos do Kustomize ao layout final.

- Substitua imagem/tag no Deployment pelo Harbor homologado, que o Jenkins atualizará.
- Mantenha porta interna 8080, UID 1000, capabilities removidas, filesystem somente leitura e probes `/healthz`.
- O Secret obrigatório precisa existir antes da inicialização. Mudanças na configuração exigem rollout dos pods; o processo lê as variáveis ao iniciar.
- Os limites de CPU/memória e duas réplicas são valores iniciais de referência a medir em homologação.
- Confirme `agendamento-flv.main.diaadia`, IngressClass e TLS interno; o nome `SUBSTITUIR_SECRET_TLS_INTERNO` é marcador, não um recurso existente.
- `/healthz` verifica que o servidor carregou build e configuração. Não atesta disponibilidade do Supabase: valide Auth/REST/RPC separadamente.

Para IP real, a Infra configura `use-forwarded-headers: "true"` no controller de Ingress e o escopo de proxies confiáveis. `externalTrafficPolicy: Local` aplica-se ao Service externo (`LoadBalancer`/`NodePort`) do controller, **não** ao Service `ClusterIP` do portal. O servidor estático não usa `X-Forwarded-For` para autorização nem registra tokens/cookies. Rate limit e auditoria do acesso ficam no gateway corporativo.

O acesso interno deve ser restrito à rede/VPN conforme a apresentação. Exposição externa em domínio `*.diaadiaatacadista.com.br`, WAF, DNS externo e TLS `diaadia-wildcard-tls` dependem das aprovações de Negócio, Segurança e Infra. Não reutilizar automaticamente o TLS externo no ambiente interno.

## 6. Migração do backend sem mudar o sistema

1. TI provisiona Supabase compatível internamente: Auth, API gateway, PostgREST/RPC, banco e políticas RLS. Somente PostgreSQL não oferece toda a API que o portal usa.
2. Faça backup/restore controlado incluindo os usuários Auth, UUIDs, dados públicos, relacionamentos, RPCs, triggers, políticas e histórico de migrations. Guarde backups cifrados fora do Git/GitHub.
3. Compare o esquema restaurado com `supabase/schema.sql` e todas as migrations posteriores. Não reaplique scripts indiscriminadamente em banco restaurado e não use os seeds como substituto dos dados reais.
4. Ajuste CORS, Auth Site URL/redirects, SMTP e Google OAuth quando habilitado para o host aprovado; distribua a CA interna aos navegadores. O backend precisa ser acessível pelo navegador do fornecedor conforme a política de rede.
5. Valide contagens, vínculos e históricos; teste login e aprovação, papéis e acesso por fornecedor, horários e capacidade, bloqueios de dias, edição/cancelamento apenas futuro para fornecedor, chegada, estorno, No show, fora da agenda, dashboards, alertas e PDFs.
6. Planeje a janela de virada e a conciliação final de dados para evitar gravações simultâneas em dois ambientes. Trocar origem/chave pode exigir novo login. Só depois de aprovação a TI muda DNS e desliga o destino anterior.
7. Rollback do frontend: retorne à tag anterior no GitOps. Rollback de dados depende do backup/da conciliação aprovados, não ocorre automaticamente ao trocar a imagem.

## 7. Critérios para primeiro deploy

- Template e biblioteca conferidos, imagem homologada configurada e `NODE_IMAGE` chegando ao Kaniko.
- Pipeline documental/qualidade/segredos e aprovações concluídas.
- Build de contêiner e execução non-root na porta 8080 com filesystem somente leitura comprovados pela TI.
- Secret cifrado real, namespace e ArgoCD com o mecanismo correspondente configurados.
- `/healthz`, arquivos estáticos e configuração corretos; navegador usa o backend homologado e não o endereço externo anterior.
- Todas as regras e fluxos validados com dados de homologação e conferência do restore.
- Domínio interno/VPN funcionando antes de solicitar exposição pública.
