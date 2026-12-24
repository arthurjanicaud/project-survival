# Phase 6 — lancement du 24 décembre 2026

Lancement explicitement demandé par le propriétaire dans le chat : sept jours, argent fictif uniquement. Les tests préparatoires n'ont pas établi d'avantage prédictif ; ce lancement expérimental ne fabrique ni certificat GO ni modèle APPROVED.

- Expérience : `survival-006-live`, durée 168 heures à partir du START enregistré en base.
- MAIN : 1 000 EUR fictifs. Cinq comparateurs indépendants : 1 000 EUR chacun, sans transfert vers MAIN.
- Azure : crédits existants, plafond estimé 100 EUR total / 20 EUR par jour, `gpt-6.1-sol-3`. Compteur distinct du test préparatoire.
- MAIN utilise les probabilités quantitatives disponibles, sans calibration inventée, après vérification des données et du contrat, vote du conseil et contrôles de risque conservés. Une méthode en quarantaine reste interdite.
- Les domaines sans données structurées suffisantes restent sans prévision. HYBRID reste inactif tant que ses poids n'ont pas été validés. Aucun investissement n'est garanti ou forcé.
- `phase6-live.yml` exécute les cycles sur GitHub : relais vers le prochain créneau de dix minutes, cron de reprise, exclusion mutuelle des écritures, sauvegarde chiffrée et vérification par téléchargement et rapprochement comptable.
- Le test terminé est archivé sur `phase6-state`, dans `data/phase6/archive/survival-006-research/`, avec son manifeste. Sa sauvegarde chiffrée est conservée ; les nouveaux fichiers LIVE ont un préfixe distinct.
- Les achats cessent six heures avant la fin. Les règlements sont uniquement officiels ; un règlement tardif reste explicitement en attente plutôt que d'inventer un paiement.

Commande autorisée de lancement (idempotente) : `.venv\Scripts\python.exe -m operations.phase6_dispatch --start-experimental`.

Vérification : `.venv\Scripts\python.exe -m operations.phase6_dispatch --status`, puis lecture du snapshot public et du résultat de rapprochement comptable. Une simple acceptation du dispatch n'est pas une preuve de démarrage.
