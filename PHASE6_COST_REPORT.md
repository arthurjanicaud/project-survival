# Phase 6 â€” coÃ»ts : rÃ©fÃ©rence et protocole de mesure

## Budgets confirmés le 2 décembre

Semaine officielle : 100 EUR de crédits existants au total, 20 EUR/jour, confirmé par le propriétaire. Validation cloud : 30 EUR au total, 15 EUR/jour, sous-enveloppe des 300 EUR déjà autorisés pour les tests. Les 22 appels Azure antérieurs représentent 0,19798944 EUR estimés/réservés avec les tarifs prudents, et non une facture. Aucun coût de compétition n’est encore constaté. Le budget des tests ne peut pas être réutilisé comme autorisation LIVE.

## Mise Ã  jour du dÃ©veloppement â€” 1 dÃ©cembre 2026

Le propriÃ©taire confirme le 1 dÃ©cembre un plafond de 300 EUR, exclusivement sur ses crÃ©dits Azure existants, pour les tests avant compÃ©tition. Sa confirmation de disponibilitÃ© est conservÃ©e ; le portail de facturation demande une connexion et n'a pas Ã©tÃ© vÃ©rifiÃ©. Le budget de la semaine officielle reste distinct. Deux essais API sur faits artificiels ont retournÃ© des usages rÃ©els : avant correction, 16 appels, 20764 tokens entrÃ©e + 3182 sortie ; aprÃ¨s suppression des Ã©changes sans fait nouveau, 6 appels, 3915 entrÃ©e + 1091 sortie. RÃ©duction totale sur CE cas artificiel : 79,10 %, avec mÃªme absence de prÃ©vision, dossier reportÃ© et aucun achat. Ce rÃ©sultat ne dÃ©montre pas -70 % sur des dossiers historiques rÃ©els comparables ni une performance prÃ©dictive conservÃ©e. Facture Azure inconnue ; usages retournÃ©s distincts des estimations. Les portefeuilles de validation Azure restent non crÃ©ditÃ©s.

Les sections suivantes conservent le constat et le protocole de lâ€™audit initial.

RÃ©fÃ©rence phase 5, fonds officiel seulement : 3 543 appels mesurÃ©s ; 22 797 362 tokens entrÃ©e et 1 737 769 sortie ; 3 appels UNKNOWN. Estimation enregistrÃ©e 65,44â€“147,89 EUR, **pas une facture ni un plafond garanti**. Aucun montant facturÃ© n'a Ã©tÃ© fourni pour cette phase. Le coÃ»t de phase 4 communiquÃ© (11,60 EUR) diffÃ©rait fortement des estimations 30,07â€“67,45 EUR : conserver cette alerte mÃ©thodologique.

La phase 5 contient 155 dossiers de conseil, 147 marchÃ©s proposÃ©s et bien davantage de prÃ©visions et paquets : ne pas diviser tous les tokens par 65 paris pour prÃ©tendre mesurer un coÃ»t comparable par dossier. Les lignes `:result` sont des caches internes et sont exclues des appels facturables du registre.

## Mesurer la cible de -70 %

Constituer un ensemble de dossiers appariÃ©s : domaine, nombre de faits, contexte, votes et fonction utile comparables. Mesurer ancien et nouveau chemins sur mÃªmes entrÃ©es, sans finance. CoÃ»ts des retries et appels Ã©chouÃ©s inclus ; distinguer tokens estimÃ©s hors rÃ©seau et usages rÃ©ellement retournÃ©s. SuccÃ¨s si `(tokens nouveaux / tokens rÃ©fÃ©rence) <= 0,30` tout en conservant les faits essentiels et sans dÃ©gradation de l'Ã©valuation prÃ©dÃ©finie. L'objectif n'est pas encore atteint ni mesurÃ©.

Supprimer les calculs LLM pour taux, risques, rÃ¨glement, scores et filtre de donnÃ©es. Donner aux rÃ´les des paquets structurÃ©s ciblÃ©s, rÃ©utiliser les faits et dossiers inchangÃ©s et ne refaire le dÃ©bat que sur information matÃ©rielle. Les rÃ©sumÃ©s ne doivent pas tronquer les champs numÃ©riques critiques. Mettre un budget d'outils distinct de la recherche de marchÃ©s.

## Budget Ã  faire valider avant appels LIVE

Le cahier des charges requiert une nouvelle validation propriÃ©taire. Les anciens plafonds supprimÃ©s ou historiques de 100 EUR/20 EUR par jour ne sont pas rÃ©activÃ©s tacitement. PrÃ©voir `weekly_eur`, `daily_eur`, mode de tarif, statut d'approbation et hash. Sans budget approuvÃ© : diagnostics hors Azure et dÃ©veloppement autorisÃ©s ; pas de lancement d'une semaine LLM financÃ©e par supposition.

Ã€ dÃ©passement : suspendre seulement les nouveaux raisonnements payants ; QUANT dÃ©terministe, rÃ¨glements, cash et alertes bornÃ©es continuent. Usage facturÃ© confirmÃ©/import portail, usage retournÃ©, rÃ©servation et estimation doivent Ãªtre quatre champs distincts. Aucune dÃ©pense Azure n'est soustraite au capital fictif.
