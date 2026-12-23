# Fluxo automatico de atualizacao APK

Este fluxo transforma uma atualizacao aprovada no codigo em um APK publicado e em uma regra remota de atualizacao obrigatoria para o app Android instalado.

## O que ja existe no app

- O app consulta `app_update_config` no Supabase ao abrir.
- Se `mandatory=true`, `apk_url` existir e o `versionCode` instalado for menor que `min_required_version_code`, a tela `ForceUpdateGate` bloqueia o uso.
- Com atualizacao opcional, o Inicio mostra a faixa "Nova versão disponível" e o Perfil mostra "Atualizar o app". O X esconde a faixa ate a proxima versao.
- O toque na notificacao (`tipo: app_update`) abre a folha "Atualização", com o que mudou.
- O APK e baixado dentro do app, com progresso, e o instalador do Android abre em seguida. O navegador fica como alternativa em caso de erro.
- A tela obrigatoria espera a vistoria em andamento terminar, dos dados iniciais a ciencia do morador, e nao deixa comecar outra. Sem internet, com sinal fraco ou com download parado, deixa continuar ate a proxima consulta ao servidor que der certo.
- O app so baixa APK das releases de `pedronxp/TCS` e `pedronxp/TCS-apk-releases`. Outro repositorio em `APK_RELEASE_REPO` exige mudar `services/AppUpdateInstaller.ts`.
- O Android exige confirmacao manual do usuario para instalar por cima. O app nao consegue instalar silenciosamente por seguranca do sistema.
- Tokens Expo Push ja sao registrados no campo `users.fcmToken`.

## O que a automacao faz

Workflow: `.github/workflows/auto-apk-release.yml`

Em push para `main` ou execucao manual:

1. Instala dependencias.
2. Incrementa a versao patch e o `android.versionCode`, ou usa os valores informados manualmente.
3. Valida TypeScript.
4. Executa testes.
5. Valida `expo config`.
6. Commita o bump de versao com `chore(release): publish apk vX.Y.Z`.
7. Gera APK via EAS Build.
8. Baixa o APK gerado.
9. Publica o APK no repositorio de releases.
10. Atualiza `app_update_config` no Supabase. Publicacao obrigatoria sobe `min_required_version_code` para a versao nova; publicacao comum mantem `enabled`, `mandatory` e o minimo como estao (o piso nunca desce sozinho). Se o minimo for maior que o versionCode publicado, o passo falha sem gravar.
11. Registra o build na tabela `builds`, se existir.
12. Registra a versao com `register_app_release`; o gatilho da migracao `20261229100000` copia as novidades e o tamanho do APK para `app_update_config`.
13. Envia push Expo para usuarios com `fcmToken`, exceto iPhone, se houver novidades em `release-notes/pending.md` ou se a atualizacao for obrigatoria.

Se build, teste ou publicacao falhar, o Supabase nao e atualizado e os usuarios nao sao bloqueados por uma versao sem APK valido.

## Secrets e variaveis necessarias

GitHub repository secrets:

- `EXPO_TOKEN`: token do EAS/Expo para gerar build.
- `SUPABASE_URL`: URL do projeto Supabase.
- `SUPABASE_SERVICE_KEY`: service role key para atualizar `app_update_config`, registrar build e ler `users.fcmToken`.
- `APK_RELEASE_TOKEN`: token GitHub com permissao de escrever releases no repositorio configurado em `APK_RELEASE_REPO`. Se o repositorio de release for o mesmo do codigo, o `GITHUB_TOKEN` pode bastar.
- `RELEASE_COMMIT_TOKEN`: opcional. Token usado para commitar o bump de versao. Se ausente, usa `GITHUB_TOKEN`.

GitHub repository variables:

- `APK_RELEASE_REPO`: opcional. Padrao: `pedronxp/TCS-apk-releases`.

## Comportamento esperado no celular

1. Usuario esta com `1.3.9` instalada.
2. Uma alteracao e mergeada em `main`.
3. O workflow gera `1.3.10` com `versionCode` maior.
4. Supabase passa a exigir a nova versao.
5. O app instalado consulta o Supabase ao abrir.
6. A tela obrigatoria aparece.
7. Usuario toca em baixar.
8. O app baixa o APK e mostra o progresso.
9. Usuario toca em instalar e o Android pede confirmacao (na primeira vez, tambem a permissao para instalar pelo TCS).
10. Usuario instala por cima.
11. App abre na nova versao.

## Ponto de seguranca

Para nao quebrar o app funcional:

- Nao publique `mandatory=true` manualmente antes de existir APK valido.
- Nao reutilize o mesmo `versionCode`.
- Nao substitua um APK antigo mantendo o mesmo nome/versao.
- Se precisar testar sem bloquear quem ja esta na versao atual, execute o workflow manual com `mandatory=false`. Quem ja estava abaixo do minimo continua bloqueado.
- Se uma release obrigatoria sair com problema, rode uma nova release com `versionCode` maior e APK corrigido.
