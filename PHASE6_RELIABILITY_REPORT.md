# Phase 6 — fiabilité : preuves et validations manquantes

## Avancement du 2 décembre 2026

La collecte complète GitHub a été exécutée dans le run 46733856043 : cinq domaines, dix dossiers, soixante états de décision, aucun portefeuille crédité et aucun appel Azure. Le refus UNSUPPORTED_CATEGORY a été corrigé en conservant la catégorie et le contexte du catalogue avant inspection. Les tests ajoutés vérifient la priorité des positions détenues sur les résultats hypothétiques, la stabilité de disponibilité après une nouvelle lecture du même règlement et le circuit sur HTTP 403. Les compteurs de cycles complets et de dossiers qualifiés sont désormais distincts.

## Mise à jour du développement — 1 décembre 2026

Correctifs Python/Node : reprise bornée uniquement des GET, 401 non rejoué, reçu CHECKPOINTED lié au runner et exigé pour succès, drain avant terminaison, fermeture des bases même en échec précoce. Socket réellement interrompue et processus réels testés. Campagne supplémentaire : 500 SIGKILL Node autour des écritures d'achat/règlement, relus indépendamment en Python sans incohérence. Sauvegarde/restauration chiffrée, intégrité, doublons et effet des notifications vérifiés. Cela ne remplace pas un test représentatif 48–72 h. Le script d'endurance créé mesure uniquement une recherche publique non financée ; il ne certifie pas la charge financière/LLM et n'a pas exécuté ces 48 heures.

Les sections suivantes conservent le constat et le protocole de l’audit initial.

## Mesures connues

Phase 5 : 2 601 workflows dans la fenêtre officielle, 1 232 succès, 1 352 échecs, 17 annulations (`output/phase5-report/github-runs.json`). Quatre journaux inspectés montrent ReadError local. Ce n'est pas une preuve que les 1 352 causes sont identiques. Les 24 511 tâches DONE sur 24 533 ne doivent pas devenir une disponibilité de 99,91 % : la couverture des créneaux de recherche est 893/972 = 91,87 %.

Le pilote reprend déjà 503 à l'arrêt, mais pas les resets de transport lorsque Node est encore vivant. Le `finally` termine alors le processus. Les checkpoints périodiques et la reprise ont préservé une comptabilité cohérente ; ils ne prouvent pas qu'aucun appel Azure n'ait été perdu ou refacturé. Le serveur a des nettoyages précoces incomplets et un travail synchrone de sauvegarde à profiler.

## Tests exécutés pendant cet audit

- `npm run check` dans council : réussi.
- `npm test` dans council : 149 réussis, aucun échec.
- `.venv\Scripts\python.exe -m pytest -q` : 156 réussis, 4 ignorés. Les intégrations non exécutées restent inconnues.
- `operations/phase6_audit.py --probe` : rapprochements historiques réussis ; 8 réponses HTTP 200 et 1 ConnectError local.

Ces tests sont la référence existante, pas les tests de validation phase 6. Aucun test d'endurance réel de 48–72 h ni nouvelle campagne de plusieurs centaines de pannes n'a été effectué dans cet audit.

## Campagne exigée

Créer au moins 500 cas identifiés et reproductibles, couvrant tous les scénarios du cahier des charges : crash Python/Node, coupure avant/après checkpoint, duplication, quota stockage, 401/429/500, Azure indisponible, résolution corrigée, interruption au règlement. Inclure des processus et sockets réels, pas uniquement des réponses mockées ; seeds, points de coupure et sorties attendues en annexe.

Invariants sur chaque cas : conservation du ledger, paiement unique, aucun dépassement du plancher, aucune perte de réservation ni position fantôme, aucune notification récursive, reprise bornée. Distinguer réponse Azure perdue potentiellement facturée de transaction financière exécutée deux fois : les garanties ne sont pas les mêmes.

Puis endurance réelle 48–72 h après gel du candidat, charge comparable à six portefeuilles, cinq domaines et conseils. >=99 % des créneaux attendus complets ; toutes les anomalies critiques résolues, restauration testée depuis stockage publié, coût et quotas observés. Les 500 scénarios ne remplacent pas cette durée réelle. Aucun raccourci de qualification n'est autorisé pour lancer MAIN à l'heure souhaitée.

Les [limites GitHub](https://docs.github.com/en/actions/reference/limits) doivent être surveillées. Gratuit ne signifie pas disponibilité garantie. Aucune nouvelle infrastructure payante ni secours Cloudflare n'est activé par ce rapport.
