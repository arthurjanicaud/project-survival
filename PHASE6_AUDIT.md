# Phase 6 — audit de reconstruction

## Mise à jour du développement — 1 décembre 2026

Les protections nouvelles se trouvent dans `council/src/phase6`, sans modifier les portefeuilles historiques. Six comptes, risque déterministe, données immuables, modèles candidats, conseil versionné et tests de panne existent désormais. Ce sont des corrections en développement, pas une clôture automatique des 28 problèmes ni un déploiement officiel. Voir PHASE6_README.md pour les commandes, les limites et les raccordements restants.

Les sections suivantes conservent le constat et le protocole de l’audit initial.

État : 1 décembre 2026. Base applicative `1e0cfa71a5e1d0afa092e58c2170605c7bfe3d54`.
**NO GO pour MAIN. Aucune phase 6 démarrée.** Ce document décrit l'existant et ses preuves, pas des correctifs déjà déployés.

## Périmètre et méthode

Les cinq PDF ont été extraits (27, 28, 19, 15 et 19 pages), leurs raisonnements et registres rapprochés des archives disponibles. Inventaire SHA-256 de tous les fichiers suivis ; lecture ciblée des chemins financiers, données, modèles, conseil, orchestration, sauvegardes, tests et interface. Cet inventaire n'est pas une preuve de correction de chaque ligne du dépôt.

Commande reproductible, sans secrets ni écritures dans les fonds :

```powershell
.venv\Scripts\python.exe operations/phase6_audit.py --probe
```

Résultats détaillés : [verification.json](output/phase6-audit/verification.json). Les répertoires `exports/` et `output/` sont volontairement exclus de Git : ne pas les ajouter au dépôt public. L'audit ne prétend pas avoir rejoué fidèlement les transactions dont le carnet ou l'information historique manque.

## Bilans refaits depuis les écritures originales

| Phase | Archive principale | Cash EUR | Résultat réglé EUR | Observation |
|---|---|---:|---:|---|
| 1 | exports/final-analysis-2026-10-20 | 285,553944 | -14,446056 | 132 écritures, 10 soldes rapprochés, aucun identifiant dupliqué |
| 2 | exports/final-analysis-phase2-2026-10-29 | 996,895763 | -3,104237 | 22 écritures, 10 soldes rapprochés |
| 3 | exports/phase3-final-tables | 0,002112 | -961,519987 | 177 écritures ; 86 réglées, 4 en attente au relevé du rapport ; coût ouvert 38,477900 |
| 4 | exports/phase4/final-20261123 | 1 012,621569 | +12,621569 | 5 écritures, 2 positions réglées |
| 5 | exports/phase5/final-20261201 | 200,000201 | -799,999799 | 131 écritures, 65 positions réglées |

Les taux figés sont respectivement 1,1181 ; 1,1234 ; 1,1172 ; 1,1127 ; 1,0939. L'identité cash + coût ouvert = capital initial + résultat réglé est vérifiée pour les fonds conseil. Les manifestes des phases 4/5 sont vérifiés par empreinte et nombre de lignes. La phase 3 retrouve exactement les **33 achats sous 1 %, tous perdants, coût 184,305496 €**. Le PDF de phase 3 n'est pas une clôture comptable finale ; l'état ultérieur de ses quatre positions n'est pas établi par cet export.

Phase 5 : l'audit détaillé précédent est conservé dans `output/phase5-report/analysis.json` : 103 fills cohérents avec leurs carnets, 44,123942 € de frais, 40 paris tennis dont 3 gagnants, perte tennis 625,374276 €, Brier 0,188708 contre 0,160518 sur les mêmes cas. Ce constat ne qualifie ni ne disqualifie définitivement un sport.

## Composants réellement en service

Phases 1/2 : `survival/` Python, PostgreSQL/Supabase et ancien workflow manuel `cycle.yml`. Phase 3 : `council/src/engine.ts`, Worker/SQLite Cloudflare. Phase 4 : `reform/engine.ts`, d'abord Cloudflare. Phase 5 : workflow `council-actions.yml` → pilote Python `launch_council.py` → serveur Node `node/host.ts` → `ReformRuntime` → moteur `reform/engine.ts` → SQLite. Python collecte aussi les sources et relaie ntfy ; Azure est appelé par `council/src/azure.ts`.

