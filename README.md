# AXON — Universal PC Game Launcher

**Tous tes jeux. Un seul écran.**

AXON est un launcher natif Windows qui réunit toutes tes bibliothèques PC dans une seule interface pensée pour le **bureau (clavier/souris)** et le **canapé (mode Console TV 10-foot + manette)**.

---

## Fonctionnalités clés

- **Scan automatique multi-plateformes** : Steam, Riot Games (League of Legends, Valorant, TFT), Epic Games, GOG, Ubisoft Connect, Rockstar, Xbox / PC Game Pass et jeux locaux.
- **Deux modes natifs** :
  - **Mode Bureau** : grille de jaquettes, recherche, filtres, collections personnalisées, fiches détaillées (succès Steam, HowLongToBeat, Backloggd, sessions), onglets **Statistiques** et **Planning**.
  - **Mode Console TV** : interface plein écran 10-foot pilotable à la manette, réveil global via le **bouton Xbox** (XInput natif + lecture batterie Bluetooth).
- **Suivi automatique du temps de jeu** : détection native multi-jeux (y compris les jeux hors Steam et Riot Client) avec archivage journalier local pour le récapitulatif annuel.
- **Mode Éco automatique en jeu** : met en pause le rendu GPU (1 FPS), suspend les animations et réduit l'empreinte mémoire dès qu'un jeu est lancé.
- **100 % local & sécurisé** :
  - Zéro télémétrie, zéro compte AXON obligatoire, police embarquée hors-ligne.
  - Zéro script PowerShell, zéro injection mémoire (compatible anti-cheat Vanguard / EAC / BattlEye).
  - Clés API (Steam / SteamGridDB) chiffrées via Windows DPAPI (`safeStorage`).
  - Export/import portable complet en un fichier `.axon.json`.

---

## Installation (Windows 10 / 11 — 64-bit)

1. Télécharge **`AXON-Setup-1.0.0.exe`** depuis la page [Releases GitHub](https://github.com/Matteostbl/Axon/releases/latest).
2. Lance l'installeur — tu peux choisir le dossier d'installation et créer le raccourci Bureau.
3. Les mises à jour suivantes sont proposées directement dans AXON (*Paramètres → Système & affichage*).

### Note Windows SmartScreen & vérification SHA-256

La version v1.0.0 n'est pas encore signée par un certificat commercial payant (EV / Azure Trusted Signing). Windows SmartScreen peut donc afficher un avertissement *« Windows a protégé votre ordinateur — Éditeur inconnu »* au premier lancement :

1. Clique sur **Informations complémentaires** → **Exécuter quand même**.
2. Tu peux vérifier l'intégrité exacte de l'installeur avec le fichier `SHA256SUMS.txt` joint à la release :

```powershell
certutil -hashfile AXON-Setup-1.0.0.exe SHA256
```

---

## Développement local

Prérequis : **Node.js 20+** sous Windows.

```powershell
npm install
npm run dev       # Serveur Vite (http://localhost:5173)
npm run app       # Lancer Electron en mode dev
```

### Compiler & packager une release

```powershell
# Build décompressé (test rapide : release/win-unpacked/AXON.exe)
npm run pack:exe

# Installeur NSIS + latest.yml + SHA256SUMS.txt
npm run release:installer
```

### Signature de code (pour les futures releases signées)

AXON utilise `electron-builder`. Pour signer automatiquement les builds avec un certificat Windows (EV ou Azure Trusted Signing), configure simplement les variables d'environnement standard avant `npm run release:installer` :

- `CSC_LINK` : chemin ou base64 du certificat `.pfx` (ou configuration Azure Trusted Signing dans `electron-builder`)
- `CSC_KEY_PASSWORD` : mot de passe du certificat

---

## Licence

Distribué sous licence [MIT](LICENSE).
