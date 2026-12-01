# Phase 6 — plan ordonné par dépendances

## Mise à jour du développement — 1 décembre 2026

Lots 1–2 implémentés et testés localement : reçus de checkpoint, reprise GET, six comptes, FK, journal append-only, restauration. Lots 3–10 partiellement implémentés : contrats bitemporels et modèles des cinq domaines, replay financier, évaluation temporelle, registre, risque, prévisions comparées, conseil indépendant, Azure et outbox. Lot 11 : dashboard relié à SQLite via un export réellement généré, contrôlé à 390 et 1440 px. Lot 12 : campagne de 500 processus interrompus effectuée ; endurance représentative 48–72 h non effectuée. Lot 13 : NO GO, aucune autorisation MAIN ni START exécuté. Les détails et fonctions restant à raccorder sont explicités dans PHASE6_README.md ; ce tableau n'annonce pas les 13 lots terminés.

Les sections suivantes conservent le constat et le protocole de l’audit initial.

État : audit livré ; travaux applicatifs suivants à réaliser, pas déclarés terminés. Les chemins nouveaux ci-dessous sont des destinations proposées.

| Lot | Dépendances | Fichiers principaux | Tests et acceptation |
|---|---|---|---|
| 0. Référence et conservation | aucune | operations/phase6_audit.py, PHASE6_AUDIT.md | comptes des 5 archives rapprochés ; empreintes et limites conservées ; aucune archive modifiée |
| 1. Supervision sûre | 0 | operations/launch_council.py, actions_council.py, council/src/node/host.ts, persistence.ts ; tests/test_runner_lifecycle.py | reproduire ReadError avec serveur réel ; arrêt demandé/normal/crash distingués ; checkpoint acquitté avant succès ; reprise bornée, pas de process orphelin |
| 2. Contrats et migration | 0 | council/src/phase6/schema.ts, migrations/001.sql, repository.ts ; phase6 test helpers | 6 portefeuilles READY, aucun crédit avant START ; FK, append-only, restauration et isolation testées |
| 3. Données bitemporelles | 2 | phase6/data.ts, phase6/identity.ts, markets.ts, blast.ts, public-research.ts, operations/council_collect.py | séries fixtures par domaine ; source postérieure inaccessible ; identité ambiguë rejetée ; valeurs numériques intactes |
| 4. Replay factuel | 2,3 | quant/replay.py, operations/phase6_replay.py ; tests/test_replay.py | égalité sur opérations reconstructibles ; manifeste des lacunes, refus sans carnet ; aucune requête actuelle pour fabriquer le passé |
| 5. Socle quantitatif | 3,4 | quant/models/{basketball,tennis,football,weather,esport}.py, quant/features.py | reproductibilité, données comparables, probabilités cohérentes, indépendance de tout LLM ; absent => null |
| 6. Évaluation et registre | 4,5 | quant/validation.py, calibration.py, bootstrap.py ; phase6/registry.ts | splits chronologiques purgés par événement et disponibilité des labels ; log loss/Brier même cohorte ; pas de promotion sur TRAIN |
| 7. Risk Engine | 2,6 | phase6/risk.ts, policy.ts, risk.test.ts | pire solde >=900 € avec politique candidate ; coûts, engagements et ordres pendants inclus ; plafonds corrélés ; 0 contournement par vote |
| 8. Six comparateurs | 5,6,7 | phase6/portfolios.ts, orchestration.ts | même frame, mêmes frais, mêmes règles de liquidité ; CASH sans transaction ; HYBRID poids validés, BASELINE figée avant START |
| 9. Conseil borné | 3,6,7,8 | phase6/council.ts, prompts.ts, transitions.ts ; Azure adapter | 3 POUR/2 abstentions, absences, égalité, amendements, annulation ; probabilité MAIN non modifiable par prose ; 1 tour supplémentaire sans donnée nouvelle |
| 10. Coûts et incidents | 1,9 | phase6/usage.ts, outbox.ts ; operations/council_collect.py | pas de notification récursive ; usages UNKNOWN distincts ; dossier inchangé non refacturé volontairement ; comparaison jetons >=70 % sur cas appariés ou objectif déclaré manqué |
| 11. Dashboard relié | 2,8,9,10 | frontend/src/phase6.tsx, council-snapshots.ts, main.tsx, styles/tests | vues demandées alimentées, aucune fixture en réel ; mobile 390 px et PC 1440 px ; replay dans le bon scope ; données périmées signalées |
| 12. Validation et endurance | 1–11 | phase6 test suites, operations/phase6_endurance.py, workflow phase6-validation.yml | >=500 scénarios de panne tracés, dont tests processus/réseau réels ; comptabilité et restauration sans erreur ; test réel 48–72 h, >=99 % créneaux complets |
| 13. GO/NO GO | 6,12 | PHASE6_GO_NO_GO.md, certificat immuable, commande start dédiée | preuves techniques ET prédictives, budget Azure validé, autorisation explicite propriétaire ; sinon recherche SHADOW seulement |

## Ordre critique

Ne pas lancer les modèles contre un serveur instable. Ne pas lancer le registre sans split temporel. Ne pas brancher MAIN tant que risque, registry et décision ne partagent pas des références immuables. Le dashboard peut être construit sur des fixtures explicitement démo, mais n'est accepté que relié au pipeline persistant. Aucune implémentation d'un modèle ne lui donne automatiquement APPROVED.

Chaque lot produit un diff, les commandes réellement exécutées et un résultat de test. Une correction technique après START exige un journal de migration et une preuve d'invariance des portefeuilles ; une modification de méthode attend une autre phase. Ne pas modifier le protocole d'une semaine en cours pour obtenir davantage de paris.
