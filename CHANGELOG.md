# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/),
versionamento [SemVer](https://semver.org/lang/pt-BR/).

## [1.0.0] — 2026-12-11

### Adicionado
- **Fase 4 — Rádio Lo-Fi Bossa Nova + deploy:** motor musical em Tone.js (violão de nylon sincopado, Rhodes, contrabaixo, vassourinha/rimshot, shaker, melodia esparsa de flauta) com 6 faixas nomeadas da costa do Rio, crossfade entre faixas e textura lo-fi (passa-baixas + saturação).
- Paisagem sonora procedural do mar (marulho, água nos cascos, panejamento, estalo no ângulo ótimo) com **smart ducking** perto da linha de espuma e em rajadas.
- Linhas de vento visíveis no ar, rajadas escurecendo a água, gaivotas, barcos distantes no horizonte.
- Deploy Cloudflare Workers (`placido-mare`, Static Assets) com `npm run deploy`; headers de cache para assets hasheados.
- Auditoria de performance: code-splitting (three/tone), `InstancedMesh`, materiais compartilhados, seletor de qualidade Baixo/Médio/Alto com ajuste de `devicePixelRatio`.

## [0.3.0] — 2026-12-11

### Adicionado
- **Fase 3 — Clima ao vivo, HUD, Postal, Diário e i18n:** Open-Meteo (sem API key) para a costa do Rio com fallback SE/NE e sombra de vento da Gávea/Pão de Açúcar; presets Manhã/Tarde/Pôr do Sol/Noite/Neblina + sliders manuais de vento.
- Tela inicial no mar (piloto automático ao fundo, estilo slowroads), HUD translúcido com minimapa da costa + linha de 50 m, biruta (vento real/aparente), medidor de regulagem da vela, telemetria e marco atual.
- **Modo Postal (`F`)**: captura em alta resolução com carimbo `Plácido Maré • marco • vento • horário do Rio`, via Web Share API ou download PNG.
- **Diário de Bordo**: 8 selos de marcos/momentos + registro de travessias completas no modo Rio ao Vivo (data, vento do dia, tempo), persistidos em `localStorage`.
- Cartão de chegada na Praia Vermelha (tempo, distância, velocidade média, vento) com postal rápido e teleporte entre pontos da costa.
- i18n completo `pt-BR` / `en-US` / `zh-CN` (menus, HUD, dicas, selos, câmeras, marcos).
- Personalização do barco (listras da vela + cor do casco) salva em `localStorage`; controles touch opcionais.

## [0.2.0] — 2026-12-11

### Adicionado
- **Fase 2 — Costa do Rio e limite de 50 m:** terreno low-poly condensado (Barra → Praia Vermelha) com silhuetas da Pedra da Gávea, Dois Irmãos, Corcovado/Cristo, Pão de Açúcar + bondinho animado, Pedra Bonita.
- Prédios da orla instanciados com janelas e iluminação pública que acendem ao entardecer/noite; calçadão, guarda-sóis coloridos, Ilhas Cagarras, asas-delta em São Conrado, nuvens 3D.
- SDF da costa/ilhas, faixa contínua de espuma na linha de 50 m e onda de arrebentação que empurra o Hobie de volta ao mar aberto.

## [0.1.0] — 2026-12-11

### Adicionado
- **Fase 1 — Setup + MVP jogável:** repositório Git, SemVer com injeção de `APP_VERSION`/hash no Vite, `wrangler.jsonc` (`placido-mare` + Custom Domain), meta tags Open Graph/Twitter e favicon.
- Cena PBR (`ACESFilmicToneMapping`, `PCFSoftShadowMap`, `FogExp2`) + shader de água semirrealista (ondas multi-frequência, gradiente por profundidade, especular do sol).
- Hobie 16 low-poly com velas listradas deformáveis (enfunam/panejam), buja, lemes duplos e velejador que muda de lado; rastro de espuma proporcional à velocidade.
- Física de velejo acessível: vento real vs. aparente, zona morta ~38°, adernamento e casco de barlavento em rajadas; **Auto-Vela (`T`)**, **Piloto Automático (`P`)**, dicas contextuais e as **5 câmeras (`C`)**.
