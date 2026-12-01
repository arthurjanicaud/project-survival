# Phase 6 — coûts : référence et protocole de mesure

## Mise à jour du développement — 1 décembre 2026

Le propriétaire confirme le 1 décembre un plafond de 300 EUR, exclusivement sur ses crédits Azure existants, pour les tests avant compétition. Sa confirmation de disponibilité est conservée ; le portail de facturation demande une connexion et n'a pas été vérifié. Le budget de la semaine officielle reste distinct. Deux essais API sur faits artificiels ont retourné des usages réels : avant correction, 16 appels, 20764 tokens entrée + 3182 sortie ; après suppression des échanges sans fait nouveau, 6 appels, 3915 entrée + 1091 sortie. Réduction totale sur CE cas artificiel : 79,10 %, avec même absence de prévision, dossier reporté et aucun achat. Ce résultat ne démontre pas -70 % sur des dossiers historiques réels comparables ni une performance prédictive conservée. Facture Azure inconnue ; usages retournés distincts des estimations. Les portefeuilles de validation Azure restent non crédités.

Les sections suivantes conservent le constat et le protocole de l’audit initial.

Référence phase 5, fonds officiel seulement : 3 543 appels mesurés ; 22 797 362 tokens entrée et 1 737 769 sortie ; 3 appels UNKNOWN. Estimation enregistrée 65,44–147,89 EUR, **pas une facture ni un plafond garanti**. Aucun montant facturé n'a été fourni pour cette phase. Le coût de phase 4 communiqué (11,60 EUR) différait fortement des estimations 30,07–67,45 EUR : conserver cette alerte méthodologique.

La phase 5 contient 155 dossiers de conseil, 147 marchés proposés et bien davantage de prévisions et paquets : ne pas diviser tous les tokens par 65 paris pour prétendre mesurer un coût comparable par dossier. Les lignes `:result` sont des caches internes et sont exclues des appels facturables du registre.

## Mesurer la cible de -70 %

Constituer un ensemble de dossiers appariés : domaine, nombre de faits, contexte, votes et fonction utile comparables. Mesurer ancien et nouveau chemins sur mêmes entrées, sans finance. Coûts des retries et appels échoués inclus ; distinguer tokens estimés hors réseau et usages réellement retournés. Succès si `(tokens nouveaux / tokens référence) <= 0,30` tout en conservant les faits essentiels et sans dégradation de l'évaluation prédéfinie. L'objectif n'est pas encore atteint ni mesuré.

Supprimer les calculs LLM pour taux, risques, règlement, scores et filtre de données. Donner aux rôles des paquets structurés ciblés, réutiliser les faits et dossiers inchangés et ne refaire le débat que sur information matérielle. Les résumés ne doivent pas tronquer les champs numériques critiques. Mettre un budget d'outils distinct de la recherche de marchés.

## Budget à faire valider avant appels LIVE

Le cahier des charges requiert une nouvelle validation propriétaire. Les anciens plafonds supprimés ou historiques de 100 EUR/20 EUR par jour ne sont pas réactivés tacitement. Prévoir `weekly_eur`, `daily_eur`, mode de tarif, statut d'approbation et hash. Sans budget approuvé : diagnostics hors Azure et développement autorisés ; pas de lancement d'une semaine LLM financée par supposition.

À dépassement : suspendre seulement les nouveaux raisonnements payants ; QUANT déterministe, règlements, cash et alertes bornées continuent. Usage facturé confirmé/import portail, usage retourné, réservation et estimation doivent être quatre champs distincts. Aucune dépense Azure n'est soustraite au capital fictif.
