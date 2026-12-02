# Phase 6 â€” fiabilitÃ© : preuves et validations manquantes

## Vérifications complémentaires du 2 décembre

Les trois workflows du commit 45784a9 sont réussis, dont la publication/restauration effective 46936702224. Nouvelle campagne de 500 SIGKILL réussie : output/phase6-faults/20261202T183159Z/report.json. Le marqueur synchrone confirme que chaque arrêt a atteint son point d’injection ; une erreur ordinaire ne compte plus comme une panne injectée. La nouvelle campagne cloud RESEARCH de 48 heures doit mesurer les créneaux manqués, les usages Azure et la charge réellement obtenue ; sa seule préparation n’est pas un succès d’endurance.

## Avancement du 2 dÃ©cembre 2026

La collecte complÃ¨te GitHub a Ã©tÃ© exÃ©cutÃ©e dans le run 46733856043 : cinq domaines, dix dossiers, soixante Ã©tats de dÃ©cision, aucun portefeuille crÃ©ditÃ© et aucun appel Azure. Le refus UNSUPPORTED_CATEGORY a Ã©tÃ© corrigÃ© en conservant la catÃ©gorie et le contexte du catalogue avant inspection. Les tests ajoutÃ©s vÃ©rifient la prioritÃ© des positions dÃ©tenues sur les rÃ©sultats hypothÃ©tiques, la stabilitÃ© de disponibilitÃ© aprÃ¨s une nouvelle lecture du mÃªme rÃ¨glement et le circuit sur HTTP 403. Les compteurs de cycles complets et de dossiers qualifiÃ©s sont dÃ©sormais distincts.

## Mise Ã  jour du dÃ©veloppement â€” 1 dÃ©cembre 2026

Correctifs Python/Node : reprise bornÃ©e uniquement des GET, 401 non rejouÃ©, reÃ§u CHECKPOINTED liÃ© au runner et exigÃ© pour succÃ¨s, drain avant terminaison, fermeture des bases mÃªme en Ã©chec prÃ©coce. Socket rÃ©ellement interrompue et processus rÃ©els testÃ©s. Campagne supplÃ©mentaire : 500 SIGKILL Node autour des Ã©critures d'achat/rÃ¨glement, relus indÃ©pendamment en Python sans incohÃ©rence. Sauvegarde/restauration chiffrÃ©e, intÃ©gritÃ©, doublons et effet des notifications vÃ©rifiÃ©s. Cela ne remplace pas un test reprÃ©sentatif 48â€“72 h. Le script d'endurance crÃ©Ã© mesure uniquement une recherche publique non financÃ©e ; il ne certifie pas la charge financiÃ¨re/LLM et n'a pas exÃ©cutÃ© ces 48 heures.

Les sections suivantes conservent le constat et le protocole de lâ€™audit initial.

## Mesures connues

Phase 5 : 2 601 workflows dans la fenÃªtre officielle, 1 232 succÃ¨s, 1 352 Ã©checs, 17 annulations (`output/phase5-report/github-runs.json`). Quatre journaux inspectÃ©s montrent ReadError local. Ce n'est pas une preuve que les 1 352 causes sont identiques. Les 24 511 tÃ¢ches DONE sur 24 533 ne doivent pas devenir une disponibilitÃ© de 99,91 % : la couverture des crÃ©neaux de recherche est 893/972 = 91,87 %.

Le pilote reprend dÃ©jÃ  503 Ã  l'arrÃªt, mais pas les resets de transport lorsque Node est encore vivant. Le `finally` termine alors le processus. Les checkpoints pÃ©riodiques et la reprise ont prÃ©servÃ© une comptabilitÃ© cohÃ©rente ; ils ne prouvent pas qu'aucun appel Azure n'ait Ã©tÃ© perdu ou refacturÃ©. Le serveur a des nettoyages prÃ©coces incomplets et un travail synchrone de sauvegarde Ã  profiler.

## Tests exÃ©cutÃ©s pendant cet audit

- `npm run check` dans council : rÃ©ussi.
- `npm test` dans council : 149 rÃ©ussis, aucun Ã©chec.
- `.venv\Scripts\python.exe -m pytest -q` : 156 rÃ©ussis, 4 ignorÃ©s. Les intÃ©grations non exÃ©cutÃ©es restent inconnues.
- `operations/phase6_audit.py --probe` : rapprochements historiques rÃ©ussis ; 8 rÃ©ponses HTTP 200 et 1 ConnectError local.

Ces tests sont la rÃ©fÃ©rence existante, pas les tests de validation phase 6. Aucun test d'endurance rÃ©el de 48â€“72 h ni nouvelle campagne de plusieurs centaines de pannes n'a Ã©tÃ© effectuÃ© dans cet audit.

## Campagne exigÃ©e

CrÃ©er au moins 500 cas identifiÃ©s et reproductibles, couvrant tous les scÃ©narios du cahier des charges : crash Python/Node, coupure avant/aprÃ¨s checkpoint, duplication, quota stockage, 401/429/500, Azure indisponible, rÃ©solution corrigÃ©e, interruption au rÃ¨glement. Inclure des processus et sockets rÃ©els, pas uniquement des rÃ©ponses mockÃ©es ; seeds, points de coupure et sorties attendues en annexe.

Invariants sur chaque cas : conservation du ledger, paiement unique, aucun dÃ©passement du plancher, aucune perte de rÃ©servation ni position fantÃ´me, aucune notification rÃ©cursive, reprise bornÃ©e. Distinguer rÃ©ponse Azure perdue potentiellement facturÃ©e de transaction financiÃ¨re exÃ©cutÃ©e deux fois : les garanties ne sont pas les mÃªmes.

Puis endurance rÃ©elle 48â€“72 h aprÃ¨s gel du candidat, charge comparable Ã  six portefeuilles, cinq domaines et conseils. >=99 % des crÃ©neaux attendus complets ; toutes les anomalies critiques rÃ©solues, restauration testÃ©e depuis stockage publiÃ©, coÃ»t et quotas observÃ©s. Les 500 scÃ©narios ne remplacent pas cette durÃ©e rÃ©elle. Aucun raccourci de qualification n'est autorisÃ© pour lancer MAIN Ã  l'heure souhaitÃ©e.

Les [limites GitHub](https://docs.github.com/en/actions/reference/limits) doivent Ãªtre surveillÃ©es. Gratuit ne signifie pas disponibilitÃ© garantie. Aucune nouvelle infrastructure payante ni secours Cloudflare n'est activÃ© par ce rapport.
