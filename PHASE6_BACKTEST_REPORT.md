# Phase 6 — état réel du replay et des backtests

## Mise à jour du développement — 1 décembre 2026

Replay exécuté : 271 opérations historiques examinées. Phase 1 : 53 achats reproduits exactement, 48 ventes hors de ce replay d'achat, 4 carnets postérieurs à l'horodatage enregistré, 3 achats désormais sous le minimum. Phase 2 : 6/6 achats identiques. Phase 3 : 90 preuves de carnet référencées mais documents non exportés ; aucune exécution reconstruite. Phase 4 : 2/2 identiques. Phase 5 : 65/65 identiques. Les prix, quantités et frais archivés sont utilisés, sans requête réseau. Résultats : output/phase6-replay/result.json. Il ne s'agit pas d'un backtest prédictif de la nouvelle architecture ; ablations et rendements nouveaux sont NOT_MEASURED. quant/experiment.py calcule les scores sur un jeu temporel fourni, mais aucun vrai TEST indépendant n'est encore constitué.

Les sections suivantes conservent le constat et le protocole de l’audit initial.

**Aucun rendement d'une nouvelle stratégie n'est publié : les nouveaux modèles et replays ne sont pas encore implémentés.** L'audit a reproduit la comptabilité historique, ce qui n'est pas un backtest de phase 6.

| Jeu | Disponible | Fidélité possible / lacune |
|---|---|---|
| Phase 1 | ledger, ordres/fills, décisions, marchés, sessions, snapshots | opérations réalisées auditables ; carnet complet à chaque nouvel instant hypothétique non garanti |
| Phase 2 | 22 écritures, 6 achats, snapshots et preuves de règlement | rejouer les six fills et l'inactivité mesurée ; pas inventer les paris des huit comptes inactifs |
| Phase 3 | 90 positions, 177 écritures, dossiers et votes | 33 achats sous 1 % reproduits ; corpus fournisseur partiellement absent de cet export ; 4 règlements inconnus à son cutoff |
| Phase 4 | 21 tables gzip avec manifeste | fraîcheur/votes/calibration auditables ; nouvelles features sportives non disponibles rétroactivement |
| Phase 5 | SQLite, 25 tables gzip exportées, 65 carnets d'achat archivés | finance et probabilités d'origine auditables ; un modèle quant absent ne peut pas être reconstruit comme s'il avait existé |

## Protocole à implémenter

Itérer par `available_at`, puis ordre déterministe d'identifiant. Faire passer observations et labels dans deux interfaces séparées. Toute donnée ou résolution disponible après cutoff est inaccessible au moteur de décision. Labels utilisables pour apprentissage uniquement après disponibilité effective. Pas d'appel fournisseur actuel dans le replay.

Chaque ordre indique le hash du carnet observé, son âge, ses frais et ses quantités déjà consommées dans ce portefeuille. Carnet absent => NO_ARCHIVED_BOOK, pas de profit inventé. Les six portefeuilles sont des expériences parallèles ; chacun peut simuler le même carnet, sans prétendre une exécution réelle collective de six ordres.

Comparaisons requises : ancien comportement enregistré, QUANT, LLM, HYBRID, BASELINE et CASH ; ablations conseil/calibration/risque/LLM. Même événement, frame et horizon ; comparer aussi à budget/exposition appariés, signaler les exclusions. Pas d'extrapolation des 16 refus gagnants en politique « accepter tous les refus ».

TRAIN/VALIDATION/TEST sont disjoints par événement, ordonnés et purgés du chevauchement de labels. Les phases 1–5, consultées pour concevoir les corrections, sont explicitement DEV. Constituer un manifeste TEST réservé ou utiliser de nouveaux événements prospectifs. Bootstrap par événement ou bloc temporel, seed et nombre de tirages consignés ; aucune valeur p ou confiance arbitraire.

Critères : précision reproduite, Brier et log loss face au marché sur cohorte identique, intervalle de différence, rendement après frais, exposition, pire scénario et qualité des données. Tant que ces résultats manquent, tous les candidats restent RESEARCH/SHADOW.
