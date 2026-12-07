# Phase 6 — état réel de préparation

## Incident et corrections du 7 décembre 2026

Le test historique reste NON VALIDÉ : dernier état du 4 décembre à 18:49:55 UTC, 164 créneaux complets sur 287 alors évaluables, 123 échecs. Deux paris SHADOW_QUANT perdants, environ -20 EUR ; aucun capital MAIN engagé. Les pertes, décisions et échecs ne sont ni remis à zéro ni réécrits.

Défauts corrigés : la recherche de nouveaux marchés continuait après end_at moins la marge de six heures, envoyant notamment à Gamma une fenêtre temporelle inversée pour la météo ; une file de tâches en échec pouvait accaparer un cycle au détriment des autres domaines ; le dernier runner pouvait passer juste avant end_at et le relais s'arrêter sans publier FINISHED. La reprise reconnaît désormais un RUNNING non clôturé même après l'échéance. Une clôture n'invente aucun règlement et ne lance pas MAIN.

Ces corrections n'annulent pas l'échec du test et ne valident pas les modèles. Le lancement officiel reste non effectué.

État du 2 décembre 2026 : **NO GO MAIN**. Aucun START officiel n’a été exécuté. Le code de recherche, les six comptes, le moteur financier, les agents Azure, le conseil et le dashboard sont reliés. Une méthode implémentée n’est pas une méthode approuvée.

## Vérifié

- Trois workflows du commit `45784a9` réussis : Checks (46936701688), reconstruction (46936701725) et collecte/publication/restauration cloud (46936702224). Les modifications postérieures nécessitent leurs propres vérifications.
- Collecte des cinq domaines depuis GitHub, état durable isolé des anciennes phases, sauvegarde AES-GCM et restauration des octets réellement téléversés.
- Comptes et journal indépendants, montants Decimal, exécution contre les asks, frais propres au marché, règlement unique et rapprochement comptable.
- Amendements revotés avec nouvelle empreinte ; arbitrage séparé ; aucune modification d’une probabilité par un vote.
- Relecture du carnet après raisonnement ; conservation du prix limite voté ; aucune exécution antidatée après le débat.
- 500 interruptions Node supplémentaires le 2 décembre, avec preuve que chaque point d’injection a effectivement été atteint : `output/phase6-faults/20261202T183159Z/report.json`, 500/500 cohérents.
- Enveloppe pré-compétition : 300 EUR de crédits existants autorisés ; sous-enveloppe du test cloud : 30 EUR au total, 15 EUR/jour. Semaine officielle autorisée séparément : 100 EUR au total, 20 EUR/jour.

## Validation préparatoire autonome

`phase6-campaign.yml` prépare explicitement une campagne RESEARCH de 48 heures, jamais les sept jours officiels. Cinq comparateurs sont crédités de 1 000 EUR fictifs chacun ; MAIN reste vide et ne peut pas investir en RESEARCH. Les positions des comparateurs utilisent des prix réels et restent fictives. Les décisions manquantes ne sont pas remplacées par une activité artificielle.

Le relais et le cron GitHub utilisent le même verrou. Chaque runner restaure la base, attend un créneau réel, collecte, évalue, simule les ordres admissibles, publie, restaure le nouveau fichier et relaie si la campagne continue. Les créneaux manqués restent dans le dénominateur. Les règlements encore en attente continuent à être recherchés après la période, sans inventer un remboursement.

Le rapport indique explicitement que la seule durée ne certifie pas une charge financière représentative. Il faut examiner les appels Azure, conseils, prévisions et exécutions réellement obtenus. Aucun résultat de 48 heures n’est déclaré acquis à l’avance.

## Ce qui empêche encore un départ officiel

1. Aucune méthode n’a encore un certificat TEST indépendant admissible. Les cinq anciennes phases restent du développement ; elles ne sont pas recyclées en TEST.
2. Il faut des prévisions datées, leurs règlements officiels, une comparaison au marché sur les mêmes événements, l’incertitude statistique et des exécutions nettes vérifiables. L’insuffisance doit rester un refus, même après 48 heures.
3. Les sources météo, tennis et esport restent actives en recherche mais ne produisent pas toutes les caractéristiques nécessaires aux nouveaux modèles. Elles peuvent rester exclues de MAIN.
4. Le test réel de 48–72 heures à charge représentative et au moins 99 % de créneaux complets n’est pas terminé. Des tests unitaires ou 500 crashes ne le remplacent pas.
5. L’activation opérationnelle de MAIN et son certificat final ne doivent être finalisés qu’après ces preuves et leur présentation au propriétaire. La CLI de développement ne possède pas START.

## Contrat de promotion

La préinscription réserve les fenêtres TRAIN/VALIDATION/TEST et les seuils avant TEST ; elle ne peut pas être antidatée en recherche réelle. `predictive-proof` construit les scores depuis les prévisions immuables, y compris sans mise, et les exécutions réelles SHADOW_QUANT. Un événement n’est pas remplacé par sa meilleure prévision tardive. Les résultats manquants, annulations et carnets absents sont séparés.

Une preuve porte l’empreinte du jeu, du code et du certificat exact. `approve-proof` ne promeut que les rapports admissibles. La calibration diagnostique ne remplace pas le modèle réellement exécuté dans le certificat. Les preuves et protocoles sont immuables. Le vote, le désir d’activité et un fichier APPROVED ne suffisent jamais.

Le START officiel devra figer les champions, règles, référence FX, budget et code, créditer une seule fois les six comptes, et enregistrer end_at = started_at + 168 heures. La clôture calendaire bloque les nouveaux paris ; la clôture comptable attend les paiements officiels.
