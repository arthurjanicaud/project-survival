# Phase 6 — sources et qualification

## Avancement du 2 décembre 2026

Les accès généraux répondent depuis GitHub ; les routes détaillées sportives doivent être vérifiées séparément. La première collecte complète a enregistré 72 refus HTTP 403 ESPN. Le circuit a été corrigé pour ne plus répéter ces requêtes refusées. Aucune hypothèse de blocage géographique n’est présentée comme une cause établie et aucun contournement n’est mis en place. Le choix des marchés favorise les événements encore non explorés, leur diversité et la couverture documentaire ; il ne reprend plus systématiquement les deux premiers marchés du catalogue.

## Mise à jour du développement — 1 décembre 2026

`schema.ts`, `data.ts`, `identity.ts`, `providers.ts` et `collector.ts` existent. Les récupérations récentes ne réécrivent pas la première disponibilité d'une version de résultat ; les datasets complets sont conservés par hash. Les identités ESPN football/basketball exigent une rencontre unique, des alias officiels exacts et un horaire à 15 minutes près ; pas de rapprochement flou. Les autres connecteurs restent partiels pour les features historiques ; aucun 50 % de remplacement. L'essai local du collecteur échoue sur Polymarket et enregistre INCOMPLETE_PROVIDER_CYCLE ; les cinq files n'ont pas abouti. Cela ne démontre ni un blocage géographique ni une disponibilité depuis GitHub.

Les sections suivantes conservent le constat et le protocole de l’audit initial.

Sondes réellement exécutées le 1 décembre : voir `output/phase6-audit/verification.json`. Aucun LLM appelé pour ces sondes. Un HTTP 200 ne valide ni le contenu ni un modèle.

| Fournisseur | Sonde locale | Usage constaté | Limite avant qualification MAIN |
|---|---|---|---|
| Gamma Polymarket | ConnectError | catalogue, détails | accès local non établi aujourd'hui ; diagnostic séparé sur runner de recherche, sans START ni contournement |
| NOAA AWC | 200 | METAR EGLC | couverture de la journée, station officielle et règles du contrat à contrôler |
| Open-Meteo | 200 | prévision maillée quotidienne | ne prouve pas l'archive de prévisions publiées ni les erreurs stationnelles |
| ESPN NBA | 200 | calendrier/statistiques collectives | couverture, historiques datés, absences et droits d'usage à vérifier |
| ESPN football | 200 | scoreboard ligue anglaise | pas un jeu xG complet ni une distribution de scores validée |
| ESPN tennis ATP | 200 | rencontres/profils | ne couvre pas automatiquement ITF/WTA/Challenger ; profils lacunaires interdits comme modèle |
| BLAST Dota | 200 | événements et historiques publics ciblés | format, identités, roster/version du jeu et calendrier doivent correspondre au marché |
| OpenDota | 200 | matchs professionnels | accessible à cet instant, malgré panne passée ; n'implique pas historique complet ni stabilité |
| Frankfurter | 200 | taux de référence | figer une seule fois au START, sans attribuer des variations FX au pari |

Les sondes de l'audit ne valident pas encore de carnet CLOB frais : Gamma n'a pas permis de sélectionner une nouvelle identité dans ce test. Les carnets historiques sont disponibles dans les archives, pas substituables à une cotation actuelle.

## Contrat commun à implémenter

Observation : source_id, URL, published_at nullable, available_at prouvé, fetched_at UTC, event_at, entity_ids exacts, version/hash, numeric_payload, quality, coverage, validation_status, licence_reference. Date inconnue reste inconnue ; récupération récente ne rafraîchit pas une statistique ancienne. La version antérieure reste conservée après correction fournisseur.

États : VALIDATED, PARTIAL, INSUFFICIENT, STALE, CONTRADICTORY, UNAVAILABLE. La qualification distingue « fait authentique » et « données suffisantes pour ce modèle ». Une recherche ciblée est bornée en nombre de tentatives et temps ; après échec, OBSERVATION_ONLY avec motif précis. Aucun 50 % par défaut.

## Conditions et documentation consultées

Le [SDK Python unifié officiel](https://github.com/Polymarket/py-sdk) et le [guide de migration](https://docs.polymarket.com/migrate/clob-sdk-to-unified-sdk) restent les références ; Python est actuellement épinglé à polymarket-client 0.13.0. Le moteur TS utilise aussi des endpoints publics directs : son audit de contrats doit précéder tout remplacement.

[Frais Polymarket](https://docs.polymarket.com/trading/fees) et [carnets](https://docs.polymarket.com/market-data/prices-order-books) : lire les paramètres du marché ; ne pas appliquer un taux unique rétrospectivement.

[Open-Meteo, conditions](https://open-meteo.com/en/terms) : l'offre gratuite est destinée au non-commercial, avec limites annoncées de moins de 10 000 appels/jour, 5 000/heure et 600/minute, et attribution. Vérifier l'éligibilité du projet ; ne pas déclarer un accès commercial gratuit. Les conditions et quotas documentés d'ESPN/BLAST et les droits des futurs historiques sportifs ne sont pas établis dans cet audit : ils restent à qualifier avant intégration comme dépendance de validation. Aucun fournisseur payant n'est ajouté.

Chaque nouveau connecteur doit conserver une fixture brute datée et un test d'identité négatif. Un historique reconstitué aujourd'hui ne constitue pas une archive des données disponibles autrefois.
