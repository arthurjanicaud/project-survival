# Phase 6 — politique candidate de risque MAIN

## Mise à jour du développement — 1 décembre 2026

`risk.ts` et le contrôle atomique de `repository.buy` appliquent le budget candidat : capital 1000, perte hebdomadaire maximale 100, quotidienne 25, par méthode 35, expositions domaine 40, événement 20, source 40, version modèle 35, turnover 200 EUR. Ces montants sont des candidats non optimisés sur TEST. Frais, engagements et pertes réalisées sont inclus ; le pire solde est le cash moins réservations, rapproché de initial + réalisé - coût ouvert - réservations. Les tests font varier 500 scénarios et refusent les données monétaires non finies. Le code de réservation existe dans le schéma et le calcul mais le protocole de réservation/reprise multi-étapes reste à raccorder ; aucune covariance estimée n'est revendiquée à la place des proxies événement/source/modèle/domaine.

Les sections suivantes conservent le constat et le protocole de l’audit initial.

Statut : proposition non activée, paramètres à tester puis figer avant START. Capital 1 000 EUR ; perte totale candidate maximale 100 EUR. Aucun levier, martingale, rattrapage, mise obligatoire ou apport des shadows.

## Invariant financier

En unités de cotation au taux START, définir C = capital initial ; R = résultat net déjà réalisé, frais inclus ; O = coût total des positions encore ouvertes ; Q = dépenses maximales réservées pour ordres en attente, frais inclus. Le pire capital après règlement est `W = C + R - O - Q` (payout minimal zéro pour ces titres longs). Une nouvelle réservation q est autorisée seulement si `W - q >= 0.90*C` et si le cash non réservé suffit. Ne pas soustraire une seconde fois les coûts ouverts déjà compris dans le cash : calculer aussi W = cash - Q pour le scénario de paiement zéro, et rapprocher les deux représentations.

Exemple : R=-30 EUR, O=50 EUR, Q=10 EUR => W=910 EUR. Un engagement supplémentaire de 15 EUR est rejeté malgré un cash disponible élevé. Un pari gagné ne crée pas un nouveau budget de perte hebdomadaire par effacement de l'historique.

## Paramètres candidats de travail

Perte journalière 25 EUR, perte hebdomadaire par méthode 35 EUR ; exposition ouverte domaine 40 EUR, événement 20 EUR, famille de sources 40 EUR, version de modèle 35 EUR. Ce sont des valeurs de scénario proposées, pas des valeurs optimales ni une politique approuvée. Tester également des variantes raisonnables sans choisir rétrospectivement le meilleur ROI sur les cinq phases.

Les fenêtres quotidiennes sont UTC, définies avant START. Pour le budget quotidien, partir du capital comptable de début de journée et compter pertes réalisées du jour + perte maximale des engagements reportés et nouveaux. Vérifier simultanément le plancher hebdomadaire : changer de jour ne le réinitialise pas. Renouvellement des mises : plafond hebdomadaire proposé de 200 EUR de débits bruts MAIN, distinct des pertes, à évaluer ; remboursements et gains ne le remettent pas à zéro.

Les limites par source, domaine et modèle se cumulent ; les positions de même rencontre et ses cartes partagent un groupe de corrélation. Les réservations sont créées dans la même transaction que le contrôle ; le montant exécuté remplace la réservation, le reliquat est libéré. Un ordre expiré n'est libéré qu'après traitement idempotent. Aucun vote ne modifie ces chiffres.

Les nouveaux modèles sont exclusivement en shadow. MAIN peut rester en cash pendant que recherche et shadows fonctionnent. Une suspension financière ne suspend jamais les règlements. Les politiques des shadows seront préenregistrées et identiques lorsque la comparaison le demande ; leurs capitaux ne financent aucun besoin MAIN.

Tests impératifs : perte réalisée + ouvert + réservé, rollover de journée, doubles réservations concurrentes, fonds insuffisants, frais proches du minimum, issue annulée 50/50, multiple domaines même source, baisse de cash après reprise, double fill et double règlement. L'invariant de 900 EUR porte sur les hypothèses du simulateur de titres longs sans dette ; ce n'est pas une garantie d'un compte de trading réel.
