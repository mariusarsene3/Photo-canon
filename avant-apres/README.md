# Vidéo avant / après pour Instagram

Vidéo en motion design 3D générée par le code avec [Remotion](https://www.remotion.dev), à partir de deux photos : la brute et la retouchée.

Déroulé (15 s) :
1. La photo brute arrive en 3D, avec un reflet et ses infos de prise de vue
2. Balayage avant → après avec une ligne lumineuse (aller, retour, puis révélation complète)
3. Vue éclatée des calques en 3D (brute → lumière → couleurs → final) et curseurs façon Lightroom qui bougent
4. Photo finale en plein écran, « APRÈS » + ton pseudo, rappel de l'avant en vignette

## Mettre tes photos
1. Mets tes deux photos dans `public/` sous les noms `avant.jpg` et `apres.jpg` (même cadrage, même taille)
2. Dans `src/AvantApres.tsx`, bloc `schemaDefaults` : règle `ratio` (largeur / hauteur : 0.8 pour du 4:5, 1.5 pour du 3:2 paysage, 0.667 pour du 2:3 portrait), ton `pseudo`, le `titre`, `infoBrute` et les valeurs des curseurs (`reglages`) que tu as vraiment utilisées

## Générer la vidéo
```bash
npm install
npm run studio   # aperçu dans le navigateur, on peut changer les réglages en direct
npm run render   # out/avant-apres.mp4 (1080×1920, Reels / TikTok / Story)
npx remotion render src/index.ts AvantApresFeed out/avant-apres-feed.mp4 --muted   # 1080×1350, post du fil
```

La vidéo est sans son : ajoute une musique directement dans Instagram (meilleure portée avec les sons tendance).
