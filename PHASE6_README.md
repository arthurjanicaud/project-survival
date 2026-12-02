# Phase 6 — exploitation de la reconstruction

État au 1 décembre 2026 : développement et validation, **pas une compétition lancée**. Les phases 1 à 5 restent intactes. Le code est isolé dans `council/src/phase6` et `quant`. Le moteur existant des archives n'est pas remplacé en production.


## Vérifications distantes du 2 décembre 2026

La publication durable est maintenant raccordée : branche `phase6-state`, release chiffrée `phase6-checkpoints`, manifeste authentifié et téléchargement/restauration effectifs vérifiés dans le workflow 46934098315. Les références Git sont explicites pour éviter une confusion entre tag et branche. Les archives des phases 1–5 ne sont pas modifiées. Le dashboard peut lire `refs/heads/phase6-state/data/phase6/state.json`.

Le conseil dispose maintenant d’un arbitrage séparé, persistant et lié à l’empreinte de la proposition. Le président peut annuler malgré son premier vote favorable ; le risque et la probabilité restent inchangés. L’exploration exclut les rencontres déjà commencées pour les modèles actuellement limités à l’avant-match.

Les historiques sportifs sur une longue plage peuvent renvoyer HTTP 400. La collecte utilise alors des requêtes journalières bornées, avec leurs références et dates réelles, sans reconstruire de matchs absents. Cette modification est en vérification réelle. Aucune de ces avancées ne constitue une méthode APPROVED ou une endurance représentative de 48 heures.

## Ce qui fonctionne

Six comptes SQLite indépendants, montants Decimal et journal append-only ; achats contre les asks archivés, frais du marché, règlements idempotents, conversion figée ; Risk Engine avec pire scénario, pertes réalisées et engagements ; données bitemporelles, contrats d'outcome explicites et historique d'entrée conservé ; modèles candidats des cinq domaines ; split temporel, calibration logistique, combinaison quant/IA/marché et bootstrap par événement ; registre avec preuves et quarantaine ; conseil indépendant, votes versionnés et reprise bornée ; Azure avec cache, usage mesuré distinct de l'estimation, budgets approuvés et réponses perdues UNKNOWN ; sauvegarde AES-GCM vérifiée, restauration et export ; dashboard à sept rubriques relié à un état issu de cette base.

Les modèles sont RESEARCH, pas APPROVED. La présence de leur code ne démontre aucun avantage prédictif.

## Prérequis

Node 24+, Python 3.11+, dépendances existantes : `pip install -e ".[test]"`, `npm ci` dans council et frontend. Le pont quantitatif appelle `.venv/Scripts/python.exe` sous Windows, ou `python3` sur Linux ; `SURVIVAL_PYTHON` permet de préciser l'exécutable.

Les commandes Python suivantes se lancent depuis la racine du dépôt. Le wrapper charge `.env` sans en afficher les secrets et résout les chemins depuis cette racine. Aucune commande ne déclenche START.

## Préparation et lecture réelle

```powershell
.\.venv\Scripts\python.exe -m operations.phase6 --command initialize --db data/phase6/research.sqlite --output frontend/public/phase6/state.json
.\.venv\Scripts\python.exe -m operations.phase6 --command collect --db data/phase6/research.sqlite --output frontend/public/phase6/state.json
.\.venv\Scripts\python.exe -m operations.phase6 --command verify --db data/phase6/research.sqlite
```

Le mode RESEARCH n'est pas crédité. La collecte est en lecture publique, sans Azure par défaut. Elle conserve les échecs et termine avec un code non nul si les cinq files n'aboutissent pas. Une absence de données n'est jamais remplacée par une prévision à 50 %.

Les contrôles de correspondance et le connecteur d'historique ESPN existent pour les marchés simples football/basketball couverts. Les sources météo, tennis et esport sont collectées, mais leur historique complet qualifié n'est **pas encore raccordé automatiquement** aux candidats. Elles restent PARTIAL/INSUFFICIENT. En météo il faut de vraies prévisions archivées et des journées stationnelles comparables ; en tennis circuit/surface/résultats comparables ; en esport roster, BO et patch connus. Aucun profil de carrière ou statistique manquante ne remplace ces données.

Le dernier essai local Polymarket échoue avant obtention d'un carnet. Les sondes du workflow `phase6-validation.yml` vérifient séparément l'accès depuis GitHub, sans portefeuille financé.

## Dashboard

```powershell
cd frontend
npm run dev -- --port 5173
```

Ouvrir `http://127.0.0.1:5173/?phase=6`. Le JSON servi est celui exporté depuis SQLite, actualisé par la commande status/collect. Le navigateur le relit toutes les 30 secondes ; cela ne signifie pas que de nouveaux marchés sont récupérés toutes les 30 secondes. Un état ancien reste signalé. En production, `VITE_PHASE6_SNAPSHOT` désigne un export public séparé ; aucune clé backend dans Vite. La publication phase 6 n'est pas encore activée et les anciennes pages gardent leur fonctionnement.

## Démonstration complète, clairement artificielle

Depuis council, avec un **nouveau** chemin de base :

```powershell
node --import tsx src/phase6/fixture-demo.ts --db ../data/phase6/demo-new.sqlite --output ../frontend/public/phase6-fixture/state.json
```

