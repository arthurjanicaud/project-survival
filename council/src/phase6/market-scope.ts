import type {Market} from '../domain';

export const BASKETBALL_SCOPE_VERSION='full-game-winner-v2';
const key=(value:string)=>value.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();

/** A full-game Elo probability is not a half-time, first-score or prop model.
 * Check the actual question AND rules, independently of the supplied contract. */
export function basketballWinnerScope(m:Market){
 if(m.category!=='basketball'||!m.rules_complete||!m.outcome_labels)return false;
 const q=key(m.question),rules=key(m.description),labels=Object.values(m.outcome_labels).map(key);
 if(/\b(1h|2h|[1-4]q|half|halftime|quarter|period|first|second|third|fourth|score|scorer|spread|handicap|total|over|under|player|points)\b/.test(q))return false;
 if(/\b(halftime|first half|second half|first quarter|second quarter|third quarter|fourth quarter|first point|first to score|first team to score)\b/.test(rules))return false;
 if(!/final score|including (any )?overtime|winner of the (game|match)/.test(rules))return false;
 const clean=q.replace(/^nba /,'').replace(/ moneyline$/,'');
 const named=labels.length===2&&labels.every(v=>v&&!['yes','no'].includes(v));
 return named&&(clean===labels[0]+' vs '+labels[1]||clean===labels[1]+' vs '+labels[0]);
}