Le commit financier est la publication du manifeste sur `survival-state`, après téléversement des bases gzip/AES-GCM dans une release GitHub. Le dashboard lit des instantanés publics ; il n'a pas une connexion continue à SQLite. Les composants Supabase et Cloudflare historiques restent nécessaires à certaines archives, pas au calcul financier de phase 5. Désactiver aveuglément une variable GitHub peut réactiver l'ancien relais (`council-services.yml`, condition inverse).

## Registre des problèmes

Statuts : **OUVERT** = constat à corriger ; **HYPOTHÈSE** = mécanisme à reproduire ; **CORRIGÉ-EXISTANT** = protection présente à conserver ; **MANQUANT** = fonction requise absente. P0 bloque MAIN ; P1 bloque la validation complète ; P2 amélioration nécessaire.

### P6-001 — P0 — Probabilité subjective admise dans le fonds officiel
Cause constatée : `ACTIVE_POLICY.requireQualification=false`. `ReformEngine.forecast`, `budget`, `meeting` peuvent sélectionner et acheter une estimation `judgement` non qualifiée. Preuve : `reform/policy.ts`, 65 achats phase 5, registre `r4_models` vide. Correction : autorisation MAIN exclusivement par certificat de méthode APPROVED ; vote incapable de la remplacer. Non-régression : estimation IA convaincante + cinq POUR + méthode SHADOW => aucun débit. **OUVERT**.

### P6-002 — P0 — Aucun modèle sportif reproductible déployé
Cause constatée : `reform/models.ts` expose surtout des candidats de résidus météo ; les fonctions ne constituent pas une flotte de modèles sportifs en production. Preuve : références du moteur et tables `r4_models` vides en phases 4/5. Correction : modèles/domaines dans un moteur quantitatif distinct, artefacts versionnés. Test : probabilité reproductible sans aucun appel Azure ; statut RESEARCH par défaut. **MANQUANT**.

### P6-003 — P0 — Pauvreté des profils tennis interprétée comme force comparable
Constat : `markets.ts`/`public-research.ts` produisent des profils partiels ; `reform/prompts.ts` et `Azure.ask` autorisent le jugement malgré données incomplètes. Preuve : Jones/Sanchis, Kanabar/Sachdeva et les 40 achats archivés. Le rôle causal exact de chaque champ absent reste une hypothèse ; l'erreur de probabilité sélectionnée est mesurée. Correction : critères par circuit/surface/adversaires, null si non modélisable. Test : gains de carrière ou seul bilan 0–0 => aucune probabilité MAIN. **OUVERT**.

### P6-004 — P0 — Réserve de cash confondue avec budget de perte
Cause constatée : `reform/allocation.ts:allowance` conserve 20 % de réserve mais n'impose pas un budget maximal de perte de 10 %. Les réinvestissements autorisent des pertes cumulées jusqu'au plancher de 200 €. Correction : pertes réalisées + risque intégral des engagements et réservations. Test : une position ouverte perdante potentielle suffit à bloquer l'ordre suivant, même si le cash est abondant. **OUVERT**.

### P6-005 — P0 — Concentration d'une même erreur non bornée
Cause constatée : `ReformEngine.budget` contrôle notamment le groupe événement, pas les budgets hebdomadaires par source, méthode et version. Preuve : 788,28 € de mises tennis. Correction : agrégats de risque par dimensions et corrélations, réservations atomiques. Test : dix événements différents du même modèle ne contournent pas son plafond. **OUVERT**.

### P6-006 — P0 — Six expériences parallèles inexistantes
`node/scopes.ts` définit archives/active/smoke, pas MAIN et cinq comparateurs. Correction : nouveaux identifiants immuables sous `phase6`, mêmes données et politiques comparables, comptes isolés. Test : débit SHADOW ne change ni cash ni risque MAIN ; CASH ne peut jamais acheter. **MANQUANT**.

### P6-007 — P0 — Horodatages de disponibilité incomplets
`domain.ts:Source`, `markets.ts`, `reform/dossier.ts` conservent surtout collecte et preuves ; publication, disponibilité effective et version fournisseur ne sont pas garanties pour chaque champ. Correction : enveloppe bitemporelle, valeurs inconnues explicites, embargo en replay. Test : publication antérieure mais récupération postérieure => inaccessible à la décision historique. **OUVERT**.

