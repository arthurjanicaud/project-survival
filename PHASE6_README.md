# Phase 6 â€” exploitation de la reconstruction

Ã‰tat au 1 dÃ©cembre 2026 : dÃ©veloppement et validation, **pas une compÃ©tition lancÃ©e**. Les phases 1 Ã  5 restent intactes. Le code est isolÃ© dans `council/src/phase6` et `quant`. Le moteur existant des archives n'est pas remplacÃ© en production.


## VÃ©rifications distantes du 2 dÃ©cembre 2026

La publication durable est maintenant raccordÃ©e : branche `phase6-state`, release chiffrÃ©e `phase6-checkpoints`, manifeste authentifiÃ© et tÃ©lÃ©chargement/restauration effectifs vÃ©rifiÃ©s dans le workflow 46934098315. Les rÃ©fÃ©rences Git sont explicites pour Ã©viter une confusion entre tag et branche. Les archives des phases 1â€“5 ne sont pas modifiÃ©es. Le dashboard peut lire `refs/heads/phase6-state/data/phase6/state.json`.

Le conseil dispose maintenant dâ€™un arbitrage sÃ©parÃ©, persistant et liÃ© Ã  lâ€™empreinte de la proposition. Le prÃ©sident peut annuler malgrÃ© son premier vote favorable ; le risque et la probabilitÃ© restent inchangÃ©s. Lâ€™exploration exclut les rencontres dÃ©jÃ  commencÃ©es pour les modÃ¨les actuellement limitÃ©s Ã  lâ€™avant-match.

Les historiques sportifs sur une longue plage peuvent renvoyer HTTP 400. La collecte utilise alors des requÃªtes journaliÃ¨res bornÃ©es, avec leurs rÃ©fÃ©rences et dates rÃ©elles, sans reconstruire de matchs absents. Cette modification est en vÃ©rification rÃ©elle. Aucune de ces avancÃ©es ne constitue une mÃ©thode APPROVED ou une endurance reprÃ©sentative de 48 heures.

## Ce qui fonctionne

Six comptes SQLite indÃ©pendants, montants Decimal et journal append-only ; achats contre les asks archivÃ©s, frais du marchÃ©, rÃ¨glements idempotents, conversion figÃ©e ; Risk Engine avec pire scÃ©nario, pertes rÃ©alisÃ©es et engagements ; donnÃ©es bitemporelles, contrats d'outcome explicites et historique d'entrÃ©e conservÃ© ; modÃ¨les candidats des cinq domaines ; split temporel, calibration logistique, combinaison quant/IA/marchÃ© et bootstrap par Ã©vÃ©nement ; registre avec preuves et quarantaine ; conseil indÃ©pendant, votes versionnÃ©s et reprise bornÃ©e ; Azure avec cache, usage mesurÃ© distinct de l'estimation, budgets approuvÃ©s et rÃ©ponses perdues UNKNOWN ; sauvegarde AES-GCM vÃ©rifiÃ©e, restauration et export ; dashboard Ã  sept rubriques reliÃ© Ã  un Ã©tat issu de cette base.

Les modÃ¨les sont RESEARCH, pas APPROVED. La prÃ©sence de leur code ne dÃ©montre aucun avantage prÃ©dictif.

## PrÃ©requis

Node 24+, Python 3.11+, dÃ©pendances existantes : `pip install -e ".[test]"`, `npm ci` dans council et frontend. Le pont quantitatif appelle `.venv/Scripts/python.exe` sous Windows, ou `python3` sur Linux ; `SURVIVAL_PYTHON` permet de prÃ©ciser l'exÃ©cutable.

Les commandes Python suivantes se lancent depuis la racine du dÃ©pÃ´t. Le wrapper charge `.env` sans en afficher les secrets et rÃ©sout les chemins depuis cette racine. Aucune commande ne dÃ©clenche START.

## PrÃ©paration et lecture rÃ©elle

```powershell
.\.venv\Scripts\python.exe -m operations.phase6 --command initialize --db data/phase6/research.sqlite --output frontend/public/phase6/state.json
.\.venv\Scripts\python.exe -m operations.phase6 --command collect --db data/phase6/research.sqlite --output frontend/public/phase6/state.json
.\.venv\Scripts\python.exe -m operations.phase6 --command verify --db data/phase6/research.sqlite
```

Le mode RESEARCH n'est pas crÃ©ditÃ©. La collecte est en lecture publique, sans Azure par dÃ©faut. Elle conserve les Ã©checs et termine avec un code non nul si les cinq files n'aboutissent pas. Une absence de donnÃ©es n'est jamais remplacÃ©e par une prÃ©vision Ã  50 %.

Les contrÃ´les de correspondance et le connecteur d'historique ESPN existent pour les marchÃ©s simples football/basketball couverts. Les sources mÃ©tÃ©o, tennis et esport sont collectÃ©es, mais leur historique complet qualifiÃ© n'est **pas encore raccordÃ© automatiquement** aux candidats. Elles restent PARTIAL/INSUFFICIENT. En mÃ©tÃ©o il faut de vraies prÃ©visions archivÃ©es et des journÃ©es stationnelles comparables ; en tennis circuit/surface/rÃ©sultats comparables ; en esport roster, BO et patch connus. Aucun profil de carriÃ¨re ou statistique manquante ne remplace ces donnÃ©es.

