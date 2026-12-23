//+------------------------------------------------------------------+
//| «Дневной Bias» (kunlikBias.ts)                                     |
//+------------------------------------------------------------------+
#ifndef BK_CORE_KB
#define BK_CORE_KB

#include "Common.mqh"

#define KB_MIN_BODY 0.4

struct KbBias
  {
   bool   ok;
   int    dir;
   long   dayStart;
   double sweep;
   double extreme;
   double structure;
   double eq;
   bool   shadowOk;
   bool   shadowDone;
   bool   exhausted;
   bool   hasPoi;
   long   poiTime;
   double poiEdge;
  };

struct KbConfig
  {
   double maxShadowAtr;
   int    seriesMin;
   int    seriesLookback;
   double slBufferAtr;
   double minRr;
  };

void KbDefault(KbConfig &k)
  {
   k.maxShadowAtr = 1.0;
   k.seriesMin = 3;
   k.seriesLookback = 5;
   k.slBufferAtr = 0.3;
   k.minRr = 1.5;
  }

//--- d1 — дневные свечи, m15 — закрытые M15 и, последней, текущая; h1 — только закрытые
KbBias KbFind(const BkBar &d1[], const BkBar &m15[], const BkBar &h1[], const double price, const long now, const KbConfig &cfg)
  {
   KbBias r;
   r.ok = false;
   r.hasPoi = false;
   r.dir = 0;
   long dayStart = now - (now % 86400);
   int last = -1;
   for(int i = 0; i < ArraySize(d1); i++)
      if(d1[i].t + 86400 <= now && d1[i].t < dayStart) last = i;
   if(last < 0) return r;
   BkBar prev = d1[last];
   int first = -1;
   int count = 0;
   for(int i = 0; i < ArraySize(m15); i++)
     {
      if(m15[i].t < dayStart || m15[i].t > now) continue;
      if(first < 0) first = i;
      count = i - first + 1;
     }
   if(count == 0) return r;
   if(prev.c == prev.o) return r;
   int dir = prev.c < prev.o ? 1 : -1;
   double sweep = dir > 0 ? prev.l : prev.h;
   double extreme = dir > 0 ? m15[first].l : m15[first].h;
   for(int i = first; i < first + count; i++) extreme = dir > 0 ? MathMin(extreme, m15[i].l) : MathMax(extreme, m15[i].h);
   if(!(dir * extreme < dir * sweep) || !(dir * price > dir * sweep)) return r;

   double structure = dir > 0 ? prev.h : prev.l;
   double eq = (extreme + structure) / 2.0;
   double shadow = MathAbs(sweep - extreme);
   double atr = BkAtrN(d1, last + 1, 14);
   double limit = atr > 0.0 ? atr * cfg.maxShadowAtr : 0.0;
   r.ok = true;
   r.dir = dir;
   r.dayStart = dayStart;
   r.sweep = sweep;
   r.extreme = extreme;
   r.structure = structure;
   r.eq = eq;
   r.shadowOk = limit == 0.0 || shadow <= limit;
   r.exhausted = dir * price >= dir * structure;

   int holder = -1;
   for(int i = first; i < first + count && holder < 0; i++)
      if((dir > 0 ? m15[i].l : m15[i].h) == extreme) holder = i;
   r.shadowDone = false;
   if(holder >= 0)
     {
      for(int i = 0; i < ArraySize(h1) && !r.shadowDone; i++)
         if(h1[i].t >= dayStart && h1[i].t + 3600 <= now && h1[i].t + 3600 > m15[holder].t && dir * h1[i].c > dir * eq) r.shadowDone = true;
      int upto = 0;
      while(upto < ArraySize(m15) && m15[upto].t <= now) upto++;
      double atr15 = BkAtrN(m15, upto, 14);
      double body = dir > 0 ? MathMax(m15[holder].o, m15[holder].c) : MathMin(m15[holder].o, m15[holder].c);
      double minEdge = extreme + dir * 0.25 * atr15;
      r.hasPoi = true;
      r.poiTime = m15[holder].t;
      r.poiEdge = dir * body >= dir * minEdge ? body : minEdge;
     }
   return r;
  }

//--- вход на только что закрытой свече (m15 заканчивается ею); price — цена исполнения
void KbDetect(const KbBias &bias, const BkBar &m15[], const double price, const KbConfig &cfg, BkSetup &out)
  {
   BkNoSetup(out);
   int n = ArraySize(m15);
   if(n < 1 || !bias.ok || !bias.hasPoi || !bias.shadowOk || !bias.shadowDone || bias.exhausted) return;
   BkBar c = m15[n - 1];
   if(c.t <= bias.poiTime) return;
   int dir = bias.dir;
   // серия против направления перед свечой
   int from = MathMax(0, n - 1 - cfg.seriesLookback);
   int before = n - 1 - from;
   int against = 0;
   for(int i = from; i < n - 1; i++)
      if(BkColour(m15[i]) == -dir) against++;
   double net = before > 0 ? dir * (m15[from].o - m15[n - 2].c) : 0.0;
   bool series = before >= cfg.seriesMin && against >= cfg.seriesMin && net > 0.0;
   bool touched = dir * (dir > 0 ? c.l : c.h) <= dir * bias.poiEdge;
   double range = c.h - c.l;
   bool away = BkColour(c) == dir && range > 0.0 && MathAbs(c.c - c.o) >= KB_MIN_BODY * range && dir * c.c > dir * bias.poiEdge;
   if(!series || !touched || !away) return;
   double sl = bias.extreme - dir * cfg.slBufferAtr * BkAtrN(m15, n, 14);
   double tp = bias.structure;
   double risk = dir * (price - sl);
   double reward = dir * (tp - price);
   if(risk <= 0.0 || reward <= 0.0 || reward / risk < cfg.minRr) return;
   out.valid = true;
   out.dir = dir;
   out.sl = sl;
   out.tp = tp;
   out.signalTime = c.t;
  }

#endif
