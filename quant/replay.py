"""No network, no future-label access. Missing historical facts stay missing."""
from copy import deepcopy
from .models import instant


def replay(events, decide):
    observations, books, outcomes, decisions = {}, {}, {}, []
    seen = {}
    for event in sorted(events, key=lambda x: (instant(x['available_at']), x['id'])):
        if event['id'] in seen:
            if seen[event['id']] != event: raise ValueError('EVENT_ID_CONFLICT')
            continue
        seen[event['id']] = event
        at = instant(event['available_at'])
        if instant(event['published_at']) > at: raise ValueError('PUBLICATION_AFTER_AVAILABILITY')
        if event['kind'] == 'OBSERVATION': observations[event['entity']] = deepcopy(event)
        elif event['kind'] == 'BOOK': books[event['market_id']] = deepcopy(event)
        elif event['kind'] == 'RESOLUTION': outcomes[event['market_id']] = deepcopy(event)
        elif event['kind'] == 'DECISION':
            if event['market_id'] in outcomes:
                decisions.append({'id': event['id'], 'code': 'MARKET_ALREADY_DECIDED', 'executable': False}); continue
            book = books.get(event['market_id'])
            if not book:
                decisions.append({'id': event['id'], 'code': 'NO_ARCHIVED_BOOK', 'executable': False}); continue
            view = {'cutoff': event['available_at'], 'observations': deepcopy(observations), 'book': deepcopy(book),
                    'known_outcomes': deepcopy(outcomes)}
            decisions.append({'id': event['id'], 'result': decide(view), 'code': 'RECONSTRUCTED_INPUTS', 'executable': None})
        else: raise ValueError('UNRECOGNIZED_REPLAY_EVENT')
    return decisions
