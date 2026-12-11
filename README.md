# Plácido Maré — Web 3D Sailing Experience

Uma travessia contemplativa em **Hobie 16 solo** da **Barra da Tijuca** à **Praia Vermelha**, ao longo da costa do Rio de Janeiro — com vento real (Open-Meteo), rádio **Lo-Fi Bossa Nova** procedural e carregamento instantâneo (< 3s), no espírito de *slowroads.io*.

**Stack:** Three.js + TypeScript + Vite • Tone.js (áudio) • Cloudflare Workers (deploy)

## Jogar

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + build de produção
npm run deploy     # build + wrangler deploy (placido-mare.<subdominio>.workers.dev)
```

Abra o link e clique em **Velejar** — o barco já está no mar em piloto automático na tela inicial.

### Controles

| Tecla | Ação |
|---|---|
| `A`/`D` ou `←`/`→` | Leme |
| `W`/`S` ou `↑`/`↓` | Caçar / folgar a vela |
| `T` | Auto-Vela (auto-trim) |
| `P` ou `Espaço` | Piloto automático completo |
| `C` | Câmera (5 modos) |
| `F` | Modo Postal (foto compartilhável) |
| `H` | Modo Zen (oculta o HUD) |

## Estrutura

```
src/
  scene/      renderer PBR, sol, qualidade gráfica
  water/      shader oceânico (ondas, gradiente por profundidade, rajadas)
  coastline/  terreno low-poly do Rio, cidade instanciada, SDF 50m + espuma
  boat/       Hobie 16 (velas listradas deformáveis, velejador)
  physics/    velejo: vento real/aparente, zona morta, repulsão dos 50m
  weather/    Open-Meteo ao vivo + fallback + presets
  cameras/    5 câmeras com transição suave
  audio/      rádio Lo-Fi Bossa (Tone.js) + paisagem sonora + smart ducking
  logbook/    selos e travessias (localStorage)
  postcard/   cartão-postal PNG compartilhável
  i18n/       pt-BR / en-US / zh-CN
  ui/         HUD translúcido, menu lateral, minimapa, touch
```

## Versionamento (SemVer + Git)

- Versão em `package.json`; `APP_VERSION` e hash do commit são injetados no build via `vite.config.ts` e exibidos na tela inicial/menu.
- Branches: `main` (estável) + `feat/fase-N-*`. Commits convencionais (`feat:`, `fix:`, `perf:`…).
- Tags anotadas por fase (`v0.1.0` … `v1.0.0`) — ver `CHANGELOG.md`.
- Bump: `npm run bump:patch|minor|major`.

## Deploy — Cloudflare Workers

Worker **`placido-mare`** servindo `dist/` como Static Assets (`wrangler.jsonc`):

```bash
npm run deploy
# → https://placido-mare.<subdominio-da-conta>.workers.dev
```

Para o domínio próprio, descomente o bloco `routes`/`custom_domain` no `wrangler.jsonc` (placeholder `placidomare.seu-dominio-existente.com`).

## Roadmap público

- **v1.1** — Heightmap real SRTM/OSM da costa; amostras de áudio externas em `/public/music/`; travessias compartilháveis por link.
- **v1.2** — Modo foto com filtros; regata fantasma (melhor tempo do dia); suporte a gamepad.

## Notas de design

- **Limite de 50 m:** SDF da costa/ilhas; ao tocar a faixa de espuma, uma onda de arrebentação ergue os cascos e empurra o Hobie de volta ao mar aberto — sem paredes invisíveis.
- **Vento ao vivo:** Open-Meteo (sem chave) para `lat -22.98, lon -43.22`; fallback de brisa SE/NE 8–16 kt + sombra de vento da Gávea/Pão de Açúcar.
- **Áudio:** motor Lo-Fi Bossa 100% no navegador (violão sincopado, Rhodes, baixo, vassourinha, shaker, melodia esparsa), faixas com crossfade e ducking inteligente perto da espuma.
