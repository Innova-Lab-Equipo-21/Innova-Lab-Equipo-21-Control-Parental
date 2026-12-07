# 🌐 BA Protege+ · Landing Page Institucional & Portal Web

Este módulo contém a **Landing Page Institucional** de **BA Protege+**, o **Guia de Instalação**, as páginas legais e a **Página Oficial de Recuperação de Senha (Firebase Auth Action Handler)** personalizada com a identidade visual do aplicativo (cores oficiais, tipografia Roboto, logotipo de BA Protege+ e expressões dinâmicas do mascote **Botito**).

- **URL Oficial em Produção (Vercel):** https://baprotegemas.vercel.app/
- **Download Direto do APK (GitHub Releases):** https://github.com/Innova-Lab-Equipo-21/Innova-Lab-Equipo-21-Control-Parental/releases/latest/download/ba-protege-release.apk

---

## 📁 Estrutura do Módulo (`frontend/landing/`)

```text
frontend/landing/
├── index.html                              # Landing Page institucional responsiva (Desktop & Mobile)
├── guia-instalacion.html                   # Guia ilustrado de instalação do APK Android
├── guia-instalacion-baprotegeplus.pdf      # Versão em PDF para impressão/download do guia de instalação
├── terminos-y-condiciones.html             # Página oficial de Términos y Condiciones (LOTBA S.E.)
├── politica-de-privacidad.html             # Página oficial de Política de Privacidad (Ley N° 25.326)
├── reset-password.html                     # Página de Recuperação de Senha (Firebase Auth Action Handler)
├── firebase-reset-password-standalone.html # Versão 100% autossuficiente (single-file com CSS, JS e SVG)
├── vercel.json                             # Configuração oficial de rotas amigáveis (rewrites) na Vercel
├── .vercelignore                           # Exclui binários .apk e arquivos locais do deploy na Vercel
├── firebase.json                           # Configuração alternativa pronta para Firebase Hosting
├── _redirects                              # Configuração legada de rotas (compatível com Cloudflare Pages / Netlify)
├── styles/
│   ├── main.css                            # Entry point que importa os módulos CSS
│   ├── variables.css                       # Tokens do Design System (cores, tipografia, espaçamentos)
│   ├── base.css                            # Reset e estilos base
│   ├── components.css                      # Botões, cards, alertas e elementos reutilizáveis
│   ├── navbar.css                          # Barra de navegação institucional
│   ├── hero.css                            # Seção hero e chamadas principais
│   ├── sections.css                        # Seções informativas, guia, FAQ e download
│   ├── team.css                            # Carrossel da seção Nuestro Equipo
│   ├── contact.css                         # Formulário de contato e canais de ajuda
│   ├── footer.css                          # Rodapé institucional
│   ├── legal.css                           # Estilos de Términos y Condiciones / Privacidad
│   ├── responsive.css                      # Regras responsivas (Mobile / Tablet)
│   └── reset-password.css                  # Estilos dedicados à tela de recuperação de senha
├── scripts/
│   ├── landing.js                          # FAQ interativo, carrossel, navegação suave e envio do formulário de contato
│    └── reset-password.js                   # Integração com Firebase REST API e reações dinâmicas de Botito
└── assets/
    ├── img/                                # Logos oficiais, ícones e expressões de Botito
    └── videos/
        └── app_baprotegemas.mp4            # Vídeo explicativo passo a passo exibido no mockup Android
```

---

## ☁️ Hospedagem em Produção (Vercel)

A landing é hospedada gratuitamente na **Vercel** com deploy automático a partir da branch `main`:

- **Projeto na Vercel:** `baprotegemas` (`https://baprotegemas.vercel.app/`)
- **Root Directory:** `frontend/landing`
- **Framework Preset:** `Other` (estático, sem comando de build)
- **Rotas amigáveis configuradas em `vercel.json`:**
  - `/__/auth/action` e `/__/auth/action/*` → `/reset-password.html`
  - `/reset-password` → `/reset-password.html`
  - `/terminos` e `/terminos-y-condiciones` → `/terminos-y-condiciones.html`
  - `/privacidad` e `/politica-de-privacidad` → `/politica-de-privacidad.html`

---

## 📦 Como Atualizar o APK de Release (GitHub Releases)

Para economizar banda de hospedagem e evitar versionar binários pesados no Git, o arquivo `ba-protege-release.apk` (**~63 MB**, compatível com `arm64-v8a`, `armeabi-v7a` e `x86_64`) **não é commitado no repositório** (ignorado pelo `.gitignore` e pelo `.vercelignore`) e é distribuído via **GitHub Releases**.

