# Phase 6 — registre initial des méthodes candidates

## Mise à jour du développement — 1 décembre 2026

Le registre persistant, les transitions autorisées, la préinscription et les contrôles de certificat sont implémentés dans registry.ts. Une méthode en quarantaine ne revient pas à APPROVED par un nouveau prompt. Les candidats sont calculés dans quant/models.py : Elo par compétition et surface, Poisson 90 minutes, distribution empirique de résidus stationnels, Elo esport filtré par roster/BO/patch. Absence d'historique comparable = null. Ni Dixon-Coles/xG, ni blessures, ni paramètres domicile ne sont inventés. Calibration logistique et poids hybrides sont appris hors TEST ; aucune validation indépendante réelle ni méthode APPROVED n'existe encore. L'import vérifié des artefacts et le choix du champion MAIN restent à finaliser.

Les sections suivantes conservent le constat et le protocole de l’audit initial.

**Aucune méthode APPROVED pour MAIN.** Ce registre initial ne remplace pas encore un registre persistant avec certificats. Les 0 lignes `r4_models` des phases 4/5 et les mauvais scores historiques interdisent de présenter les fonctions existantes comme des modèles validés.

| ID candidat | Domaine | Méthode et données minimales | Statut initial |
|---|---|---|---|
| basketball-elo-v1 | basketball | résultats datés, adversaires, domicile, repos ; enrichissement ratings/absences seulement si vérifié | RESEARCH |
| tennis-surface-elo-v1 | tennis | identités/circuits, surface, adversaires et résultats datés ; abandons/forfaits séparés | RESEARCH |
| football-poisson-v1 | football | buts, domicile et forces adversaires, 90 minutes ; Dixon-Coles challenger séparé | RESEARCH |
| weather-station-residual-v1 | météo | anciennes prévisions réellement émises, observations stationnelles, horizon et règles locales exactes | RESEARCH |
| esport-series-elo-v1 | esport | rencontres comparables, équipe/roster/patch, BO et périmètre série/carte | RESEARCH |
| llm-independent-v1 | cinq domaines | faits suffisants, réponse indépendante, null accepté ; jamais la probabilité officielle MAIN | SHADOW prévu, non lancé |
| hybrid-regularized-v1 | cinq domaines | poids appris sur VALIDATION, features quant/LLM/marché disponibles au même instant | RESEARCH |
| market-reference-v1 | cinq domaines | référence bid/ask au même frame, aucune exécution au mid | BASELINE prévue |

Chaque ligne persistante portera : version/code/data hashes, dates TRAIN/VALIDATION/TEST, événement indépendant, nombre et horizon, Brier/log loss, différence au marché et incertitude bootstrap, résultats après coûts, expositions, historique des changements et certificat signé par la procédure de validation. Schéma strict ; les champs manquants empêchent APPROVED.

Transitions proposées : RESEARCH → SHADOW → VALIDATING → APPROVED ; dégradation → DEGRADED/QUARANTINED ; désactivation terminale DISABLED. La promotion exige un test temporel réservé et le seuil préenregistré. Un LLM ne peut pas écrire le statut. Le champion reste figé pendant LIVE ; un challenger peut apprendre sans changer sa probabilité. Les cinq phases historiques sont du développement, pas une validation finale indépendante après optimisation.

Tester la régularisation `p_market + w*(p_model-p_market)` avec w appris, jamais tiré de la confiance verbale. Pas d'edge démontré => aucune promotion MAIN ; la recherche reste active. Les modèles proposés ne constituent pas encore une preuve de rentabilité.

Critère candidat d'approbation à préenregistrer : borne basse de l'intervalle bootstrap à 95 % de l'amélioration de Brier face au marché strictement positive sur TEST réservé, log loss sans dégradation au-delà d'une tolérance préenregistrée, rendement simulé net positif sans violation de risque. Déterminer le nombre minimal d'événements par une analyse de puissance et d'effectif effectif avant de consulter TEST ; ne pas choisir ce nombre pour faire passer un modèle. Ces critères restent à évaluer et à figer ; aucun certificat actuel ne les satisfait. Les 95 % concernent ici un intervalle statistique sous hypothèses documentées, pas la fiabilité technique ni une probabilité de profit futur.