### P6-008 — P0 — Statut VERIFIED trop large
`reform/evidence.ts:quality` et les connecteurs permettent d'avoir une source vérifiée sans historique suffisant pour un modèle. Correction : distinguer authenticité, identité, fraîcheur, couverture et aptitude à prédire ; six états de données demandés. Test : endpoint HTTP 200 mais joueur mal identifié => ENTITY_MISMATCH. **OUVERT**.

### P6-009 — P0 — Écarts énormes pris pour des opportunités
`ReformEngine.forecast/meeting` calcule l'edge d'une probabilité non démontrée ; le texte `anomaly` n'est pas une preuve quantitative. Preuve phases 3/5. Correction : écart extrême => audit de données, régularisation validée vers le marché, pas augmentation automatique de mise. Test : opinion 35 % contre prix 0,1 % sans modèle qualifié => observation seule. **OUVERT**.

### P6-010 — P1 — Calibration sans registre champion/challenger
`learningProfile/learnedForecast` séparent déjà des labels temporels et appliquent une correction si un sous-ensemble l'améliore. Ce n'est pas une séparation complète TRAIN/VALIDATION/TEST/LIVE ni une promotion stable d'artefact. Correction : artefacts gelés, validation externe temporelle, test réservé et suspension documentée. Test : améliorer TRAIN uniquement ne promeut rien. **OUVERT**.

### P6-011 — P1 — Inférence statistique et horizons insuffisants
`forecast.ts:score` déduplique marché/méthode et utilise un intervalle normal par événement ; `pairedAblation` peut compter plusieurs paquets du même événement. Correction : horizon fixé, cohorte commune, log loss et bootstrap événement/bloc. Test : dupliquer 50 variantes ne multiplie pas l'échantillon indépendant. **OUVERT**.

### P6-012 — P1 — Faux consensus informationnel
`Azure.ask` utilise le même déploiement ; `ReformEngine.meeting` partage ensuite les sources. Preuve : 59 achats unanimes sur 65. L'indépendance initiale existe déjà et doit être conservée ; les votes ne sont pas des preuves indépendantes. Correction : rôles de vérification factuelle, un tour supplémentaire seulement si information matérielle. Test : reformuler un risque ne crée pas une nouvelle donnée ni un nouvel appel. **OUVERT**.

### P6-013 — P0 — ReadError non repris proprement
`operations/launch_council.py:get/main` relance les erreurs HTTP hors cas 503 ; son `finally` peut terminer Node alors qu'il est encore vivant. Constat de code et quatre journaux échantillonnés : connexion locale réinitialisée. Cause réseau/serveur initiale exacte non démontrée pour 1 352 échecs. Correction : reconnexion bornée des lectures, état de sortie/heartbeat hors HTTP, fermeture drainée et preuve de checkpoint. Test : reset de connexion à 15 s, 70 s et à l'arrêt, sans double appel financier. **OUVERT ; cause initiale HYPOTHÈSE**.

### P6-014 — P0 — Frontière de durabilité et appels Azure
`node/host.ts:checkpoint`, `persistence.ts:persist` sauvegardent après des tâches ; une réponse facturée perdue avant publication peut être rejouée au redémarrage. `Azure.ask` sait réutiliser un succès persisté, pas retrouver une réponse jamais durable. Correction : journal durable de tentative avant appel, états UNKNOWN et réconciliation, sans promesse de facturation exactement une fois. Test : crash aux deux côtés de chaque frontière d'appel/checkpoint. **OUVERT**.

### P6-015 — P1 — Verrou local et démarrage hors try/finally
`node/host.ts:host` prend le fichier `host.lock` puis initialise plusieurs bases avant le bloc principal de nettoyage. Une erreur précoce peut laisser un verrou local. Correction : gestion de ressource enveloppante, propriétaire/bail, récupération uniquement après vérification de mort du propriétaire. Test : clé incorrecte/base invalide pendant init, puis reprise sûre ; ne jamais supprimer le verrou d'un processus vivant. **OUVERT**.