O botão **"Descargar BA Protege +"** em `index.html` aponta para o link permanente da última release:
```text
https://github.com/Innova-Lab-Equipo-21/Innova-Lab-Equipo-21-Control-Parental/releases/latest/download/ba-protege-release.apk
```

### Fluxo automatizado via GitHub Actions (recomendado)
O workflow `.github/workflows/release-apk.yml` compila, assina e publica automaticamente o `ba-protege-release.apk` como **Latest release** sempre que uma tag semântica `vMAJOR.MINOR.PATCH` é enviada:

```bash
git tag v1.0.1
git push origin v1.0.1
```

- **O que o workflow faz:** executa `npm run lint` e `npm test`, injeta automaticamente `versionName` (`1.0.1`) e `versionCode` (`10001`), assina o APK com o keystore salvo em **GitHub Secrets** (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`), calcula o SHA-256 e publica a Release no GitHub.
- **Resultado:** assim que a Action finaliza, o link da landing já passa a entregar a nova versão automaticamente, sem precisar alterar `index.html`.
- *(Também pode ser disparado manualmente pela aba **Actions → Release Android APK → Run workflow** no GitHub).*

### Fluxo manual local (fallback)
1. Dentro da pasta `frontend/`, compile e assine o APK de release (opcionalmente passando `-PappVersionName` e `-PappVersionCode`):
   ```bash
   npm run build:apk:release
   ```
   *(Gera `frontend/android/app/build/outputs/apk/release/app-release.apk` e copia para `frontend/landing/assets/apk/ba-protege-release.apk` — fora do Git).*
2. Crie uma nova Release no GitHub anexando o arquivo com **exatamente o nome `ba-protege-release.apk`** e marcada como **Latest release**.

---

## ✉️ Formulário de Contato (Integração com Backend Railway)

O formulário da seção **Contactanos** (`#contacto` em `index.html`, gerenciado por `scripts/landing.js`) envia as mensagens em JSON diretamente para o backend oficial no Railway:

- **Endpoint:** `POST https://innova-lab-equipo-21-control-parental-ba-protege.up.railway.app/api/contact`
- **Entrega:** disparado via Brevo HTTPS API (com fallback SMTP) para `baprotegemas@gmail.com` com cabeçalho `Reply-To` configurado para o e-mail do visitante.
- **Proteções ativas:** validação Zod, escape contra injeção HTML, campo *honeypot* anti-bot (`website`) e *rate limit* de 5 envios por IP a cada 15 minutos.

---

## 🔑 Recuperação de Senha (Firebase Auth Action Handler)

A página `reset-password.html` processa os parâmetros `mode=resetPassword`, `oobCode` e `apiKey` gerados pelo Firebase Auth (`ba-protege-d304e`), exibindo o mascote **Botito** com expressões reativas:
- **Botito Pensando:** durante a validação inicial do link.
- **Botito Feliz:** link válido ou senha redefinida com sucesso.
- **Botito Nervoso:** erros de validação ou senhas divergentes.
- **Botito Triste:** link expirado ou já utilizado.

### URLs disponíveis:
- **Produção (Vercel):** `https://baprotegemas.vercel.app/reset-password`
- **Standalone (single-file):** `firebase-reset-password-standalone.html` (CSS, JS e SVG embutidos)
- **Templates HTML oficiais de e-mail:** centralizados em `backend/src/templates/emails/` (incluindo `email-password-reset.html`).

---

## 🎨 Identidade Visual Aplicada
- **Primary:** `#007AFF` (botões principais e destaques ativos).
- **Secondary / Sucesso:** `#28A745` (indicadores de proteção ativa e confirmações).
- **Background:** `#F8F9FA` (fundo neutro e cards).
- **Textos:** `#1C1C1E` (títulos principais) e `#6C757D` / `#8E8E93` (subtítulos).
- **Mascote Botito:** expressões emocionais alinhadas com o app móvel.
- **Badges Oficiais:** Gobierno de la Ciudad de Buenos Aires e Lotería de la Ciudad (LOTBA).

---

## 🚀 Como Visualizar Localmente no Navegador

1. Dentro da pasta `frontend/`, inicie um servidor estático local:
   ```bash
   npm run serve:landing
   ```
   *(ou diretamente da raiz: `npx serve frontend/landing`)*
2. Para testar a tela de recuperação de senha localmente com parâmetros simulados:
   `http://localhost:3000/reset-password.html?mode=resetPassword&oobCode=CODIGO_TESTE`
