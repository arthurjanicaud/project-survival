# Phase 6 — architecture cible

## Mise à jour du développement — 1 décembre 2026

Implémentation : nouveau moteur isolé TypeScript/SQLite et bibliothèque quant Python appelée par un sous-processus JSON borné. Le calcul monétaire réutilise `council/src/finance.ts`, dont les 65 achats archivés de phase 5 sont reproduits, plutôt que réécrire un troisième simulateur. Migrations p6_ séparées, aucune migration Supabase. Les données d'entrée complètes sont conservées dans p6_datasets ; les frames référencent leur empreinte. Les appels Azure, notifications et données publiques ont des adaptateurs distincts. La CLI de développement n'expose aucun START. La publication durable GitHub et le chemin MAIN certifié restent à terminer avant usage officiel.

Les sections suivantes conservent le constat et le protocole de l’audit initial.

Statut : conception issue de l'audit, non déployée. MAIN non autorisé.

## Conserver et isoler

Ne pas réécrire `survival/` ni migrer les anciennes bases sur place. Garder les cinq phases accessibles. Le moteur financier TS/Decimal, les résolutions et la restauration authentifiée restent les primitives communes. Créer `council/src/phase6/` et `quant/` Python pour les composants nouveaux ; les anciens `reform/*` servent d'adaptateurs et de références de parité.

Flux actuel : Actions → pilote Python → HTTP local Node → moteur reform → SQLite → checkpoint release + branche d'instantanés → React. Le pilote Python est déjà présent : ajouter un module quantitatif n'exige pas un second service permanent payant. Passer des messages JSON versionnés et des artefacts par fichiers atomiques ; éviter de créer une autre dépendance réseau locale pour les calculs.

## Flux cible

1. Collecte partagée et stockage append-only des observations avec disponibilité prouvée.
2. Normalisation d'identités et qualification par domaine, sans LLM.
3. Construction d'un `decision_frame_id` immuable : cutoff, marchés, prix et faits accessibles.
4. Calcul QUANT Python déterministe ; estimation LLM éventuelle séparée ; calibrateurs et poids hybrides identifiés.
5. Publication des six décisions expérimentales sur ce même frame. Les shadows gardent leurs propres risques ; la comparaison à exposition égale est une analyse distincte, jamais un changement rétroactif des mises.
6. Conseil en aveugle initialement, puis un tour utile de contradiction. Il vérifie une proposition, ne fabrique pas sa probabilité MAIN.
7. Registry → Risk Engine → contrôle d'exécution sur nouveau carnet → transaction SQLite atomique.
8. Règlements prioritaires sans Azure ; mise à jour des scores et challengers, sans mutation du champion LIVE.
9. Instantanés publics versionnés pour le dashboard existant ; archives intégrales et sauvegardes chiffrées hors chemin de lecture mobile.

## Schéma SQLite nouveau, sans altération des tables historiques

Migration proposée `council/src/phase6/migrations/001.sql` :

- experiments : UUID, mode, start/end calendaires et comptables, policy/data/code hash.
- portfolios : clé (experiment, portfolio), capital, devise et politique ; six noms stricts.
- observations : fournisseur, publication/available/fetched/event times, payload numérique, version, qualité et hash.
- entities / event_links : identifiants exacts, participants, circuit/ligue, règles.
- decision_frames / forecasts : références immuables à observations, modèle, horizons et probabilités distinctes.
- model_versions / validation_runs / promotions : artefacts, splits, métriques et certificats.
- proposals / reviews / votes / transitions : versions et codes terminaux.
- risk_reservations : exposition de tous les engagements et expiration contrôlée.
- ledger / fills / settlements : identifiants idempotents, triggers append-only, contrepassation explicite si une résolution est officiellement corrigée.
- jobs / heartbeats / cycle_runs / outbox : reprise, disponibilité et notifications isolées.

FK incluant l'expérience et le portefeuille ; unités monétaires en chaînes décimales ; sommes financières via Decimal, jamais SQLite REAL. Paiement unique par position/version de résolution. Une correction de résolution crée une nouvelle écriture, n'efface pas la précédente. Les faits numériques essentiels ne sont jamais tronqués avec le texte secondaire.

## Déploiement et fonctionnement dégradé

Conserver GitHub Actions et le dashboard Pages pour ne pas imposer un fournisseur supplémentaire. Leur gratuité et disponibilité restent à mesurer ; ne pas promettre un SLA de 99 %. Corriger le pilote avant de reconduire la chaîne auto-déclenchée. Un watchdog ne doit ni lancer MAIN ni contourner son NO GO. Notifications asynchrones ; budget de recherche épuisé => règlements/finance toujours actifs. Aucune clé wallet ni méthode d'ordre réel dans le graphe opérationnel.

## Interface

Étendre les composants existants : phase6.tsx dédié, routes par expérience, huit vues demandées et sélecteur explicite MAIN/SHADOW. Le mode demo garde une source et un bandeau distincts. Sources de liquidité manquantes : afficher « inconnue », pas le coût comme valeur garantie. Replays archivés des phases 1–5 inchangés.