### P6-016 — P1 — Sauvegardes entières dans la boucle de calcul
`persistence.ts:snapshot` fait VACUUM et gzip synchrones ; `publicFiles` parcourt archives et replays. Cela constitue une pression et un mécanisme plausible de latence, pas la cause prouvée de tous les ReadError. Correction : budgets temps/taille, métriques, export incrémental et checkpoints atomiques ; conserver AEAD et hash. Test : base 250–500 Mo avec client lent et coupure pendant publication. **HYPOTHÈSE à profiler**.

### P6-017 — P0 — Indicateurs de succès incompatibles
`telemetry.ts:coverage`, jobs et GitHub ne mesurent pas la même chose. Phase 5 : 99,91 % jobs DONE, 91,87 % créneaux complets, 47,4 % workflows verts. Correction : dénominateurs explicites attendus/exécutés/complets et latence par créneau. Test : une heure sans runner reste manquante même si les tâches exécutées réussissent. **OUVERT**.

### P6-018 — P1 — Coût réel non réconcilié et contexte coûteux
`azure.ts:usageCost` applique des tarifs historiques ; phase 4 estimée 30,07–67,45 € contre 11,60 € communiqué. Pas de preuve pour attribuer tout l'écart au cache. `reformContext` peut encore lever PROTECTED_REFORM_CONTEXT_EXCEEDS_BUDGET. Correction : budget à valider, comptage usage/facture séparé, contexte quantitatif compact et cache matériel. Test : mesure A/B des jetons sur mêmes dossiers, cible -70 % non encore démontrée. **OUVERT**.

### P6-019 — P1 — Recherches non équivalentes à collecte externe
`ReformEngine.search` interroge la recherche de marchés Gamma. Certaines demandes archivées souhaitaient des classements ou blessures : une recherche de marché n'est pas un collecteur de ces faits. Correction : requêtes typées marché/preuve, connecteurs autorisés bornés. Test : demande ATP déclenche un connecteur de faits ou UNAVAILABLE, pas un succès vide Gamma. **OUVERT**.

### P6-020 — P1 — Statuts terminaux incomplets
Deux propositions phase 5 restent DISCUSSING après annulation ; aucun fonds n'est ouvert pour autant. `endMeeting`, propositions, paquets et rapport sont des états distincts. Correction : transitions transactionnelles et motifs terminaux. Test : annulation au milieu d'un amendement ferme le dossier sans altérer un achat antérieur. **OUVERT**.

### P6-021 — P1 — Mauvais liens d'archive dans le dashboard
`frontend/src/phase4.tsx`, lien « Lire le débat » des positions : `?phase=4` est encore codé en dur alors que le composant sert aussi la phase 5. Correction : route construite à partir de l'expérience et du scope. Test : ouvrir un pari phase 5 mène à son propre replay, jamais au fonds archivé phase 4. **OUVERT**.

### P6-022 — P1 — Valorisation à ne pas confondre avec coût
`ReformEngine.summary`, `phase4.tsx` affichent cash et coût engagé, sans série six portefeuilles de valeur liquidable complète. La phase 2 avait aussi un drawdown nul incorrectement publié. Correction : CASH/COST_BASIS/REALIZED_PNL/UNREALIZED_PNL/LIQUIDATION_VALUE séparés ; inconnue jamais zéro. Test : carnet absent et position sous minimum => liquidation inconnue ou borne explicitée. **OUVERT**.

### P6-023 — P0 — Historique impropre à un nouveau test indépendant
Les phases sont déjà utilisées pour décider de la refonte ; les réutiliser pour optimiser puis déclarer le même résultat « test » créerait une fuite de sélection. Correction : corpus développement, manifeste réservé et nouveaux événements prospectifs. Test : le runner TEST refuse un hash consommé par l'optimiseur. **OUVERT**.

### P6-024 — P1 — Replays exacts partiels seulement
Phase 3 n'exporte pas tous les documents fournisseurs ; phase 1 dispose surtout d'ordres/sessions et pas de carnet complet à chaque instant voulu. Correction : matrice de disponibilité et refus NO_ARCHIVED_BOOK ; aucune reconstitution rétroactive à partir d'une source actuelle. Test : un carnet manquant ne devient jamais un fill au mid. **OUVERT**.

