# Phase 6 â€” plan ordonnÃ© par dÃ©pendances

## État de réalisation — 2 décembre

Les lots applicatifs sont implémentés dans council/src/phase6 et quant, avec orchestration cloud, persistance chiffrée, six comptes, données réelles, conseil, contrôles et dashboard. Les cinq comparateurs peuvent être financés dans une campagne RESEARCH isolée ; MAIN y reste interdit. Le constructeur de preuves et la promotion contrôlée sont raccordés à la CLI. Les véritables preuves TEST, la couverture quantitative des domaines incomplets, les ablations nettes complètes et l’endurance représentative restent des critères non acquis. Le tableau initial ci-dessous décrit le plan d’origine ; il n’est pas un état à jour des fichiers manquants.

## Mise Ã  jour du dÃ©veloppement â€” 1 dÃ©cembre 2026

Lots 1â€“2 implÃ©mentÃ©s et testÃ©s localement : reÃ§us de checkpoint, reprise GET, six comptes, FK, journal append-only, restauration. Lots 3â€“10 partiellement implÃ©mentÃ©s : contrats bitemporels et modÃ¨les des cinq domaines, replay financier, Ã©valuation temporelle, registre, risque, prÃ©visions comparÃ©es, conseil indÃ©pendant, Azure et outbox. Lot 11 : dashboard reliÃ© Ã  SQLite via un export rÃ©ellement gÃ©nÃ©rÃ©, contrÃ´lÃ© Ã  390 et 1440 px. Lot 12 : campagne de 500 processus interrompus effectuÃ©e ; endurance reprÃ©sentative 48â€“72 h non effectuÃ©e. Lot 13 : NO GO, aucune autorisation MAIN ni START exÃ©cutÃ©. Les dÃ©tails et fonctions restant Ã  raccorder sont explicitÃ©s dans PHASE6_README.md ; ce tableau n'annonce pas les 13 lots terminÃ©s.

Les sections suivantes conservent le constat et le protocole de lâ€™audit initial.

Ã‰tat : audit livrÃ© ; travaux applicatifs suivants Ã  rÃ©aliser, pas dÃ©clarÃ©s terminÃ©s. Les chemins nouveaux ci-dessous sont des destinations proposÃ©es.

