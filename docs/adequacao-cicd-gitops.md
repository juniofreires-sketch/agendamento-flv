# Análise de aderência à esteira corporativa

Data: 09/12/2026. Escopo: preparar o código para a esteira mantendo o comportamento do portal.

## Fontes analisadas

- **Manual de Integração CI/CD e GitOps**, 4 páginas: pré-requisitos, template, arquivos obrigatórios, Sealed Secrets, webhook e aprovações.
- **Integração com a Esteira CICD e GitOps**, 10 slides: onboarding Área de Negócios, porta 8080, contêiner sem root, KSOPS, manifestos, rede, exposição e RACI.

Os PDFs não foram copiados para o GitHub. Esta análise descreve os requisitos necessários à adequação solicitada.

## Matriz de requisitos e evidências

| Exigência / fonte | Entrega no projeto | Validação ou dependência externa |
| --- | --- | --- |
| `Jenkinsfile` com a biblioteca / manual p. 2, slide 4 | Chamada literal `@Library('jenkins-shared-library') _` e `pipelineApp()` | Jenkins deve configurar a biblioteca global e permissões de leitura |
| Sem stages manuais / manual p. 2 | Não há lógica própria no Jenkinsfile | Aprovações, SonarQube, Kaniko, Harbor e atualização de tag continuam na biblioteca |
| Docker otimizado, multi-stage / slide 4 | `Dockerfile` com build e runtime separados | Construção real depende de Docker/Kaniko e da imagem homologada |
| Imagem homologada / manual p. 2 | `NODE_IMAGE` obrigatório, sem padrão externo | TI fornece referência e digest; imagem deve ter Node 24, Corepack e UID 1000 |
| Sem root e porta 8080 / slide 4 | `USER 1000:1000`, `EXPOSE 8080`, bind `0.0.0.0` | Manifesto também exige non-root, filesystem somente leitura e capabilities removidas |
| `readme.md` e `alteracao.txt` / manual p. 2 e 4 | Ambos na raiz, inclusive capitalização Linux | Não há duplicata `README.md` que falharia em filesystem sensível a caixa |
| Sem segredos em código/imagem / manual p. 2, slide 4 | `.dockerignore` por lista permitida; `.gitignore` ampliado; imagem sem configuração específica de ambiente | Scanner corporativo deve analisar também o histórico; não houve reescrita de histórico |
| Configuração por ambiente | Configuração pública runtime no contêiner | Secret/configuração e destino homologado definidos pela TI |
| Gitea HTTPS e organização / manual p. 1–3, slide 3 | Roteiro para `AREA-NEGOCIOS`, remoto separado e branch `main` | Necessita acesso à rede/VPN, CA e repositório criado a partir do template |
| Feature/fix + PR aprovado / slide 3 | Fluxo documentado para o Gitea | Proteção de branch e aprovação devem ser configuradas no servidor Gitea |
| CA interna sem desabilitar TLS / manual p. 1 | Instruções para obter `certs/ca.crt` do template | Não foi inventado nem baixado um certificado de origem não confirmada |
| Webhook e conta de serviço / manual p. 3 | URL e credenciais de serviço descritas no roteiro | Configuração em Gitea/Jenkins por responsável autorizado |
| Segredos cifrados / manual p. 2–3, slides 5 e 10 | Dois exemplos de overlay, sem segredos ou cifragem fictícia | TI precisa resolver Sealed Secrets versus SOPS/KSOPS antes do primeiro deploy |
| Manifestos no `gitops-repo` / slide 6 | Referências em `docs/gitops/` | Copiar para `DESENVOLVIMENTO/gitops-repo/apps/agendamento-flv/area-negocios` após confirmação do caminho |
| Deployment/Service/Ingress / slide 6 | Exemplos na base, probes e recursos iniciais | Substituir imagem, TLS, host, classe e dimensionamento homologados |
| IP real / slide 6 | Orientação na seção de rede do roteiro | `use-forwarded-headers` no controller e `externalTrafficPolicy: Local` no Service do controller; não no ClusterIP do portal |
| ArgoCD automático / manual p. 3–4, slide 7 | Aplicação compatível com imagem sem estado local | Cadastro, plugin de segredos e sync são responsabilidades de DevOps |
| Validação interna e liberação externa / slides 8–10 | Roteiro com os gates de aprovação | Domínio público, WAF, rate limit, DNS e TLS somente após homologação |
| Preservar funções do portal / pedido do usuário | Nenhuma alteração em `public/`, `production-api.js`, `server.js` ou SQL | Build tradicional + testes de regressão; migração exige homologação funcional adicional |

