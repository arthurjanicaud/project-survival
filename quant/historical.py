"""Replay archived sport results with a conservative assumed publication lag."""
from collections import defaultdict
from datetime import timedelta
from statistics import mean

from . import models
from .validation import paired


def evaluate_archive(rows):
    groups = defaultdict(list)
    for row in rows:
        groups[row['domain'], row['competition']].append(row)
    reports = []
    for (domain, competition), league in sorted(groups.items()):
        if domain not in {'basketball', 'football'}:
            continue
        ordered = sorted(league, key=lambda row: (models.instant(row['event_at']), row['event_id']))
        scores = []
        for lag in (24, 48, 72):
            training = [{**row, 'available_at': (models.instant(row['event_at']) + timedelta(hours=lag)).isoformat()}
                        for row in ordered]
            predictions = []
            for target in ordered:
                at = models.instant(target['event_at'])
                history = [row for row in training if at-timedelta(days=120) <= models.instant(row['event_at'])
                           and models.instant(row['available_at']) < at and row['event_id'] != target['event_id']]
                if domain == 'basketball':
                    result = models.basketball(history, target['a'], target['b'], at.isoformat(), competition)
                    if result['probability'] is None:
                        continue
                    outcomes = [('HOME', result['probability'], mean(row['outcome_a'] for row in history), target['outcome_a'])]
                else:
                    result = models.football(history, target['home'], target['away'], at.isoformat(), competition)
                    if 'probabilities' not in result:
                        continue
                    outcomes = [(side, probability, mean(row['outcome_a'] == match for row in history), target['outcome_a'] == match)
                                for side, probability, match in zip(('HOME', 'DRAW', 'AWAY'), result['probabilities'].values(), (1, .5, 0))]
                for side, probability, baseline, outcome in outcomes:
                    predictions.append({'event_id': target['event_id'], 'market_id': side, 'at': at.isoformat(),
                                        'resolved_at': (at + timedelta(hours=lag)).isoformat(),
                                        'p_model': probability, 'p_market': baseline, 'outcome': int(outcome)})
            comparison = paired(predictions)
            scores.append({'assumed_result_delay_hours': lag, 'coverage': comparison['model']['events'],
                           'comparison': {'model': comparison['model'], 'rolling_league_baseline': comparison['market'],
                                          'improvement': comparison['improvement']}})
        reports.append({'domain': domain, 'competition': competition, 'archive_events': len(ordered), 'scores': scores})
    return {'scope': 'RETROSPECTIVE_SPORT_RESULTS_NO_MARKET_QUOTES', 'comparison': 'Rolling historical league outcome frequencies',
            'limits': 'Archived final results. Publication timing approximated by fixed 24/48/72-hour delays. No historical odds, executable prices or certificate. Previously seen results may overlap development.',
            'leagues': reports}