Puis `http://127.0.0.1:5173/?phase=6&mode=demo`. Cette commande fait réellement calculer Python, enregistre les six prévisions, simule un achat SHADOW, valorise aux bids puis règle le résultat artificiel et réconcilie les comptes. Elle ne contacte aucun fournisseur ni Azure. Une fixture ne peut pas apparaître dans la vue réelle. Réutiliser une base existante est refusé.

## Validation financière et incidents

```powershell
cd council
npm run check
npm test
cd ..
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m operations.phase6_faults --cases 500
```

La campagne de processus crée uniquement ses propres bases FIXTURE sous output. Elle termine réellement Node par SIGKILL pendant/après les écritures d'achat et de règlement, puis relit SQLite indépendamment en Python. Elle s'ajoute aux tests de rollback, de réseau, de 401/429/500, d'Azure indisponible, de budgets, de doublons et de restauration ; elle ne prétend pas simuler à elle seule tous les fournisseurs et types de panne possibles.

## Replay des cinq archives

```powershell
.\.venv\Scripts\python.exe -m operations.phase6_replay
cd council
node --import tsx src/phase6/replay-cli.ts ../output/phase6-replay/inputs.json ../output/phase6-replay/result.json
```

Ce replay mesure la fidélité financière des achats reconstructibles. Il indique explicitement les carnets manquants, les ventes historiques hors de ce replay d'achat et les carnets postérieurs à l'horodatage enregistré. Il ne prétend pas avoir calculé les résultats historiques d'une nouvelle stratégie avec des données inexistantes.

## Évaluation prédictive hors réseau

```powershell
.\.venv\Scripts\python.exe -m quant.experiment --input dataset.json --train-end 2026-03-01T00:00:00Z --validation-end 2026-06-01T00:00:00Z --test-end 2026-09-01T00:00:00Z --output output/phase6-validation/statistics.json
```

Les dates ci-dessus illustrent la syntaxe, pas un protocole scientifique approuvé. Le dataset contient `historical_development_archives: false` et des `rows` avec event_id, market_id, at, resolved_at, label_available_at, p_model, p_market, outcome et éventuellement p_llm. Les événements sont purgés entre partitions ; l'apprentissage/calibration utilisent TRAIN et le choix des méthodes/poids VALIDATION. TEST reste une évaluation. Une assertion false dans un fichier ne prouve pas sa provenance : vérifier et geler les sources ainsi que le protocole avant le test. Aucun rapport ne promeut automatiquement MAIN.

## Azure et notifications

Le propriétaire autorise le 1 décembre un maximum de **300 € de crédits Azure existants pour les tests avant compétition**, et confirme qu'il s'agit bien d'Azure. Le fichier local ignoré `data/phase6/budget-tests.json` conserve cette décision et sa portée. L'authentification du portail de facturation n'a pas été vérifiée ; la disponibilité des crédits est confirmée par le propriétaire. Le budget officiel de la semaine reste distinct.

`Phase6Azure` conserve usage réel retourné, réservation prudente, estimation tarifaire et facture séparément. Les prix de référence sont ceux fournis précédemment par le propriétaire, pas un nouveau tarif certifié. Aucun coût Azure n'est soustrait aux portefeuilles fictifs. L'essai technique utilise une base et des faits artificiels distincts, sans créditer les comptes et sans les publier comme une expérience réelle.

Un refus HTTP ou une réponse perdue ne devient pas un appel gratuit. Une réponse incertaine n'est pas renvoyée automatiquement. Les notifications ont une outbox séparée, ne créent pas d'autre notification en cas de panne et ne bloquent pas les écritures financières. Le transport ntfy actuel reste disponible ; aucun test téléphone n'est envoyé sans besoin.

## Sauvegarde et exports

```powershell
.\.venv\Scripts\python.exe -m operations.phase6 --command backup --db data/phase6/research.sqlite --output output/phase6-backup/state.enc
.\.venv\Scripts\python.exe -m operations.phase6 --command restore --db data/phase6/restored-new.sqlite --input output/phase6-backup/state.enc
.\.venv\Scripts\python.exe -m operations.phase6_export --db data/phase6/research.sqlite --output output/phase6-export-new
```

`COUNCIL_STATE_KEY` est requis pour AES-GCM. Conserver cette clé hors Git et une copie de secours. La restauration refuse d'écraser une base. L'export est une copie SQLite cohérente, avec JSON/CSV conservant les décimales et manifeste SHA-256 ; il n'est pas automatiquement public. La publication durable GitHub et sa restauration de bout en bout pour phase 6 restent à relier avant tout déploiement officiel.

## Endurance et lancement

`operations.phase6_endurance` mesure les créneaux d'une campagne réelle de 48 ou 72 heures ; `--create`, `--db`, `--output` et un identifiant dédié sont nécessaires. `--once` permet un appel depuis un runner, `--report-only` relit les preuves. Cette version ne teste que la recherche publique non financée ; elle ne certifie pas une charge complète de conseils Azure et six comptes investis. Elle n'a pas encore effectué ces 48 heures.

La CLI refuse START pendant le développement. Avant une commande de lancement opérationnelle : terminer les connecteurs, le choix MAIN/calibrateur certifié, les comparateurs investis, l'arbitrage/amendement persistant, les réservations concurrentes, la publication/restore GitHub, les ablations après frais et le test d'endurance représentatif. Puis présenter le GO/NO GO, le budget de la semaine et demander l'autorisation explicite. Aucun de ces points n'est déclaré réussi par un test unitaire vert.
