# BernardRun

Jogo de corrida 3D (Three.js) no traçado real da Rua Manajos, Av. Diogo da Costa Tavares (junto à linha 12-Safira) e arredores do CEU Três Pontes.

## Rodar
O jogo carrega arquivos (modelos e pista), então precisa de um servidor — não abre com duplo clique.
- Local: `python3 -m http.server 8000` na pasta e abrir http://localhost:8000
- GitHub: suba a pasta no repositório e ative **Settings → Pages**.

Controles: setas ou WASD · R reinicia · C troca de carro.

## Adicionar carro
Coloque o `.glb` em `models/` e acrescente uma linha em `cars.json`. As rodas são achadas pelos nomes que terminam em `FrontLeftWheel`, `FrontRightWheel` e `BackWheels` (padrão da Quaternius).

## Refazer a pista
Baixe um `map.osm` em openstreetmap.org (Exportar), coloque em `tools/` e rode `python3 tools/build_track.py tools/map.osm data/track.json` (precisa de numpy).

## Créditos
Mapa: © Contribuidores do OpenStreetMap (ODbL). Carros: Quaternius (CC0). Three.js (MIT).
O piscinão não existe no OSM: sua posição em `data/track.json` (campo `pisc`) é aproximada.