Le dernier essai local Polymarket Ã©choue avant obtention d'un carnet. Les sondes du workflow `phase6-validation.yml` vÃ©rifient sÃ©parÃ©ment l'accÃ¨s depuis GitHub, sans portefeuille financÃ©.

## Dashboard

```powershell
cd frontend
npm run dev -- --port 5173
```

Ouvrir `http://127.0.0.1:5173/?phase=6`. Le JSON servi est celui exportÃ© depuis SQLite, actualisÃ© par la commande status/collect. Le navigateur le relit toutes les 30 secondes ; cela ne signifie pas que de nouveaux marchÃ©s sont rÃ©cupÃ©rÃ©s toutes les 30 secondes. Un Ã©tat ancien reste signalÃ©. En production, `VITE_PHASE6_SNAPSHOT` dÃ©signe un export public sÃ©parÃ© ; aucune clÃ© backend dans Vite. La publication phase 6 n'est pas encore activÃ©e et les anciennes pages gardent leur fonctionnement.

## DÃ©monstration complÃ¨te, clairement artificielle

Depuis council, avec un **nouveau** chemin de base :

```powershell
node --import tsx src/phase6/fixture-demo.ts --db ../data/phase6/demo-new.sqlite --output ../frontend/public/phase6-fixture/state.json
```

Puis `http://127.0.0.1:5173/?phase=6&mode=demo`. Cette commande fait rÃ©ellement calculer Python, enregistre les six prÃ©visions, simule un achat SHADOW, valorise aux bids puis rÃ¨gle le rÃ©sultat artificiel et rÃ©concilie les comptes. Elle ne contacte aucun fournisseur ni Azure. Une fixture ne peut pas apparaÃ®tre dans la vue rÃ©elle. RÃ©utiliser une base existante est refusÃ©.

## Validation financiÃ¨re et incidents

```powershell
cd council
npm run check
npm test
cd ..
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m operations.phase6_faults --cases 500
```

La campagne de processus crÃ©e uniquement ses propres bases FIXTURE sous output. Elle termine rÃ©ellement Node par SIGKILL pendant/aprÃ¨s les Ã©critures d'achat et de rÃ¨glement, puis relit SQLite indÃ©pendamment en Python. Elle s'ajoute aux tests de rollback, de rÃ©seau, de 401/429/500, d'Azure indisponible, de budgets, de doublons et de restauration ; elle ne prÃ©tend pas simuler Ã  elle seule tous les fournisseurs et types de panne possibles.

## Replay des cinq archives

```powershell
.\.venv\Scripts\python.exe -m operations.phase6_replay
cd council
node --import tsx src/phase6/replay-cli.ts ../output/phase6-replay/inputs.json ../output/phase6-replay/result.json
```

Ce replay mesure la fidÃ©litÃ© financiÃ¨re des achats reconstructibles. Il indique explicitement les carnets manquants, les ventes historiques hors de ce replay d'achat et les carnets postÃ©rieurs Ã  l'horodatage enregistrÃ©. Il ne prÃ©tend pas avoir calculÃ© les rÃ©sultats historiques d'une nouvelle stratÃ©gie avec des donnÃ©es inexistantes.

## Ã‰valuation prÃ©dictive hors rÃ©seau

```powershell
.\.venv\Scripts\python.exe -m quant.experiment --input dataset.json --train-end 2026-03-01T00:00:00Z --validation-end 2026-06-01T00:00:00Z --test-end 2026-09-01T00:00:00Z --output output/phase6-validation/statistics.json
```

Les dates ci-dessus illustrent la syntaxe, pas un protocole scientifique approuvÃ©. Le dataset contient `historical_development_archives: false` et des `rows` avec event_id, market_id, at, resolved_at, label_available_at, p_model, p_market, outcome et Ã©ventuellement p_llm. Les Ã©vÃ©nements sont purgÃ©s entre partitions ; l'apprentissage/calibration utilisent TRAIN et le choix des mÃ©thodes/poids VALIDATION. TEST reste une Ã©valuation. Une assertion false dans un fichier ne prouve pas sa provenance : vÃ©rifier et geler les sources ainsi que le protocole avant le test. Aucun rapport ne promeut automatiquement MAIN.

## Azure et notifications

Le propriÃ©taire autorise le 1 dÃ©cembre un maximum de **300 â‚¬ de crÃ©dits Azure existants pour les tests avant compÃ©tition**, et confirme qu'il s'agit bien d'Azure. Le fichier local ignorÃ© `data/phase6/budget-tests.json` conserve cette dÃ©cision et sa portÃ©e. L'authentification du portail de facturation n'a pas Ã©tÃ© vÃ©rifiÃ©e ; la disponibilitÃ© des crÃ©dits est confirmÃ©e par le propriÃ©taire. Le budget officiel de la semaine est autorisé séparément à 100 EUR au total et 20 EUR/jour (2 décembre).

