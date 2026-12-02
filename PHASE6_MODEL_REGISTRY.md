# Phase 6 â€” registre initial des mÃ©thodes candidates

## Registre et preuves — 2 décembre

Le constructeur de preuves utilise maintenant les prévisions immuables et les exécutions SHADOW_QUANT réellement archivées. Il calcule les scores via Python, fige les fenêtres avant TEST et lie le certificat exact au rapport vérifié. Les refus restent explicites en cas d’échantillon insuffisant, carnet manquant, résultat attendu, absence d’avantage statistique ou nombre d’exécutions nettes insuffisant. Les rapports et protocoles sont immuables. Cela ne signifie pas qu’un candidat réel est déjà APPROVED. La calibration reste diagnostique tant que son propre chemin d’exécution n’est pas validé.

## Mise Ã  jour du dÃ©veloppement â€” 1 dÃ©cembre 2026

Le registre persistant, les transitions autorisÃ©es, la prÃ©inscription et les contrÃ´les de certificat sont implÃ©mentÃ©s dans registry.ts. Une mÃ©thode en quarantaine ne revient pas Ã  APPROVED par un nouveau prompt. Les candidats sont calculÃ©s dans quant/models.py : Elo par compÃ©tition et surface, Poisson 90 minutes, distribution empirique de rÃ©sidus stationnels, Elo esport filtrÃ© par roster/BO/patch. Absence d'historique comparable = null. Ni Dixon-Coles/xG, ni blessures, ni paramÃ¨tres domicile ne sont inventÃ©s. Calibration logistique et poids hybrides sont appris hors TEST ; aucune validation indÃ©pendante rÃ©elle ni mÃ©thode APPROVED n'existe encore. L'import vÃ©rifiÃ© des artefacts et le choix du champion MAIN restent Ã  finaliser.

Les sections suivantes conservent le constat et le protocole de lâ€™audit initial.

**Aucune mÃ©thode APPROVED pour MAIN.** Ce registre initial ne remplace pas encore un registre persistant avec certificats. Les 0 lignes `r4_models` des phases 4/5 et les mauvais scores historiques interdisent de prÃ©senter les fonctions existantes comme des modÃ¨les validÃ©s.

| ID candidat | Domaine | MÃ©thode et donnÃ©es minimales | Statut initial |
|---|---|---|---|
| basketball-elo-v1 | basketball | rÃ©sultats datÃ©s, adversaires, domicile, repos ; enrichissement ratings/absences seulement si vÃ©rifiÃ© | RESEARCH |
| tennis-surface-elo-v1 | tennis | identitÃ©s/circuits, surface, adversaires et rÃ©sultats datÃ©s ; abandons/forfaits sÃ©parÃ©s | RESEARCH |
| football-poisson-v1 | football | buts, domicile et forces adversaires, 90 minutes ; Dixon-Coles challenger sÃ©parÃ© | RESEARCH |
| weather-station-residual-v1 | mÃ©tÃ©o | anciennes prÃ©visions rÃ©ellement Ã©mises, observations stationnelles, horizon et rÃ¨gles locales exactes | RESEARCH |
| esport-series-elo-v1 | esport | rencontres comparables, Ã©quipe/roster/patch, BO et pÃ©rimÃ¨tre sÃ©rie/carte | RESEARCH |
| llm-independent-v1 | cinq domaines | faits suffisants, rÃ©ponse indÃ©pendante, null acceptÃ© ; jamais la probabilitÃ© officielle MAIN | SHADOW prÃ©vu, non lancÃ© |
| hybrid-regularized-v1 | cinq domaines | poids appris sur VALIDATION, features quant/LLM/marchÃ© disponibles au mÃªme instant | RESEARCH |
| market-reference-v1 | cinq domaines | rÃ©fÃ©rence bid/ask au mÃªme frame, aucune exÃ©cution au mid | BASELINE prÃ©vue |

Chaque ligne persistante portera : version/code/data hashes, dates TRAIN/VALIDATION/TEST, Ã©vÃ©nement indÃ©pendant, nombre et horizon, Brier/log loss, diffÃ©rence au marchÃ© et incertitude bootstrap, rÃ©sultats aprÃ¨s coÃ»ts, expositions, historique des changements et certificat signÃ© par la procÃ©dure de validation. SchÃ©ma strict ; les champs manquants empÃªchent APPROVED.

Transitions proposÃ©es : RESEARCH â†’ SHADOW â†’ VALIDATING â†’ APPROVED ; dÃ©gradation â†’ DEGRADED/QUARANTINED ; dÃ©sactivation terminale DISABLED. La promotion exige un test temporel rÃ©servÃ© et le seuil prÃ©enregistrÃ©. Un LLM ne peut pas Ã©crire le statut. Le champion reste figÃ© pendant LIVE ; un challenger peut apprendre sans changer sa probabilitÃ©. Les cinq phases historiques sont du dÃ©veloppement, pas une validation finale indÃ©pendante aprÃ¨s optimisation.

Tester la rÃ©gularisation `p_market + w*(p_model-p_market)` avec w appris, jamais tirÃ© de la confiance verbale. Pas d'edge dÃ©montrÃ© => aucune promotion MAIN ; la recherche reste active. Les modÃ¨les proposÃ©s ne constituent pas encore une preuve de rentabilitÃ©.

CritÃ¨re candidat d'approbation Ã  prÃ©enregistrer : borne basse de l'intervalle bootstrap Ã  95 % de l'amÃ©lioration de Brier face au marchÃ© strictement positive sur TEST rÃ©servÃ©, log loss sans dÃ©gradation au-delÃ  d'une tolÃ©rance prÃ©enregistrÃ©e, rendement simulÃ© net positif sans violation de risque. DÃ©terminer le nombre minimal d'Ã©vÃ©nements par une analyse de puissance et d'effectif effectif avant de consulter TEST ; ne pas choisir ce nombre pour faire passer un modÃ¨le. Ces critÃ¨res restent Ã  Ã©valuer et Ã  figer ; aucun certificat actuel ne les satisfait. Les 95 % concernent ici un intervalle statistique sous hypothÃ¨ses documentÃ©es, pas la fiabilitÃ© technique ni une probabilitÃ© de profit futur.
