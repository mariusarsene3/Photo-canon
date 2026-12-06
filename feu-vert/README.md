# Feu vert

Appli installable (PWA) pour faire signer des autorisations de droit à l'image sur le téléphone.

- On crée une séance : utilisations demandées (réseaux, site, portfolio, impression, presse, pub), durée, diffusion, gratuit ou rémunéré.
- On tend le téléphone : la personne coche ce qu'elle accepte, indique si elle signe pour un mineur, signe du doigt.
- Le PDF (A4) est prêt : partage (Mail, WhatsApp, Fichiers…) ou téléchargement.
- Tout reste sur l'appareil (IndexedDB), aucun serveur, aucun compte. Fonctionne hors ligne.
- Sauvegarde et restauration en JSON dans les réglages.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Page et styles |
| `app.js` | Toute la logique (stockage, signature, PDF, routes) |
| `sw.js` | Hors ligne. **Changer `VERSION` à chaque mise en ligne.** |
| `manifest.webmanifest`, `icons/` | Installation sur l'écran d'accueil |
| `vendor/jspdf.umd.min.js` | Génération des PDF (jsPDF 2.5.1, licence MIT) |

## Tester en local

```bash
cd feu-vert
python3 -m http.server 8080   # puis http://localhost:8080
```

## Mise en ligne (Vercel, gratuit)

1. vercel.com → **Add New → Project** → importer ce dépôt.
2. **Root Directory = `feu-vert`**, Framework = **Other**, pas de commande de build.
3. Déployer : l'adresse `https://….vercel.app` est installable tout de suite (HTTPS obligatoire pour l'installation).

## À faire avant de le vendre

- Faire relire le texte de l'autorisation par un juriste.
- Envoi automatique du PDF par e-mail à la personne (nécessite un petit serveur).
- Abonnement, une fois l'entreprise créée.