`Phase6Azure` conserve usage rÃ©el retournÃ©, rÃ©servation prudente, estimation tarifaire et facture sÃ©parÃ©ment. Les prix de rÃ©fÃ©rence sont ceux fournis prÃ©cÃ©demment par le propriÃ©taire, pas un nouveau tarif certifiÃ©. Aucun coÃ»t Azure n'est soustrait aux portefeuilles fictifs. L'essai technique utilise une base et des faits artificiels distincts, sans crÃ©diter les comptes et sans les publier comme une expÃ©rience rÃ©elle.

Un refus HTTP ou une rÃ©ponse perdue ne devient pas un appel gratuit. Une rÃ©ponse incertaine n'est pas renvoyÃ©e automatiquement. Les notifications ont une outbox sÃ©parÃ©e, ne crÃ©ent pas d'autre notification en cas de panne et ne bloquent pas les Ã©critures financiÃ¨res. Le transport ntfy actuel reste disponible ; aucun test tÃ©lÃ©phone n'est envoyÃ© sans besoin.

## Sauvegarde et exports

```powershell
.\.venv\Scripts\python.exe -m operations.phase6 --command backup --db data/phase6/research.sqlite --output output/phase6-backup/state.enc
.\.venv\Scripts\python.exe -m operations.phase6 --command restore --db data/phase6/restored-new.sqlite --input output/phase6-backup/state.enc
.\.venv\Scripts\python.exe -m operations.phase6_export --db data/phase6/research.sqlite --output output/phase6-export-new
```

`COUNCIL_STATE_KEY` est requis pour AES-GCM. Conserver cette clÃ© hors Git et une copie de secours. La restauration refuse d'Ã©craser une base. L'export est une copie SQLite cohÃ©rente, avec JSON/CSV conservant les dÃ©cimales et manifeste SHA-256 ; il n'est pas automatiquement public. La publication durable GitHub et sa restauration de bout en bout pour phase 6 restent Ã  relier avant tout dÃ©ploiement officiel.

## Campagne cloud préparatoire

Le workflow `phase6-campaign.yml`, installé sur la branche principale, exécute le code de reconstruction de `codex/phase6-audit`. Son entrée `prepare=true` prépare une seule campagne RESEARCH de 48 heures avec le budget versionné `config/phase6-validation.json`. Une relance ne recrédite pas les comptes et ne réinitialise pas le calendrier.

```powershell
.\.venv\Scripts\python.exe -m operations.phase6_dispatch --prepare-validation
```

Cette commande utilise l’authentification Git existante sans afficher le jeton. Le cron et le relais reprennent les cycles, avec un verrou unique. Les cinq comparateurs reçoivent chacun 1 000 EUR fictifs, avec un taux ECB horodaté ; MAIN n’est pas crédité. Aucun ordre réel n’existe. Le conseil de recherche examine les propositions QUANT en observation : son avis n’altère pas les transactions du comparateur exclusivement quantitatif. Le test ne doit pas être présenté comme la compétition officielle ou une endurance déjà réussie.

Les historiques sportifs sont collectés progressivement et conservés avec leurs heures réelles. La correspondance NBA recherche la journée sportive locale autour de la date UTC et exige une identité unique. Les marchés compatibles avec les modèles actuels passent avant les handicaps et totaux encore non pris en charge.

## Preuves prédictives

`register-protocol` lit un JSON contenant method, registered_at, train_end, validation_end, test_start, test_end, minimum_events, minimum_trades (au moins 10), minimum_net_return et owner_authorized. En recherche réelle, la préinscription doit être actuelle et TEST futur. Les fenêtres sont immuables.

`predictive-proof` lit un JSON contenant method, train_end, validation_end, test_end et exige --output. Il utilise la base réelle, le Python quantitatif et les exécutions archivées ; une déclaration de score fournie par le modèle n’est pas acceptée. Le fichier contient le jeu et les raisons de non-éligibilité. `approve-proof` prend une référence {method, report_hash} et ne peut promouvoir qu’une preuve admissible. Ni cette commande ni la CLI de développement ne démarrent MAIN.

Le budget officiel est enregistré dans `config/phase6-live-budget.json` : 100 EUR au total, 20 EUR/jour, exclusivement sur les crédits Azure existants. Il reste séparé des tests. Avant START, lire `PHASE6_GO_NO_GO.md` et présenter les preuves au propriétaire. Aucun test vert ne démontre à lui seul un avantage prédictif.

## Source du dashboard local et public

La vue phase 6 utilise par défaut le même état cloud sur localhost et sur le site public. Pour tester une base locale particulière, définir explicitement VITE_PHASE6_SNAPSHOT=/phase6/state.json dans frontend/.env. Le mode demo conserve exclusivement son fichier artificiel séparé. Une ancienne base locale ne doit pas masquer l’état de la campagne cloud.
