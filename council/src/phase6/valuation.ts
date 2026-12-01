import type {Book} from '../domain';
import Decimal from 'decimal.js';
import {D} from '../finance';
import {Phase6Repository} from './repository';
import {Portfolios} from './schema';
/** Observed immediate-sale value only. Never writes a sale or credits money. */
export function liquidateValue(book:Book|undefined,quantity:string,at:string,maximumAge=180){
 const reject=(code:string)=>({complete:false,proceeds:null,known_proceeds:'0',remaining:quantity,code});
 if(!book||!book.evidence)return reject('NO_CURRENT_ORDERBOOK');const age=(Date.parse(at)-Date.parse(book.observed_at))/1000;if(!Number.isFinite(age)||age<0||age>maximumAge)return reject('STALE_ORDERBOOK');
 const rate=D(book.fee_rate),exponent=D(book.fee_exponent),tick=D(book.tick),q=D(quantity);if(q.lt(book.minimum)||rate.lt(0)||rate.gt(1)||exponent.lt(0)||tick.lte(0))return reject('NOT_LIQUIDATABLE_MINIMUM');
 let remaining=q,net=D(0);for(const level of [...book.bids].sort((a,b)=>D(b.price).cmp(a.price))){const price=D(level.price);if(price.lte(0)||price.gte(1)||!price.mod(tick).eq(0)||D(level.size).lt(0))return reject('INVALID_ORDERBOOK');const sold=Decimal.min(remaining,level.size).toDecimalPlaces(2,1);if(sold.lte(0))continue;const fee=sold.mul(rate).mul(price.mul(D(1).minus(price)).pow(exponent)).toDecimalPlaces(5,4);net=net.plus(sold.mul(price)).minus(fee);remaining=remaining.minus(sold);if(remaining.eq(0))break;}
 return {complete:remaining.eq(0),proceeds:remaining.eq(0)?net.toFixed():null,known_proceeds:net.toFixed(),remaining:remaining.toFixed(),code:remaining.eq(0)?null:'INSUFFICIENT_LIQUIDITY'};
}
export function markPortfolios(repo:Phase6Repository,experiment:string,books:Record<string,Book>,at=new Date().toISOString()){
 const e=repo.experiment(experiment);if(!e.started_at)return;const fx=D(e.fx);
 for(const p of Portfolios){const open=repo.rows("SELECT * FROM p6_positions WHERE experiment=? AND portfolio=? AND status='PENDING'",experiment,p),details=open.map(r=>{const payload=JSON.parse(r.payload);return {id:r.id,cost:r.cost,...liquidateValue(books[payload.book.asset_id],r.quantity,at,e.policy.maximum_book_age_seconds)};}),complete=details.every(r=>r.complete),proceeds=details.reduce((n,r)=>n.plus(r.proceeds||0),D(0)),cost=open.reduce((n,r)=>n.plus(r.cost),D(0)),cash=repo.cash(experiment,p),value={complete,cash_eur:cash.div(fx).toFixed(),cost_basis_eur:cost.div(fx).toFixed(),liquidation_value_eur:complete?cash.plus(proceeds).div(fx).toFixed():null,unrealized_pnl_eur:complete?proceeds.minus(cost).div(fx).toFixed():null,lower_bound_eur:cash.plus(details.reduce((n,r)=>n.plus(r.known_proceeds),D(0))).div(fx).toFixed(),details};
  repo.run('INSERT OR IGNORE INTO p6_valuations VALUES(?,?,?,?)',experiment,p,at,JSON.stringify(value));
 }
}
