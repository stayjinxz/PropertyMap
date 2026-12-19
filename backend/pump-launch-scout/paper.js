"use strict";
const fetchJson=async(url)=>{let last;for(let attempt=0;attempt<4;attempt++){try{const r=await fetch(url,{headers:{accept:"application/json","user-agent":"PumpLaunchScout-Paper/1.1"},signal:AbortSignal.timeout(10000)});if(r.status===429||r.status>=500){last=Error("HTTP "+r.status);await new Promise(ok=>setTimeout(ok,Math.min(30000,2000*Math.pow(2,attempt))));continue;}if(!r.ok)throw Error("HTTP "+r.status);return await r.json();}catch(e){last=e;if(attempt<3)await new Promise(ok=>setTimeout(ok,1000*Math.pow(2,attempt)));}}throw last||Error("Request failed");};
class PaperTrader{
  constructor(){this.positions=[];this.trades=[];this.candidates=[];this.seen=new Set();this.startingBalance=100;this.entryUsd=5;this.maxOpen=2;this.dailyLossLimit=10;this.stopPct=20;this.takePct=40;this.feePct=1;this.lastTick=null;this.errors=0;}
  async price(mint){const d=await fetchJson("https://api.dexscreener.com/latest/dex/tokens/"+encodeURIComponent(mint));const ps=(d.pairs||[]).filter(p=>p.chainId==="solana"&&Number(p.priceUsd)>0);ps.sort((a,b)=>(Number(b.liquidity?.usd)||0)-(Number(a.liquidity?.usd)||0));return ps[0]||null;}
  dayLoss(){const day=new Date().toISOString().slice(0,10);return this.trades.filter(t=>t.closedAt?.slice(0,10)===day).reduce((s,t)=>s+Math.min(0,t.pnlUsd),0);}
  async onToken(t){
    if(this.seen.has(t.mint))return;this.seen.add(t.mint);
    if(t.verdict!=="LOWER_RISK"||t.riskScore===null||t.riskScore>25)return;
    if(this.positions.length>=this.maxOpen||this.dayLoss()<=-this.dailyLossLimit)return;
    this.candidates.push({...t,queuedAt:Date.now()});if(this.candidates.length>100)this.candidates.shift();
  }
  async tick(){
    this.lastTick=new Date().toISOString();
    for(const c of this.candidates.slice(0,2)){
      this.candidates=this.candidates.filter(x=>x.mint!==c.mint);
      if(Date.now()-c.queuedAt>180000){this.candidates=this.candidates.filter(x=>x.mint!==c.mint);continue;}
      if(this.positions.length>=this.maxOpen||this.dayLoss()<=-this.dailyLossLimit)break;
      try{const pair=await this.price(c.mint);if(!pair){this.candidates.push(c);continue;}const liveLiquidity=Number(pair.liquidity?.usd)||0;if(liveLiquidity<10000){this.candidates.push(c);continue;}const price=Number(pair.priceUsd);if(!(price>0))continue;
        const p={mint:c.mint,name:c.name,symbol:c.symbol,entryPrice:price,currentPrice:price,peakPrice:price,amountUsd:this.entryUsd,tokenAmount:this.entryUsd/price,openedAt:new Date().toISOString(),liquidityUsd:Number(pair.liquidity?.usd)||c.liquidityUsd,source:"DexScreener",status:"OPEN"};
        this.positions.push(p);this.candidates=this.candidates.filter(x=>x.mint!==c.mint);this.trades.unshift({...p,type:"PAPER_BUY",estimatedFeeUsd:this.entryUsd*this.feePct/100});if(this.trades.length>300)this.trades.pop();
        console.log(JSON.stringify({event:"paper_buy",mint:p.mint,symbol:p.symbol,entryPrice:price,amountUsd:this.entryUsd}));
      }catch(e){this.errors++;this.candidates.push(c);console.log(JSON.stringify({event:"paper_entry_error",mint:c.mint,message:e.message}));}
    }
    for(const p of [...this.positions]){
      try{const pair=await this.price(p.mint);if(!pair)continue;const price=Number(pair.priceUsd);if(!(price>0))continue;p.currentPrice=price;p.peakPrice=Math.max(p.peakPrice,price);
        const gross=(price/p.entryPrice-1)*p.amountUsd;const fees=p.amountUsd*this.feePct/100+(p.amountUsd*(price/p.entryPrice))*this.feePct/100;const net=gross-fees;p.unrealizedPnlUsd=net;p.changePct=(price/p.entryPrice-1)*100;
        let reason=null;if(p.changePct<=-this.stopPct)reason="STOP_LOSS";else if(p.changePct>=this.takePct)reason="TAKE_PROFIT";
        if(reason){p.status="CLOSED";p.closedAt=new Date().toISOString();p.exitPrice=price;p.exitReason=reason;p.pnlUsd=net;this.positions=this.positions.filter(x=>x.mint!==p.mint);this.trades.unshift({...p,type:"PAPER_SELL",estimatedFeesUsd:fees});if(this.trades.length>300)this.trades.pop();console.log(JSON.stringify({event:"paper_sell",mint:p.mint,reason,pnlUsd:net,changePct:p.changePct}));}
      }catch(e){this.errors++;console.log(JSON.stringify({event:"paper_price_error",mint:p.mint,message:e.message}));}
    }
  }
  snapshot(){const closed=this.trades.filter(t=>t.type==="PAPER_SELL");const realized=closed.reduce((s,t)=>s+(t.pnlUsd||0),0);const unrealized=this.positions.reduce((s,p)=>s+(p.unrealizedPnlUsd||0),0);return{mode:"PAPER_ONLY",liveTradingEnabled:false,startingBalanceUsd:this.startingBalance,entrySizeUsd:this.entryUsd,maxOpenPositions:this.maxOpen,dailyLossStopUsd:this.dailyLossLimit,stopLossPct:this.stopPct,takeProfitPct:this.takePct,estimatedFeePctPerSide:this.feePct,openPositions:this.positions,pendingCandidates:this.candidates.length,closedTrades:closed.slice(0,100),summary:{openCount:this.positions.length,pendingCandidates:this.candidates.length,closedCount:closed.length,realizedPnlUsd:Number(realized.toFixed(4)),unrealizedPnlUsd:Number(unrealized.toFixed(4)),totalPnlUsd:Number((realized+unrealized).toFixed(4)),dailyRealizedLossUsd:Number(this.dayLoss().toFixed(4)),errors:this.errors,lastTick:this.lastTick},disclaimer:"Simulated fills using DexScreener prices; not actual executions. In-memory state resets on service restart."};}
}
module.exports=PaperTrader;
