# Phase 6 — décision de lancement

Date : 1 décembre 2026. **NO GO MAIN. NO START exécuté.** Les documents sont livrés ; la reconstruction applicative et ses validations restent à réaliser.

| Précondition | Preuve actuelle | Statut |
|---|---|---|
| Préservation des phases 1–5 | archives lues et rapprochées, hashes phases 4/5 contrôlés | OK audit |
| Finance historique | 10/10 comptes phases 1/2, fonds 3/4/5 réconciliés | OK audit, pas validation six nouveaux comptes |
| Six portefeuilles isolés | non implémentés | BLOQUANT |
| Risk Engine 10 % pire scénario | politique candidate seulement | BLOQUANT |
| Modèles/main registry | aucune méthode APPROVED | BLOQUANT |
| Test prédictif hors développement | non constitué | BLOQUANT |
| ReadError et sortie durable | constat établit le défaut, correctif/reproduction à faire | BLOQUANT |
| Campagne de pannes | tests existants réussis, nouvelle campagne manquante | BLOQUANT |
| Endurance 48–72 h, >=99 % | non commencée | BLOQUANT |
| Données et droits par domaine | HTTP partiellement vérifié, modèles/sources incomplets | BLOQUANT |
| Dashboard six fonds connecté | non implémenté | BLOQUANT |
| Budget Azure approuvé phase 6 | montant non validé | BLOQUANT |
| Autorisation explicite MAIN | aucune ; instruction actuelle interdit START | BLOQUANT |

## Procédure future

Geler code, règles de perte, définitions de comparaison, modèles, sources et critères de promotion. Produire des certificats horodatés référençant les hashes des données et des rapports de test. Présenter les preuves au propriétaire avant toute activation de MAIN ; la seule présence d'un fichier APPROVED ou d'un test vert ne suffit pas.

La commande START dédiée devra exiger l'identifiant de la nouvelle expérience, le certificat admissible et la confirmation explicite ; répéter START ne crédite pas de nouveau capital. End_at = started_at + 168 h ; marge de sélection des événements figée à six heures sauf protocole différent adopté avant START. Clôture calendaire et comptable séparées, aucun remboursement inventé.

Sans avantage prédictif suffisamment démontré : MAIN reste en cash/non activé, données et méthodes restent en recherche SHADOW selon une procédure séparée autorisée. Ni l'envie d'avoir des paris ni une endurance technique réussie ne permettent d'abaisser les seuils ou de choisir rétroactivement le meilleur shadow comme fonds officiel.

Les fichiers `PHASE6_BACKTEST_REPORT.md`, `PHASE6_RELIABILITY_REPORT.md` et `PHASE6_COST_REPORT.md` sont des états de preuves et des protocoles tant que les nouvelles mesures n'existent pas. Ne pas les présenter comme des expériences réussies.