## Diferenças e decisões que precisam da TI

1. **Criptografia:** o manual ensina `kubeseal`/SealedSecret, mas a apresentação manda usar `sops -e`, chave pública age e generator KSOPS. Esses formatos não são intercambiáveis. Nenhum foi ativado por suposição. A TI escolhe o overlay compatível com o cluster; não se deve aplicar os dois para o mesmo Secret.
2. **Biblioteca:** o identificador global do Jenkins é `jenkins-shared-library`, enquanto o slide 3 referencia o repositório `DESENVOLVIMENTO/jenkins-biblioteca-compartilhada`. O Jenkinsfile usa o identificador exigido pelo manual; DevOps deve conferir o mapeamento para o repositório e a assinatura real de `pipelineApp`.
3. **Template e build args:** não tivemos o template-base nem o código da biblioteca. O Dockerfile requer `NODE_IMAGE`; DevOps deve fornecer esse argumento ao Kaniko no mecanismo homologado da biblioteca. Não foi inventado parâmetro de `pipelineApp`.
4. **Backend e sigilo:** a aplicação publicada consulta Supabase externo diretamente do navegador. Hospedar o frontend no cluster não muda essa residência dos dados. O destino interno precisa oferecer Supabase Auth, gateway REST/RPC e as mesmas políticas/funções. Usar apenas PostgreSQL ou o `server.js` SQLite de desenvolvimento mudaria a arquitetura e poderia mudar regras; essa substituição não foi feita.
5. **Publicação solicitada:** esta entrega vai ao `main` do GitHub, conforme o pedido. Não altera o remoto existente nem publica no Gitea sem acesso. O fluxo de PR/aprovação descrito nos anexos é preparado para o Gitea corporativo.

## Limite desta entrega e critério de aceite

Código preparado não significa ambiente corporativo homologado. Ainda são necessários: template e CA oficiais, imagem homologada, acesso/PR no Gitea, configuração Jenkins/Harbor/ArgoCD, escolha de segredos, backend interno, restore validado, DNS/TLS e homologação. Não há migração ou desligamento automático da operação atual.

A virada só está concluída quando o navegador acessa o backend homologado, dados/usuários/histórico conferem, todas as permissões e regras foram validadas e a TI aprovou os gates. Seguir o roteiro associado.

## Verificações executadas nesta entrega

- `node --test test/*.test.mjs`: **10 testes aprovados**, incluindo as regras existentes e os novos testes da configuração/servidor estático.
- Build tradicional com a configuração pública já utilizada: concluído, sem script runtime no HTML.
- Build `FLV_RUNTIME_CONFIG=1` sem variáveis de Supabase no ambiente de compilação: concluído, com valores informados apenas na inicialização.
- Execução real de `deployment/server.mjs` como processo independente: responde a `/healthz`, `/` e `/runtime-config.js` na porta configurada, sem conexão ao banco para esse ensaio.
- CSS, módulo PDF e imagens de `dist/` comparados byte a byte com `public/`; HTML difere somente pela inclusão do script de configuração no modo contêiner.
- YAML dos sete arquivos de manifestos/exemplos analisado sintaticamente; isso não equivale a validação de API/recursos no cluster.
- Sintaxe JavaScript e `git diff --check` sem erros. Sem mudanças em `public/`, `production-api.js`, `server.js` ou `supabase/`.
- **Não executados:** build Docker/Kaniko, scanner SonarQube corporativo, Kustomize com cifra real, Jenkins e ArgoCD. Não há Docker/cluster/configuração corporativa disponível nesta estação.

O build tradicional em `dist/` foi restabelecido após os ensaios. Nenhum teste usou dados ou conta de produção para criar/alterar registros. A validação YAML usou dependência temporária fora dos arquivos versionados, sem alterar dependências da aplicação.

## Referências técnicas consultadas

- Docker multi-stage: https://docs.docker.com/build/building/multi-stage/
- Kubernetes Service: https://kubernetes.io/docs/concepts/services-networking/service/
- Supabase self-hosted: https://supabase.com/docs/guides/self-hosting/docker
- Chaves públicas e legadas self-hosted: https://supabase.com/docs/guides/self-hosting/self-hosted-auth-keys