### P6-025 — P1 — Endurance réelle non démontrée
`reliability-v2.test.ts` teste une semaine synthétique, pas 72 h de fournisseurs et de redémarrages réels. Correction : campagne de plusieurs centaines de scénarios + observation réelle 48–72 h, distinctes. Test : rapport horodaté avec créneaux attendus, preuves et couverture >=99 %. **MANQUANT**.

### P6-026 — P1 — Quotas déplacés, pas supprimés
`read-budget.ts:researchPermit` désactive le comptage Cloudflare sur Node, ce qui est approprié ; cela ne surveille pas tailles releases, stockage Git, appels GitHub, egress ni crédits Azure. Correction : budgets propres à chaque fournisseur, âge de la mesure et dégradation non financière. Test : quota de recherche atteint, règlements et SHADOW_CASH continuent. **OUVERT**.

### P6-027 — P0 — Notifications et ancienne orchestration
Les protections anti-récursion existent dans `incidents.ts` et les tests. `council-services.yml` utilise la variable Actions en sens inverse ; une bascule globale mal préparée peut réveiller un ancien chemin. Correction : mode explicite ARCHIVE/RESEARCH/SHADOW/MAIN, relais isolé et outbox dédupliquée. Test : ntfy 401/429/500 ne bloque ni finance ni sauvegarde et ne produit pas de descendants récursifs. **CORRIGÉ-EXISTANT à préserver / routage OUVERT**.

### P6-028 — P0 — Les bonnes protections financières doivent rester
`finance.ts:execute/technicalCheck`, `repository.ts`, `node/persistence.ts` : asks, Decimal, frais par carnet, ticks, minimums, journal append-only, idempotence et restauration authentifiée. Preuve : 149 tests conseil et audit comptable. Correction proposée : factoriser sans changer les archives ; ajouter six scopes et réservations. Test : parité historique, double achat/double résolution, frais et manque de liquidité. **CORRIGÉ-EXISTANT, régression interdite**.

## Vérification des fournisseurs et limites de l'audit

Huit sondes locales répondent HTTP 200 ; Gamma échoue avec ConnectError. OpenDota est accessible aujourd'hui : son indisponibilité passée n'est pas extrapolée. Ces tests vérifient la connexion, pas une licence commerciale, une histoire complète, un appariement correct ni une prévision validée. Les quotas de compte Azure/GitHub ne sont pas certifiés par la seule présence des fichiers de configuration.

Le tarif de frais publié actuellement correspond à une courbe dépendant du prix ; conserver les paramètres historiques des carnets, pas les remplacer par le barème du jour ([documentation Polymarket](https://docs.polymarket.com/trading/fees)). SDK unifié consulté : [Polymarket/py-sdk](https://github.com/Polymarket/py-sdk). Aucune migration d'intégration n'a été exécutée dans cet audit.

## État de la validation

Exécuté le 1 décembre : TypeScript `tsc --noEmit` réussi ; 149 tests conseil réussis ; 156 tests Python réussis et 4 ignorés. Les tests PostgreSQL/réseau ignorés ne sont pas déclarés réussis. Aucun nouveau backtest quantitatif, aucune réduction de coût de 70 %, aucune campagne exhaustive de pannes ni endurance réelle n'est acquise. Leurs critères figurent dans les documents suivants.

Le build de production frontend existant est également réussi. Les 133 sessions FAILED sur 295 en phase 2, les 102 scrutins unanimes sur 107 en phase 3 et les 60 contextes de plus de quinze minutes sur 63 en phase 4 ont été recalculés depuis les tables brutes, indépendamment des PDF.

## Livrables associés

- [Architecture](PHASE6_ARCHITECTURE.md)
- [Plan d'implémentation et dépendances](PHASE6_IMPLEMENTATION_PLAN.md)
- [Sources et sondes](PHASE6_DATA_SOURCES.md)
- [Registre des méthodes candidates](PHASE6_MODEL_REGISTRY.md)
- [Politique de risque candidate](PHASE6_RISK_POLICY.md)
- [État des backtests et protocole de replay](PHASE6_BACKTEST_REPORT.md)
- [Fiabilité et tests restant à conduire](PHASE6_RELIABILITY_REPORT.md)
- [Coûts et mesure de réduction](PHASE6_COST_REPORT.md)
- [GO / NO GO](PHASE6_GO_NO_GO.md)