| Lot | DÃ©pendances | Fichiers principaux | Tests et acceptation |
|---|---|---|---|
| 0. RÃ©fÃ©rence et conservation | aucune | operations/phase6_audit.py, PHASE6_AUDIT.md | comptes des 5 archives rapprochÃ©s ; empreintes et limites conservÃ©es ; aucune archive modifiÃ©e |
| 1. Supervision sÃ»re | 0 | operations/launch_council.py, actions_council.py, council/src/node/host.ts, persistence.ts ; tests/test_runner_lifecycle.py | reproduire ReadError avec serveur rÃ©el ; arrÃªt demandÃ©/normal/crash distinguÃ©s ; checkpoint acquittÃ© avant succÃ¨s ; reprise bornÃ©e, pas de process orphelin |
| 2. Contrats et migration | 0 | council/src/phase6/schema.ts, migrations/001.sql, repository.ts ; phase6 test helpers | 6 portefeuilles READY, aucun crÃ©dit avant START ; FK, append-only, restauration et isolation testÃ©es |
| 3. DonnÃ©es bitemporelles | 2 | phase6/data.ts, phase6/identity.ts, markets.ts, blast.ts, public-research.ts, operations/council_collect.py | sÃ©ries fixtures par domaine ; source postÃ©rieure inaccessible ; identitÃ© ambiguÃ« rejetÃ©e ; valeurs numÃ©riques intactes |
| 4. Replay factuel | 2,3 | quant/replay.py, operations/phase6_replay.py ; tests/test_replay.py | Ã©galitÃ© sur opÃ©rations reconstructibles ; manifeste des lacunes, refus sans carnet ; aucune requÃªte actuelle pour fabriquer le passÃ© |
| 5. Socle quantitatif | 3,4 | quant/models/{basketball,tennis,football,weather,esport}.py, quant/features.py | reproductibilitÃ©, donnÃ©es comparables, probabilitÃ©s cohÃ©rentes, indÃ©pendance de tout LLM ; absent => null |
| 6. Ã‰valuation et registre | 4,5 | quant/validation.py, calibration.py, bootstrap.py ; phase6/registry.ts | splits chronologiques purgÃ©s par Ã©vÃ©nement et disponibilitÃ© des labels ; log loss/Brier mÃªme cohorte ; pas de promotion sur TRAIN |
| 7. Risk Engine | 2,6 | phase6/risk.ts, policy.ts, risk.test.ts | pire solde >=900 â‚¬ avec politique candidate ; coÃ»ts, engagements et ordres pendants inclus ; plafonds corrÃ©lÃ©s ; 0 contournement par vote |
| 8. Six comparateurs | 5,6,7 | phase6/portfolios.ts, orchestration.ts | mÃªme frame, mÃªmes frais, mÃªmes rÃ¨gles de liquiditÃ© ; CASH sans transaction ; HYBRID poids validÃ©s, BASELINE figÃ©e avant START |
| 9. Conseil bornÃ© | 3,6,7,8 | phase6/council.ts, prompts.ts, transitions.ts ; Azure adapter | 3 POUR/2 abstentions, absences, Ã©galitÃ©, amendements, annulation ; probabilitÃ© MAIN non modifiable par prose ; 1 tour supplÃ©mentaire sans donnÃ©e nouvelle |
| 10. CoÃ»ts et incidents | 1,9 | phase6/usage.ts, outbox.ts ; operations/council_collect.py | pas de notification rÃ©cursive ; usages UNKNOWN distincts ; dossier inchangÃ© non refacturÃ© volontairement ; comparaison jetons >=70 % sur cas appariÃ©s ou objectif dÃ©clarÃ© manquÃ© |
| 11. Dashboard reliÃ© | 2,8,9,10 | frontend/src/phase6.tsx, council-snapshots.ts, main.tsx, styles/tests | vues demandÃ©es alimentÃ©es, aucune fixture en rÃ©el ; mobile 390 px et PC 1440 px ; replay dans le bon scope ; donnÃ©es pÃ©rimÃ©es signalÃ©es |
| 12. Validation et endurance | 1â€“11 | phase6 test suites, operations/phase6_endurance.py, workflow phase6-validation.yml | >=500 scÃ©narios de panne tracÃ©s, dont tests processus/rÃ©seau rÃ©els ; comptabilitÃ© et restauration sans erreur ; test rÃ©el 48â€“72 h, >=99 % crÃ©neaux complets |
| 13. GO/NO GO | 6,12 | PHASE6_GO_NO_GO.md, certificat immuable, commande start dÃ©diÃ©e | preuves techniques ET prÃ©dictives, budget Azure validÃ©, autorisation explicite propriÃ©taire ; sinon recherche SHADOW seulement |

## Ordre critique

Ne pas lancer les modÃ¨les contre un serveur instable. Ne pas lancer le registre sans split temporel. Ne pas brancher MAIN tant que risque, registry et dÃ©cision ne partagent pas des rÃ©fÃ©rences immuables. Le dashboard peut Ãªtre construit sur des fixtures explicitement dÃ©mo, mais n'est acceptÃ© que reliÃ© au pipeline persistant. Aucune implÃ©mentation d'un modÃ¨le ne lui donne automatiquement APPROVED.

Chaque lot produit un diff, les commandes rÃ©ellement exÃ©cutÃ©es et un rÃ©sultat de test. Une correction technique aprÃ¨s START exige un journal de migration et une preuve d'invariance des portefeuilles ; une modification de mÃ©thode attend une autre phase. Ne pas modifier le protocole d'une semaine en cours pour obtenir davantage de paris.
